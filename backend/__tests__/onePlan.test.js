'use strict';

/**
 * Phase 161 — one plan for everyone: who sees the plan screen, what stops when a store has no plan, and that
 * nobody installed before it (Free, Growth, early access) loses anything. Real in-memory MongoDB, the real store
 * check and the real plan check; only Shopify (Admin API, Partner API, signatures) and the login are replaced.
 */

jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  verifyWebhookHmac: () => true,
  refreshAccessTokenIfNeeded: jest.fn(async () => 'tok'),
  exchangeSessionToken: jest.fn(async () => ({ accessToken: 'tok' })),
  fetchShopInfo: jest.fn(async () => ({})),
  fetchBrandData: jest.fn(async () => ({})),
}));
jest.mock('../middleware/requireOwner', () => ({
  ...jest.requireActual('../middleware/requireOwner'),
  requireAuth: (req, _res, next) => { req.shopDomain = req.get('x-shop'); next(); },
}));
jest.mock('../utils/appCredentials', () => ({ ...jest.requireActual('../utils/appCredentials'), betaAppForShop: jest.fn(() => null) }));

const axios = require('axios');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const ScheduledJob = require('../models/ScheduledJob');
const SubscriptionEvent = require('../models/SubscriptionEvent');
const CodOrder = require('../models/CodOrder');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { bootstrapStore } = require('../utils/bootstrapStore');
const { betaAppForShop } = require('../utils/appCredentials');
const { hasNoPlan, tierOf, NO_PLAN_FILTER } = require('../utils/plans');
const { hasActivePlan } = require('../utils/planAccess');
const { isAtLimit, emailsLeft, planOff, newSubscriberBlocked } = require('../utils/planUsage');
const { reelLimit } = require('../utils/reels');

const SHOP = 'one-plan.myshopify.com';
const ENV = { SHOPIFY_PARTNER_ID: '4242', SHOPIFY_PARTNER_API_TOKEN: 'prt', SHOPIFY_PARTNER_APP_ID: '9001' };
const ALL_IN_ONE_SUB = { id: 'gid://shopify/AppSubscription/1', name: 'All-in-one', status: 'ACTIVE', test: false };

let mongod;
let server;
let base;
// What Shopify answers: the Admin API's subscriptions, the Partner API's, or 'down'.
const shopify = { admin: [], partner: null };

const makeStore = (over = {}) => Store.create({ shopDomain: SHOP, accessToken: 'tok', shopGid: 'gid://shopify/Shop/7', ...over });
const saved = () => Store.findOne({ shopDomain: SHOP }).lean();
async function call(method, url, body) {
  const res = await fetch(base + url, {
    method, headers: { 'Content-Type': 'application/json', 'x-shop': SHOP, Authorization: 'Bearer t' }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a page, not JSON */ }
  return { status: res.status, body: json, text };
}
const usage = () => call('GET', `/api/billing/${SHOP}/usage?refresh=1`);
const store = (method, path, body) => call(method, `/apps/cartncodform${path}?shop=${SHOP}&signature=valid&productId=1&product=1`, body);
const settle = () => new Promise((r) => { setTimeout(r, 40); });
const codOffWritten = () => shopifyGraphQL.mock.calls.filter((c) => c[2].includes('metafieldsSet')).map((c) => c[3].m[0].value);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Store.init();
  const app = express();
  app.use(express.json());
  app.use('/api/billing', require('../routes/billing'));
  app.use('/api/push', require('../routes/push'));
  app.use('/api/partial-cod', require('../routes/partialCod'));
  app.use('/api/webhooks', require('../routes/webhooks'));
  app.use('/apps/cartncodform', require('../middleware/noPlanStorefront'));
  app.use('/apps/cartncodform/reviews', require('../routes/reviewsProxy'));
  app.use('/apps/cartncodform/size-finder', require('../routes/sizeFinderProxy'));
  app.use('/apps/cartncodform/restock', require('../routes/restockProxy'));
  app.use('/apps/cartncodform/price-drop', require('../routes/priceDropProxy'));
  app.use('/apps/cartncodform/sticky-cart', require('../routes/stickyCartProxy'));
  app.use('/apps/cartncodform/reels', require('../routes/reelsProxy'));
  app.use('/apps/cartncodform/pincode-checker', require('../routes/pincodeCheckerProxy'));
  app.use('/apps/cartncodform/track', require('../routes/orderTrackingProxy'));
  app.use('/apps/cartncodform/game', require('../routes/playWinProxy'));
  app.use('/apps/cartncodform', require('../routes/proxy'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000); // starting the in-memory database can be slow when every suite runs at once
afterAll(async () => {
  await new Promise((r) => { server.close(r); });
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  for (const k of ['log', 'warn', 'error']) jest.spyOn(console, k).mockImplementation(() => {});
  Object.assign(process.env, ENV);
  Object.assign(shopify, { admin: [], partner: null });
  shopifyGraphQL.mockImplementation(async (_shop, _tok, query) => {
    if (query.includes('metafieldsSet')) return { metafieldsSet: { userErrors: [] } };
    if (query.includes('activeSubscriptions')) {
      if (shopify.admin === 'down') throw new Error('Shopify is down');
      return { currentAppInstallation: { activeSubscriptions: shopify.admin } };
    }
    if (query.includes('shop { id }')) return { shop: { id: 'gid://shopify/Shop/7' } };
    return { currentAppInstallation: { id: 'gid://shopify/AppInstallation/1' } };
  });
  axios.post.mockImplementation(async () => {
    if (shopify.partner === 'down') throw new Error('Shopify is down');
    return { data: { data: { activeSubscription: shopify.partner } } };
  });
  await Promise.all([Store, ScheduledJob, SubscriptionEvent, CodOrder].map((m) => m.deleteMany({})));
});
afterEach(async () => {
  await settle(); // the COD button update is not waited for
  jest.restoreAllMocks();
  for (const k of Object.keys(ENV)) delete process.env[k];
});

/** Everything a seller and their shoppers get with a plan. */
async function expectWorking() {
  const s = await saved();
  expect(hasNoPlan(s)).toBe(false);
  expect(hasActivePlan(s)).toBe(true);
  expect(await planOff(SHOP)).toBe(false);
  expect((await call('GET', `/api/partial-cod/${SHOP}`)).status).toBe(200);
  expect((await store('GET', '/popup-config')).body.popup.enabled).not.toBe(false);
  expect((await store('GET', '/cod-form')).text).toContain('id="cod-form"');
  expect(await isAtLimit(SHOP, 'messages')).toBe(false);
}

/** The plan screen in the admin, the storefront off, sending off. */
async function expectStopped() {
  const s = await saved();
  expect(tierOf(s)).toBe('none');
  expect(hasActivePlan(s)).toBe(false); // automatic messages: poller, nightly run, WhatsApp, alerts
  expect(await Store.countDocuments({ shopDomain: SHOP, ...NO_PLAN_FILTER })).toBe(1); // festival campaigns
  expect((await usage()).body.needsPlanChoice).toBe(true);
  for (const r of [await call('GET', `/api/partial-cod/${SHOP}`), await call('POST', '/api/push/send-now', {})]) {
    expect([r.status, r.body.code]).toEqual([402, 'PLAN_REQUIRED']);
  }
  expect((await store('GET', '/cod-form')).text).not.toContain('id="cod-form"');
  const order = { name: 'Asha', phone: '9825012345', address: 'Street 1, Surat', city: 'Surat', pincode: '395006', productTitle: 'Mug', quantity: 1 };
  expect((await store('POST', '/cod-order', order)).body).toMatchObject({ success: false, code: 'COD_OFF' });
  expect(await newSubscriberBlocked(SHOP, 'new-token')).toBe(true);
  expect(reelLimit(s)).toBe(0);
}

describe('a new install', () => {
  it('has no Free plan: the plan screen shows, and once Shopify says "no plan" everything is off', async () => {
    const s = await bootstrapStore(SHOP, 'session');
    expect(s.noFreePlan).toBe(true);
    const { body } = await usage();
    expect(body).toMatchObject({ needsPlanChoice: true, trialDays: 30, offer: { name: 'All-in-one', price: 21.5 } });
    expect(body.upgradeUrl).toContain('/pricing_plans');
    await expectStopped();
    expect((await call('POST', `/api/billing/${SHOP}/choose-free`, {})).status).toBe(402);
  });

  it('Shopify can\'t be reached → the plan screen shows, but nothing is marked as "no plan"', async () => {
    await makeStore({ noFreePlan: true });
    shopify.admin = 'down';
    expect((await usage()).body.needsPlanChoice).toBe(true);
    expect((await saved()).noPlanSince).toBeNull();
    expect(await planOff(SHOP)).toBe(false);
  });

  it('a reinstall is a new install, also for a store that was on Free or Growth before', async () => {
    await makeStore({ plan: 'pro', planTier: 'growth', subscriptionStatus: 'uninstalled', uninstalledAt: new Date() });
    await bootstrapStore(SHOP, 'session');
    expect((await usage()).body).toMatchObject({ needsPlanChoice: true, tier: 'none' });
  });

  it('an early access app never gets the flag', async () => {
    betaAppForShop.mockReturnValueOnce({ shopDomain: SHOP });
    const s = await bootstrapStore(SHOP, 'session');
    expect(s.noFreePlan).toBe(false);
  });
});

describe('an active All-in-one subscription', () => {
  const partnerPlan = (item) => ({ items: [{ handle: null, description: null, price: { __typename: 'FlatRatePrice', amount: '99.00' }, ...item }] });
  const priced = { ...ALL_IN_ONE_SUB, name: 'ShopiReachBoost AI', lineItems: [{ plan: { pricingDetails: { price: { amount: '21.5', currencyCode: 'USD' } } } }] };

  it.each([
    ['its name', { admin: [ALL_IN_ONE_SUB] }],
    ['its price', { admin: [priced] }],
    ['its handle (Partner API)', { partner: partnerPlan({ handle: 'all-in-one' }) }],
    ['its price (Partner API)', { partner: partnerPlan({ handle: 'plan-x', price: { __typename: 'FlatRatePrice', amount: '21.50' } }) }],
  ])('recognised by %s: full access, no plan screen, 10,000 emails a month', async (_how, answer) => {
    await makeStore({ noFreePlan: true, noPlanSince: new Date() });
    Object.assign(shopify, answer);
    const { body } = await usage();
    expect(body).toMatchObject({ needsPlanChoice: false, tier: 'all-in-one', plan: { name: 'All-in-one', price: 21.5 }, reached: [] });
    expect(body.usage).toEqual({
      codOrders: { used: 0, limit: null }, subscribers: { used: 0, limit: null }, messages: { used: 0, limit: null }, emails: { used: 0, limit: 10000 },
    });
    await expectWorking();
    expect(await SubscriptionEvent.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ planTier: 'all-in-one', priceUsd: 21.5 });
  });

  it('emails stop at 10,000 in a month; everything else goes on', async () => {
    await makeStore({ noFreePlan: true, plan: 'pro', planTier: 'all-in-one' });
    const email = { shopDomain: SHOP, channel: 'email', status: 'sent', runAt: new Date(), sentAt: new Date() };
    await ScheduledJob.collection.insertMany(Array.from({ length: 9999 }, () => ({ ...email })));
    expect(await emailsLeft(SHOP)).toBe(1);
    expect(await isAtLimit(SHOP, 'emails')).toBe(false);
    await ScheduledJob.create(email);
    expect(await emailsLeft(SHOP)).toBe(0);
    expect(await isAtLimit(SHOP, 'emails')).toBe(true);
    await expectWorking();
  });
});

describe('a subscription that ends', () => {
  const paid = { noFreePlan: true, plan: 'pro', planTier: 'all-in-one', subscriptionId: ALL_IN_ONE_SUB.id };

  it('confirmed by both of Shopify\'s answers → plan screen, all off, COD button hidden; paying again turns it back on', async () => {
    await makeStore(paid);
    expect((await usage()).body).toMatchObject({ needsPlanChoice: true, tier: 'none' });
    await expectStopped();
    await settle();
    expect(codOffWritten()).toEqual(['true']);

    shopify.admin = [{ ...ALL_IN_ONE_SUB, id: 'gid://shopify/AppSubscription/2' }];
    expect((await usage()).body.needsPlanChoice).toBe(false);
    await expectWorking();
    await settle();
    expect(codOffWritten()).toEqual(['true', 'false']);
  });

  it('the seller\'s own "COD form off" is kept when the plan comes back', async () => {
    await makeStore({ noFreePlan: true, noPlanSince: new Date(), codFormOff: true });
    shopify.admin = [ALL_IN_ONE_SUB];
    await usage();
    await settle();
    expect(codOffWritten()).toEqual(['true']);
  });

  it('Shopify\'s "cancelled" webhook does the same', async () => {
    await makeStore(paid);
    await call('POST', '/api/webhooks/app-subscription', { shop_domain: SHOP, app_subscription: { admin_graphql_api_id: ALL_IN_ONE_SUB.id, name: 'All-in-one', status: 'CANCELLED' } });
    await expectStopped();
  });

  it('an old Growth store that cancels has no Free plan to fall back to either', async () => {
    await makeStore({ plan: 'pro', planTier: 'growth' });
    await usage();
    await expectStopped();
  });

  it.each([
    ['nothing answers', { admin: 'down', partner: 'down' }],
    ['only the Partner API answers, "none"', { admin: 'down', partner: null }],
    ['only the Admin API answers, "none"', { admin: [], partner: 'down' }],
  ])('not confirmed (%s) → a paying store keeps working', async (_what, answer) => {
    await makeStore(paid);
    Object.assign(shopify, answer);
    expect((await usage()).body).toMatchObject({ needsPlanChoice: false, tier: 'all-in-one' });
    await expectWorking();
  });
});

describe('stores from before phase 161 keep what they have', () => {
  // As they are in the database today: without the two new fields.
  const old = async (over) => {
    await Store.collection.insertOne({ shopDomain: SHOP, accessToken: 'tok', shopGid: 'gid://shopify/Shop/7', installedAt: new Date('2026-11-01'), ...over });
    expect(await saved()).not.toHaveProperty('noFreePlan');
  };

  it.each([['chose Free', { planChosenAt: new Date('2026-11-01') }], ['never chose a plan', {}]])('Free store that %s: no plan screen, still 50 orders a month', async (_who, over) => {
    await old({ plan: 'free', ...over });
    const { body } = await usage(); // Shopify confirms "no subscription"
    expect(body).toMatchObject({ needsPlanChoice: false, tier: 'free', plan: { name: 'Free' }, usage: { codOrders: { used: 0, limit: 50 } } });
    expect(body.usage.emails).toBeUndefined();
    await expectWorking();
    expect((await call('POST', `/api/billing/${SHOP}/choose-free`, {})).status).toBe(200);
  });

  it('Growth store: same plan, price and limits', async () => {
    await old({ plan: 'pro', planTier: 'growth' });
    shopify.admin = [{ id: 'gid://shopify/AppSubscription/5', name: 'Growth', status: 'ACTIVE', test: false }];
    expect((await usage()).body).toMatchObject({ needsPlanChoice: false, tier: 'growth', plan: { name: 'Growth', price: 24.99 }, usage: { messages: { limit: 25000 } } });
    await expectWorking();
  });

  it('early access store: never asked, Shopify is not consulted, 10,000 emails', async () => {
    await old({ plan: 'free', betaTier: 'pro' });
    const { body } = await usage();
    expect(body).toMatchObject({ needsPlanChoice: false, earlyAccess: true, offer: null, plan: { name: 'Early access', price: null }, usage: { emails: { limit: 10000 } } });
    expect(shopifyGraphQL).not.toHaveBeenCalled();
    await expectWorking();
  });
});

describe('the storefront of a store without a plan answers as if each feature was switched off', () => {
  const OFF = [
    ['GET', '/popup-config', 200, { popup: { enabled: false } }],
    ['GET', '/discount-config', 200, { popupEnabled: false, emailDiscount: { enabled: false }, birthdayDiscount: { enabled: false } }],
    ['POST', '/generate-discount', 200, { code: null }],
    ['POST', '/birthday', 403, { ok: false }],
    ['GET', '/restock/config', 200, { ok: true, settings: { enabled: false, channels: expect.any(Object) } }],
    ['POST', '/restock/subscribe', 404, { ok: false }],
    ['GET', '/price-drop/config', 200, { ok: true, settings: { enabled: false } }],
    ['POST', '/price-drop/subscribe', 404, { ok: false }],
    ['GET', '/size-finder/config', 200, { ok: true, settings: { enabled: false } }],
    ['POST', '/size-finder/recommend', 404, { ok: false }],
    ['GET', '/size-finder/tryon', 200, { ok: true, images: [] }],
    ['GET', '/sticky-cart/config', 200, { ok: true, enabled: false }],
    ['GET', '/pincode-checker/config', 200, { ok: true, enabled: false }],
    ['POST', '/pincode-checker/check', 404, { ok: false, enabled: false }],
    ['GET', '/reels', 200, { ok: true, config: { enabled: false }, reels: [] }],
    ['GET', '/reviews', 200, { ok: false, off: true }],
    ['POST', '/reviews', 403, { error: 'REVIEWS_OFF' }],
    ['POST', '/reviews/photo', 403, { error: 'REVIEWS_OFF' }],
    ['GET', '/game/config', 200, { ok: true, enabled: false }],
  ];

  it.each(OFF)('%s %s', async (method, path, status, body) => {
    await makeStore({ noFreePlan: true, noPlanSince: new Date() });
    const r = await store(method, path, method === 'POST' ? {} : undefined);
    expect(r.status).toBe(status);
    expect(r.body).toMatchObject(body);
  });

  it('a request Shopify did not sign is still refused', async () => {
    await makeStore({ noFreePlan: true, noPlanSince: new Date() });
    expect((await call('GET', `/apps/cartncodform/popup-config?shop=${SHOP}&signature=bad`)).status).toBe(403);
  });

  it('the tracking page is off too', async () => {
    const OrderTrackingConfig = require('../models/OrderTrackingConfig');
    const { liveStore } = require('../services/orderTracking');
    await OrderTrackingConfig.create({ shopDomain: SHOP, enabled: true });
    await makeStore({ noFreePlan: true, plan: 'pro', planTier: 'all-in-one' });
    expect(await liveStore(SHOP)).toBeTruthy();
    await Store.updateOne({ shopDomain: SHOP }, { plan: 'free', planTier: null, noPlanSince: new Date() });
    expect(await liveStore(SHOP)).toBeNull();
  });

  it('a database error never switches a store off', async () => {
    await makeStore({ noFreePlan: true, noPlanSince: new Date() });
    jest.spyOn(Store, 'findOne').mockImplementation(() => { throw new Error('db'); });
    expect(await planOff(SHOP)).toBe(false);
  });
});
