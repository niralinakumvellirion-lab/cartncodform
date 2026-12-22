'use strict';

/**
 * Phase 141: the COD form page and order route use the seller's COD form design. Real in-memory MongoDB.
 */
process.env.SHOPIFY_API_SECRET = 'design-secret';

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodFormDesign = require('../models/CodFormDesign');
const CodOrder = require('../models/CodOrder');
const { normalize } = require('../utils/codFormDesign');

const SHOP = 'design.myshopify.com';
let mongod; let server; let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  await mongoose.connect(mongod.getUri());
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
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  await Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: 'starter', currencyCode: 'INR' });
});
afterEach(() => jest.restoreAllMocks());

const q = (extra = {}) => new URLSearchParams({ shop: SHOP, signature: 'valid', ...extra });
const page = async () => (await fetch(`${base}/apps/cartncodform/cod-form?${q({ productName: 'Choli', price: '1000' })}`)).text();
const order = (body) => fetch(`${base}/apps/cartncodform/cod-order?${q()}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Asha', phone: '9825031847', address: '12 MG Road', pincode: '395007', quantity: 1, productName: 'Choli', productPrice: 1000, ...body }),
});

test('without a saved design the form looks as before', async () => {
  const html = await page();
  expect(html).toContain('<h1>Cash on Delivery</h1>');
  expect(html).toContain('id="ccf-email"');
  expect(html).not.toContain('id="ccf-landmark"');
  expect(html).toContain('>Place order · Pay on delivery</button>');
});

test('the saved design changes words, colours and fields (escaped)', async () => {
  await CodFormDesign.create({ shopDomain: SHOP, ...normalize({
    texts: { title: 'Order <now>', buttonText: 'Confirm order' }, colors: { button: '#BE185D' },
    fields: { email: { show: false }, landmark: { show: true, required: true }, city: { show: true, required: true } },
  }) });
  const html = await page();
  expect(html).toContain('<h1>Order &lt;now&gt;</h1>');
  expect(html).toContain('>Confirm order</button>');
  expect(html).toContain('#submit-btn { background: #BE185D;');
  expect(html).not.toContain('id="ccf-email"');
  expect(html).toContain('id="ccf-landmark"');
  expect(html).toMatch(/City <span class="req">\*<\/span>/);
});

test('orders: a must-fill field is checked, and the landmark joins the address', async () => {
  await CodFormDesign.create({ shopDomain: SHOP, ...normalize({ fields: { landmark: { show: true, required: true } } }) });
  const bad = await order({});
  expect(bad.status).toBe(400);
  expect(await bad.json()).toMatchObject({ field: 'ccf-landmark' });
  const ok = await order({ landmark: 'Near temple' });
  expect((await ok.json()).success).toBe(true);
  const saved = await CodOrder.findOne({ shopDomain: SHOP }).lean();
  expect(saved.address).toBe('12 MG Road, Landmark: Near temple');
});
