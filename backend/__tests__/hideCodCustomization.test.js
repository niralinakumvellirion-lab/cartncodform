'use strict';

/**
 * Phase AR9d — services/hideCodCustomization.ensureHideCod turns on the app's payment customization that hides
 * Cash on Delivery on the Partial COD advance checkout.
 */
jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  refreshAccessTokenIfNeeded: jest.fn(async () => 'tok'),
}));

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { ensureHideCod, FUNCTION_HANDLE, FUNCTION_TITLE, TITLE, _lastTry } = require('../services/hideCodCustomization');

const SHOP = 'hide-cod.myshopify.com';
const CUST_ID = 'gid://shopify/PaymentCustomization/55';
const T0 = new Date('2026-12-19T06:00:00Z');
const later = (ms) => new Date(T0.getTime() + ms);

let mongod;
let existing;
let createReply;
let calls;

const ops = () => calls.map((c) => c.op);
const makeStore = (over = {}) => Store.create({ shopDomain: SHOP, accessToken: 'tok', ...over });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Store.init();
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  _lastTry.clear();
  calls = [];
  existing = [];
  createReply = () => ({ paymentCustomization: { id: CUST_ID }, userErrors: [] });
  shopifyGraphQL.mockImplementation(async (shop, token, query, vars, opts) => {
    const op = (/(?:query|mutation)\s+(\w+)/.exec(query) || [])[1] || '';
    calls.push({ op, vars, shop, token, opts });
    if (op === 'CcfPaymentCustomizations') return { paymentCustomizations: { nodes: existing } };
    if (op === 'CcfHideCodCreate') return { paymentCustomizationCreate: createReply() };
    throw new Error(`unexpected query ${op}`);
  });
  await Store.deleteMany({});
});
afterEach(() => jest.restoreAllMocks());

describe('ensureHideCod', () => {
  it('none yet -> creates it, enabled, by function handle, and saves it on the store', async () => {
    const store = await makeStore();
    await expect(ensureHideCod(store, { now: T0 })).resolves.toBe(CUST_ID);
    expect(ops()).toEqual(['CcfPaymentCustomizations', 'CcfHideCodCreate']);
    expect(calls[1].vars).toEqual({ input: { functionHandle: FUNCTION_HANDLE, title: TITLE, enabled: true } });
    expect(calls[0]).toMatchObject({ shop: SHOP, token: 'tok', opts: { timeout: 8000 } });
    const saved = await Store.findOne({ shopDomain: SHOP }).lean();
    expect(saved.hideCodCustomizationId).toBe(CUST_ID);
    expect(saved.hideCodCheckedAt).toEqual(T0);
  });

  it('already there (even turned off by the seller) -> not created again, not turned back on', async () => {
    existing = [
      { id: 'gid://shopify/PaymentCustomization/1', enabled: true, shopifyFunction: { title: 'Something else' } },
      { id: CUST_ID, enabled: false, shopifyFunction: { title: FUNCTION_TITLE } },
    ];
    const store = await makeStore();
    await expect(ensureHideCod(store, { now: T0 })).resolves.toBe(CUST_ID);
    expect(ops()).toEqual(['CcfPaymentCustomizations']);
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).hideCodCustomizationId).toBe(CUST_ID);
  });

  it('checked less than a day ago -> no Shopify call; after a day -> asks again', async () => {
    const store = await makeStore({ hideCodCustomizationId: CUST_ID, hideCodCheckedAt: T0 });
    await expect(ensureHideCod(store, { now: later(23 * 3600e3) })).resolves.toBe(CUST_ID);
    expect(calls).toHaveLength(0);
    existing = [{ id: CUST_ID, enabled: true, shopifyFunction: { title: FUNCTION_TITLE } }];
    await expect(ensureHideCod(store, { now: later(25 * 3600e3) })).resolves.toBe(CUST_ID);
    expect(ops()).toEqual(['CcfPaymentCustomizations']);
  });

  it('deleted by the seller since -> made again at the next daily check', async () => {
    const store = await makeStore({ hideCodCustomizationId: 'gid://shopify/PaymentCustomization/old', hideCodCheckedAt: T0 });
    await expect(ensureHideCod(store, { now: later(25 * 3600e3) })).resolves.toBe(CUST_ID);
    expect(ops()).toEqual(['CcfPaymentCustomizations', 'CcfHideCodCreate']);
  });

  it('permission not approved yet -> null, nothing saved, asked again only after 10 minutes', async () => {
    shopifyGraphQL.mockImplementation(async (_s, _t, query) => {
      calls.push({ op: (/(?:query|mutation)\s+(\w+)/.exec(query) || [])[1] });
      throw new Error('GraphQL error: [{"message":"Access denied for paymentCustomizations field. Required access: `read_payment_customizations`"}]');
    });
    const store = await makeStore();
    await expect(ensureHideCod(store, { now: T0 })).resolves.toBeNull();
    expect(console.error).toHaveBeenCalledWith(`[hide-cod] ${SHOP}: check failed (permission)`);
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).hideCodCheckedAt).toBeNull();
    await ensureHideCod(store, { now: later(9 * 60e3) });
    expect(calls).toHaveLength(1);
    await ensureHideCod(store, { now: later(11 * 60e3) });
    expect(calls).toHaveLength(2);
  });

  it('Shopify refuses the create (function not deployed yet, too many active) -> null, nothing saved', async () => {
    createReply = () => ({ paymentCustomization: null, userErrors: [{ code: 'FUNCTION_NOT_FOUND', message: 'Function not found.' }] });
    const store = await makeStore();
    await expect(ensureHideCod(store, { now: T0 })).resolves.toBeNull();
    expect(console.error).toHaveBeenCalledWith(`[hide-cod] ${SHOP}: Shopify refused (FUNCTION_NOT_FOUND)`);
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).hideCodCheckedAt).toBeNull();
  });

  it('a given token is used instead of refreshing; no token -> no call', async () => {
    const store = await makeStore();
    await ensureHideCod(store, { now: T0, getToken: async () => 'given' });
    expect(refreshAccessTokenIfNeeded).not.toHaveBeenCalled();
    expect(calls[0].token).toBe('given');

    _lastTry.clear();
    calls = [];
    const other = await Store.create({ shopDomain: 'other.myshopify.com', accessToken: 'x' });
    await expect(ensureHideCod(other, { now: T0, getToken: async () => null })).resolves.toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('never throws, and no store -> null', async () => {
    const store = await makeStore();
    await expect(ensureHideCod(store, { now: T0, getToken: async () => { throw new Error('boom'); } })).resolves.toBeNull();
    await expect(ensureHideCod(null)).resolves.toBeNull();
    await expect(ensureHideCod({})).resolves.toBeNull();
  });
});
