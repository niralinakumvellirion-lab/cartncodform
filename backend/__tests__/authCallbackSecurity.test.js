// OAuth callback must never exchange a code (which POSTs our client secret to
// https://<shop>/admin/oauth/access_token) unless the shop is a real
// *.myshopify.com host, Shopify's HMAC is valid, and the state nonce was issued
// to that same shop.
jest.mock('../models/Store');
jest.mock('../models/OAuthState');
jest.mock('../utils/billing', () => ({
  getActiveSubscription: jest.fn(),
  createSubscription: jest.fn(),
  shouldUseTestCharge: jest.fn(),
}));
jest.mock('../utils/subscriptionEvents', () => ({ recordSubscriptionEvent: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  SHOPIFY_API_KEY: 'k',
  buildAuthUrl: jest.fn(),
  verifyHmac: jest.fn(() => true),
  exchangeCodeForToken: jest.fn(),
  getOnlineToken: jest.fn(),
  fetchShopInfo: jest.fn(async () => ({ email: null, ianaTimezone: null, shopName: 'S' })),
  fetchBrandData: jest.fn(async () => ({ logoUrl: null, primaryColor: null })),
  refreshAccessTokenIfNeeded: jest.fn(async (s) => s.accessToken),
}));

const http = require('http');
const express = require('express');
const Store = require('../models/Store');
const OAuthState = require('../models/OAuthState');
const { getActiveSubscription, createSubscription, shouldUseTestCharge } = require('../utils/billing');
const { verifyHmac, exchangeCodeForToken } = require('../utils/shopify');
const authRouter = require('../routes/auth');

const SHOP = 'sec-shop.myshopify.com';
let server;
let base;

beforeAll(async () => {
  const app = express();
  app.use('/api/auth', authRouter);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => new Promise((r) => server.close(r)));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.BACKEND_URL = 'https://api.example.test';
  verifyHmac.mockReturnValue(true);
  OAuthState.findOneAndDelete.mockResolvedValue({ nonce: 'n', shop: SHOP });
  Store.exists.mockResolvedValue(null);
  Store.findOneAndUpdate.mockResolvedValue({ shopDomain: SHOP, plan: 'free' });
  getActiveSubscription.mockResolvedValue(null);
  shouldUseTestCharge.mockResolvedValue(true);
  createSubscription.mockResolvedValue({ confirmationUrl: 'https://shopify.test/approve/1' });
  exchangeCodeForToken.mockResolvedValue({ access_token: 'acc' });
});

afterEach(() => jest.restoreAllMocks());

function callback(query) {
  return fetch(`${base}/api/auth/callback?${query}`, { redirect: 'manual' });
}

describe('GET /api/auth/callback — rejects forged requests', () => {
  test('a valid request still installs (code exchanged for the normalised shop)', async () => {
    const r = await callback(`shop=Sec-Shop.myshopify.com/&code=c&state=n&hmac=h`);
    expect(r.status).toBe(302);
    expect(exchangeCodeForToken).toHaveBeenCalledWith(SHOP, 'c');
  });

  test.each([
    ['a non-Shopify host', 'attacker.example.com'],
    ['a host that only ends like Shopify', 'evil.com%2F.myshopify.com'],
    ['a host with a port', 'sec-shop.myshopify.com:8443'],
    ['a host with a path', 'attacker.example.com%2Fx.myshopify.com'],
  ])('shop is %s → 400, secret never sent', async (_label, shop) => {
    const r = await callback(`shop=${shop}&code=c&state=n&hmac=h`);
    expect(r.status).toBe(400);
    expect(exchangeCodeForToken).not.toHaveBeenCalled();
    expect(OAuthState.findOneAndDelete).not.toHaveBeenCalled();
  });

  test('bad HMAC → 401, state not consumed, secret never sent', async () => {
    verifyHmac.mockReturnValue(false);
    const r = await callback(`shop=${SHOP}&code=c&state=n&hmac=bad`);
    expect(r.status).toBe(401);
    expect(OAuthState.findOneAndDelete).not.toHaveBeenCalled();
    expect(exchangeCodeForToken).not.toHaveBeenCalled();
  });

  test('state issued to a different shop → 400, secret never sent', async () => {
    OAuthState.findOneAndDelete.mockResolvedValue({ nonce: 'n', shop: 'other-shop.myshopify.com' });
    const r = await callback(`shop=${SHOP}&code=c&state=n&hmac=h`);
    expect(r.status).toBe(400);
    expect(exchangeCodeForToken).not.toHaveBeenCalled();
  });

  test('unknown or expired state → 400', async () => {
    OAuthState.findOneAndDelete.mockResolvedValue(null);
    const r = await callback(`shop=${SHOP}&code=c&state=n&hmac=h`);
    expect(r.status).toBe(400);
    expect(exchangeCodeForToken).not.toHaveBeenCalled();
  });

  test('state as a Mongo operator (state[$ne]=x) → 400, never reaches the database', async () => {
    const r = await callback(`shop=${SHOP}&code=c&state[$ne]=x&hmac=h`);
    expect(r.status).toBe(400);
    expect(OAuthState.findOneAndDelete).not.toHaveBeenCalled();
    expect(exchangeCodeForToken).not.toHaveBeenCalled();
  });

  test('shop sent twice (array) → 400', async () => {
    const r = await callback(`shop=${SHOP}&shop=attacker.example.com&code=c&state=n&hmac=h`);
    expect(r.status).toBe(400);
    expect(exchangeCodeForToken).not.toHaveBeenCalled();
  });
});
