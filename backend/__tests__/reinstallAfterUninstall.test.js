'use strict';

// Phase AR2: an uninstall followed by Shopify's "subscription cancelled" notice keeps the store
// marked uninstalled, so the next admin request after a reinstall sets it up again.
// Real in-memory MongoDB; only the calls to Shopify are replaced.

jest.mock('../utils/shopify', () => ({
  verifyWebhookHmac: jest.fn(() => true),
  exchangeSessionToken: jest.fn(),
  fetchShopInfo: jest.fn(),
  fetchBrandData: jest.fn(),
}));
jest.mock('../utils/subscriptionEvents', () => ({ recordSubscriptionEvent: jest.fn() }));
jest.mock('../utils/appCredentials', () => ({
  ...jest.requireActual('../utils/appCredentials'),
  betaAppForShop: jest.fn(() => null),
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const InstagramAccount = require('../models/InstagramAccount');
const shopify = require('../utils/shopify');
const { recordSubscriptionEvent } = require('../utils/subscriptionEvents');
const webhooks = require('../routes/webhooks');
const { requireStoreOwner } = require('../middleware/requireOwner');

const SHOP = 'reinstall-shop.myshopify.com';
const SUB = 'gid://shopify/AppSubscription/555';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Store.init();
  const app = express();
  app.use(express.json());
  app.use('/api/webhooks', webhooks);
  // Stand-in for requireAuth: the session token's shop is the path shop.
  app.get('/api/x/:shopDomain', (req, res, next) => { req.shopDomain = req.params.shopDomain; next(); },
    requireStoreOwner, (req, res) => res.json({ token: req.store.accessToken, status: req.store.subscriptionStatus || null }));
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  await Store.deleteMany({});
  jest.clearAllMocks();
  for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
  shopify.exchangeSessionToken.mockResolvedValue({
    accessToken: 'shpat_fresh', accessTokenExpiresAt: new Date(Date.now() + 3600e3),
    refreshToken: 'shprt_fresh', refreshTokenExpiresAt: new Date(Date.now() + 90 * 86400e3),
  });
  shopify.fetchShopInfo.mockResolvedValue({ shopName: 'Reinstall Shop' });
  shopify.fetchBrandData.mockResolvedValue({});
  await Store.create({
    shopDomain: SHOP, accessToken: 'shpat_old', plan: 'pro', planTier: 'starter',
    subscriptionId: SUB, subscriptionStatus: 'ACTIVE', installedAt: new Date(Date.now() - 86400e3),
  });
});

afterEach(() => jest.restoreAllMocks());

function hook(path, topic, body) {
  return fetch(`${base}/api/webhooks/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Shop-Domain': SHOP, 'X-Shopify-Topic': topic, 'X-Shopify-Hmac-Sha256': 'x' },
    body: JSON.stringify(body),
  });
}
const cancelled = { app_subscription: { admin_graphql_api_id: SUB, name: 'Starter', status: 'CANCELLED' } };

test('uninstall then "subscription cancelled" keeps the store marked uninstalled', async () => {
  expect((await hook('app-uninstalled', 'app/uninstalled', { shop_domain: SHOP })).status).toBe(200);
  expect((await hook('app-subscription', 'app_subscriptions/update', cancelled)).status).toBe(200);

  const store = await Store.findOne({ shopDomain: SHOP }).lean();
  expect(store.subscriptionStatus).toBe('uninstalled');
  expect(store.uninstalledAt).toBeInstanceOf(Date);
  expect(store.plan).toBe('free');
  // The end of the subscription is still recorded for the finance numbers.
  expect(recordSubscriptionEvent).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'ended', shopifyStatus: 'CANCELLED' }));
});

test('the first admin request after reinstall sets the store up again with a fresh token', async () => {
  await hook('app-uninstalled', 'app/uninstalled', { shop_domain: SHOP });
  await hook('app-subscription', 'app_subscriptions/update', cancelled);

  const res = await fetch(`${base}/api/x/${SHOP}`, { headers: { Authorization: 'Bearer session-token' } });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ token: 'shpat_fresh', status: null });
  expect(shopify.exchangeSessionToken).toHaveBeenCalledTimes(1);

  const store = await Store.findOne({ shopDomain: SHOP }).lean();
  expect(store.uninstalledAt).toBeNull();
  expect(store.plan).toBe('free');
  expect(store.planTier).toBeNull();
});

test('the cancel notice arriving before the uninstall still ends up uninstalled', async () => {
  await hook('app-subscription', 'app_subscriptions/update', cancelled);
  await hook('app-uninstalled', 'app/uninstalled', { shop_domain: SHOP });

  const store = await Store.findOne({ shopDomain: SHOP }).lean();
  expect(store.subscriptionStatus).toBe('uninstalled');
  expect(store.uninstalledAt).toBeInstanceOf(Date);
});

test('an installed store still follows its subscription, and is not set up again', async () => {
  const active = { app_subscription: { admin_graphql_api_id: 'gid://shopify/AppSubscription/556', name: 'Growth', status: 'ACTIVE' } };
  expect((await hook('app-subscription', 'app_subscriptions/update', active)).status).toBe(200);

  const store = await Store.findOne({ shopDomain: SHOP }).lean();
  expect(store.subscriptionStatus).toBe('ACTIVE');
  expect(store.subscriptionId).toBe('gid://shopify/AppSubscription/556');

  const res = await fetch(`${base}/api/x/${SHOP}`, { headers: { Authorization: 'Bearer session-token' } });
  expect(await res.json()).toEqual({ token: 'shpat_old', status: 'ACTIVE' });
  expect(shopify.exchangeSessionToken).not.toHaveBeenCalled();
});

test('uninstall deletes this store’s Instagram account at once (phase 132)', async () => {
  await InstagramAccount.create([
    { shopDomain: SHOP, igUserId: '1', accessToken: 'a' },
    { shopDomain: 'other-shop.myshopify.com', igUserId: '2', accessToken: 'b' },
  ]);
  expect((await hook('app-uninstalled', 'app/uninstalled', { shop_domain: SHOP })).status).toBe(200);
  expect((await InstagramAccount.find().lean()).map((a) => a.shopDomain)).toEqual(['other-shop.myshopify.com']);
  expect(webhooks.SHOP_REDACT_MODELS).toContain(InstagramAccount);
});
