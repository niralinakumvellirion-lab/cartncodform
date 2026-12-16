// Phase AR1: cart and checkout webhooks save the cart but never email the shopper themselves.
// The one cart reminder email is scheduled by the brain and sent by the poller.

jest.mock('../utils/shopify', () => ({ verifyWebhookHmac: jest.fn(() => true) }));
jest.mock('../utils/email', () => ({ sendAbandonedCartEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn(), sendPushToCustomers: jest.fn() }));
jest.mock('../utils/productImage', () => ({ fetchProductImage: jest.fn() }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(() => Promise.resolve(null)) }));
jest.mock('../services/signalEngine', () => ({ computeSignalsForProfile: jest.fn() }));
jest.mock('../utils/subscriptionEvents', () => ({ recordSubscriptionEvent: jest.fn() }));

const express = require('express');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const webhooks = require('../routes/webhooks');
const { sendAbandonedCartEmail } = require('../utils/email');
const AbandonedCustomer = require('../models/AbandonedCustomer');
const Store = require('../models/Store');

const SHOP = 'cart-email.myshopify.com';
const EMAIL = 'shopper.test@example.com';
let mongod;
let server;
let base;
let logged;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/webhooks', webhooks);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api/webhooks`;
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  sendAbandonedCartEmail.mockClear();
  logged = [];
  for (const m of ['log', 'warn', 'error']) {
    jest.spyOn(console, m).mockImplementation((...args) => { logged.push(args.map(String).join(' ')); });
  }
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', shopName: 'Cart Email Store' });
});

afterEach(() => jest.restoreAllMocks());

function post(path, topic, body) {
  return fetch(`${base}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Shop-Domain': SHOP, 'X-Shopify-Topic': topic, 'X-Shopify-Hmac-Sha256': 'x' },
    body: JSON.stringify(body),
  });
}

const checkout = {
  id: 7, token: 'chk_7', cart_token: 'cart_7', email: EMAIL,
  customer: { id: 77, email: EMAIL },
  line_items: [{ title: 'Blue Kurta', quantity: 1, price: '999', product_id: 1 }],
};

test('repeated checkout and cart updates with an email save the cart but send no email', async () => {
  for (const topic of ['checkouts/create', 'checkouts/update', 'checkouts/update']) {
    expect((await post('checkout', topic, checkout)).status).toBe(200);
  }
  for (const topic of ['carts/create', 'carts/update']) {
    expect((await post('cart', topic, { ...checkout, token: 'cart_8' })).status).toBe(200);
  }

  expect(sendAbandonedCartEmail).not.toHaveBeenCalled();
  const saved = await AbandonedCustomer.find({ shopDomain: SHOP }).lean();
  expect(saved.length).toBeGreaterThan(0);
  expect(saved.every((c) => c.email === EMAIL)).toBe(true);
});

test("the shopper's email is never logged", async () => {
  await post('checkout', 'checkouts/update', checkout);
  expect(logged.length).toBeGreaterThan(0);
  expect(logged.some((line) => line.includes(EMAIL))).toBe(false);
});
