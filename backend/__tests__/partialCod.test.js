'use strict';

/**
 * Phase 111 — Partial COD: utils/partialCod.js, the admin routes, POST /partial-cod/start, the advance on
 * POST /cod-order and the COD form. Real in-memory MongoDB; Shopify, auth and Razorpay's API are replaced.
 */

process.env.APP_CREDENTIALS_KEY = 'a'.repeat(64);

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../middleware/requireOwner', () => {
  const Store = require('../models/Store');
  const owner = async (req, res, next) => {
    req.store = await Store.findOne({ shopDomain: req.params.shopDomain });
    if (!req.store) return res.status(404).json({ error: 'Store not found' });
    return next();
  };
  return {
    requireAuth: (req, _res, next) => next(),
    requireStoreOwner: owner,
    requireStoreOwnerAnyPlan: owner,
    requireNotSuspended: (_req, _res, next) => next(),
  };
});
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({
  ...jest.requireActual('../utils/email'),
  sendNewCodOrderEmail: jest.fn(),
}));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));

const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const PartialCod = require('../models/PartialCod');
const AdvancePayment = require('../models/AdvancePayment');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { encryptSecret, decryptSecret } = require('../utils/appCredentials');
const pc = require('../utils/partialCod');

const SHOP = 'pc-shop.myshopify.com';
const PID = '111';
const VID = '222';
const KEY_ID = 'rzp_test_AbCdEf123456';
const SECRET = ['fake', 'razorpay', 'secret'].join(''); // made up for the tests

let mongod;
let server;
let base;
const realFetch = global.fetch;
let razorpayCalls = [];
let razorpayReply = null;

const ON = { enabled: true, advanceType: 'fixed', value: 99, maxAdvance: 0, mustAbove: 0, keyId: KEY_ID };
const starter = (over = {}) => Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: 'starter', currencyCode: 'INR', ...over });
const settings = (over = {}) => PartialCod.create({ shopDomain: SHOP, ...ON, keySecretEnc: encryptSecret(SECRET), ...over });
const sign = (orderId, payId, secret = SECRET) => crypto.createHmac('sha256', secret).update(`${orderId}|${payId}`).digest('hex');

async function req(method, path, body, { signature = 'valid' } = {}) {
  const q = path.startsWith('/apps/') ? `?${new URLSearchParams({ shop: SHOP, signature })}` : '';
  const r = await realFetch(`${base}${path}${q}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch (_) { json = { text }; }
  return { status: r.status, body: json };
}
const order = (over = {}) => req('POST', '/apps/cartncodform/cod-order', {
  shopDomain: SHOP, name: 'Asha', phone: '9825031847', pincode: '380015', address: 'Street 1',
  productName: 'Choli', productPrice: 1000, quantity: 1, productId: PID, ...over,
});
const start = (over = {}) => req('POST', '/apps/cartncodform/partial-cod/start', { productId: PID, variantId: VID, quantity: 1, ...over });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init(), PartialCod.init(), AdvancePayment.init()]);
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  app.use('/api/partial-cod', require('../routes/partialCod'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  global.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  pc._resetRateLimits();
  razorpayCalls = [];
  razorpayReply = null;
  // Only Razorpay is faked; the test's own requests go through.
  global.fetch = jest.fn(async (url, opts) => {
    if (String(url).startsWith('https://api.razorpay.com/')) {
      razorpayCalls.push({ url: String(url), opts });
      const r = razorpayReply ? razorpayReply(String(url), opts) : { status: 200, json: { id: 'order_Test123456' } };
      return { status: r.status, json: async () => r.json };
    }
    return realFetch(url, opts);
  });
  shopifyGraphQL.mockImplementation(async (_s, _t, query, vars) => {
    if (query.includes('productVariant(')) {
      return { productVariant: { id: vars.id, price: '1000.00', availableForSale: true, product: { id: `gid://shopify/Product/${PID}`, handle: 'choli' } } };
    }
    throw new Error('unexpected query');
  });
  await Promise.all([Store, CodOrder, PartialCod, AdvancePayment].map((m) => m.deleteMany({})));
});
afterEach(() => jest.restoreAllMocks());

describe('settings checks', () => {
  it('a full valid form is accepted; a new secret is handed back separately', () => {
    const r = pc.sanitizeSettings({ ...ON, keySecret: SECRET });
    expect(r).toEqual({ ok: true, settings: ON, keySecret: SECRET });
  });

  it('blank secret keeps the saved one', () => {
    expect(pc.sanitizeSettings({ ...ON, keySecret: '' }, { hasSavedSecret: true })).toMatchObject({ ok: true, keySecret: null });
  });

  it.each([
    ['enabled not a boolean', { enabled: 'yes' }],
    ['unknown type', { advanceType: 'bogus' }],
    ['percent over 90', { advanceType: 'percent', value: 91 }],
    ['fixed not whole', { value: 99.5 }],
    ['fixed below 1', { value: 0 }],
    ['negative top limit', { maxAdvance: -1 }],
    ['must-above not a number', { mustAbove: 'abc' }],
    ['bad key id', { keyId: 'key_123' }],
    ['on without key id', { keyId: '' }],
    ['on without any secret', {}],
    ['bad secret', { keySecret: 'short' }],
  ])('refused: %s', (_n, over) => {
    expect(pc.sanitizeSettings({ ...ON, ...over }).ok).toBe(false);
  });

  it('public settings never carry the secret', () => {
    const p = pc.publicSettings({ ...ON, keySecretEnc: 'x.y.z' });
    expect(p).toMatchObject({ hasSecret: true, mode: 'test', keyId: KEY_ID });
    expect(JSON.stringify(p)).not.toContain('x.y.z');
  });
});

describe('advance maths', () => {
  it.each([
    [{ advanceType: 'fixed', value: 99 }, 1000, 99],
    [{ advanceType: 'fixed', value: 99 }, 80, 0], // would cover the whole order
    [{ advanceType: 'fixed', value: 99 }, 99, 0],
    [{ advanceType: 'percent', value: 10 }, 1555, 155], // rounded down to whole rupees
    [{ advanceType: 'percent', value: 10, maxAdvance: 500 }, 10000, 500],
    [{ advanceType: 'percent', value: 10 }, 5, 0], // under ₹1
  ])('%j on %d -> %d', (s, total, want) => {
    expect(pc.computeAdvance(s, total)).toBe(want);
  });

  it('a must only at or above the amount', () => {
    const s = { advanceType: 'fixed', value: 99, mustAbove: 2000 };
    expect(pc.advanceRequired(s, 1999)).toBe(false);
    expect(pc.advanceRequired(s, 2000)).toBe(true);
    expect(pc.advanceRequired({ ...s, mustAbove: 0 }, 5000)).toBe(false);
  });

  it('signature check', () => {
    expect(pc.verifySignature('order_A', 'pay_B', sign('order_A', 'pay_B'), SECRET)).toBe(true);
    expect(pc.verifySignature('order_A', 'pay_C', sign('order_A', 'pay_B'), SECRET)).toBe(false);
    expect(pc.verifySignature('order_A', 'pay_B', 'short', SECRET)).toBe(false);
  });
});

describe('admin routes', () => {
  it('GET never sends the secret', async () => {
    await starter();
    await settings();
    const r = await req('GET', `/api/partial-cod/${SHOP}`);
    expect(r.status).toBe(200);
    expect(r.body.settings).toMatchObject({ enabled: true, hasSecret: true, keyId: KEY_ID });
    expect(JSON.stringify(r.body)).not.toContain(SECRET);
    expect(r.body.settings.keySecretEnc).toBeUndefined();
  });

  it('PUT checks new keys with Razorpay and stores the secret encrypted', async () => {
    await starter();
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, { ...ON, keySecret: SECRET });
    expect(r.status).toBe(200);
    expect(razorpayCalls[0].url).toBe('https://api.razorpay.com/v1/orders?count=1');
    const doc = await PartialCod.findOne({ shopDomain: SHOP }).lean();
    expect(doc.keySecretEnc).not.toContain(SECRET);
    expect(decryptSecret(doc.keySecretEnc)).toBe(SECRET);
  });

  it('keys Razorpay refuses are not saved', async () => {
    await starter();
    razorpayReply = () => ({ status: 401, json: {} });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, { ...ON, keySecret: SECRET });
    expect(r.status).toBe(400);
    expect(await PartialCod.countDocuments()).toBe(0);
  });

  it('blank secret keeps the saved one and does not ask Razorpay again', async () => {
    await starter();
    await settings({ value: 49 });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, { ...ON, value: 149, keySecret: '' });
    expect(r.status).toBe(200);
    expect(razorpayCalls).toHaveLength(0);
    const doc = await PartialCod.findOne({ shopDomain: SHOP }).lean();
    expect(doc.value).toBe(149);
    expect(decryptSecret(doc.keySecretEnc)).toBe(SECRET);
  });

  it('Free plan cannot turn it on', async () => {
    await starter({ planTier: 'free', plan: 'free' });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, { ...ON, keySecret: SECRET });
    expect(r.status).toBe(402);
  });

  it('non-rupee stores cannot turn it on', async () => {
    await starter({ currencyCode: 'USD' });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, { ...ON, keySecret: SECRET });
    expect(r.status).toBe(400);
  });
});

describe('POST /partial-cod/start', () => {
  it('makes the Razorpay order from the Shopify price, not the browser', async () => {
    await starter();
    await settings();
    const r = await start({ productPrice: 1 }); // ignored
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, keyId: KEY_ID, rzpOrderId: 'order_Test123456', amount: 99, total: 1000, due: 901 });
    const sent = JSON.parse(razorpayCalls[0].opts.body);
    expect(sent).toMatchObject({ amount: 9900, currency: 'INR' });
    expect(razorpayCalls[0].opts.headers.Authorization).toBe(`Basic ${Buffer.from(`${KEY_ID}:${SECRET}`).toString('base64')}`);
    const row = await AdvancePayment.findOne({ rzpOrderId: 'order_Test123456' }).lean();
    expect(row).toMatchObject({ shopDomain: SHOP, amount: 99, orderTotal: 1000, usedAt: null });
  });

  it('percent of a bigger order', async () => {
    await starter();
    await settings({ advanceType: 'percent', value: 10 });
    const r = await start({ quantity: 3 });
    expect(r.body).toMatchObject({ amount: 300, total: 3000, due: 2700 });
  });

  it('off, Free plan or a bad signature -> no Razorpay order', async () => {
    await starter();
    await settings({ enabled: false });
    expect((await start()).status).toBe(403);
    await PartialCod.updateOne({ shopDomain: SHOP }, { enabled: true });
    await Store.updateOne({ shopDomain: SHOP }, { planTier: 'free', plan: 'free' });
    expect((await start()).status).toBe(403);
    await Store.updateOne({ shopDomain: SHOP }, { planTier: 'starter', plan: 'pro' });
    expect((await start()).status).toBe(200);
    expect((await req('POST', '/apps/cartncodform/partial-cod/start', { productId: PID, quantity: 1 }, { signature: 'bad' })).status).toBe(403);
  });

  it('Razorpay refusing the order -> a plain error', async () => {
    await starter();
    await settings();
    razorpayReply = () => ({ status: 400, json: { error: { description: 'x' } } });
    const r = await start();
    expect(r.status).toBe(502);
    expect(await AdvancePayment.countDocuments()).toBe(0);
  });
});

describe('POST /cod-order with an advance', () => {
  async function paid() {
    await starter();
    await settings();
    const s = await start();
    return { razorpayOrderId: s.body.rzpOrderId, razorpayPaymentId: 'pay_Paid123456', razorpaySignature: sign(s.body.rzpOrderId, 'pay_Paid123456') };
  }

  it('a signed payment is saved on the order; cash to collect = total − advance', async () => {
    const ids = await paid();
    const r = await order(ids);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ total: 1000, advance: 99, due: 901 });
    const o = await CodOrder.findOne({ shopDomain: SHOP }).lean();
    expect(o.advance).toEqual({ amount: 99, rzpOrderId: ids.razorpayOrderId, paymentId: 'pay_Paid123456' });
    const row = await AdvancePayment.findOne({ rzpOrderId: ids.razorpayOrderId }).lean();
    expect(row.usedAt).not.toBeNull();
  });

  it('one payment backs one order only', async () => {
    const ids = await paid();
    expect((await order(ids)).status).toBe(201);
    const again = await order(ids);
    expect(again.status).toBe(400);
    expect(again.body.code).toBe('ADVANCE_INVALID');
    expect(await CodOrder.countDocuments()).toBe(1);
  });

  it('a wrong signature is refused and the payment stays unused', async () => {
    const ids = await paid();
    const r = await order({ ...ids, razorpaySignature: sign(ids.razorpayOrderId, 'pay_Other12345') });
    expect(r.status).toBe(400);
    expect(await CodOrder.countDocuments()).toBe(0);
    expect((await AdvancePayment.findOne({}).lean()).usedAt).toBeNull();
  });

  it('a Razorpay order this app never made is refused', async () => {
    await starter();
    await settings();
    const r = await order({ razorpayOrderId: 'order_Unknown12345', razorpayPaymentId: 'pay_X12345678', razorpaySignature: sign('order_Unknown12345', 'pay_X12345678') });
    expect(r.status).toBe(400);
  });

  it('no advance: fine when optional, refused when a must', async () => {
    await starter();
    await settings({ mustAbove: 2000 });
    expect((await order({})).status).toBe(201); // ₹1,000 < ₹2,000
    const big = await order({ quantity: 2 });
    expect(big.status).toBe(400);
    expect(big.body.code).toBe('ADVANCE_REQUIRED');
  });

  it('Partial COD off: orders work as before', async () => {
    await starter();
    const r = await order({});
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ advance: 0, due: 1000 });
  });
});

describe('COD form page', () => {
  async function html() {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000', productId: PID });
    const r = await realFetch(`${base}/apps/cartncodform/cod-form?${q}`);
    return r.text();
  }

  it('carries the advance rules, never the keys', async () => {
    await starter();
    await settings({ mustAbove: 2000 });
    const h = await html();
    expect(h).toContain('"partial":{"advanceType":"fixed","value":99,"maxAdvance":0,"mustAbove":2000}');
    expect(h).toContain('id="ccf-pc"');
    expect(h).not.toContain(KEY_ID);
    expect(h).not.toContain(SECRET);
  });

  it('off -> partial is null', async () => {
    await starter();
    const h = await html();
    expect(h).toContain('"partial":null');
  });

  it('the inline script still parses', async () => {
    await starter();
    await settings();
    const h = await html();
    const m = /<script>([\s\S]*?)<\/script>/.exec(h);
    expect(() => new Function(m[1])).not.toThrow(); // eslint-disable-line no-new-func
  });
});

describe('Phase 111b — store switched to rupees after install', () => {
  it('the settings page asks Shopify again and unlocks', async () => {
    const { fetchShopInfo } = require('../utils/shopify');
    await starter({ currencyCode: 'USD' });
    require('../utils/storeCurrency')._lastRecheck.clear();
    fetchShopInfo.mockResolvedValue({ currencyCode: 'INR' });
    const r = await req('GET', `/api/partial-cod/${SHOP}`);
    expect(r.body.inr).toBe(true);
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).currencyCode).toBe('INR');
  });
});

describe('Phase 112 — "Live on your store"', () => {
  const { markCodFormSeen, EVERY_MS } = require('../utils/codFormSeen');

  it('opening the COD form on the store saves the time; the settings page returns it', async () => {
    await starter();
    expect((await req('GET', `/api/partial-cod/${SHOP}`)).body.codFormSeenAt).toBeNull();
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000', productId: PID });
    await realFetch(`${base}/apps/cartncodform/cod-form?${q}`).then((r) => r.text());
    await new Promise((r) => setTimeout(r, 50)); // saved without waiting
    const seen = (await req('GET', `/api/partial-cod/${SHOP}`)).body.codFormSeenAt;
    expect(seen).toBeTruthy();
  });

  it('a bad signature does not count', async () => {
    await starter();
    const q = new URLSearchParams({ shop: SHOP, signature: 'bad', productName: 'Choli', price: '1000' });
    await realFetch(`${base}/apps/cartncodform/cod-form?${q}`).then((r) => r.text());
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).codFormSeenAt).toBeNull();
  });

  it('saved at most once an hour', async () => {
    await starter();
    const t0 = new Date('2026-12-16T10:00:00Z');
    expect(await markCodFormSeen(SHOP, t0)).toBe(true);
    expect(await markCodFormSeen(SHOP, new Date(t0.getTime() + 10 * 60 * 1000))).toBe(false);
    expect(await markCodFormSeen(SHOP, new Date(t0.getTime() + EVERY_MS + 1000))).toBe(true);
    expect(await markCodFormSeen('not a shop')).toBe(false);
  });
});

describe('Phase 112c — /cod-seen ping from the COD button block', () => {
  it('signed: saves the time; unsigned: 403 and nothing saved', async () => {
    await starter();
    const bad = await realFetch(`${base}/apps/cartncodform/cod-seen?${new URLSearchParams({ shop: SHOP, signature: 'bad' })}`);
    expect(bad.status).toBe(403);
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).codFormSeenAt).toBeNull();
    const ok = await realFetch(`${base}/apps/cartncodform/cod-seen?${new URLSearchParams({ shop: SHOP, signature: 'valid' })}`);
    expect(ok.status).toBe(204);
    await new Promise((r) => setTimeout(r, 50));
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).codFormSeenAt).toBeTruthy();
  });
});
