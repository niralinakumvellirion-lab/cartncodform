'use strict';

/**
 * Phase 85 — the storefront, the COD form and the COD order use the offer of the product.
 * Real in-memory MongoDB, through the App Proxy routes.
 */

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })), // no real Shopify call (phase AR9b)
}));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const DiscountConfig = require('../models/DiscountConfig');
const Offer = require('../models/Offer');

const SHOP = 'offers-shop.myshopify.com';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init(), Offer.init()]);
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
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
  await Promise.all([Store.deleteMany({}), CodOrder.deleteMany({}), DiscountConfig.deleteMany({}), Offer.deleteMany({})]);
  await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'INR' });
});
afterEach(() => jest.restoreAllMocks());

async function twoOffers({ allOn = true, pickedOn = true } = {}) {
  await Offer.create({
    shopDomain: SHOP, name: 'All', enabled: allOn, target: { mode: 'all' },
    volume: { tiers: [{ minQty: 2, percent: 10 }] },
  });
  await Offer.create({
    shopDomain: SHOP, name: 'Kurtas', enabled: pickedOn, target: { mode: 'products', products: [{ id: '555', title: 'Kurta' }] },
    volume: { heading: 'Kurta deal', tiers: [{ minQty: 2, percent: 30 }] },
  });
}

async function config(productId) {
  const q = new URLSearchParams({ shop: SHOP, signature: 'valid', ...(productId ? { product_id: productId } : {}) });
  const r = await fetch(`${base}/apps/cartncodform/discount-config?${q}`);
  return (await r.json()).quantityTiers;
}

async function order(productId) {
  const q = new URLSearchParams({ shop: SHOP, signature: 'valid' });
  const r = await fetch(`${base}/apps/cartncodform/cod-order?${q}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'T', phone: '9825031847', pincode: '380015', address: 'Street 1', productName: 'X', productPrice: 100, quantity: 2, productId }),
  });
  expect(r.status).toBe(201);
  return CodOrder.findOne({ shopDomain: SHOP }).sort({ _id: -1 }).lean();
}

describe('GET /discount-config — the widget gets the product\'s offer', () => {
  test('picked product → its own offer', async () => {
    await twoOffers();
    const qt = await config('555');
    expect(qt).toMatchObject({ enabled: true, heading: 'Kurta deal' });
    expect(qt.tiers[0].percent).toBe(30);
    expect(qt.offerId).toMatch(/^[0-9a-f]{24}$/);
  });

  test('any other product, or no product id → the all-products offer', async () => {
    await twoOffers();
    expect((await config('777')).tiers[0].percent).toBe(10);
    expect((await config()).tiers[0].percent).toBe(10);
  });

  test('picked offer off → the all-products offer; both off → nothing shown', async () => {
    await twoOffers({ pickedOn: false });
    expect((await config('555')).tiers[0].percent).toBe(10);
    await Offer.updateMany({}, { $set: { enabled: false } });
    expect(await config('555')).toMatchObject({ enabled: false, tiers: [] });
  });
});

describe('POST /cod-order — tier price from the product\'s offer (server side)', () => {
  test('picked product gets 30%, another product 10%', async () => {
    await twoOffers();
    expect((await order('555')).tierDiscount).toMatchObject({ percent: 30, amount: 60 });
    expect((await order('777')).tierDiscount).toMatchObject({ percent: 10, amount: 20 });
  });

  test('no offer on → no tier discount', async () => {
    await twoOffers({ allOn: false, pickedOn: false });
    expect((await order('555')).tierDiscount.amount).toBe(0);
  });
});

describe('GET /cod-form — the form shows the product\'s offer', () => {
  test('BOOT carries the picked product\'s tiers', async () => {
    await twoOffers();
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productId: '555', productName: 'Kurta', price: '100' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    expect(html).toContain('"heading":"Kurta deal"');
    expect(html).toContain('"percent":30');
  });
});

describe('one-time move of the old settings', () => {
  test('old tiers that were on become Offer #1 the first time they are read, once', async () => {
    await DiscountConfig.create({
      shopDomain: SHOP,
      quantityTiers: { enabled: true, heading: 'Old heading', tiers: [{ minQty: 3, percent: 15 }], discountId: 'gid://shopify/DiscountAutomaticNode/1' },
    });
    const qt = await config('777');
    expect(qt).toMatchObject({ enabled: true, heading: 'Old heading' });
    expect(qt.tiers[0]).toMatchObject({ minQty: 3, percent: 15 });

    await Promise.all([config('1'), config('2'), config('3')]);
    const offers = await Offer.find({ shopDomain: SHOP }).lean();
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({ name: 'Buy more, save more', enabled: true, discountId: 'gid://shopify/DiscountAutomaticNode/1' });
    const cfg = await DiscountConfig.findOne({ shopDomain: SHOP }).lean();
    expect(cfg.offersMigratedAt).toBeInstanceOf(Date);
  });

  test('deleting every offer later does not bring Offer #1 back', async () => {
    await DiscountConfig.create({ shopDomain: SHOP, quantityTiers: { enabled: true, tiers: [{ minQty: 2, percent: 10 }] } });
    await config();
    await Offer.deleteMany({});
    expect(await config()).toMatchObject({ enabled: false });
    expect(await Offer.countDocuments({ shopDomain: SHOP })).toBe(0);
  });
});
