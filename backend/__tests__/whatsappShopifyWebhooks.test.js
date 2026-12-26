// Phase W3: Shopify webhooks queue automatic WhatsApp messages (routes/webhooks.js).
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');

jest.mock('../utils/shopify', () => ({ verifyWebhookHmac: jest.fn(() => true) }));
jest.mock('../utils/email', () => ({ sendAbandonedCartEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn(), sendPushToCustomers: jest.fn() }));
jest.mock('../utils/productImage', () => ({ fetchProductImage: jest.fn() }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(() => Promise.resolve(null)) }));
jest.mock('../services/signalEngine', () => ({ computeSignalsForProfile: jest.fn() }));
jest.mock('../services/whatsappSender', () => ({
  ...jest.requireActual('../services/whatsappSender'),
  sendWhatsAppTemplate: jest.fn(async () => ({ sent: true, wamid: 'wamid.1' })), // never Meta
}));
jest.mock('../utils/subscriptionEvents', () => ({ recordSubscriptionEvent: jest.fn() }));

const express = require('express');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const webhooks = require('../routes/webhooks');
const Profile = require('../models/Profile');
const Store = require('../models/Store');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const { encryptSecret } = require('../utils/appCredentials');
const { sendWhatsAppTemplate } = require('../services/whatsappSender');

const SHOP = 'hooks-wa.myshopify.com';
const PHONE = '+919876543210';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await WhatsAppOutbox.init();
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
  for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', shopName: 'Hooks Store' });
  await WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: '1920206902685580', phoneNumberId: '1469284262945449', accessTokenEnc: encryptSecret('EAAG-token-long-enough-12345'),
    status: 'connected', messages: { orderConfirmation: true, abandonedCart: true },
  });
  await WhatsAppTemplate.create([
    { shopDomain: SHOP, key: 'order_confirmation', name: 'srb_order_confirmation_v1', language: 'en', status: 'APPROVED' },
    { shopDomain: SHOP, key: 'abandoned_cart', name: 'srb_abandoned_cart_v1', language: 'en', status: 'APPROVED' },
  ]);
  await Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone: PHONE, consentedAt: new Date() } } });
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
  id: 1, token: 'chk_9', cart_token: 'cart_9', phone: '+919876543210', email: null,
  billing_address: { first_name: 'Priya', country_code: 'IN' }, line_items: [{ title: 'Blue Kurta', quantity: 1, price: '999' }],
  abandoned_checkout_url: `https://${SHOP}/1/checkouts/chk_9/recover?key=k`,
};

test('checkouts/update queues the cart reminder; orders/create cancels it and sends the confirmation at once (phase 194)', async () => {
  expect((await post('checkout', 'checkouts/update', checkout)).status).toBe(200);
  let rows = await WhatsAppOutbox.find({ shopDomain: SHOP }).lean();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: 'abandoned_cart', refId: 'chk_9', status: 'queued' });

  const order = {
    id: 777, name: '#1001', checkout_token: 'chk_9', cart_token: 'cart_9', phone: '98765 43210',
    customer: { first_name: 'Priya' }, total_price: '999.00', currency: 'INR', line_items: [],
  };
  expect((await post('order', 'orders/create', order)).status).toBe(200);
  // Shopify retries the same order: still one confirmation, sent once.
  expect((await post('order', 'orders/create', order)).status).toBe(200);
  for (let i = 0; i < 100 && !(await WhatsAppOutbox.exists({ status: 'sent' })); i += 1) await new Promise((r) => setTimeout(r, 20));
  rows = await WhatsAppOutbox.find({ shopDomain: SHOP }).sort({ kind: 1 }).lean();
  expect(rows.map((r) => `${r.kind}:${r.status}`)).toEqual(['abandoned_cart:skipped', 'order_confirmation:sent']);
  expect(sendWhatsAppTemplate).toHaveBeenCalledTimes(1);
  expect(sendWhatsAppTemplate).toHaveBeenCalledWith(expect.objectContaining({ shopDomain: SHOP, to: PHONE, kind: 'order_confirmation' }));
  expect(rows[1]).toMatchObject({ refId: '777', phone: PHONE, vars: ['Priya', '#1001', 'Hooks Store', '₹999.00'] });
});

test('carts/* webhooks never queue WhatsApp (no phone, no consent check there)', async () => {
  expect((await post('cart', 'carts/update', { id: 'c1', token: 'c1', line_items: [] })).status).toBe(200);
  expect(await WhatsAppOutbox.countDocuments()).toBe(0);
});

test('no WhatsApp logs contain the phone number', async () => {
  const spies = ['log', 'warn', 'error'].map((m) => console[m]);
  await post('checkout', 'checkouts/update', checkout);
  await post('order', 'orders/create', { id: 778, name: '#1002', phone: '98765 43210', total_price: '1', currency: 'INR', line_items: [] });
  const logged = spies.flatMap((s) => s.mock.calls.map((c) => c.join(' '))).filter((l) => l.includes('whatsapp'));
  for (const line of logged) {
    expect(line).not.toContain('9876543210');
  }
});
