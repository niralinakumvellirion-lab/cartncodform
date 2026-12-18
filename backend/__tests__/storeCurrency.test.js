/**
 * Phase 31 — the store's own currency for money in the admin.
 * Saved from Shopify on install / bootstrap; filled in once for stores installed before it existed.
 */
jest.mock('../utils/shopify', () => ({
  exchangeSessionToken: jest.fn(),
  fetchShopInfo: jest.fn(),
  fetchBrandData: jest.fn(),
}));

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const shopify = require('../utils/shopify');
const { bootstrapStore } = require('../utils/bootstrapStore');
const { ensureStoreCurrency, _lastTry } = require('../utils/storeCurrency');

const SHOP = 'usd-shop.myshopify.com';
let mongod;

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
  await Store.deleteMany({});
  _lastTry.clear();
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  shopify.exchangeSessionToken.mockResolvedValue({ accessToken: 'shpat_x', accessTokenExpiresAt: new Date(Date.now() + 3600e3) });
  shopify.fetchBrandData.mockResolvedValue({ logoUrl: null, primaryColor: null });
});
afterEach(() => jest.restoreAllMocks());

describe('saved on install', () => {
  it('bootstrap saves the currency Shopify reports', async () => {
    shopify.fetchShopInfo.mockResolvedValue({ email: null, ianaTimezone: null, shopName: 'USD Shop', currencyCode: 'USD' });
    const store = await bootstrapStore(SHOP, 'session-token');
    expect(store.currencyCode).toBe('USD');
  });

  it('no currency from Shopify → left empty (the admin shows INR)', async () => {
    shopify.fetchShopInfo.mockResolvedValue({ email: null, ianaTimezone: null, shopName: null, currencyCode: null });
    const store = await bootstrapStore(SHOP, 'session-token');
    expect(store.currencyCode).toBeNull();
  });
});

describe('ensureStoreCurrency', () => {
  const token = jest.fn(async () => 'shpat_x');

  it('a saved currency is returned without asking Shopify', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'EUR' });
    await expect(ensureStoreCurrency(store, token)).resolves.toBe('EUR');
    expect(shopify.fetchShopInfo).not.toHaveBeenCalled();
  });

  it('a store installed before the field existed gets it filled in once and saved', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't' });
    shopify.fetchShopInfo.mockResolvedValue({ currencyCode: 'USD' });
    await expect(ensureStoreCurrency(store, token)).resolves.toBe('USD');
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).currencyCode).toBe('USD');
    await expect(ensureStoreCurrency(store, token)).resolves.toBe('USD'); // now from the store
    expect(shopify.fetchShopInfo).toHaveBeenCalledTimes(1);
  });

  it('a failed lookup is not retried for an hour (no slow admin loads)', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't' });
    shopify.fetchShopInfo.mockResolvedValue({ currencyCode: null });
    await expect(ensureStoreCurrency(store, token)).resolves.toBeNull();
    await expect(ensureStoreCurrency(store, token)).resolves.toBeNull();
    expect(shopify.fetchShopInfo).toHaveBeenCalledTimes(1);
  });

  it('a token error is caught and treated as unknown', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't' });
    await expect(ensureStoreCurrency(store, async () => { throw new Error('no token'); })).resolves.toBeNull();
  });
});

describe('Phase 111b — refreshStoreCurrency (the seller changed the store currency after install)', () => {
  const { refreshStoreCurrency, _lastRecheck } = require('../utils/storeCurrency');
  beforeEach(() => _lastRecheck.clear());

  it('a saved USD store that switched to INR is updated', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'USD' });
    shopify.fetchShopInfo.mockResolvedValue({ currencyCode: 'INR' });
    expect(await refreshStoreCurrency(store, async () => 'tok')).toBe('INR');
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).currencyCode).toBe('INR');
  });

  it('asks Shopify at most once every 5 minutes', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'USD' });
    shopify.fetchShopInfo.mockResolvedValue({ currencyCode: 'USD' });
    await refreshStoreCurrency(store, async () => 'tok');
    expect(await refreshStoreCurrency(store, async () => 'tok')).toBe('USD');
    expect(shopify.fetchShopInfo).toHaveBeenCalledTimes(1);
  });

  it('a failed lookup keeps the saved currency', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'USD' });
    shopify.fetchShopInfo.mockRejectedValue(new Error('down'));
    expect(await refreshStoreCurrency(store, async () => 'tok')).toBe('USD');
  });

  it('Phase AR9b: a store saved as INR that sells in USD again is updated; the timeout reaches Shopify', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'INR' });
    shopify.fetchShopInfo.mockResolvedValue({ currencyCode: 'USD' });
    expect(await refreshStoreCurrency(store, async () => 'tok', { timeout: 2500 })).toBe('USD');
    expect(shopify.fetchShopInfo).toHaveBeenCalledWith(SHOP, 'tok', { timeout: 2500 });
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).currencyCode).toBe('USD');
  });

  it('Phase AR9b: no token -> no Shopify call, the saved currency', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'INR' });
    expect(await refreshStoreCurrency(store, async () => null)).toBe('INR');
    expect(shopify.fetchShopInfo).not.toHaveBeenCalled();
  });

  it('Phase AR9b: nothing saved and Shopify answers -> saved', async () => {
    const store = await Store.create({ shopDomain: SHOP, accessToken: 't' });
    shopify.fetchShopInfo.mockResolvedValue({ currencyCode: 'EUR' });
    expect(await refreshStoreCurrency(store, async () => 'tok')).toBe('EUR');
  });
});
