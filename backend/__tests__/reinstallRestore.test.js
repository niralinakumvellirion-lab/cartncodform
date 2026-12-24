'use strict';

/**
 * Phase 172 — after an uninstall and a new install, services/reinstallRestore.js puts back what Shopify deleted:
 * the offers' discounts, the Partial COD payment rule and the COD button's app data. Real in-memory MongoDB; only
 * the calls to Shopify are replaced.
 */
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  exchangeSessionToken: jest.fn(),
  refreshAccessTokenIfNeeded: jest.fn(async () => 'tok'),
}));
jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../services/offerSync', () => ({ syncOffers: jest.fn() }));

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const PartialCod = require('../models/PartialCod');
const CodFormDesign = require('../models/CodFormDesign');
const shopify = require('../utils/shopify');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { syncOffers } = require('../services/offerSync');
const { bootstrapStore } = require('../utils/bootstrapStore');
const { _lastTry } = require('../services/hideCodCustomization');
const { processReinstalls, RETRY_MS, MAX_TRIES } = require('../services/reinstallRestore');

const SHOP = 'back-again.myshopify.com';
let mongod;
let written;
let refuseMetafields;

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
  for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
  await Promise.all([Store, PartialCod, CodFormDesign].map((M) => M.deleteMany({})));
  _lastTry.clear();
  written = [];
  refuseMetafields = false;
  syncOffers.mockResolvedValue({ synced: true, results: [] });
  shopify.exchangeSessionToken.mockResolvedValue({ accessToken: 'shpat_fresh', refreshToken: 'shprt_fresh' });
  shopifyGraphQL.mockImplementation(async (shop, token, query, vars) => {
    if (query.includes('currentAppInstallation')) return { currentAppInstallation: { id: 'gid://shopify/AppInstallation/9' } };
    if (query.includes('metafieldsSet')) {
      if (refuseMetafields) return { metafieldsSet: { userErrors: [{ message: 'busy' }] } };
      written.push([vars.m[0].key, vars.m[0].value]);
      return { metafieldsSet: { userErrors: [] } };
    }
    if (query.includes('CcfPaymentCustomizations')) return { paymentCustomizations: { nodes: [] } };
    if (query.includes('CcfHideCodCreate')) {
      written.push(['payment rule', 'created']);
      return { paymentCustomizationCreate: { paymentCustomization: { id: 'gid://shopify/PaymentCustomization/2' }, userErrors: [] } };
    }
    throw new Error('unexpected query');
  });
});

afterEach(() => jest.restoreAllMocks());

const uninstalled = (over = {}) => Store.create({
  shopDomain: SHOP, accessToken: 'revoked', plan: 'free', subscriptionStatus: 'uninstalled', uninstalledAt: new Date(),
  hideCodCustomizationId: 'gid://shopify/PaymentCustomization/1', hideCodCheckedAt: new Date(), ...over,
});
const planConfirmed = (over = {}) => Store.updateOne({ shopDomain: SHOP }, { $set: { plan: 'pro', planTier: 'all-in-one', planCheckedAt: new Date(), ...over } });
const load = () => Store.findOne({ shopDomain: SHOP }).lean();

test('a reinstalled store gets its offers, payment rule and COD button back once its plan is confirmed', async () => {
  await uninstalled({ codFormOff: true });
  await PartialCod.create({ shopDomain: SHOP, enabled: true });
  await CodFormDesign.create({ shopDomain: SHOP, codButton: { label: 'Pay when it comes' } });
  await bootstrapStore(SHOP, 'session');
  expect(await load()).toMatchObject({ restoreNeeded: true, hideCodCustomizationId: null, hideCodCheckedAt: null });

  expect(await processReinstalls()).toBe(0); // the plan is not confirmed yet
  expect(syncOffers).not.toHaveBeenCalled();

  await planConfirmed();
  expect(await processReinstalls()).toBe(1);
  expect(syncOffers).toHaveBeenCalledWith(SHOP);
  expect(written).toEqual([['cod_off', 'true'], ['cod_button', expect.stringContaining('Pay when it comes')], ['payment rule', 'created']]);
  expect(await load()).toMatchObject({ restoreNeeded: false, hideCodCustomizationId: 'gid://shopify/PaymentCustomization/2' });

  expect(await processReinstalls()).toBe(0); // once
  expect(syncOffers).toHaveBeenCalledTimes(1);
});

test('nothing is added that the store never used', async () => {
  await uninstalled();
  await bootstrapStore(SHOP, 'session');
  await planConfirmed();
  expect(await processReinstalls()).toBe(1);
  expect(written).toEqual([['cod_off', 'false']]);
});

test('a part that fails is tried again later, not on every tick', async () => {
  await uninstalled();
  await bootstrapStore(SHOP, 'session');
  await planConfirmed();
  const t0 = new Date();
  syncOffers.mockResolvedValueOnce({ synced: false, error: 'Shopify is busy' });
  expect(await processReinstalls(t0)).toBe(0);
  expect((await load()).restoreNeeded).toBe(true);
  expect(await processReinstalls(new Date(t0.getTime() + 30e3))).toBe(0);
  expect(syncOffers).toHaveBeenCalledTimes(1);
  refuseMetafields = true;
  expect(await processReinstalls(new Date(t0.getTime() + RETRY_MS))).toBe(0);
  refuseMetafields = false;
  expect(await processReinstalls(new Date(t0.getTime() + 2 * RETRY_MS))).toBe(1);
  expect((await load()).restoreNeeded).toBe(false);
});

test('a store without a plan waits until it has one', async () => {
  await uninstalled();
  await bootstrapStore(SHOP, 'session');
  await planConfirmed({ plan: 'free', planTier: null, noPlanSince: new Date() });
  expect(await processReinstalls()).toBe(0);
  await planConfirmed({ noPlanSince: null });
  expect(await processReinstalls()).toBe(1);
});

test('an early access store has no plan check to wait for', async () => {
  await uninstalled({ betaTier: 'pro' });
  await bootstrapStore(SHOP, 'session');
  expect(await processReinstalls()).toBe(1);
});

test('a store that was removed again, a new store and a normal store are left alone', async () => {
  await uninstalled({ restoreNeeded: true, planCheckedAt: new Date() });
  await Store.create({ shopDomain: 'normal.myshopify.com', accessToken: 't', plan: 'pro', planCheckedAt: new Date() });
  expect(await processReinstalls()).toBe(0);
  expect(syncOffers).not.toHaveBeenCalled();
});

test('an offer Shopify keeps refusing is not tried for ever', async () => {
  await uninstalled();
  await bootstrapStore(SHOP, 'session');
  await planConfirmed();
  syncOffers.mockResolvedValue({ synced: false, error: 'No tier can be made into a Shopify discount' });
  const t0 = Date.now();
  for (let i = 0; i < MAX_TRIES + 3; i++) await processReinstalls(new Date(t0 + i * RETRY_MS));
  expect(syncOffers).toHaveBeenCalledTimes(MAX_TRIES);
});
