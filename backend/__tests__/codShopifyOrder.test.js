'use strict';

/**
 * Phase AR8 — COD form orders become real Shopify orders: draft order, completed as payment pending,
 * by the poller. Real in-memory MongoDB; Shopify replaced.
 */

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  verifyWebhookHmac: jest.fn(() => true),
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })), // no real Shopify call (phase AR9b)
}));
jest.mock('../middleware/requireOwner', () => {
  const actual = jest.requireActual('../middleware/requireOwner');
  return { ...actual, requireAuth: (req, _res, next) => { req.shopDomain = req.get('X-Test-Token-Shop'); next(); } };
});
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn(), sendPushToCustomers: jest.fn() }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { verifyWebhookHmac, refreshAccessTokenIfNeeded } = require('../utils/shopify');
const C = require('../services/codShopifyOrder');

const SHOP = 'ar8-shop.myshopify.com';
const OTHER = 'other-shop.myshopify.com';
const NAME = 'Asha Patel';
const PHONE = '9825031847';
const STREET = '12 Lotus Society, Satellite';
let mongod;
let server;
let base;

const DRAFT = 'gid://shopify/DraftOrder/77';
const ORDER = { id: 'gid://shopify/Order/5551234', name: '#1023', legacyResourceId: '5551234', totalPriceSet: { shopMoney: { amount: '41.58' } } };

/** Fake Shopify by operation name. Each handler gets the variables; a thrown error is passed on. */
function fakeShopify(h = {}) {
  const calls = [];
  shopifyGraphQL.mockImplementation(async (shop, token, query, vars) => {
    const op = (query.match(/(?:mutation|query) (\w+)/) || [])[1];
    calls.push({ op, shop, token, vars });
    const fn = h[op];
    if (fn) return fn(vars, calls);
    if (op === 'CcfCodDraftCreate') return { draftOrderCreate: { draftOrder: { id: DRAFT }, userErrors: [] } };
    if (op === 'CcfCodDraftComplete') return { draftOrderComplete: { draftOrder: { id: DRAFT, order: ORDER }, userErrors: [] } };
    if (op === 'CcfCodDraft') return { draftOrder: { id: DRAFT, order: null } };
    if (op === 'CcfCodFirstVariant') return { product: { variants: { nodes: [{ id: 'gid://shopify/ProductVariant/42' }] } } };
    throw new Error(`unexpected ${op}`);
  });
  return calls;
}

const codOrder = (over = {}) => CodOrder.create({
  shopDomain: SHOP, name: NAME, phone: PHONE, email: 'asha@example.com', address: STREET, city: 'Ahmedabad',
  pincode: '380015', productName: 'Choli', productPrice: 20.79, quantity: 2, productId: '9001', variantId: '42',
  discount: { source: 'tier', percent: 0, amount: 0 }, total: 41.58, status: 'pending',
  shopify: { status: 'pending', nextTryAt: new Date(0) },
  ...over,
});

const later = (ms) => new Date(Date.now() + ms);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init()]);
  const app = express();
  app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } }));
  app.use('/apps/cartncodform', require('../routes/proxy'));
  app.use('/api/webhooks', require('../routes/webhooks'));
  app.use('/api/stores', require('../routes/stores'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

let logs;
beforeEach(async () => {
  jest.clearAllMocks();
  logs = [];
  for (const k of ['log', 'warn', 'error']) {
    jest.spyOn(console, k).mockImplementation((...a) => { logs.push(a.join(' ')); });
  }
  await Promise.all([Store.deleteMany({}), CodOrder.deleteMany({})]);
  await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'INR' });
  await Store.create({ shopDomain: OTHER, accessToken: 't', currencyCode: 'INR' });
});

afterEach(() => {
  // Never the shopper's name, phone or address in the logs.
  for (const line of logs) {
    expect(line).not.toContain(NAME);
    expect(line).not.toContain(PHONE);
    expect(line).not.toContain(STREET);
  }
  jest.restoreAllMocks();
});

describe('buildDraftInput', () => {
  const base1 = () => ({
    _id: 'abc', name: NAME, phone: PHONE, email: 'asha@example.com', address: STREET, city: '', pincode: '380015',
    productName: 'Choli', productPrice: 20.79, quantity: 2, total: 41.58, discount: {}, tierDiscount: {},
  });

  test('variant line, Indian address with state code and E.164 phone, tags and a seller note', () => {
    const input = C.buildDraftInput(base1(), { variantGid: 'gid://shopify/ProductVariant/42', currency: 'INR' });
    expect(input.lineItems).toEqual([{ variantId: 'gid://shopify/ProductVariant/42', quantity: 2 }]);
    expect(input.shippingAddress).toEqual({
      firstName: 'Asha', lastName: 'Patel', address1: STREET, city: 'Ahmedabad', zip: '380015',
      provinceCode: 'GJ', countryCode: 'IN', phone: '+919825031847',
    });
    expect(input.billingAddress).toEqual(input.shippingAddress);
    expect(input.phone).toBe('+919825031847');
    expect(input.email).toBe('asha@example.com');
    expect(input.tags).toEqual(['COD', 'CartnCodForm']);
    expect(input.customAttributes).toEqual([{ key: '_ccf_cod_order', value: 'abc' }]);
    expect(input.note).toMatch(/^Cash on delivery order from the ShopiReachBoost COD form\.\nCollect ₹41\.58 in cash on delivery\.$/);
    expect(input.appliedDiscount).toBeUndefined();
  });

  test('no variant -> custom line with the form title and price; one-word name goes to last name', () => {
    const input = C.buildDraftInput({ ...base1(), name: 'Asha' }, { variantGid: null, currency: 'INR' });
    expect(input.lineItems).toEqual([{
      title: 'Choli', originalUnitPriceWithCurrency: { amount: '20.79', currencyCode: 'INR' }, quantity: 2,
      requiresShipping: true, taxable: true,
    }]);
    expect(input.shippingAddress.firstName).toBeUndefined();
    expect(input.shippingAddress.lastName).toBe('Asha');
  });

  test('the one discount is a fixed amount named after the code; advance, OTP and gift go in the note', () => {
    const input = C.buildDraftInput({
      ...base1(), discount: { source: 'code', code: 'EMAIL_A', amount: 6.24 }, total: 35.34,
      advance: { amount: 10, paymentId: 'pay_123' }, phoneVerified: false, tierDiscount: { freeGift: 'Bangle', freeShipping: true },
    }, { variantGid: null, currency: 'INR' });
    expect(input.appliedDiscount).toEqual({ value: 6.24, valueType: 'FIXED_AMOUNT', title: 'EMAIL_A' });
    expect(input.tags).toEqual(['COD', 'CartnCodForm', 'Partial COD']);
    expect(input.note).toContain('Collect ₹25.34 in cash on delivery.');
    expect(input.note).toContain('Advance paid online: ₹10.00 (Razorpay payment pay_123).');
    expect(input.note).toContain('Phone not verified: call before you ship.');
    expect(input.note).toContain('Free gift to add: Bangle.');
    expect(input.note).toContain('Free shipping.');
    expect(input.note).not.toContain(NAME);
    expect(input.note).not.toContain(PHONE);
  });

  test('a tier discount is named Quantity discount; a bad email and phone are left out', () => {
    const input = C.buildDraftInput({ ...base1(), email: 'nope', phone: '12', discount: { source: 'tier', amount: 4.16 } }, { variantGid: null, currency: 'INR' });
    expect(input.appliedDiscount.title).toBe('Quantity discount');
    expect(input.email).toBeUndefined();
    expect(input.phone).toBeUndefined();
    expect(input.shippingAddress.phone).toBeUndefined();
  });

  test('every state in the pincode list maps to a Shopify code except the merged UT', () => {
    const states = [...new Set(require('../data/pincodes.json').places.map((p) => p[1]))];
    const missing = states.filter((s) => !C.STATE_CODES[s]);
    expect(missing).toEqual(['Dadra and Nagar Haveli and Daman and Diu']);
  });
});

describe('fixForRetry and classify', () => {
  const input = () => C.buildDraftInput({ _id: 'a', name: NAME, phone: PHONE, address: STREET, pincode: '380015', productName: 'Choli', productPrice: 5, quantity: 1, total: 5 },
    { variantGid: 'gid://shopify/ProductVariant/42', currency: 'INR' });

  test('Shopify names the phone, the state or the variant -> that part is dropped or made custom', () => {
    const a = C.fixForRetry(input(), [{ field: ['input', 'phone'], message: 'Phone is invalid' }], {}, 'INR');
    expect(a.phone).toBeUndefined();
    expect(a.shippingAddress.phone).toBeUndefined();
    const b = C.fixForRetry(input(), [{ field: ['input', 'shippingAddress', 'provinceCode'], message: 'is invalid' }], {}, 'INR');
    expect(b.shippingAddress.provinceCode).toBeUndefined();
    expect(b.billingAddress.provinceCode).toBeUndefined();
    const c = C.fixForRetry(input(), [{ field: ['input', 'lineItems', '0', 'variantId'], message: 'Variant not found' }], { productName: 'Choli', productPrice: 5, quantity: 1 }, 'INR');
    expect(c.lineItems[0].variantId).toBeUndefined();
    expect(c.lineItems[0].title).toBe('Choli');
    expect(C.fixForRetry(input(), [{ field: ['input'], message: 'Something else' }], {}, 'INR')).toBeNull();
  });

  test('errors become short codes', () => {
    expect(C.classify({ response: { status: 403 } })).toBe('permission');
    expect(C.classify(new Error('GraphQL error: [{"message":"Access denied for draftOrderCreate field. Required access: `write_draft_orders`","extensions":{"code":"ACCESS_DENIED"}}]'))).toBe('permission');
    expect(C.classify({ response: { status: 502 } })).toBe('network');
    expect(C.classify({ response: { status: 429 } })).toBe('network');
    expect(C.classify(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }))).toBe('network');
    expect(C.classify(new Error('GraphQL error: [{"message":"Throttled"}]'))).toBe('shopify');
  });
});

describe('processCodShopifyOrders (poller)', () => {
  test('a pending order becomes a Shopify order: draft with the variant, then completed as payment pending', async () => {
    const calls = fakeShopify();
    const o = await codOrder();
    expect(await C.processCodShopifyOrders(later(1000))).toEqual({ created: 1, failed: 0, skipped: 0 });
    expect(calls.map((c) => c.op)).toEqual(['CcfCodDraftCreate', 'CcfCodDraftComplete']);
    expect(calls[0].shop).toBe(SHOP);
    expect(calls[0].token).toBe('offline-tok');
    expect(calls[0].vars.input.lineItems).toEqual([{ variantId: 'gid://shopify/ProductVariant/42', quantity: 2 }]);
    expect(calls[1].vars).toEqual({ id: DRAFT });
    expect(shopifyGraphQL.mock.calls[1][2]).toContain('paymentPending: true');
    const s = (await CodOrder.findById(o._id).lean()).shopify;
    expect(s).toMatchObject({
      status: 'created', draftOrderId: DRAFT, orderId: ORDER.id, orderNumber: '5551234', orderName: '#1023',
      total: 41.58, error: '', attempts: 1, nextTryAt: null,
    });
    // Nothing left to do.
    expect(await C.processCodShopifyOrders(later(2000))).toEqual({ created: 0, failed: 0, skipped: 0 });
  });

  test('phase AR9b: a store that changed its currency after install gets the order in the current one', async () => {
    const { fetchShopInfo } = require('../utils/shopify');
    require('../utils/storeCurrency')._lastRecheck.clear();
    fetchShopInfo.mockResolvedValueOnce({ currencyCode: 'USD' });
    const calls = fakeShopify();
    await codOrder();
    expect(await C.processCodShopifyOrders(later(1000))).toMatchObject({ created: 1 });
    expect(fetchShopInfo).toHaveBeenCalledWith(SHOP, 'offline-tok', { timeout: 10000 });
    expect(calls[0].vars.input.note).toContain('$41.58');
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).currencyCode).toBe('USD');
  });

  test('no variant on the order -> the product\'s first variant', async () => {
    const calls = fakeShopify();
    await codOrder({ variantId: '' });
    await C.processCodShopifyOrders(later(1000));
    expect(calls.map((c) => c.op)).toEqual(['CcfCodFirstVariant', 'CcfCodDraftCreate', 'CcfCodDraftComplete']);
    expect(calls[0].vars).toEqual({ id: 'gid://shopify/Product/9001' });
    expect(calls[1].vars.input.lineItems[0].variantId).toBe('gid://shopify/ProductVariant/42');
  });

  test('Shopify refuses the phone -> one more try without it', async () => {
    const calls = fakeShopify({
      CcfCodDraftCreate: (vars, all) => (all.filter((c) => c.op === 'CcfCodDraftCreate').length === 1
        ? { draftOrderCreate: { draftOrder: null, userErrors: [{ field: ['input', 'phone'], message: 'Phone has already been taken' }] } }
        : { draftOrderCreate: { draftOrder: { id: DRAFT }, userErrors: [] } }),
    });
    const o = await codOrder();
    await C.processCodShopifyOrders(later(1000));
    const creates = calls.filter((c) => c.op === 'CcfCodDraftCreate');
    expect(creates).toHaveLength(2);
    expect(creates[1].vars.input.phone).toBeUndefined();
    expect((await CodOrder.findById(o._id).lean()).shopify.status).toBe('created');
  });

  test('complete fails after the draft was made -> the retry completes the same draft, never a second one', async () => {
    let calls = fakeShopify({ CcfCodDraftComplete: () => { throw Object.assign(new Error('Bad gateway'), { response: { status: 502 } }); } });
    const o = await codOrder();
    const t0 = later(1000);
    expect(await C.processCodShopifyOrders(t0)).toEqual({ created: 0, failed: 1, skipped: 0 });
    let s = (await CodOrder.findById(o._id).lean()).shopify;
    expect(s).toMatchObject({ status: 'failed', error: 'network', draftOrderId: DRAFT, attempts: 1 });
    expect(s.nextTryAt.getTime()).toBe(t0.getTime() + 60e3);
    // Not due yet.
    expect(await C.processCodShopifyOrders(new Date(t0.getTime() + 30e3))).toEqual({ created: 0, failed: 0, skipped: 0 });
    calls = fakeShopify();
    expect(await C.processCodShopifyOrders(new Date(t0.getTime() + 61e3))).toEqual({ created: 1, failed: 0, skipped: 0 });
    expect(calls.map((c) => c.op)).toEqual(['CcfCodDraft', 'CcfCodDraftComplete']);
    s = (await CodOrder.findById(o._id).lean()).shopify;
    expect(s).toMatchObject({ status: 'created', orderName: '#1023', attempts: 2 });
  });

  test('a retry finds the draft already completed -> takes its order without completing again', async () => {
    const calls = fakeShopify({ CcfCodDraft: () => ({ draftOrder: { id: DRAFT, order: ORDER } }) });
    const o = await codOrder({ shopify: { status: 'failed', draftOrderId: DRAFT, attempts: 1, nextTryAt: new Date(0) } });
    await C.processCodShopifyOrders(later(1000));
    expect(calls.map((c) => c.op)).toEqual(['CcfCodDraft']);
    expect((await CodOrder.findById(o._id).lean()).shopify).toMatchObject({ status: 'created', orderNumber: '5551234' });
  });

  test('no permission yet -> failed (permission), backs off, stops after 5 tries; Try again puts it back', async () => {
    fakeShopify({
      CcfCodDraftCreate: () => { throw new Error('GraphQL error: [{"message":"Access denied for draftOrderCreate field.","extensions":{"code":"ACCESS_DENIED"}}]'); },
    });
    const o = await codOrder();
    let t = later(1000);
    for (let i = 0; i < 5; i += 1) {
      expect(await C.processCodShopifyOrders(t)).toEqual({ created: 0, failed: 1, skipped: 0 });
      const s = (await CodOrder.findById(o._id).lean()).shopify;
      expect(s.error).toBe('permission');
      expect(s.attempts).toBe(i + 1);
      if (i < 4) {
        expect(s.nextTryAt.getTime()).toBe(t.getTime() + C.BACKOFF_MS[i]);
        t = new Date(s.nextTryAt.getTime() + 1);
      } else {
        expect(s.nextTryAt).toBeNull();
      }
    }
    expect(await C.processCodShopifyOrders(later(365 * 864e5))).toEqual({ created: 0, failed: 0, skipped: 0 });
    expect(await C.retryFailed(SHOP)).toBe(1);
    expect((await CodOrder.findById(o._id).lean()).shopify).toMatchObject({ status: 'pending', attempts: 0, error: '' });
    fakeShopify();
    expect(await C.processCodShopifyOrders(later(1000))).toEqual({ created: 1, failed: 0, skipped: 0 });
  });

  test('store uninstalled -> skipped, no Shopify call; orders from before AR8 are never sent', async () => {
    fakeShopify();
    await Store.updateOne({ shopDomain: SHOP }, { subscriptionStatus: 'uninstalled' });
    const o = await codOrder();
    const old = await codOrder({ shopDomain: OTHER, shopify: { status: '' } });
    expect(await C.processCodShopifyOrders(later(1000))).toEqual({ created: 0, failed: 0, skipped: 1 });
    expect(shopifyGraphQL).not.toHaveBeenCalled();
    expect((await CodOrder.findById(o._id).lean()).shopify).toMatchObject({ status: 'skipped', error: 'uninstalled', nextTryAt: null });
    expect((await CodOrder.findById(old._id).lean()).shopify.status).toBe('');
  });

  test('no token -> failed (permission) without a Shopify call', async () => {
    fakeShopify();
    refreshAccessTokenIfNeeded.mockResolvedValueOnce(null);
    const o = await codOrder();
    await C.processCodShopifyOrders(later(1000));
    expect(shopifyGraphQL).not.toHaveBeenCalled();
    expect((await CodOrder.findById(o._id).lean()).shopify.error).toBe('permission');
  });

  test('a row left "working" by a restart is taken again after 10 minutes', async () => {
    fakeShopify();
    const o = await codOrder({ shopify: { status: 'working', attempts: 1, updatedAt: new Date(Date.now() - 5 * 60e3) } });
    expect(await C.processCodShopifyOrders(new Date())).toEqual({ created: 0, failed: 0, skipped: 0 });
    expect(await C.processCodShopifyOrders(later(6 * 60e3))).toEqual({ created: 1, failed: 0, skipped: 0 });
    expect((await CodOrder.findById(o._id).lean()).shopify.status).toBe('created');
  });
});

describe('pushNow: a new order goes to Shopify at once (phase 194)', () => {
  const made = (calls) => calls.filter((c) => c.op === 'CcfCodDraftCreate').length;

  test('sends that order only; the poller finds nothing left of it', async () => {
    const calls = fakeShopify();
    const [mine, other] = [await codOrder(), await codOrder()];
    expect(await C.pushNow(mine._id)).toBe('created');
    expect(made(calls)).toBe(1);
    expect((await CodOrder.findById(mine._id).lean()).shopify).toMatchObject({ status: 'created', orderName: '#1023', attempts: 1 });
    expect((await CodOrder.findById(other._id).lean()).shopify.status).toBe('pending');
    expect(await C.pushNow(mine._id)).toBe('later');
    expect((await C.processCodShopifyOrders()).created).toBe(1); // the other one
    expect(made(calls)).toBe(2);
  });

  test('together with the poller: still one Shopify order', async () => {
    const calls = fakeShopify();
    const o = await codOrder();
    await Promise.all([C.pushNow(o._id), C.processCodShopifyOrders(), C.pushNow(o._id)]);
    expect(made(calls)).toBe(1);
  });

  test('Shopify does not answer: the order is tried again a minute later', async () => {
    fakeShopify({ CcfCodDraftCreate: () => { throw new Error('timeout'); } });
    const o = await codOrder();
    expect(await C.pushNow(o._id)).toBe('failed');
    const { shopify } = await CodOrder.findById(o._id).lean();
    expect(shopify.status).toBe('failed');
    expect(shopify.nextTryAt.getTime()).toBeGreaterThan(Date.now() + 50e3);
    fakeShopify();
    expect((await C.processCodShopifyOrders(later(61e3))).created).toBe(1);
  });

  test('a rush: five at a time, the rest wait for the poller', async () => {
    let open;
    const gate = new Promise((r) => { open = r; });
    const calls = fakeShopify({
      CcfCodDraftCreate: async () => { await gate; return { draftOrderCreate: { draftOrder: { id: DRAFT }, userErrors: [] } }; },
    });
    const orders = [];
    for (let i = 0; i < 6; i += 1) orders.push(await codOrder());
    const going = orders.slice(0, 5).map((o) => C.pushNow(o._id));
    expect(await C.pushNow(orders[5]._id)).toBe('later');
    expect((await CodOrder.findById(orders[5]._id).lean()).shopify).toMatchObject({ status: 'pending', attempts: 0 });
    open();
    expect(await Promise.all(going)).toEqual(Array(5).fill('created'));
    expect((await C.processCodShopifyOrders()).created).toBe(1);
    expect(made(calls)).toBe(6);
  });

  test('never throws', async () => {
    expect(await C.pushNow(null)).toBe('later');
    expect(await C.pushNow('not-an-id')).toBe('later');
  });
});

describe('routes', () => {
  // The order leaves for Shopify after the shopper has the answer.
  async function settled(filter = { shopDomain: SHOP }) {
    for (let i = 0; i < 100; i += 1) {
      const o = await CodOrder.findOne(filter).lean();
      if (o && !['pending', 'working'].includes(o.shopify.status)) return o;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('the order never left for Shopify');
  }

  async function placeOrder(body) {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid' });
    const r = await fetch(`${base}/apps/cartncodform/cod-order?${q}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shopDomain: SHOP, name: NAME, phone: PHONE, pincode: '380015', address: STREET, productName: 'Choli', productPrice: 20, quantity: 1, ...body }),
    });
    return { status: r.status, body: await r.json() };
  }

  test('the COD form order is a Shopify order at once, with the product and variant ids, digits only', async () => {
    const calls = fakeShopify();
    const r = await placeOrder({ productId: '9001', variantId: '42' });
    expect(r.status).toBe(201);
    const o = await settled();
    expect(o).toMatchObject({ productId: '9001', variantId: '42' });
    expect(o.shopify).toMatchObject({ status: 'created', orderName: '#1023' });
    expect((await C.processCodShopifyOrders()).created).toBe(0);
    expect(calls.filter((c) => c.op === 'CcfCodDraftCreate')).toHaveLength(1);
    await CodOrder.deleteMany({});
    await placeOrder({ productId: 'gid://shopify/Product/9001', variantId: '42; drop' });
    expect(await settled()).toMatchObject({ productId: '', variantId: '' });
  });

  test('phase 194: the shopper has the answer before Shopify does, and the WhatsApp yes is saved first', async () => {
    const { upsertProfile } = require('../services/profileService');
    let open;
    const gate = new Promise((r) => { open = r; });
    let consentSaved = null;
    fakeShopify({
      CcfCodDraftCreate: async () => {
        consentSaved = upsertProfile.mock.calls.length > 0;
        await gate;
        return { draftOrderCreate: { draftOrder: { id: DRAFT }, userErrors: [] } };
      },
    });
    const r = await placeOrder({ productId: '9001', variantId: '42' }); // Shopify has not answered yet
    expect(r.status).toBe(201);
    expect((await CodOrder.findOne({ shopDomain: SHOP }).lean()).shopify.status).not.toBe('created');
    open();
    expect((await settled()).shopify.status).toBe('created');
    expect(consentSaved).toBe(true);
  });

  test('orders/cancelled marks only that shop\'s matching COD order cancelled; a bad HMAC is refused', async () => {
    const mine = await codOrder({ shopify: { status: 'created', orderId: ORDER.id } });
    const theirs = await codOrder({ shopDomain: OTHER, shopify: { status: 'created', orderId: ORDER.id } });
    const send = (shop) => fetch(`${base}/api/webhooks/order-cancelled`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Shop-Domain': shop, 'X-Shopify-Hmac-Sha256': 'h' },
      body: JSON.stringify({ id: 5551234, admin_graphql_api_id: ORDER.id }),
    });
    verifyWebhookHmac.mockReturnValueOnce(false);
    expect((await send(SHOP)).status).toBe(401);
    expect((await CodOrder.findById(mine._id).lean()).status).toBe('pending');
    expect((await send(SHOP)).status).toBe(200);
    expect((await CodOrder.findById(mine._id).lean()).status).toBe('cancelled');
    expect((await CodOrder.findById(theirs._id).lean()).status).toBe('pending');
  });

  test('orders/create counts a COD form order (tagged CartnCodForm, gateway manual) as COD', async () => {
    const { upsertProfile } = require('../services/profileService');
    const r = await fetch(`${base}/api/webhooks/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Shop-Domain': SHOP, 'X-Shopify-Hmac-Sha256': 'h' },
      body: JSON.stringify({ id: 5551234, name: '#1023', tags: 'COD, CartnCodForm', payment_gateway_names: ['manual'], total_price: '41.58', line_items: [] }),
    });
    expect(r.status).toBe(200);
    const inc = upsertProfile.mock.calls.map((c) => c[2] && c[2].$inc).find(Boolean);
    expect(inc).toMatchObject({ 'orders.codCount': 1 });
    expect(inc['orders.prepaidCount']).toBeUndefined();
    expect(C.isCodFormOrder({ tags: ['COD', 'CartnCodForm'] })).toBe(true);
    expect(C.isCodFormOrder({ tags: 'cartncodformx' })).toBe(false);
  });

  test('Try again route: owner only, puts this shop\'s failed orders back in line', async () => {
    const failed = await codOrder({ shopify: { status: 'failed', error: 'permission', attempts: 5, nextTryAt: null } });
    const otherFailed = await codOrder({ shopDomain: OTHER, shopify: { status: 'failed', error: 'permission', attempts: 5 } });
    const post = (asShop) => fetch(`${base}/api/stores/${SHOP}/orders/shopify-retry`, { method: 'POST', headers: { 'X-Test-Token-Shop': asShop } });
    expect((await post(OTHER)).status).toBe(403);
    const r = await post(SHOP);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ retried: 1 });
    expect((await CodOrder.findById(failed._id).lean()).shopify).toMatchObject({ status: 'pending', attempts: 0 });
    expect((await CodOrder.findById(otherFailed._id).lean()).shopify.status).toBe('failed');
  });
});
