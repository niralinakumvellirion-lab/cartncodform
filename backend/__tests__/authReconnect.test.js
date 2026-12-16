'use strict';

// Phase AR3: POST /api/auth/:shopDomain/reconnect mints a fresh offline token from the live session
// token inside the app (replaces the jump to /api/auth/install). Real Mongo and real requireStoreOwner;
// requireAuth is replaced so the test can pick the token's shop.

jest.mock('../middleware/requireOwner', () => {
  const actual = jest.requireActual('../middleware/requireOwner');
  return { ...actual, requireAuth: (req, _res, next) => { req.shopDomain = req.get('X-Test-Token-Shop'); next(); } };
});
jest.mock('../utils/shopify', () => ({
  buildAuthUrl: jest.fn(), verifyHmac: jest.fn(), exchangeCodeForToken: jest.fn(), getOnlineToken: jest.fn(),
  fetchShopInfo: jest.fn(), fetchBrandData: jest.fn(), refreshAccessTokenIfNeeded: jest.fn(), exchangeSessionToken: jest.fn(),
}));
jest.mock('../utils/appCredentials', () => ({
  ...jest.requireActual('../utils/appCredentials'),
  betaAppForShop: jest.fn(() => null),
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const shopify = require('../utils/shopify');
const authRoutes = require('../routes/auth');

const SHOP = 'reconnect-shop.myshopify.com';
let mongod;
let server;
let base;
let logged;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Store.init();
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api/auth`;
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  await Store.deleteMany({});
  jest.clearAllMocks();
  logged = [];
  for (const m of ['log', 'warn', 'error']) {
    jest.spyOn(console, m).mockImplementation((...a) => { logged.push(a.map(String).join(' ')); });
  }
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_old', needsReauth: true, installedAt: new Date() });
  shopify.exchangeSessionToken.mockResolvedValue({
    accessToken: 'shpat_new', accessTokenExpiresAt: new Date(Date.now() + 3600e3),
    refreshToken: 'shprt_new', refreshTokenExpiresAt: new Date(Date.now() + 90 * 86400e3),
  });
});

afterEach(() => jest.restoreAllMocks());

const reconnect = (pathShop, tokenShop = pathShop) => fetch(`${base}/${pathShop}/reconnect`, {
  method: 'POST',
  headers: { Authorization: 'Bearer live-session-token', 'X-Test-Token-Shop': tokenShop, 'Content-Type': 'application/json' },
  body: '{}',
});

test('saves a fresh token from the session token and clears needsReauth', async () => {
  const r = await reconnect(SHOP);
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ success: true });
  expect(shopify.exchangeSessionToken).toHaveBeenCalledWith(SHOP, 'live-session-token');
  const store = await Store.findOne({ shopDomain: SHOP }).lean();
  expect(store.accessToken).toBe('shpat_new');
  expect(store.refreshToken).toBe('shprt_new');
  expect(store.needsReauth).toBe(false);
});

test("another store's session cannot reconnect this store", async () => {
  await Store.create({ shopDomain: 'someone-else.myshopify.com', accessToken: 'shpat_other', installedAt: new Date() });
  const r = await reconnect(SHOP, 'someone-else.myshopify.com');
  expect(r.status).toBe(403);
  expect(shopify.exchangeSessionToken).not.toHaveBeenCalled();
  expect((await Store.findOne({ shopDomain: SHOP }).lean()).accessToken).toBe('shpat_old');
});

test('a failed exchange answers 502, keeps the store as it was, and logs no token', async () => {
  shopify.exchangeSessionToken.mockRejectedValue(Object.assign(new Error('Request failed'), { response: { status: 400, data: { error: 'invalid_subject_token' } } }));
  const r = await reconnect(SHOP);
  expect(r.status).toBe(502);
  const store = await Store.findOne({ shopDomain: SHOP }).lean();
  expect(store.accessToken).toBe('shpat_old');
  expect(store.needsReauth).toBe(true);
  expect(logged.some((l) => l.includes('live-session-token') || l.includes('shpat_'))).toBe(false);
});
