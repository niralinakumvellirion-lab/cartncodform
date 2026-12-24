'use strict';

/**
 * Phase 160: early access stores (one price, paid outside Shopify). They get every app with no order limit, on every
 * path that loads the store, plus a limit of 10,000 emails to shoppers a month. Real in-memory MongoDB; only Shopify,
 * auth and the email service are replaced.
 */

process.env.SHOPIFY_API_SECRET = process.env.SHOPIFY_API_SECRET || 'test-secret-for-unsubscribe-links';

const mockSend = jest.fn(async () => ({ data: { id: 'em_1' }, error: null }));
jest.mock('resend', () => ({ Resend: jest.fn(() => ({ emails: { send: mockSend } })) }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../middleware/requireOwner', () => {
  const Store = require('../models/Store');
  const auth = (req, _res, next) => { req.shopDomain = req.get('x-shop') || req.params.shopDomain; next(); };
  const owner = async (req, _res, next) => { req.store = await Store.findOne({ shopDomain: req.params.shopDomain }); next(); };
  return {
    requireAuth: auth, requireStoreOwner: owner, requireStoreOwnerAnyPlan: owner, requireNotSuspended: (_q, _s, next) => next(),
  };
});

const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const CustomerPushSubscription = require('../models/CustomerPushSubscription');
const ScheduledJob = require('../models/ScheduledJob');
const Profile = require('../models/Profile');
const EmailTemplate = require('../models/EmailTemplate');
const PrepaidOffer = require('../models/PrepaidOffer');
const { PLANS, PLAN_FIELDS, EARLY_ACCESS, tierOf, limitOf, isEarlyAccess } = require('../utils/plans');
const { isAtLimit, emailsLeft, emailLimitText, usageReport, aiCopyAllowed } = require('../utils/planUsage');
const { sendEmailBroadcast } = require('../utils/emailBroadcast');
const { moneySummary } = require('../services/moneySummary');

const EARLY = 'early.myshopify.com';
const FREE = 'free.myshopify.com';
const PRO = 'pro.myshopify.com';
const LIMIT = EARLY_ACCESS.emailsPerMonth;

let mongo;
let server;
let base;
async function call(method, url, { shop, body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(shop ? { 'x-shop': shop } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a page, not JSON */ }
  return { status: res.status, text, body: json };
}
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/billing', require('../routes/billing'));
  app.use('/api/push', require('../routes/push'));
  app.use('/api/email-templates', require('../routes/emailTemplates'));
  app.use('/apps/cartncodform', require('../routes/proxy'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 120000);
afterAll(async () => { await new Promise((r) => { server.close(r); }); await mongoose.disconnect(); await mongo.stop(); });

beforeEach(async () => {
  mockSend.mockClear();
  for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
  await Promise.all([Store, CodOrder, CustomerPushSubscription, ScheduledJob, Profile, EmailTemplate, PrepaidOffer].map((M) => M.collection.deleteMany({})));
  await Store.collection.insertMany([
    { shopDomain: EARLY, plan: 'free', betaTier: 'pro', installedAt: new Date() },
    { shopDomain: FREE, plan: 'free', installedAt: new Date() },
    { shopDomain: PRO, plan: 'pro', planTier: 'pro', installedAt: new Date() },
  ]);
});

const addOrders = (shopDomain, n) => CodOrder.collection.insertMany(Array.from({ length: n }, () => ({ shopDomain, createdAt: new Date() })));
const addEmails = (shopDomain, n, over = {}) => ScheduledJob.collection.insertMany(Array.from({ length: n }, () => ({
  shopDomain, channel: 'email', status: 'sent', sentAt: new Date(), createdAt: new Date(), ...over,
})));
const addProfiles = (n) => Profile.collection.insertMany(Array.from({ length: n }, (_, i) => ({
  shopDomain: EARLY, identifiers: { emails: [`shopper${i}@example.com`] }, channels: { email: { address: `shopper${i}@example.com` } },
})));

describe('an early access store is never treated as Free', () => {
  it('looked up by shop name: no order, sign-up or message limit, and AI copy is on', async () => {
    await addOrders(EARLY, 60);
    await CustomerPushSubscription.collection.insertMany(Array.from({ length: 501 }, (_, i) => ({ shopDomain: EARLY, token: `t${i}` })));
    await ScheduledJob.collection.insertMany(Array.from({ length: 501 }, () => ({ shopDomain: EARLY, channel: 'push', status: 'sent', sentAt: new Date() })));
    for (const key of ['codOrders', 'subscribers', 'messages']) expect([key, await isAtLimit(EARLY, key)]).toEqual([key, false]);
    expect(await aiCopyAllowed(EARLY)).toBe(true);
  });

  it('a Free store still stops at 50 COD orders', async () => {
    await addOrders(FREE, 50);
    expect(await isAtLimit(FREE, 'codOrders')).toBe(true);
    expect(await aiCopyAllowed(FREE)).toBe(false);
  });

  it('the COD form opens after 60 orders, with "Pay online and save"; the Free store gets the closed page', async () => {
    await addOrders(EARLY, 60);
    await addOrders(FREE, 60);
    const { saveSettings, getSettings } = require('../utils/prepaidOffer');
    for (const shop of [EARLY, FREE]) await saveSettings(shop, { ...(await getSettings(shop)), enabled: true, heading: 'Pay online and save' });
    const open = (shop) => call('GET', `/apps/cartncodform/cod-form?${new URLSearchParams({ shop, signature: 'valid', product: 'Kurta', price: '500' })}`);
    const early = await open(EARLY);
    expect(early.text).toContain('Pay online and save');
    expect(early.text).not.toContain('data-ccf-cod-unavailable');
    expect((await open(FREE)).text).toContain('data-ccf-cod-unavailable');
  });

  it('every query that names plan fields includes betaTier (the App Store revenue pages leave it out on purpose)', () => {
    const root = path.join(__dirname, '..');
    const files = ['server.js', ...['routes', 'services', 'utils', 'middleware'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true })
      .filter((f) => String(f).endsWith('.js')).map((f) => path.join(d, String(f))))];
    const bad = files.filter((f) => f !== path.join('routes', 'platform', 'finance.js')
      && fs.readFileSync(path.join(root, f), 'utf8').split('\n').some((l) => /['"`][^'"`]*\bplanTier isInternal\b(?![^'"`]*\bbetaTier\b)/.test(l)));
    expect(bad).toEqual([]);
    expect(PLAN_FIELDS.split(' ').sort()).toEqual(['betaTier', 'isInternal', 'noFreePlan', 'noPlanSince', 'plan', 'planTier']);
  });
});

describe('10,000 emails a month', () => {
  it('early access and All-in-one stores have it; the old plans do not', () => {
    expect(LIMIT).toBe(10000);
    expect(limitOf({ betaTier: 'pro' }, 'emails')).toBe(LIMIT);
    expect(limitOf({ betaTier: 'growth' }, 'emails')).toBe(LIMIT);
    for (const s of [null, { plan: 'free' }, { plan: 'pro', planTier: 'pro' }, { plan: 'pro', planTier: 'growth' }]) {
      expect(limitOf(s, 'emails')).toBeNull();
      expect(isEarlyAccess(s)).toBe(false);
    }
    expect(limitOf({ plan: 'pro', planTier: 'all-in-one' }, 'emails')).toBe(LIMIT);
    expect(limitOf({ plan: 'free' }, 'codOrders')).toBe(PLANS.free.limits.codOrders);
    expect(tierOf({ betaTier: 'pro' })).toBe('pro');
  });

  it('counts this month\'s sent emails only: not push, not failed ones, not last month, not another store', async () => {
    const lastMonth = new Date(Date.now() - 40 * 86400000);
    await addEmails(EARLY, 3);
    await addEmails(EARLY, 2, { outcome: 'delivered' });
    await addEmails(EARLY, 4, { outcome: 'failed' });
    await addEmails(EARLY, 4, { status: 'failed' });
    await addEmails(EARLY, 4, { channel: 'push' });
    await addEmails(EARLY, 4, { sentAt: lastMonth });
    await addEmails(PRO, 4);
    expect(await emailsLeft(EARLY)).toBe(LIMIT - 5);
    expect(await emailsLeft(PRO)).toBe(Infinity);
  });

  it('9,999 sent: one more goes; 10,000 sent: stopped', async () => {
    await addEmails(EARLY, LIMIT - 1);
    expect(await isAtLimit(EARLY, 'emails')).toBe(false);
    await addEmails(EARLY, 1);
    expect(await isAtLimit(EARLY, 'emails')).toBe(true);
    expect(await emailsLeft(EARLY)).toBe(0);
    await addEmails(PRO, LIMIT);
    expect(await isAtLimit(PRO, 'emails')).toBe(false);
  });

  it('an email sent by hand is refused with a clear reason, and nothing goes out', async () => {
    const { insertedIds } = await addProfiles(1);
    const send = () => call('POST', '/api/push/send-journey-email', { shop: EARLY, body: { profileId: String(insertedIds[0]), subject: 'Hi', body: 'Hello' } });
    expect((await send()).status).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);
    await addEmails(EARLY, LIMIT);
    const res = await send();
    expect(res.status).toBe(402);
    expect(res.body.code).toBe('PLAN_LIMIT');
    expect(res.body.error).toMatch(/^You have sent your 10,000 emails for this month\. Emails start again on 1 [A-Z][a-z]+\.$/);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('a campaign bigger than what is left is not half sent, now or scheduled; one that fits goes to everyone', async () => {
    await addProfiles(5);
    const tpl = await EmailTemplate.create({ shopDomain: EARLY, name: 'Sale', type: 'normal', subject: 'Sale', body: 'Hello' });
    const now = () => call('POST', `/api/email-templates/${tpl._id}/broadcast`, { shop: EARLY, body: { segment: 'everyone' } });
    await addEmails(EARLY, LIMIT - 4);
    const res = await now();
    expect(res.status).toBe(402);
    expect(res.body.error).toBe('This campaign goes to 5 customers, and you have 4 emails left this month.');
    const later = await sendEmailBroadcast({ shopDomain: EARLY, templateId: tpl._id });
    expect(later).toMatchObject({ sent: 0, error: 'This campaign goes to 5 customers, and you have 4 emails left this month.' });
    expect(mockSend).not.toHaveBeenCalled();
    await ScheduledJob.collection.deleteOne({ shopDomain: EARLY });
    expect((await now()).body).toMatchObject({ sent: 5, failed: 0 });
    expect(await emailsLeft(EARLY)).toBe(0);
    expect((await now()).body.error).toBe(emailLimitText());
  });

  it('the reset day is the 1st of next month, over the new year too', () => {
    expect(emailLimitText(new Date('2026-12-23T10:00:00Z'))).toContain('1 January.');
  });
});

describe('what the seller sees', () => {
  it('Plans page: "Early access", the email count, and no Shopify plan or price', async () => {
    await addEmails(EARLY, 12);
    const { body } = await call('GET', `/api/billing/${EARLY}/usage`);
    expect(body).toMatchObject({ earlyAccess: true, tier: 'pro', plan: { name: 'Early access', price: null }, offer: null, trialDays: 0, upgradeUrl: null, needsPlanChoice: false });
    expect(body.usage.emails).toEqual({ used: 12, limit: LIMIT });
    expect(body.usage.codOrders.limit).toBeNull();
  });

  it('an App Store plan is unchanged: no email limit shown', async () => {
    const r = await usageReport({ shopDomain: PRO, plan: 'pro', planTier: 'pro' });
    expect(r).toMatchObject({ earlyAccess: false, plan: { name: 'Pro', price: 49 } });
    expect(Object.keys(r.usage)).toEqual(['codOrders', 'subscribers', 'messages']);
  });

  it('Money card: the plan is "Early access" with no dollar price', async () => {
    expect((await moneySummary(EARLY)).plan).toMatchObject({ name: 'Early access', price: null });
    expect((await moneySummary(PRO)).plan).toMatchObject({ name: 'Pro', price: 49 });
  });
});
