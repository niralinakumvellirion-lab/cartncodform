'use strict';

/**
 * Phase 117 — Fake order check: utils/fakeOrderCheck.js, the admin route, the orders list risk label and
 * the COD form order (warn / pay online / block). Real in-memory MongoDB.
 */

process.env.APP_CREDENTIALS_KEY = 'a'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'fake-test-secret';

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })), // no real Shopify call (phase AR9b)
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
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const FakeOrderSettings = require('../models/FakeOrderSettings');
const fake = require('../utils/fakeOrderCheck');

const SHOP = 'fake-shop.myshopify.com';
const OTHER = 'other-shop.myshopify.com';
const PHONE = '9825031847';
const ADDRESS = 'Flat 4, Shanti Nagar, Paldi';

let mongod;
let server;
let base;

async function req(method, path, body) {
  const q = path.startsWith('/apps/') ? `?${new URLSearchParams({ shop: SHOP, signature: 'valid' })}` : '';
  const r = await fetch(`${base}${path}${q}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch (_) { json = { text }; }
  return { status: r.status, body: json };
}
const order = (over = {}) => req('POST', '/apps/cartncodform/cod-order', {
  shopDomain: SHOP, name: 'Asha', phone: PHONE, pincode: '380007', address: ADDRESS, city: 'Ahmedabad',
  productName: 'Choli', productPrice: 1000, quantity: 1, ...over,
});
const saved = (over = {}) => CodOrder.create({
  shopDomain: SHOP, name: 'Asha', phone: PHONE, address: ADDRESS, pincode: '380007', productName: 'Choli', ...over,
});

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init(), FakeOrderSettings.init()]);
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  app.use('/api/fake-order-check', require('../routes/fakeOrderCheck'));
  app.use('/api/stores', require('../routes/stores'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await Promise.all([Store, CodOrder, FakeOrderSettings].map((m) => m.deleteMany({})));
  await Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: 'starter', currencyCode: 'INR' });
});
afterEach(() => jest.restoreAllMocks());

describe('keys', () => {
  it('phone: last 10 digits, so +91 / 0 / spaces all match', () => {
    expect(fake.phoneKey('+91 98250 31847')).toBe(PHONE);
    expect(fake.phoneKey('09825031847')).toBe(PHONE);
    expect(fake.phoneKey('12345')).toBe('');
  });
  it('address: letters and digits only, with the pincode; short or redacted gives none', () => {
    expect(fake.addressKey('Flat 4, Shanti Nagar,', '380 007')).toBe('flat4shantinagar|380007');
    expect(fake.addressKey('FLAT 4 shanti-nagar', '380007')).toBe('flat4shantinagar|380007');
    expect(fake.addressKey('Hi', '380007')).toBe('');
    expect(fake.addressKey('[redacted]', '')).toBe('');
  });
});

describe('admin', () => {
  it('defaults to on + only warn; saves the action; refuses an unknown one', async () => {
    let r = await req('GET', `/api/fake-order-check/${SHOP}`);
    expect(r.body).toEqual({ settings: { enabled: true, action: 'warn' }, flagged: [] });
    r = await req('PUT', `/api/fake-order-check/${SHOP}`, { enabled: true, action: 'block' });
    expect(r.body.settings).toEqual({ enabled: true, action: 'block' });
    r = await req('PUT', `/api/fake-order-check/${SHOP}`, { action: 'nuke' });
    expect(r.status).toBe(400);
  });

  it('marks an order, lists the phone masked, undoes and unblocks', async () => {
    const o = await saved();
    let r = await req('POST', `/api/fake-order-check/${SHOP}/orders/${o._id}/flag`, { flag: 'refused' });
    expect(r.body.order.flag).toBe('refused');
    r = await req('GET', `/api/fake-order-check/${SHOP}`);
    expect(r.body.flagged).toHaveLength(1);
    expect(r.body.flagged[0]).toMatchObject({ key: String(o._id), name: 'Asha', phone: '•••••1847', refused: 1, fake: 0 });
    expect(JSON.stringify(r.body)).not.toContain(PHONE);

    await req('POST', `/api/fake-order-check/${SHOP}/orders/${o._id}/flag`, { flag: '' });
    expect((await CodOrder.findById(o._id).lean()).flag).toBe('');

    await req('POST', `/api/fake-order-check/${SHOP}/orders/${o._id}/flag`, { flag: 'fake' });
    const again = await saved({ address: 'Other place, lane 3' });
    await fake.setFlag(SHOP, again._id, 'refused');
    r = await req('POST', `/api/fake-order-check/${SHOP}/unblock`, { key: String(o._id) });
    expect(r.body.flagged).toEqual([]);
    expect((await CodOrder.findById(o._id).lean()).riskPhone).toBe('');
  });

  it('never marks another shop\'s order; refuses an unknown mark', async () => {
    const o = await saved({ shopDomain: OTHER });
    let r = await req('POST', `/api/fake-order-check/${SHOP}/orders/${o._id}/flag`, { flag: 'fake' });
    expect(r.status).toBe(404);
    r = await req('POST', `/api/fake-order-check/${SHOP}/orders/${o._id}/flag`, { flag: 'bad' });
    expect(r.status).toBe(400);
    r = await req('POST', `/api/fake-order-check/${SHOP}/orders/not-an-id/flag`, { flag: 'fake' });
    expect(r.status).toBe(404);
  });

  it('orders list: a new order from a refused phone or address gets the risk label, the refused one does not count itself', async () => {
    const old = await saved();
    await fake.setFlag(SHOP, old._id, 'refused');
    await saved({ name: 'Same phone', address: 'Somewhere else entirely 12' });
    await saved({ name: 'Same address', phone: '9000000001' });
    await saved({ name: 'Fine', phone: '9000000002', address: 'Another road, house 9', pincode: '110001' });
    const r = await req('GET', `/api/stores/${SHOP}/orders`);
    const by = Object.fromEntries(r.body.map((o) => [o.name === 'Asha' ? 'old' : o.name, o.risk]));
    expect(by['Same phone']).toEqual({ count: 1, by: 'phone' });
    expect(by['Same address']).toEqual({ count: 1, by: 'address' });
    expect(by.Fine).toBeUndefined();
    expect(by.old).toBeUndefined();

    await FakeOrderSettings.create({ shopDomain: SHOP, enabled: false });
    const off = await req('GET', `/api/stores/${SHOP}/orders`);
    expect(off.body.every((o) => !o.risk)).toBe(true);
  });
});

describe('COD form order', () => {
  async function flagOld() {
    const old = await saved();
    await fake.setFlag(SHOP, old._id, 'fake');
  }

  it('only warn: the order is placed', async () => {
    await flagOld();
    const r = await order();
    expect(r.status).toBe(201);
  });

  it('pay online: refused with PAY_ONLINE, nothing saved', async () => {
    await flagOld();
    await FakeOrderSettings.create({ shopDomain: SHOP, enabled: true, action: 'online' });
    const r = await order({ phone: '+91 98250 31847' });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ success: false, code: 'PAY_ONLINE', error: fake.BLOCK_TEXT });
    expect(await CodOrder.countDocuments({ shopDomain: SHOP })).toBe(1);
  });

  it('block: the same address with a new phone is stopped too; another shopper is not', async () => {
    await flagOld();
    await FakeOrderSettings.create({ shopDomain: SHOP, enabled: true, action: 'block' });
    let r = await order({ phone: '9000000003' });
    expect(r.body.code).toBe('COD_BLOCKED');
    r = await order({ phone: '9000000004', address: 'Another road, house 9', pincode: '110001' });
    expect(r.status).toBe(201);
  });

  it('check off: nobody is stopped', async () => {
    await flagOld();
    await FakeOrderSettings.create({ shopDomain: SHOP, enabled: false, action: 'block' });
    expect((await order()).status).toBe(201);
  });

  it('the form shows a Pay online button for these codes', async () => {
    const r = await fetch(`${base}/apps/cartncodform/cod-form?${new URLSearchParams({ shop: SHOP, signature: 'valid', productId: '1', variantId: '42' })}`);
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain("result.body.code === 'PAY_ONLINE'");
    expect(html).toContain("payLink.textContent = 'Pay online'");
    // the inline script still parses
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    for (const code of scripts) expect(() => new Function(code)).not.toThrow();
  });
});
