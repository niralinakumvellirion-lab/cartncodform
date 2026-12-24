'use strict';

// Phase 173: a store that installed the app again keeps its data when Shopify's 48-hour deletion request arrives.
jest.mock('axios');
jest.mock('../utils/shopify', () => ({
  API_VERSION: '2026-01',
  verifyWebhookHmac: jest.fn(() => true),
  refreshAccessTokenIfNeeded: jest.fn(async (s) => s.accessToken),
}));
jest.mock('../utils/email', () => ({ sendAbandonedCartEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn(), sendPushToCustomers: jest.fn() }));

const axios = require('axios');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const Offer = require('../models/Offer');
const ComplianceRequest = require('../models/ComplianceRequest');
const webhooks = require('../routes/webhooks');
const { isInstalled } = require('../services/shopInstalled');

const SHOP = 'again.myshopify.com';
const HOUR = 60 * 60 * 1000;
const refused = () => Object.assign(new Error('refused'), { response: { status: 401 } });
const working = () => ({ data: { data: { shop: { id: 'gid://shopify/Shop/1' } } } });
let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 60000);
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); }, 60000);
beforeEach(async () => {
  jest.clearAllMocks();
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

const store = (over = {}) => Store.create({
  shopDomain: SHOP, accessToken: 'tok', accessTokenExpiresAt: new Date(Date.now() + HOUR), refreshToken: 'ref', ...over,
});
async function redact() {
  await Offer.collection.insertOne({ shopDomain: SHOP, title: 'Volume discount' });
  const cr = await ComplianceRequest.create({ shopDomain: SHOP, topic: 'shop/redact', identifiers: {} });
  let error = null;
  await webhooks.runShopRedact(cr).catch((e) => { error = e; });
  return {
    error,
    stores: await Store.countDocuments({ shopDomain: SHOP }),
    offers: await Offer.countDocuments({ shopDomain: SHOP }),
    request: await ComplianceRequest.findById(cr._id).lean(),
  };
}

test('installed again: nothing is deleted and the request is closed', async () => {
  await store();
  axios.post.mockResolvedValue(working());
  const r = await redact();
  expect([r.stores, r.offers]).toEqual([1, 1]);
  expect(r.request).toMatchObject({ status: 'completed', errorMessage: 'kept: installed again' });
});

test('uninstalled: everything is deleted without asking Shopify', async () => {
  await store({ subscriptionStatus: 'uninstalled', uninstalledAt: new Date() });
  const r = await redact();
  expect([r.stores, r.offers]).toEqual([0, 0]);
  expect(r.request.status).toBe('completed');
  expect(axios.post).not.toHaveBeenCalled();
});

test('the uninstall notice was missed and Shopify refuses the token: deleted', async () => {
  await store();
  axios.post.mockRejectedValue(refused());
  const r = await redact();
  expect([r.stores, r.offers]).toEqual([0, 0]);
});

test('Shopify cannot be reached: nothing is deleted, the job tries again', async () => {
  await store();
  axios.post.mockRejectedValue(new Error('timeout'));
  const r = await redact();
  expect(r.error).toBeTruthy();
  expect([r.stores, r.offers]).toEqual([1, 1]);
  expect(r.request.status).toBe('failed');
});

test('an old token that could not be renewed is not taken as an uninstall', async () => {
  await store({ accessTokenExpiresAt: new Date(Date.now() - HOUR) });
  axios.post.mockRejectedValue(refused());
  await expect(isInstalled(SHOP)).rejects.toThrow('could not be renewed');
});

test('nothing left to renew the token with, or no store at all: not installed', async () => {
  await store({ accessTokenExpiresAt: new Date(Date.now() - HOUR), refreshToken: null });
  axios.post.mockRejectedValue(refused());
  expect(await isInstalled(SHOP)).toBe(false);
  expect(await isInstalled('nobody.myshopify.com')).toBe(false);
});

test('a saved token we cannot read is not taken as an uninstall', async () => {
  await store();
  require('../utils/shopify').refreshAccessTokenIfNeeded.mockResolvedValueOnce(null);
  await expect(isInstalled(SHOP)).rejects.toThrow('no usable store token');
});
