// Phase W2: seller WhatsApp settings routes (routes/whatsappCloud.js).
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');

jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (req, _res, next) => {
    req.shopDomain = req.headers['x-test-shop'] || 'beta.myshopify.com';
    next();
  },
  requireStoreOwner: (req, res, next) => {
    if (req.shopDomain !== req.params.shopDomain) {
      return res.status(403).json({ error: 'Not authorized for this store' });
    }
    next();
  },
}));

jest.mock('../utils/whatsappCloud', () => {
  const actual = jest.requireActual('../utils/whatsappCloud');
  return {
    ...actual,
    sendTemplate: jest.fn(),
    getWabaPhoneNumber: jest.fn(),
    listPhoneNumbers: jest.fn(),
    subscribeApp: jest.fn(),
    createTemplate: jest.fn(),
    getTemplatesByName: jest.fn(),
    uploadTemplateMedia: jest.fn(),
    exchangeCode: jest.fn(),
    debugToken: jest.fn(),
    registerPhone: jest.fn(),
    getPhoneNumberPlatform: jest.fn(),
    getCodeVerificationStatus: jest.fn(),
    getWabaReviewStatus: jest.fn(),
    getPhoneNumberStatus: jest.fn(),
    requestVerificationCode: jest.fn(),
    verifyPhoneCode: jest.fn(),
  };
});

const express = require('express');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const { encryptSecret, decryptSecret } = require('../utils/appCredentials');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const Store = require('../models/Store');
const {
  sendTemplate, getWabaPhoneNumber, subscribeApp, createTemplate, getTemplatesByName, WhatsAppApiError,
  exchangeCode, debugToken, registerPhone, listPhoneNumbers, getPhoneNumberPlatform,
  getCodeVerificationStatus, requestVerificationCode, verifyPhoneCode, getWabaReviewStatus, getPhoneNumberStatus,
  uploadTemplateMedia,
} = require('../utils/whatsappCloud');
const router = require('../routes/whatsappCloud');

const SHOP = 'beta.myshopify.com';
const OTHER = 'other.myshopify.com';
const WABA = '1920206902685580';
const PNID = '1469284262945449';
const TOKEN = 'EAAG-test-token-that-is-long-enough-1234567890';
const PHONE = '+919876543210';
const APP_ID = '2205743563355364';
const CONFIG_ID = '29556832653958576';
const CODE = 'AQBx-signup-code-from-fb-login-1234567890';

let mongod;
let server;
let base;

async function call(method, path, body, shop = SHOP) {
  const res = await fetch(`${base}/api/whatsapp-cloud/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-test-shop': shop },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null };
}

async function connectedAccount(extra = {}) {
  return WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: WABA, phoneNumberId: PNID, displayPhoneNumber: '+1 555-645-8925',
    verifiedName: 'Test Number', accessTokenEnc: encryptSecret(TOKEN), status: 'connected', connectedAt: new Date(),
    ...extra,
  });
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([WhatsAppAccount.init(), WhatsAppMessage.init(), WhatsAppOptOut.init()]);
  const app = express();
  app.use(express.json());
  app.use('/api/whatsapp-cloud', router);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  jest.clearAllMocks();
  process.env.WHATSAPP_BETA_SHOPS = ` ${SHOP.toUpperCase()} , someone-else.myshopify.com`;
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  sendTemplate.mockResolvedValue({ wamid: 'wamid.TEST' });
  getWabaPhoneNumber.mockResolvedValue({ displayPhoneNumber: '+1 555-645-8925', verifiedName: 'Test Number' });
  subscribeApp.mockResolvedValue(true);
  createTemplate.mockResolvedValue({ id: '998877', status: 'PENDING', category: 'UTILITY' });
  getTemplatesByName.mockResolvedValue([]);
  exchangeCode.mockResolvedValue(TOKEN);
  debugToken.mockResolvedValue({ appId: APP_ID, isValid: true, expiresAt: null, wabaIds: [WABA] });
  listPhoneNumbers.mockResolvedValue([{ id: PNID, displayPhoneNumber: '+1 555-645-8925', verifiedName: 'Test Number' }]);
  registerPhone.mockResolvedValue(true);
  getPhoneNumberPlatform.mockResolvedValue({ onBizApp: false, platformType: 'CLOUD_API' });
  getCodeVerificationStatus.mockResolvedValue('VERIFIED');
  getWabaReviewStatus.mockResolvedValue('APPROVED');
  getPhoneNumberStatus.mockResolvedValue('PENDING');
  requestVerificationCode.mockResolvedValue(true);
  verifyPhoneCode.mockResolvedValue(true);
  delete process.env.META_APP_ID;
  delete process.env.WHATSAPP_ES_CONFIG_ID;
  delete process.env.META_APP_SECRET;
});

describe('every store (W9)', () => {
  const KEYS = { META_APP_ID: APP_ID, WHATSAPP_ES_CONFIG_ID: CONFIG_ID, META_APP_SECRET: 's3cret' };
  let saved;
  beforeEach(() => {
    saved = Object.fromEntries(Object.keys(KEYS).map((k) => [k, process.env[k]]));
    Object.assign(process.env, KEYS);
    process.env.WHATSAPP_BETA_SHOPS = 'our-test-store.myshopify.com';
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  test('a store that is not a test store gets the Connect WhatsApp button, not the token form', async () => {
    const { status, json } = await call('GET', SHOP);
    expect(status).toBe(200);
    expect(json).toMatchObject({
      available: true, connectWithToken: false, account: { status: 'disconnected' },
      embeddedSignup: { appId: APP_ID, configId: CONFIG_ID },
    });
    expect((await call('PUT', `${SHOP}/messages`, { orderConfirmation: true })).status).toBe(409); // connect first
    expect((await call('POST', `${SHOP}/connect-token`, { wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN })).status).toBe(404);
    expect(getWabaPhoneNumber).not.toHaveBeenCalled();
  });

  test('and connects with the button', async () => {
    const out = await call('POST', `${SHOP}/connect-embedded`, { code: CODE, wabaId: WABA, phoneNumberId: PNID });
    expect(out.status).not.toBe(404);
    expect(exchangeCode).toHaveBeenCalled();
    expect(await WhatsAppAccount.countDocuments({ shopDomain: SHOP, connectedVia: 'embedded_signup' })).toBe(1);
  });

  test('a test store can still paste a token', async () => {
    process.env.WHATSAPP_BETA_SHOPS = SHOP;
    expect((await call('GET', SHOP)).json).toMatchObject({ available: true, connectWithToken: true });
  });

  test.each(Object.keys(KEYS))('closed again without %s', async (key) => {
    delete process.env[key];
    expect((await call('GET', SHOP)).json).toEqual({ available: false });
    expect((await call('POST', `${SHOP}/connect-embedded`, { code: CODE })).status).toBe(404);
  });
});

describe('before the button is set up', () => {
  test('a store that is not a test store sees available:false and every write is 404', async () => {
    process.env.WHATSAPP_BETA_SHOPS = '';
    expect((await call('GET', SHOP)).json).toEqual({ available: false });
    expect((await call('PUT', `${SHOP}/messages`, { orderConfirmation: true })).status).toBe(404);
    expect((await call('POST', `${SHOP}/test`, { phone: PHONE })).status).toBe(404);
    expect((await call('POST', `${SHOP}/connect-token`, { wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN })).status).toBe(404);
    expect((await call('POST', `${SHOP}/disconnect`, {})).status).toBe(404);
    expect((await call('POST', `${SHOP}/connect-embedded`, { code: CODE, wabaId: WABA, phoneNumberId: PNID })).status).toBe(404);
    expect(getWabaPhoneNumber).not.toHaveBeenCalled();
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  test("another store's settings are refused (requireStoreOwner)", async () => {
    expect((await call('GET', OTHER)).status).toBe(403);
    expect((await call('POST', `${OTHER}/disconnect`, {})).status).toBe(403);
  });
});

describe('GET status', () => {
  test('beta shop with no account: not connected, everything off, zero counts', async () => {
    const { status, json } = await call('GET', SHOP);
    expect(status).toBe(200);
    expect(json).toEqual({
      available: true,
      connectWithToken: true,
      embeddedSignup: null,
      account: { status: 'disconnected' },
      messages: { orderConfirmation: false, abandonedCart: false, backInStock: false, orderShipped: false, orderArriving: false, orderDelivered: false },
      templates: {
      orderConfirmation: { status: 'NOT_CREATED', reason: null, category: 'UTILITY' },
      abandonedCart: { status: 'NOT_CREATED', reason: null, category: 'MARKETING' },
      ...Object.fromEntries(['orderShipped', 'orderArriving', 'orderDelivered'].map((k) => [k, { status: 'NOT_CREATED', reason: null, category: 'UTILITY' }])),
      },
      custom: { // W8: no own versions yet
        orderConfirmation: expect.objectContaining({ sending: null, latest: null, fields: ['Customer name', 'Items', 'Order number', 'Total', 'Store name'], readyMadeHeader: 'product', buttons: ['Track order', 'View product'] }),
        abandonedCart: expect.objectContaining({ sending: null, latest: null, fields: ['Customer name', 'Items', 'Total', 'Store name', 'Cart link'], readyMadeHeader: 'none', buttons: [] }),
        orderShipped: expect.objectContaining({ fields: ['Customer name', 'Items', 'Order number', 'Arrival date', 'Total', 'Store name'], readyMadeHeader: 'product', buttons: ['Track order'] }),
        orderArriving: expect.objectContaining({ readyMadeHeader: 'product', buttons: ['Track order'] }),
        orderDelivered: expect.objectContaining({ readyMadeHeader: 'product', buttons: ['View product'] }),
      },
      stats: { sent: 0, delivered: 0, read: 0, failed: 0 },
      failures: [],
      optOuts: 0,
    });
  });

  test('phase 158: says why messages failed, the same reason counted once', async () => {
    await connectedAccount();
    const row = (errorCode, errorTitle) => ({ shopDomain: SHOP, phone: PHONE, kind: 'other', status: 'failed', errorCode, errorTitle });
    await WhatsAppMessage.create([row(131026, 'Undeliverable'), row(131026, 'Undeliverable'), row(999999, 'Odd thing.'), row(null, null)]);
    const { json } = await call('GET', SHOP);
    expect(json.failures[0]).toEqual({ count: 2, text: 'The number is not on WhatsApp, or uses an old version of it.' });
    expect(json.failures.map((f) => f.text)).toEqual(expect.arrayContaining(['Meta said: Odd thing.', 'Meta gave no reason.']));
  });

  test('counts the last 30 days by furthest status and never returns the token', async () => {
    await connectedAccount({ messages: { abandonedCart: true } });
    const old = new Date(Date.now() - 40 * 24 * 3600 * 1000);
    await WhatsAppMessage.create([
      { shopDomain: SHOP, phone: PHONE, kind: 'test', wamid: 'w1', status: 'sent' },
      { shopDomain: SHOP, phone: PHONE, kind: 'test', wamid: 'w2', status: 'delivered' },
      { shopDomain: SHOP, phone: PHONE, kind: 'test', wamid: 'w3', status: 'read' },
      { shopDomain: SHOP, phone: PHONE, kind: 'test', status: 'failed' },
      { shopDomain: SHOP, phone: PHONE, kind: 'test', wamid: 'w4', status: 'read', createdAt: old },
      { shopDomain: OTHER, phone: PHONE, kind: 'test', wamid: 'w5', status: 'read' },
    ]);
    await WhatsAppOptOut.create({ shopDomain: SHOP, phone: PHONE, source: 'reply_stop' });
    const { json, text } = await call('GET', SHOP);
    expect(json.stats).toEqual({ sent: 3, delivered: 2, read: 1, failed: 1 });
    expect(json.optOuts).toBe(1);
    expect(json.messages).toEqual({ orderConfirmation: false, abandonedCart: true, backInStock: false, orderShipped: false, orderArriving: false, orderDelivered: false });
    expect(json.account).toMatchObject({ status: 'connected', displayPhoneNumber: '+1 555-645-8925', phoneNumberId: PNID });
    expect(text).not.toContain('accessTokenEnc');
    expect(text).not.toContain(TOKEN);
  });
});

describe('PUT messages', () => {
  test('needs a connected account', async () => {
    const r = await call('PUT', `${SHOP}/messages`, { orderConfirmation: true });
    expect(r.status).toBe(409);
  });

  test('accepts only known keys with true/false', async () => {
    await connectedAccount();
    for (const bad of [{}, { orderConfirmation: 'yes' }, { marketing: true }, { orderConfirmation: true, $where: true }]) {
      expect((await call('PUT', `${SHOP}/messages`, bad)).status).toBe(400);
    }
  });

  test('saves the switches it was sent and leaves the others', async () => {
    await connectedAccount({ messages: { abandonedCart: true } });
    const r = await call('PUT', `${SHOP}/messages`, { orderConfirmation: true });
    expect(r.status).toBe(200);
    expect(r.json.messages).toEqual({ orderConfirmation: true, abandonedCart: true, backInStock: false, orderShipped: false, orderArriving: false, orderDelivered: false });
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.messages).toMatchObject({ orderConfirmation: true, abandonedCart: true });
  });

  test('back in stock can be switched off but not on yet (phase W3b)', async () => {
    await connectedAccount({ messages: { backInStock: true } });
    expect((await call('PUT', `${SHOP}/messages`, { backInStock: true })).status).toBe(400);
    const r = await call('PUT', `${SHOP}/messages`, { backInStock: false });
    expect(r.status).toBe(200);
    expect(r.json.messages.backInStock).toBe(false);
  });

  test('switching a message on creates its template in the WABA and returns the status (phase W3)', async () => {
    await connectedAccount();
    const r = await call('PUT', `${SHOP}/messages`, { orderConfirmation: true });
    expect(r.status).toBe(200);
    // Ours, and Meta's ready-made one that bridges the wait (phase 177).
    expect(createTemplate.mock.calls.map((c) => c[0].body.name)).toEqual(['srb_order_confirmation_v1', 'srb_order_confirmed_ready_v1']);
    expect(createTemplate.mock.calls[0][0]).toMatchObject({ wabaId: WABA, accessToken: TOKEN });
    expect(r.json.templates.orderConfirmation).toEqual({ status: 'PENDING', reason: null, category: 'UTILITY' });
    expect(r.text).not.toContain(TOKEN);
    // Switching off creates nothing.
    await call('PUT', `${SHOP}/messages`, { abandonedCart: false });
    expect(createTemplate).toHaveBeenCalledTimes(2);
  });

  test("phase 177: Meta's ready-made order message approved at once shows as sending and allows Send test", async () => {
    await connectedAccount();
    createTemplate.mockImplementation(async ({ body }) => ({
      id: body.name, status: body.library_template_name ? 'APPROVED' : 'PENDING', category: 'UTILITY',
    }));
    const r = await call('PUT', `${SHOP}/messages`, { orderConfirmation: true });
    expect(r.json.templates.orderConfirmation.status).toBe('APPROVED');
    expect((await call('POST', `${SHOP}/test`, { phone: PHONE })).status).toBe(200);
    expect(sendTemplate.mock.calls[0][0]).toMatchObject({
      name: 'srb_order_confirmed_ready_v1', language: 'en_US',
      components: [{ type: 'body', parameters: [{ type: 'text', text: 'there' }, { type: 'text', text: '#TEST' }] }],
    });
  });

  test("Meta refusing the template still saves the switch and shows Meta's reason", async () => {
    await connectedAccount();
    createTemplate.mockRejectedValue(new WhatsAppApiError(200, 'Permissions error'));
    const r = await call('PUT', `${SHOP}/messages`, { abandonedCart: true });
    expect(r.status).toBe(200);
    expect(r.json.messages.abandonedCart).toBe(true);
    expect(r.json.templates.abandonedCart).toMatchObject({ status: 'CREATE_FAILED', reason: 'Permissions error' });
  });

  test('switching the cart reminder on makes v1 and the photo version v2 (phase W7)', async () => {
    process.env.META_APP_ID = APP_ID;
    await connectedAccount();
    uploadTemplateMedia.mockResolvedValue('4::handle');
    createTemplate.mockResolvedValue({ id: '998877', status: 'PENDING', category: 'MARKETING' });
    const r = await call('PUT', `${SHOP}/messages`, { abandonedCart: true });
    expect(r.status).toBe(200);
    expect(createTemplate.mock.calls.map((c) => c[0].body.name)).toEqual(['srb_abandoned_cart_v1', 'srb_abandoned_cart_v2']);
    expect(uploadTemplateMedia.mock.calls[0][0]).toMatchObject({ appId: APP_ID, accessToken: TOKEN });
    // The screen still shows one cart reminder.
    expect(Object.keys(r.json.templates)).toEqual(['orderConfirmation', 'abandonedCart', 'orderShipped', 'orderArriving', 'orderDelivered']);
    expect(r.json.templates.abandonedCart).toEqual({ status: 'PENDING', reason: null, category: 'MARKETING' });
    expect(r.text).not.toContain(TOKEN);
  });
});

describe('GET status follows Meta review (phase W3)', () => {
  test('syncs template status from Meta for a connected shop', async () => {
    await connectedAccount({ messages: { orderConfirmation: true } });
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'order_confirmation', name: 'srb_order_confirmation_v1', language: 'en', status: 'PENDING', metaTemplateId: '1' });
    getTemplatesByName.mockResolvedValue([{ id: '1', name: 'srb_order_confirmation_v1', language: 'en', status: 'APPROVED', category: 'UTILITY' }]);
    const { json } = await call('GET', SHOP);
    expect(json.templates.orderConfirmation).toEqual({ status: 'APPROVED', reason: null, category: 'UTILITY' });
  });

  test('a slow Meta does not hold the screen: status answers with what is stored', async () => {
    await connectedAccount();
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'order_confirmation', name: 'srb_order_confirmation_v1', language: 'en', status: 'PENDING', metaTemplateId: '1' });
    getTemplatesByName.mockImplementation(() => new Promise(() => {}));
    const started = Date.now();
    const { json } = await call('GET', SHOP);
    expect(Date.now() - started).toBeLessThan(6000);
    expect(json.templates.orderConfirmation.status).toBe('PENDING');
  }, 10000);
});

describe('POST test', () => {
  const approve = (key, name) => WhatsAppTemplate.create({ shopDomain: SHOP, key, name, language: 'en', status: 'APPROVED', metaTemplateId: name });
  const approveOrder = () => approve('order_confirmation', 'srb_order_confirmation_v1');
  const params = () => sendTemplate.mock.calls[0][0].components[0].parameters.map((p) => p.text);

  test('sends our approved order confirmation with sample values (phase W4d) and logs a test row', async () => {
    await connectedAccount();
    await Store.collection.insertOne({ shopDomain: SHOP, shopName: 'Demo Store', currencyCode: 'INR' });
    await approve('abandoned_cart', 'srb_abandoned_cart_v1');
    await approveOrder();
    const r = await call('POST', `${SHOP}/test`, { phone: '98765 43210' });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ sent: true });
    expect(sendTemplate).toHaveBeenCalledWith(expect.objectContaining({
      phoneNumberId: PNID, accessToken: TOKEN, to: PHONE, name: 'srb_order_confirmation_v1', language: 'en',
    }));
    expect(params()).toEqual(['there', '#TEST', 'Demo Store', '₹1.00']);
    expect(await WhatsAppMessage.countDocuments({ shopDomain: SHOP, kind: 'test', status: 'sent' })).toBe(1);
  });

  test('uses the abandoned cart message when only that one is approved', async () => {
    await connectedAccount();
    await approve('abandoned_cart', 'srb_abandoned_cart_v1');
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'order_confirmation', name: 'srb_order_confirmation_v1', language: 'en', status: 'PENDING', metaTemplateId: '9' });
    expect((await call('POST', `${SHOP}/test`, { phone: PHONE })).status).toBe(200);
    expect(sendTemplate.mock.calls[0][0].name).toBe('srb_abandoned_cart_v1');
    expect(params()).toEqual(['there', 'a test item', 'beta', `https://${SHOP}/cart`]);
  });

  test('no approved message yet: one plain line, nothing sent', async () => {
    await connectedAccount();
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'order_confirmation', name: 'srb_order_confirmation_v1', language: 'en', status: 'PENDING', metaTemplateId: '9' });
    const r = await call('POST', `${SHOP}/test`, { phone: PHONE });
    expect(r.status).toBe(409);
    expect(r.json).toEqual({ error: 'Test available once Meta approves your messages', reason: 'no_template' });
    expect(sendTemplate).not.toHaveBeenCalled();
  });

  test.each([
    [131058, /only from Meta's test numbers/],
    [131026, /could not deliver to this number/],
    [131042, /payment method/],
    [130429, /Try again in a minute/],
    [132015, /low quality/],
  ])('Meta error %s in plain words', async (code, text) => {
    await connectedAccount();
    await approveOrder();
    sendTemplate.mockRejectedValueOnce(new WhatsAppApiError(code, `(#${code}) Something`, 400));
    const r = await call('POST', `${SHOP}/test`, { phone: PHONE });
    expect(r.status).toBe(502);
    expect(r.json.error).toMatch(text);
    expect(r.json.error).not.toMatch(/error \d/);
  });

  test("another error shows Meta's own reason when it gave one", async () => {
    await connectedAccount();
    await approveOrder();
    sendTemplate.mockRejectedValueOnce(new WhatsAppApiError(131999, '(#131999) Something', 400, null, { details: 'The recipient is on an old WhatsApp version.' }));
    const r = await call('POST', `${SHOP}/test`, { phone: PHONE });
    expect(r.json.error).toBe('Meta did not send the message: The recipient is on an old WhatsApp version.');
    sendTemplate.mockRejectedValueOnce(new WhatsAppApiError(131999, '(#131999) Something', 400));
    expect((await call('POST', `${SHOP}/test`, { phone: PHONE })).json.error).toBe('Meta did not send the message (error 131999).');
  });

  test('allows 5 test messages an hour', async () => {
    await connectedAccount();
    await WhatsAppMessage.create(Array.from({ length: 5 }, (_, i) => (
      { shopDomain: SHOP, phone: PHONE, kind: 'test', wamid: `w${i}`, status: 'sent' }
    )));
    const r = await call('POST', `${SHOP}/test`, { phone: PHONE });
    expect(r.status).toBe(429);
    expect(sendTemplate).not.toHaveBeenCalled();
  });

  test('plain errors: bad number, not connected, opted out, Meta test-number rule', async () => {
    expect((await call('POST', `${SHOP}/test`, { phone: '' })).status).toBe(400);
    expect((await call('POST', `${SHOP}/test`, { phone: PHONE })).json.error).toBe('Connect WhatsApp first.');
    await connectedAccount();
    await approveOrder();
    expect((await call('POST', `${SHOP}/test`, { phone: '12' })).status).toBe(400);

    await WhatsAppOptOut.create({ shopDomain: SHOP, phone: PHONE, source: 'reply_stop' });
    const stopped = await call('POST', `${SHOP}/test`, { phone: PHONE });
    expect(stopped.status).toBe(409);
    expect(stopped.json.error).toMatch(/replied STOP/);
    await WhatsAppOptOut.deleteMany({});

    sendTemplate.mockRejectedValueOnce(new WhatsAppApiError(131030, 'Recipient phone number not in allowed list', 400));
    const notAllowed = await call('POST', `${SHOP}/test`, { phone: PHONE });
    expect(notAllowed.status).toBe(502);
    expect(notAllowed.json.error).toMatch(/added as recipients/);
    expect(notAllowed.text).not.toContain(PHONE);
  });
});

describe('POST connect-token', () => {
  const body = { wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN };

  test('checks the number with Meta, subscribes webhooks and stores the token encrypted', async () => {
    const r = await call('POST', `${SHOP}/connect-token`, body);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ connected: true, webhookSubscribed: true });
    expect(r.text).not.toContain(TOKEN);
    expect(getWabaPhoneNumber).toHaveBeenCalledWith({ wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN });
    expect(subscribeApp).toHaveBeenCalledWith({ wabaId: WABA, accessToken: TOKEN });

    const raw = await mongoose.connection.collection('whatsappaccounts').findOne({ shopDomain: SHOP });
    expect(raw.status).toBe('connected');
    expect(raw.displayPhoneNumber).toBe('+1 555-645-8925');
    expect(raw.accessTokenEnc).not.toContain(TOKEN);
    expect(decryptSecret(raw.accessTokenEnc)).toBe(TOKEN);
    expect(raw.lastError).toBeNull();
  });

  test('rejects bad input before calling Meta', async () => {
    for (const bad of [
      { ...body, wabaId: 'abc' },
      { ...body, phoneNumberId: '1/2' },
      { ...body, accessToken: 'short' },
      { ...body, accessToken: 'has spaces in it but is long enough' },
      { ...body, accessToken: { $ne: null } },
    ]) {
      expect((await call('POST', `${SHOP}/connect-token`, bad)).status).toBe(400);
    }
    expect(getWabaPhoneNumber).not.toHaveBeenCalled();
  });

  test("says why Meta refused, and when the number isn't in the WABA", async () => {
    getWabaPhoneNumber.mockRejectedValueOnce(new WhatsAppApiError(190, 'Invalid OAuth access token.', 401));
    const expired = await call('POST', `${SHOP}/connect-token`, body);
    expect(expired.status).toBe(400);
    expect(expired.json.error).toMatch(/not valid or has expired/);

    getWabaPhoneNumber.mockResolvedValueOnce(null);
    const missing = await call('POST', `${SHOP}/connect-token`, body);
    expect(missing.status).toBe(400);
    expect(missing.json.error).toMatch(/not in this WhatsApp Business Account/);
    expect(await WhatsAppAccount.countDocuments()).toBe(0);
  });

  test('still connects when the webhook subscription fails, and says so', async () => {
    subscribeApp.mockRejectedValueOnce(new WhatsAppApiError(200, 'Permissions error', 403));
    const r = await call('POST', `${SHOP}/connect-token`, body);
    expect(r.json).toEqual({ connected: true, webhookSubscribed: false });
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.lastError).toMatch(/webhook subscription failed/);
  });

  test('a number already connected to another store is refused', async () => {
    await WhatsAppAccount.create({ shopDomain: OTHER, phoneNumberId: PNID, status: 'connected' });
    const r = await call('POST', `${SHOP}/connect-token`, body);
    expect(r.status).toBe(409);
    expect(await WhatsAppAccount.countDocuments({ shopDomain: SHOP })).toBe(0);
  });

  test('phase 176: a number its old store disconnected moves here', async () => {
    await WhatsAppAccount.create({ shopDomain: OTHER, wabaId: WABA, phoneNumberId: PNID, status: 'disconnected' });
    expect((await call('POST', `${SHOP}/connect-token`, body)).json).toMatchObject({ connected: true });
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).phoneNumberId).toBe(PNID);
    expect((await WhatsAppAccount.findOne({ shopDomain: OTHER }).lean()).phoneNumberId).toBeNull();
  });
});

describe('POST connect-embedded (phase W4)', () => {
  const body = { code: CODE, wabaId: WABA, phoneNumberId: PNID, flow: 'cloud' };
  const ENDS = new Date('2027-02-13T10:00:00Z');

  function setUpMeta() {
    process.env.META_APP_ID = APP_ID;
    process.env.WHATSAPP_ES_CONFIG_ID = CONFIG_ID;
    process.env.META_APP_SECRET = 'app-secret-for-tests';
  }

  test('GET offers the button only when the app id, configuration and secret are all set', async () => {
    process.env.META_APP_ID = APP_ID;
    process.env.WHATSAPP_ES_CONFIG_ID = CONFIG_ID;
    expect((await call('GET', SHOP)).json.embeddedSignup).toBeNull();
    process.env.META_APP_SECRET = 'app-secret-for-tests';
    const { json, text } = await call('GET', SHOP);
    expect(json.embeddedSignup).toEqual({
      appId: APP_ID, configId: CONFIG_ID, graphVersion: 'v25.0', redirectUri: 'https://app.shopireachboost.com/whatsapp-connected',
    });
    expect(text).not.toContain('app-secret-for-tests');
    process.env.WHATSAPP_ES_CONFIG_ID = 'not-a-number';
    expect((await call('GET', SHOP)).json.embeddedSignup).toBeNull();
  });

  test('is refused while Embedded Signup is not set up', async () => {
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(503);
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  test('swaps the code, checks the token and number, subscribes, registers and saves it encrypted', async () => {
    setUpMeta();
    debugToken.mockResolvedValueOnce({ appId: APP_ID, isValid: true, expiresAt: ENDS });
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ connected: true, webhookSubscribed: true, tokenExpiresAt: ENDS.toISOString() });
    expect(r.text).not.toContain(TOKEN);
    expect(exchangeCode).toHaveBeenCalledWith({
      code: CODE, appId: APP_ID, appSecret: 'app-secret-for-tests', redirectUri: 'https://app.shopireachboost.com/whatsapp-connected',
    });
    expect(debugToken).toHaveBeenCalledWith({ token: TOKEN, appId: APP_ID, appSecret: 'app-secret-for-tests' });
    expect(getWabaPhoneNumber).toHaveBeenCalledWith({ wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN });
    expect(subscribeApp).toHaveBeenCalledWith({ wabaId: WABA, accessToken: TOKEN });
    const pin = registerPhone.mock.calls[0][0].pin;
    expect(registerPhone).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN, pin });
    expect(pin).toMatch(/^\d{6}$/);

    const raw = await mongoose.connection.collection('whatsappaccounts').findOne({ shopDomain: SHOP });
    expect(raw).toMatchObject({ status: 'connected', connectedVia: 'embedded_signup', wabaId: WABA, phoneNumberId: PNID, lastError: null });
    expect(raw.tokenExpiresAt.toISOString()).toBe(ENDS.toISOString());
    expect(decryptSecret(raw.accessTokenEnc)).toBe(TOKEN);
    expect(raw.registrationPinEnc).not.toContain(pin);
    expect(decryptSecret(raw.registrationPinEnc)).toBe(pin);

    const status = await call('GET', SHOP);
    expect(status.json.account).toMatchObject({ status: 'connected', connectedVia: 'embedded_signup', tokenExpiresAt: ENDS.toISOString() });
    expect(status.text).not.toContain('registrationPinEnc');
    expect(status.text).not.toContain(pin);
  });

  test('phase 183, 185: the first connection starts with the messages about an order on and sends them to Meta', async () => {
    setUpMeta();
    expect((await call('POST', `${SHOP}/connect-embedded`, body)).json).toMatchObject({ connected: true });
    expect((await call('GET', SHOP)).json.messages).toEqual({
      orderConfirmation: true, orderShipped: true, orderArriving: true, orderDelivered: true, abandonedCart: false, backInStock: false,
    });
    const names = createTemplate.mock.calls.map((c) => c[0].body.name);
    expect(names).toEqual(expect.arrayContaining(['srb_order_confirmation_v1', 'srb_order_confirmation_v2', 'srb_order_shipped_v1', 'srb_order_arriving_v1', 'srb_order_delivered_v1']));
    expect(names.some((x) => x.includes('abandoned_cart'))).toBe(false);
  });

  test('phase 183: a seller who switched the order message off keeps it off after connecting again', async () => {
    setUpMeta();
    await WhatsAppAccount.create({ shopDomain: SHOP, wabaId: WABA, status: 'disconnected', messages: { orderConfirmation: false, abandonedCart: true } });
    expect((await call('POST', `${SHOP}/connect-embedded`, body)).json).toMatchObject({ connected: true });
    expect((await call('GET', SHOP)).json.messages).toMatchObject({ orderConfirmation: false, abandonedCart: true });
  });

  test('phase 176: a number its old store disconnected moves here with the PIN Meta knows', async () => {
    setUpMeta();
    await WhatsAppAccount.create({
      shopDomain: OTHER, wabaId: WABA, phoneNumberId: PNID, status: 'disconnected', registrationPinEnc: encryptSecret('135790'),
    });
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.json).toMatchObject({ connected: true });
    expect(r.text).not.toContain('135790');
    expect(registerPhone).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN, pin: '135790' });
    const old = await WhatsAppAccount.findOne({ shopDomain: OTHER }).lean();
    expect(old.phoneNumberId).toBeNull();
    expect(old.registrationPinEnc).toBeNull();
    const now = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(now.phoneNumberId).toBe(PNID);
    expect(decryptSecret(now.registrationPinEnc)).toBe('135790');
  });

  test('phase 176: a number another store still uses, in any state, is not taken from it', async () => {
    setUpMeta();
    for (const status of ['connected', 'in_review', 'needs_code', 'error']) {
      await WhatsAppAccount.deleteMany({});
      await WhatsAppAccount.create({ shopDomain: OTHER, wabaId: WABA, phoneNumberId: PNID, status });
      expect((await call('POST', `${SHOP}/connect-embedded`, body)).status).toBe(409);
      expect((await WhatsAppAccount.findOne({ shopDomain: OTHER }).lean()).phoneNumberId).toBe(PNID);
    }
    expect(registerPhone).not.toHaveBeenCalled();
  });

  test('a reconnect of the same number registers it again with the same PIN', async () => {
    setUpMeta();
    await connectedAccount({ connectedVia: 'embedded_signup', registrationPinEnc: encryptSecret('482913') });
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(registerPhone.mock.calls[0][0].pin).toBe('482913');
  });

  test('the WhatsApp Business app flow is not registered by us', async () => {
    setUpMeta();
    const r = await call('POST', `${SHOP}/connect-embedded`, { ...body, flow: 'business_app' });
    expect(r.status).toBe(200);
    expect(registerPhone).not.toHaveBeenCalled();
    const raw = await mongoose.connection.collection('whatsappaccounts').findOne({ shopDomain: SHOP });
    expect(raw.registrationPinEnc).toBeNull();
  });

  test("W4b: Meta saying the number is on the Business app stops registration, even without the popup's word", async () => {
    setUpMeta();
    getPhoneNumberPlatform.mockResolvedValueOnce({ onBizApp: true, platformType: 'CLOUD_API' });
    const r = await call('POST', `${SHOP}/connect-embedded`, { code: CODE });
    expect(r.status).toBe(200);
    expect(r.json.connected).toBe(true);
    expect(getPhoneNumberPlatform).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN });
    expect(registerPhone).not.toHaveBeenCalled();
    const raw = await mongoose.connection.collection('whatsappaccounts').findOne({ shopDomain: SHOP });
    expect(raw.status).toBe('connected');
    expect(raw.registrationPinEnc).toBeNull();
  });

  test('W4b: the popup already said Business app, so Meta is not asked again', async () => {
    setUpMeta();
    await call('POST', `${SHOP}/connect-embedded`, { ...body, flow: 'business_app' });
    expect(getPhoneNumberPlatform).not.toHaveBeenCalled();
  });

  test('W4b: Meta not answering the check keeps the popup flow and registers a new number', async () => {
    setUpMeta();
    getPhoneNumberPlatform.mockRejectedValueOnce(new WhatsAppApiError(100, 'Tried accessing nonexisting field', 400));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(registerPhone).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.map((c) => c.join(' ')).join('\n')).not.toContain(TOKEN);
    warn.mockRestore();
  });

  test('rejects bad input before calling Meta', async () => {
    setUpMeta();
    for (const bad of [
      { ...body, code: '' },
      { ...body, code: 'has spaces in the code here' },
      { ...body, code: { $ne: null } },
      { ...body, wabaId: 'abc' },
      { ...body, phoneNumberId: '../me' },
    ]) {
      expect((await call('POST', `${SHOP}/connect-embedded`, bad)).status).toBe(400);
    }
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  test('an expired or used code says to click again and saves nothing', async () => {
    setUpMeta();
    exchangeCode.mockRejectedValueOnce(new WhatsAppApiError(100, 'This authorization code has expired.', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/expired before it reached us/);
    expect(await WhatsAppAccount.countDocuments()).toBe(0);
  });

  test("a refused code swap logs and shows Meta's reason, never the code", async () => {
    setUpMeta();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    exchangeCode.mockRejectedValueOnce(new WhatsAppApiError(100, 'Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request', 400, 36008));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('Meta refused the sign-in: Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request (error 100/36008). Click Connect WhatsApp again.');
    const logged = warn.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).toContain(`code exchange refused for ${SHOP}: 100/36008 Error validating verification code`);
    expect(logged).not.toContain(CODE);
    expect(logged).not.toContain('app-secret-for-tests');
    warn.mockRestore();
    expect(await WhatsAppAccount.countDocuments()).toBe(0);
  });

  test('exchange errors: expired, already used, or Meta\'s reason with its numbers', () => {
    const { exchangeError } = router._helpers;
    expect(exchangeError(new WhatsAppApiError(100, 'This authorization code has expired.', 400, 36007))).toMatch(/expired before it reached us/);
    expect(exchangeError(new WhatsAppApiError(100, 'This authorization code has been used.', 400, 36009))).toBe('That Meta sign-in was already used. Click Connect WhatsApp again.');
    expect(exchangeError(new WhatsAppApiError(1, 'An unknown error has occurred.', 500))).toBe('Meta refused the sign-in: An unknown error has occurred (error 1). Click Connect WhatsApp again.');
    expect(exchangeError(new WhatsAppApiError(null, null))).toBe('Meta refused the sign-in. Click Connect WhatsApp again.');
  });

  test("a token issued to another app is refused", async () => {
    setUpMeta();
    debugToken.mockResolvedValueOnce({ appId: '999999999', isValid: true, expiresAt: null });
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(400);
    expect(getWabaPhoneNumber).not.toHaveBeenCalled();
    expect(await WhatsAppAccount.countDocuments()).toBe(0);
  });

  test('still connects when the token check fails (no end date known)', async () => {
    setUpMeta();
    debugToken.mockRejectedValueOnce(new WhatsAppApiError(190, 'Invalid app token', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).tokenExpiresAt).toBeNull();
  });

  test('a number not in the WABA, or taken by another store, is refused before subscribing', async () => {
    setUpMeta();
    getWabaPhoneNumber.mockResolvedValueOnce(null);
    expect((await call('POST', `${SHOP}/connect-embedded`, body)).status).toBe(400);
    await WhatsAppAccount.create({ shopDomain: OTHER, phoneNumberId: PNID, status: 'connected' });
    expect((await call('POST', `${SHOP}/connect-embedded`, body)).status).toBe(409);
    expect(subscribeApp).not.toHaveBeenCalled();
    expect(registerPhone).not.toHaveBeenCalled();
    expect(await WhatsAppAccount.countDocuments({ shopDomain: SHOP })).toBe(0);
  });

  test('a failed registration is saved as needing attention, with a plain reason', async () => {
    setUpMeta();
    registerPhone.mockRejectedValueOnce(new WhatsAppApiError(133005, 'Two step verification PIN Mismatch', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(502);
    expect(r.json.error).toMatch(/two-step verification PIN/);
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('error');
    expect(saved.lastError).toMatch(/two-step verification PIN/);
  });

  test('a token connect afterwards clears the Embedded Signup end date', async () => {
    setUpMeta();
    await connectedAccount({ connectedVia: 'embedded_signup', tokenExpiresAt: ENDS });
    const r = await call('POST', `${SHOP}/connect-token`, { wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN });
    expect(r.status).toBe(200);
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.tokenExpiresAt).toBeNull();
    expect(saved.connectedVia).toBe('token');
  });
});

describe('connect-embedded without the popup message (W4 fix)', () => {
  const codeOnly = { code: CODE, wabaId: '', phoneNumberId: '', flow: 'cloud' };
  const PN2 = '1469284262945450';
  const WABA2 = '2020202020202020';
  const num = (id) => ({ id, displayPhoneNumber: '+91 98765 00000', verifiedName: 'Shop' });

  beforeEach(() => {
    process.env.META_APP_ID = APP_ID;
    process.env.WHATSAPP_ES_CONFIG_ID = CONFIG_ID;
    process.env.META_APP_SECRET = 'app-secret-for-tests';
  });

  test('reads the shared account and its only number from the sign-in, then connects', async () => {
    const r = await call('POST', `${SHOP}/connect-embedded`, codeOnly);
    expect(r.status).toBe(200);
    expect(listPhoneNumbers).toHaveBeenCalledWith({ wabaId: WABA, accessToken: TOKEN });
    expect(getWabaPhoneNumber).toHaveBeenCalledWith({ wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN });
    expect(registerPhone.mock.calls[0][0]).toMatchObject({ phoneNumberId: PNID });
    const row = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(row).toMatchObject({ status: 'connected', wabaId: WABA, phoneNumberId: PNID, connectedVia: 'embedded_signup' });
  });

  test('a sign-in that shared no WhatsApp account says to use Edit settings and saves nothing', async () => {
    debugToken.mockResolvedValueOnce({ appId: APP_ID, isValid: true, expiresAt: null, wabaIds: [] });
    const r = await call('POST', `${SHOP}/connect-embedded`, codeOnly);
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('Meta did not share a WhatsApp Business account with us. Click Connect WhatsApp again, choose "Edit settings" in the Meta window and pick or create one.');
    expect(listPhoneNumbers).not.toHaveBeenCalled();
    expect(registerPhone).not.toHaveBeenCalled();
    expect(await WhatsAppAccount.countDocuments()).toBe(0);
  });

  test('when the token check fails there is nothing to read the account from', async () => {
    debugToken.mockRejectedValueOnce(new WhatsAppApiError(1, 'Temporary', 500));
    const r = await call('POST', `${SHOP}/connect-embedded`, codeOnly);
    expect(r.status).toBe(502);
    expect(r.json.error).toMatch(/Could not read your WhatsApp account from Meta/);
    expect(await WhatsAppAccount.countDocuments()).toBe(0);
  });

  test('an account without a number says to add one', async () => {
    listPhoneNumbers.mockResolvedValueOnce([]);
    const r = await call('POST', `${SHOP}/connect-embedded`, codeOnly);
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/has no phone number yet\. Click Connect WhatsApp again, choose "Edit settings" .* add your number/);
    expect(subscribeApp).not.toHaveBeenCalled();
  });

  test('several numbers: a reconnect keeps its own number, a first connect must pick one', async () => {
    listPhoneNumbers.mockResolvedValue([num(PN2), num(PNID)]);
    let r = await call('POST', `${SHOP}/connect-embedded`, codeOnly);
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/more than one number\. .*pick the number to use/);
    await connectedAccount({ status: 'disconnected', accessTokenEnc: null });
    r = await call('POST', `${SHOP}/connect-embedded`, codeOnly);
    expect(r.status).toBe(200);
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).phoneNumberId).toBe(PNID);
  });

  test("several shared accounts: the shop's own one first, else the newest", async () => {
    debugToken.mockResolvedValue({ appId: APP_ID, isValid: true, expiresAt: null, wabaIds: [WABA2, WABA] });
    await connectedAccount({ status: 'disconnected', accessTokenEnc: null });
    expect((await call('POST', `${SHOP}/connect-embedded`, codeOnly)).status).toBe(200);
    expect(listPhoneNumbers).toHaveBeenLastCalledWith({ wabaId: WABA, accessToken: TOKEN });
    await WhatsAppAccount.deleteMany({});
    expect((await call('POST', `${SHOP}/connect-embedded`, codeOnly)).status).toBe(200);
    expect(listPhoneNumbers).toHaveBeenLastCalledWith({ wabaId: WABA2, accessToken: TOKEN });
  });

  test('a popup message with the account but no number uses that account', async () => {
    debugToken.mockResolvedValueOnce({ appId: APP_ID, isValid: true, expiresAt: null, wabaIds: [WABA2] });
    const r = await call('POST', `${SHOP}/connect-embedded`, { ...codeOnly, wabaId: WABA });
    expect(r.status).toBe(200);
    expect(listPhoneNumbers).toHaveBeenCalledWith({ wabaId: WABA, accessToken: TOKEN });
  });

  test('a popup message with both ids does not list numbers', async () => {
    const r = await call('POST', `${SHOP}/connect-embedded`, { ...codeOnly, wabaId: WABA, phoneNumberId: PNID });
    expect(r.status).toBe(200);
    expect(listPhoneNumbers).not.toHaveBeenCalled();
  });
});

describe('a different WhatsApp account starts with fresh templates (W4 fix)', () => {
  const NEW_WABA = '2020202020202020';
  const tpl = (key, status, id) => ({
    shopDomain: SHOP, key, name: `srb_${key}_v1`, language: 'en', status, metaTemplateId: id,
  });

  beforeEach(async () => {
    process.env.META_APP_ID = APP_ID;
    process.env.WHATSAPP_ES_CONFIG_ID = CONFIG_ID;
    process.env.META_APP_SECRET = 'app-secret-for-tests';
    await connectedAccount({ messages: { orderConfirmation: true, abandonedCart: false } });
    await WhatsAppTemplate.create([tpl('order_confirmation', 'APPROVED', '111'), tpl('abandoned_cart', 'APPROVED', '222')]);
    createTemplate.mockResolvedValue({ id: '5551', status: 'PENDING', category: 'UTILITY' });
  });

  test('Connect WhatsApp with a new account forgets the old approvals and adds the templates that are on', async () => {
    const r = await call('POST', `${SHOP}/connect-embedded`, { code: CODE, wabaId: NEW_WABA, phoneNumberId: PNID, flow: 'cloud' });
    expect(r.status).toBe(200);
    expect(createTemplate.mock.calls.map((c) => c[0].body.name)).toEqual(['srb_order_confirmation_v1', 'srb_order_confirmation_v2', 'srb_order_confirmed_ready_v1']);
    expect(createTemplate.mock.calls[0][0]).toMatchObject({ wabaId: NEW_WABA, accessToken: TOKEN });
    const rows = await WhatsAppTemplate.find({ shopDomain: SHOP }).lean();
    expect(rows.map((t) => [t.key, t.status, t.metaTemplateId])).toEqual([
      ['order_confirmation', 'PENDING', '5551'], ['order_confirmation_image', 'PENDING', '5551'], ['order_confirmation_library', 'PENDING', '5551'],
    ]);
    const { json } = await call('GET', SHOP);
    expect(json.templates.orderConfirmation.status).toBe('PENDING');
    expect(json.templates.abandonedCart.status).toBe('NOT_CREATED');
  });

  test('a reconnect to the same account keeps the approved templates', async () => {
    const r = await call('POST', `${SHOP}/connect-embedded`, { code: CODE, wabaId: WABA, phoneNumberId: PNID, flow: 'cloud' });
    expect(r.status).toBe(200);
    // Only the one this store never had: the order message with photo and buttons (phase 182).
    expect(createTemplate.mock.calls.map((c) => c[0].body.name)).toEqual(['srb_order_confirmation_v2']);
    const rows = await WhatsAppTemplate.find({ shopDomain: SHOP }).sort({ key: 1 }).lean();
    expect(rows.map((t) => [t.key, t.status])).toEqual([['abandoned_cart', 'APPROVED'], ['order_confirmation', 'APPROVED'], ['order_confirmation_image', 'PENDING']]);
  });

  test('a token for another account does the same', async () => {
    const r = await call('POST', `${SHOP}/connect-token`, { wabaId: NEW_WABA, phoneNumberId: PNID, accessToken: TOKEN });
    expect(r.status).toBe(200);
    expect(createTemplate.mock.calls[0][0]).toMatchObject({ wabaId: NEW_WABA });
    expect(await WhatsAppTemplate.countDocuments({ shopDomain: SHOP, status: 'APPROVED' })).toBe(0);
  });

  test('a new account whose number failed to register forgets the old approvals but adds nothing yet', async () => {
    registerPhone.mockRejectedValueOnce(new WhatsAppApiError(133005, 'Two step verification PIN Mismatch', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, { code: CODE, wabaId: NEW_WABA, phoneNumberId: PNID, flow: 'cloud' });
    expect(r.status).toBe(502);
    expect(createTemplate).not.toHaveBeenCalled();
    expect(await WhatsAppTemplate.countDocuments({ shopDomain: SHOP })).toBe(0);
  });

  test('Meta refusing the new template still connects, with the reason on the template', async () => {
    createTemplate.mockRejectedValueOnce(new WhatsAppApiError(100, 'Invalid parameter', 400));
    getTemplatesByName.mockResolvedValueOnce([]);
    const r = await call('POST', `${SHOP}/connect-embedded`, { code: CODE, wabaId: NEW_WABA, phoneNumberId: PNID, flow: 'cloud' });
    expect(r.status).toBe(200);
    const row = await WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'order_confirmation' }).lean();
    expect(row.status).toBe('CREATE_FAILED');
  });
});

describe('POST disconnect', () => {
  test('deletes the token and keeps the row as disconnected', async () => {
    await connectedAccount();
    const r = await call('POST', `${SHOP}/disconnect`, {});
    expect(r.json).toEqual({ disconnected: true });
    const raw = await mongoose.connection.collection('whatsappaccounts').findOne({ shopDomain: SHOP });
    expect(raw.status).toBe('disconnected');
    expect(raw.accessTokenEnc).toBeNull();
    expect((await call('GET', SHOP)).json.account.status).toBe('disconnected');
  });
});

describe('helpers', () => {
  test('beta list is trimmed and lower-cased', () => {
    process.env.WHATSAPP_BETA_SHOPS = ' A.myshopify.com,,b.myshopify.com ';
    expect([...router._helpers.betaShops()]).toEqual(['a.myshopify.com', 'b.myshopify.com']);
  });

  test('signup PINs are 6 digits and vary', () => {
    const pins = new Set(Array.from({ length: 20 }, () => router._helpers.newPin()));
    for (const p of pins) expect(p).toMatch(/^\d{6}$/);
    expect(pins.size).toBeGreaterThan(1);
  });
});

describe('number verification by SMS code (phase W4c)', () => {
  const body = { code: CODE, wabaId: WABA, phoneNumberId: PNID, flow: 'cloud' };
  const SMS = '482913';
  const REG_FAILED = 'Meta did not finish setting up this number (error 100). Connect again.';

  function setUpMeta() {
    process.env.META_APP_ID = APP_ID;
    process.env.WHATSAPP_ES_CONFIG_ID = CONFIG_ID;
    process.env.META_APP_SECRET = 'app-secret-for-tests';
  }

  async function waitingAccount(extra = {}) {
    return connectedAccount({
      status: 'needs_code', connectedVia: 'embedded_signup', registrationPinEnc: encryptSecret('246810'),
      displayPhoneNumber: '+91 98988 16322', codeSentAt: new Date(), codeSends: [new Date(Date.now() - 60 * 1000)],
      codeTries: 0, ...extra,
    });
  }

  function logs(spy) {
    return spy.mock.calls.map((c) => c.join(' ')).join('\n');
  }

  test('an unverified number gets an SMS code instead of a refused registration', async () => {
    setUpMeta();
    getCodeVerificationStatus.mockResolvedValueOnce('NOT_VERIFIED');
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ needsCode: true, codeSent: true, displayPhoneNumber: '+1 555-645-8925' });
    expect(registerPhone).not.toHaveBeenCalled();
    expect(requestVerificationCode).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN });
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('needs_code');
    expect(saved.lastError).toBeNull();
    expect(decryptSecret(saved.accessTokenEnc)).toBe(TOKEN);
    expect(decryptSecret(saved.registrationPinEnc)).toMatch(/^\d{6}$/);
    expect(saved.codeSentAt).toBeInstanceOf(Date);
    expect(saved.codeSends).toHaveLength(1);
    const { json, text } = await call('GET', SHOP);
    expect(json.account.status).toBe('needs_code');
    expect(json.account.verify).toMatchObject({ phone: '+1 •••• 8925', codeSent: true });
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain('registrationPinEnc');
  });

  test("Meta's 133006 on register also leads to a code", async () => {
    setUpMeta();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    registerPhone.mockRejectedValueOnce(new WhatsAppApiError(133006, 'Phone number needs to be verified before registering', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(r.json.needsCode).toBe(true);
    expect(requestVerificationCode).toHaveBeenCalledTimes(1);
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('needs_code');
    warn.mockRestore();
  });

  test('the status check failing keeps the old flow: register and connect', async () => {
    setUpMeta();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    getCodeVerificationStatus.mockRejectedValueOnce(new WhatsAppApiError(100, 'Unknown field', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(r.json.connected).toBe(true);
    expect(registerPhone).toHaveBeenCalledTimes(1);
    expect(requestVerificationCode).not.toHaveBeenCalled();
    expect(logs(warn)).toContain(`number verification check failed for ${SHOP}`);
    warn.mockRestore();
  });

  test("a registration failure logs Meta's details, never the token", async () => {
    setUpMeta();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    registerPhone.mockRejectedValueOnce(new WhatsAppApiError(100, '(#100) Invalid parameter', 400, null, { details: 'Some detail from Meta' }));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(502);
    expect(logs(warn)).toContain('(#100) Invalid parameter (Some detail from Meta)');
    expect(logs(warn)).not.toContain(TOKEN);
    warn.mockRestore();
  });

  test('a code Meta could not send: saved as waiting, error shown, page offers Send code', async () => {
    setUpMeta();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    getCodeVerificationStatus.mockResolvedValueOnce('EXPIRED');
    requestVerificationCode.mockRejectedValueOnce(new WhatsAppApiError(4, 'Too many calls', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(429);
    expect(r.json).toEqual({ needsCode: true, error: 'Meta has sent too many codes to this number. Try again later.' });
    const { json } = await call('GET', SHOP);
    expect(json.account.status).toBe('needs_code');
    expect(json.account.verify).toEqual({ phone: '+1 •••• 8925', codeSent: false, codeSentAt: null });
    warn.mockRestore();
  });

  test('the right code registers the number with the saved PIN and connects it', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await waitingAccount({ messages: { orderConfirmation: true } });
    const r = await call('POST', `${SHOP}/verify-code`, { code: '482 913' });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ connected: true, webhookSubscribed: true });
    expect(verifyPhoneCode).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN, code: SMS });
    expect(registerPhone).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN, pin: '246810' });
    expect(subscribeApp).toHaveBeenCalledWith({ wabaId: WABA, accessToken: TOKEN });
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('connected');
    expect(saved.codeSentAt).toBeNull();
    expect(saved.lastError).toBeNull();
    expect(createTemplate).toHaveBeenCalled(); // the message that is on gets its template
    const { json } = await call('GET', SHOP);
    expect(json.account.verify).toBeUndefined();
    expect(logs(log)).not.toContain(SMS);
    log.mockRestore();
  });

  test('a wrong or expired code: plain text, try counted, code never logged', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await waitingAccount();
    verifyPhoneCode.mockRejectedValueOnce(new WhatsAppApiError(136025, `Code ${SMS} couldn't be verified`, 400));
    let r = await call('POST', `${SHOP}/verify-code`, { code: SMS });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe("That code didn't work. Check the SMS and try again.");
    verifyPhoneCode.mockRejectedValueOnce(new WhatsAppApiError(136025, 'The code has expired', 400));
    r = await call('POST', `${SHOP}/verify-code`, { code: SMS });
    expect(r.json.error).toBe('That code has expired. Click Resend code.');
    expect(registerPhone).not.toHaveBeenCalled();
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('needs_code');
    expect(saved.codeTries).toBe(2);
    expect(logs(warn)).not.toContain(SMS);
    expect(logs(warn)).toContain('[code]');
    warn.mockRestore();
  });

  test('five wrong codes stop the checks until a new code is sent', async () => {
    await waitingAccount({ codeTries: 5 });
    const r = await call('POST', `${SHOP}/verify-code`, { code: SMS });
    expect(r.status).toBe(429);
    expect(r.json.error).toBe('Too many wrong codes. Click Resend code.');
    expect(verifyPhoneCode).not.toHaveBeenCalled();
  });

  test('a bad code format, or no code sent, never reaches Meta', async () => {
    expect((await call('POST', `${SHOP}/verify-code`, { code: '12345' })).status).toBe(400);
    expect((await call('POST', `${SHOP}/verify-code`, { code: 123456 })).status).toBe(400);
    const r = await call('POST', `${SHOP}/verify-code`, { code: SMS });
    expect(r.status).toBe(409);
    await waitingAccount({ codeSentAt: null });
    expect((await call('POST', `${SHOP}/verify-code`, { code: SMS })).status).toBe(409);
    expect(verifyPhoneCode).not.toHaveBeenCalled();
  });

  test('a registration that fails after the code is saved as needing attention, with no Send code (W4d)', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await waitingAccount();
    registerPhone.mockRejectedValueOnce(new WhatsAppApiError(100, '(#100) Invalid parameter', 400));
    const r = await call('POST', `${SHOP}/verify-code`, { code: SMS });
    expect(r.status).toBe(502);
    expect(r.json.error).toBe(REG_FAILED);
    const { json } = await call('GET', SHOP);
    expect(json.account.status).toBe('error');
    expect(json.account.verify).toBeUndefined();
    warn.mockRestore();
  });

  test('resend: 30 seconds apart and 5 a day', async () => {
    await waitingAccount({ codeSends: [new Date(Date.now() - 10 * 1000)] });
    getCodeVerificationStatus.mockResolvedValue('NOT_VERIFIED');
    let r = await call('POST', `${SHOP}/resend-code`, {});
    expect(r.status).toBe(429);
    expect(r.json.error).toBe('Wait 30 seconds before asking for another code.');
    expect(requestVerificationCode).not.toHaveBeenCalled();

    const old = (m) => new Date(Date.now() - m * 60 * 1000);
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { codeSends: [old(25 * 60), old(50), old(40), old(30)], codeTries: 3 } });
    r = await call('POST', `${SHOP}/resend-code`, {});
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ needsCode: true, codeSent: true, displayPhoneNumber: '+91 98988 16322' });
    let saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.codeSends).toHaveLength(4); // the one older than a day dropped, the new one added
    expect(saved.codeTries).toBe(0);

    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { codeSends: [old(60), old(50), old(40), old(30), old(20)] } });
    r = await call('POST', `${SHOP}/resend-code`, {});
    expect(r.status).toBe(429);
    expect(r.json.error).toBe('You can ask for 5 codes a day. Try again tomorrow.');
    expect(requestVerificationCode).toHaveBeenCalledTimes(1);
    saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.codeSends).toHaveLength(5);
  });

  test("a registration that failed before W4d gets no Send code: the poller sorts it (W4d)", async () => {
    await connectedAccount({
      status: 'error', connectedVia: 'embedded_signup', registrationPinEnc: encryptSecret('246810'),
      displayPhoneNumber: '+91 98988 16322', lastError: REG_FAILED,
    });
    const { json } = await call('GET', SHOP);
    expect(json.account.status).toBe('error');
    expect(json.account.verify).toBeUndefined();
    expect((await call('POST', `${SHOP}/resend-code`, {})).status).toBe(409);
    expect(requestVerificationCode).not.toHaveBeenCalled();
    expect(registerPhone).not.toHaveBeenCalled();
  });

  test('Send code on a number Meta already verified registers it at once', async () => {
    await waitingAccount({ codeSentAt: null, codeSends: [] });
    getCodeVerificationStatus.mockResolvedValueOnce('VERIFIED');
    const r = await call('POST', `${SHOP}/resend-code`, {});
    expect(r.status).toBe(200);
    expect(r.json.connected).toBe(true);
    expect(requestVerificationCode).not.toHaveBeenCalled();
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('connected');
  });

  test("Meta's 136024 (already verified) on a code request registers too", async () => {
    await waitingAccount();
    getCodeVerificationStatus.mockResolvedValueOnce('NOT_VERIFIED');
    requestVerificationCode.mockRejectedValueOnce(new WhatsAppApiError(136024, 'Phone number already verified', 400));
    const r = await call('POST', `${SHOP}/resend-code`, {});
    expect(r.status).toBe(200);
    expect(r.json.connected).toBe(true);
  });

  test('no code is offered for a connected number, a token error or a disconnected account', async () => {
    await connectedAccount({ connectedVia: 'embedded_signup', registrationPinEnc: encryptSecret('246810') });
    expect((await call('GET', SHOP)).json.account.verify).toBeUndefined();
    expect((await call('POST', `${SHOP}/resend-code`, {})).status).toBe(409);
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status: 'error', lastError: 'Access token is no longer valid' } });
    expect((await call('GET', SHOP)).json.account.verify).toBeUndefined();
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status: 'needs_code', accessTokenEnc: null } });
    expect((await call('POST', `${SHOP}/resend-code`, {})).status).toBe(409);
    expect(requestVerificationCode).not.toHaveBeenCalled();
  });

  test('beta gate and store owner on the new routes', async () => {
    process.env.WHATSAPP_BETA_SHOPS = '';
    expect((await call('POST', `${SHOP}/verify-code`, { code: SMS })).status).toBe(404);
    expect((await call('POST', `${SHOP}/resend-code`, {})).status).toBe(404);
    process.env.WHATSAPP_BETA_SHOPS = SHOP;
    expect((await call('POST', `${OTHER}/verify-code`, { code: SMS })).status).toBe(403);
    expect((await call('POST', `${OTHER}/resend-code`, {})).status).toBe(403);
  });

  test('helpers: masked phone and plain code errors', () => {
    const { maskPhone, codeError } = router._helpers;
    expect(maskPhone('+91 98988 16322')).toBe('+91 •••• 6322');
    expect(maskPhone('15551234567')).toBe('•••• 4567');
    expect(maskPhone('')).toBe('your number');
    expect(codeError(new WhatsAppApiError(190, 'Session expired', 401), 'send')[1]).toMatch(/Connect WhatsApp again/);
    expect(codeError(new WhatsAppApiError(131000, 'Something went wrong', 500), 'send')).toEqual([502, 'Meta could not send the code (error 131000). Try again.']);
    expect(codeError(new WhatsAppApiError(1, 'Boom', 500), 'verify')).toEqual([502, 'Meta could not check the code. Try again.']);
    expect(codeError(new WhatsAppApiError(136025, 'x', 400, null, { details: 'Too many attempts' }), 'verify')[0]).toBe(429);
  });
});

describe("Meta's review hold on a new WhatsApp account (phase W4d)", () => {
  const body = { code: CODE, wabaId: WABA, phoneNumberId: PNID, flow: 'cloud' };
  const HOLD_EN = 'Phone not linked to WABA - Unverified WABA: Your WhatsApp Business account is not verified.';
  // Meta writes the reason in the seller's Facebook language; "WABA" stays in English.
  const HOLD_GU = 'WABA સાથે ફોન લિંક થઈ શક્યો નહિ - ખાતરી કર્યા વગરનું WABA';

  function setUpMeta() {
    process.env.META_APP_ID = APP_ID;
    process.env.WHATSAPP_ES_CONFIG_ID = CONFIG_ID;
    process.env.META_APP_SECRET = 'app-secret-for-tests';
  }

  function logs(spy) {
    return spy.mock.calls.map((c) => c.join(' ')).join('\n');
  }

  test('an account Meta is reviewing is saved as in_review without spending a registration', async () => {
    setUpMeta();
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    getWabaReviewStatus.mockResolvedValueOnce('PENDING');
    const before = Date.now();
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(202);
    expect(r.json).toEqual({ inReview: true });
    expect(getWabaReviewStatus).toHaveBeenCalledWith({ wabaId: WABA, accessToken: TOKEN });
    expect(registerPhone).not.toHaveBeenCalled();
    expect(subscribeApp).toHaveBeenCalledTimes(1); // subscribed, so Meta's review webhook reaches us
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('in_review');
    expect(saved.lastError).toBeNull();
    expect(saved.reviewStatus).toBe('PENDING');
    expect(decryptSecret(saved.accessTokenEnc)).toBe(TOKEN);
    expect(decryptSecret(saved.registrationPinEnc)).toMatch(/^\d{6}$/);
    expect(saved.reviewCheckAt.getTime()).toBeGreaterThanOrEqual(before + 59 * 60 * 1000);
    const { json, text } = await call('GET', SHOP);
    expect(json.account.status).toBe('in_review');
    expect(json.account.lastError).toBeNull();
    expect(json.account.verify).toBeUndefined();
    expect(text).not.toContain(TOKEN);
    expect(logs(log)).not.toContain(TOKEN);
    log.mockRestore();
  });

  test.each([['English', HOLD_EN], ["the seller's language", HOLD_GU]])(
    "Meta's #100 Unverified WABA on register (%s) holds the account instead of failing it",
    async (_lang, details) => {
      setUpMeta();
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      registerPhone.mockRejectedValueOnce(new WhatsAppApiError(100, '(#100) Invalid parameter', 400, null, { details }));
      const r = await call('POST', `${SHOP}/connect-embedded`, body);
      expect(r.status).toBe(202);
      expect(r.json).toEqual({ inReview: true });
      const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
      expect(saved.status).toBe('in_review');
      expect(saved.reviewStatus).toBe('APPROVED');
      expect(saved.registerTries).toHaveLength(1);
      expect(requestVerificationCode).not.toHaveBeenCalled();
      warn.mockRestore();
    }
  );

  test("any other registration failure shows Meta's own reason instead of the error number", async () => {
    setUpMeta();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    registerPhone.mockRejectedValueOnce(
      new WhatsAppApiError(100, '(#100) Invalid parameter', 400, null, { userMsg: 'The display name was rejected.' })
    );
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(502);
    expect(r.json.error).toBe('Meta did not finish setting up this number: The display name was rejected. Connect again.');
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('error');
    expect(saved.reviewStatus).toBe('APPROVED'); // set: the poller does not take it as an old (pre-W4d) error
    warn.mockRestore();
  });

  test('an account Meta rejected fails with a plain reason, no registration', async () => {
    setUpMeta();
    getWabaReviewStatus.mockResolvedValueOnce('REJECTED');
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(409);
    expect(r.json.error).toMatch(/^Meta did not approve this WhatsApp account/);
    expect(registerPhone).not.toHaveBeenCalled();
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('error');
  });

  test("Meta's review check failing keeps the old flow: register and connect", async () => {
    setUpMeta();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    getWabaReviewStatus.mockRejectedValueOnce(new WhatsAppApiError(100, 'Unknown field', 400));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ connected: true, webhookSubscribed: true });
    expect(registerPhone).toHaveBeenCalledTimes(1);
    expect(logs(warn)).toContain(`account review check failed for ${SHOP}`);
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('connected');
    expect(saved.reviewStatus).toBe('UNKNOWN');
    expect(saved.reviewCheckAt).toBeNull();
    warn.mockRestore();
  });

  test('a right code on an account Meta is reviewing holds it too', async () => {
    await connectedAccount({
      status: 'needs_code', connectedVia: 'embedded_signup', registrationPinEnc: encryptSecret('246810'),
      codeSentAt: new Date(), codeTries: 0,
    });
    getWabaReviewStatus.mockResolvedValueOnce('DEFERRED');
    const r = await call('POST', `${SHOP}/verify-code`, { code: '482913' });
    expect(r.status).toBe(202);
    expect(r.json).toEqual({ inReview: true });
    expect(registerPhone).not.toHaveBeenCalled();
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('in_review');
    expect(decryptSecret(saved.registrationPinEnc)).toBe('246810');
    expect(saved.codeSentAt).toBeNull();
  });

  test('a held account gets no Send code and no code check', async () => {
    await connectedAccount({ status: 'in_review', connectedVia: 'embedded_signup', registrationPinEnc: encryptSecret('246810') });
    expect((await call('POST', `${SHOP}/resend-code`, {})).status).toBe(409);
    expect((await call('POST', `${SHOP}/verify-code`, { code: '482913' })).status).toBe(409);
    expect(requestVerificationCode).not.toHaveBeenCalled();
    expect(verifyPhoneCode).not.toHaveBeenCalled();
  });

  test('registerError: Meta text first, the error number only when Meta says nothing more', () => {
    const { registerError } = router._helpers;
    expect(registerError(new WhatsAppApiError(100, '(#100) Invalid parameter', 400))).toBe(
      'Meta did not finish setting up this number (error 100). Connect again.'
    );
    expect(registerError(new WhatsAppApiError(100, '(#100) Invalid parameter', 400, null, { details: 'Bad thing.' }))).toBe(
      'Meta did not finish setting up this number: Bad thing. Connect again.'
    );
    expect(registerError(new WhatsAppApiError(133016, 'Rate limit', 400))).toMatch(/10 setup tries/);
    expect(registerError(new WhatsAppApiError(133005, 'PIN mismatch', 400))).toMatch(/two-step verification PIN/);
  });
});

describe('Meta slow to register the number (phase W4d)', () => {
  const body = { code: CODE, wabaId: WABA, phoneNumberId: PNID, flow: 'cloud' };
  const SLOW = new WhatsAppApiError(null, 'timeout of 60000ms exceeded', null, null, { timedOut: true });

  function setUpMeta() {
    process.env.META_APP_ID = APP_ID;
    process.env.WHATSAPP_ES_CONFIG_ID = CONFIG_ID;
    process.env.META_APP_SECRET = 'app-secret-for-tests';
  }

  afterEach(() => router._helpers.setRegisterWait(15000));

  test('a register call that timed out but worked on Meta\'s side is saved as connected', async () => {
    setUpMeta();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    registerPhone.mockRejectedValueOnce(SLOW);
    getPhoneNumberStatus.mockResolvedValueOnce('CONNECTED');
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ connected: true, webhookSubscribed: true });
    expect(getPhoneNumberStatus).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN });
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('connected');
    expect(saved.lastError).toBeNull();
    expect(saved.settingUpSince).toBeNull();
  });

  test('a timeout with the number not connected yet: no error, the poller looks again in 2 minutes', async () => {
    setUpMeta();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    registerPhone.mockRejectedValueOnce(SLOW);
    const before = Date.now();
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(202);
    expect(r.json).toEqual({ settingUp: true });
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('in_review');
    expect(saved.lastError).toBeNull();
    expect(saved.registerAsap).toBe(true);
    expect(saved.settingUpSince).toBeInstanceOf(Date);
    expect(saved.reviewCheckAt.getTime()).toBeGreaterThanOrEqual(before + 2 * 60 * 1000 - 1000);
    expect(saved.reviewCheckAt.getTime()).toBeLessThan(before + 3 * 60 * 1000);
    expect(decryptSecret(saved.accessTokenEnc)).toBe(TOKEN);
    const { json, text } = await call('GET', SHOP);
    expect(json.account).toMatchObject({ status: 'in_review', settingUp: true, lastError: null });
    expect(text).not.toMatch(/did not finish setting up/);
  });

  test('a register call longer than the admin waits: answers "setting up" and finishes by itself', async () => {
    setUpMeta();
    router._helpers.setRegisterWait(50);
    registerPhone.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(true), 400)));
    const r = await call('POST', `${SHOP}/connect-embedded`, body);
    expect(r.status).toBe(202);
    expect(r.json).toEqual({ settingUp: true });
    expect((await call('GET', SHOP)).json.account).toMatchObject({ status: 'in_review', settingUp: true });
    await new Promise((resolve) => setTimeout(resolve, 600));
    const { json } = await call('GET', SHOP);
    expect(json.account.status).toBe('connected');
    expect(json.account.settingUp).toBeUndefined();
  });

  test('a slow register after the SMS code is not an error either', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await connectedAccount({
      status: 'needs_code', connectedVia: 'embedded_signup', registrationPinEnc: encryptSecret('246810'),
      codeSentAt: new Date(), codeTries: 0,
    });
    registerPhone.mockRejectedValueOnce(SLOW);
    const r = await call('POST', `${SHOP}/verify-code`, { code: '482913' });
    expect(r.status).toBe(202);
    expect(r.json).toEqual({ settingUp: true });
    const saved = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(saved.status).toBe('in_review');
    expect(decryptSecret(saved.registrationPinEnc)).toBe('246810');
  });
});

describe('COD form OTP template on connect (W6a)', () => {
  const CodOtpSettings = require('../models/CodOtpSettings');

  test('connecting WhatsApp with COD OTP on adds the OTP template', async () => {
    await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all' });
    const r = await call('POST', `${SHOP}/connect-token`, { wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN });
    expect(r.status).toBe(200);
    const names = createTemplate.mock.calls.map((c) => c[0].body.name);
    expect(names).toContain('srb_cod_otp_v1');
    expect((await WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'cod_otp' }).lean()).language).toBe('en_US');
  });

  test('with COD OTP off it is not added', async () => {
    const r = await call('POST', `${SHOP}/connect-token`, { wabaId: WABA, phoneNumberId: PNID, accessToken: TOKEN });
    expect(r.status).toBe(200);
    expect(createTemplate.mock.calls.map((c) => c[0].body.name)).not.toContain('srb_cod_otp_v1');
  });
});
