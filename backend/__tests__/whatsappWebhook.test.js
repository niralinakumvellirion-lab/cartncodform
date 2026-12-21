process.env.META_APP_SECRET = 'meta_app_secret';
process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'verify_me_123';

const crypto = require('crypto');
const http = require('http');
const express = require('express');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const Profile = require('../models/Profile');
const webhookRouter = require('../routes/whatsappWebhook');

const SHOP = 'hook-shop.myshopify.com';
const PNID = '1469284262945449';
const WABA = '1920206902685580';
const PHONE = '+919876543210';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  // Same body capture as server.js.
  const app = express();
  app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } }));
  app.use('/api/meta/whatsapp', webhookRouter);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}/api/meta/whatsapp/webhook`;
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: WABA, phoneNumberId: PNID, accessTokenEnc: 'x.y.z', status: 'connected',
  });
});

afterEach(() => jest.restoreAllMocks());

function sign(raw, secret = process.env.META_APP_SECRET) {
  return `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
}

function post(body, { signature } = {}) {
  const raw = JSON.stringify(body);
  const headers = { 'Content-Type': 'application/json' };
  const sig = signature === undefined ? sign(raw) : signature;
  if (sig) headers['X-Hub-Signature-256'] = sig;
  return fetch(base, { method: 'POST', headers, body: raw });
}

function messagesEvent(value, phoneNumberId = PNID) {
  return {
    object: 'whatsapp_business_account',
    entry: [{ id: WABA, changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: phoneNumberId }, ...value } }] }],
  };
}

const status = (id, s, extra = {}) => messagesEvent({ statuses: [{ id, status: s, timestamp: '1765700000', recipient_id: '919876543210', ...extra }] });
const reply = (msg, phoneNumberId) => messagesEvent({ messages: [{ from: '919876543210', id: 'wamid.in', timestamp: '1765700000', ...msg }] }, phoneNumberId);
const text = (body, phoneNumberId) => reply({ type: 'text', text: { body } }, phoneNumberId);

describe('GET /webhook (Meta subscription check)', () => {
  const q = (p) => fetch(`${base}?${new URLSearchParams(p)}`);

  test('echoes the challenge for the right token', async () => {
    const r = await q({ 'hub.mode': 'subscribe', 'hub.verify_token': 'verify_me_123', 'hub.challenge': '1158201444' });
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('1158201444');
  });

  test.each([
    ['a wrong token', { 'hub.mode': 'subscribe', 'hub.verify_token': 'nope', 'hub.challenge': '1' }],
    ['a wrong mode', { 'hub.mode': 'unsubscribe', 'hub.verify_token': 'verify_me_123', 'hub.challenge': '1' }],
    ['a challenge with markup', { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify_me_123', 'hub.challenge': '<script>' }],
  ])('403 for %s', async (_l, p) => {
    expect((await q(p)).status).toBe(403);
  });
});

describe('POST /webhook signature', () => {
  test('401 without a signature, nothing changes', async () => {
    await WhatsAppMessage.create({ shopDomain: SHOP, phone: PHONE, wamid: 'wamid.1', status: 'sent' });
    const r = await post(status('wamid.1', 'read'), { signature: null });
    expect(r.status).toBe(401);
    expect((await WhatsAppMessage.findOne({ wamid: 'wamid.1' })).status).toBe('sent');
  });

  test('401 with a signature from another secret', async () => {
    const body = text('STOP');
    const r = await post(body, { signature: sign(JSON.stringify(body), 'attacker') });
    expect(r.status).toBe(401);
    expect(await WhatsAppOptOut.countDocuments()).toBe(0);
  });
});

describe('delivery statuses', () => {
  beforeEach(() => WhatsAppMessage.create({ shopDomain: SHOP, phone: PHONE, wamid: 'wamid.1', status: 'sent' }));

  test('sent -> delivered -> read', async () => {
    expect((await post(status('wamid.1', 'delivered'))).status).toBe(200);
    expect((await WhatsAppMessage.findOne({ wamid: 'wamid.1' })).status).toBe('delivered');
    await post(status('wamid.1', 'read'));
    expect((await WhatsAppMessage.findOne({ wamid: 'wamid.1' })).status).toBe('read');
  });

  test('a late "delivered" never moves a read message back', async () => {
    await post(status('wamid.1', 'read'));
    await post(status('wamid.1', 'delivered'));
    expect((await WhatsAppMessage.findOne({ wamid: 'wamid.1' })).status).toBe('read');
  });

  test('failed keeps the error code and title', async () => {
    await post(status('wamid.1', 'failed', { errors: [{ code: 131026, title: 'Message undeliverable' }] }));
    const m = await WhatsAppMessage.findOne({ wamid: 'wamid.1' }).lean();
    expect(m).toMatchObject({ status: 'failed', errorCode: 131026, errorTitle: 'Message undeliverable' });
  });

  test('events for a number no shop connected are ignored', async () => {
    const body = messagesEvent({ statuses: [{ id: 'wamid.1', status: 'read', timestamp: '1' }] }, '999');
    expect((await post(body)).status).toBe(200);
    expect((await WhatsAppMessage.findOne({ wamid: 'wamid.1' })).status).toBe('sent');
  });

  test('another shop with the same wamid is untouched', async () => {
    await WhatsAppMessage.create({ shopDomain: 'other.myshopify.com', phone: PHONE, wamid: 'wamid.1', status: 'sent' });
    await post(status('wamid.1', 'read'));
    expect((await WhatsAppMessage.findOne({ shopDomain: 'other.myshopify.com' })).status).toBe('sent');
  });
});

describe('shopper replies', () => {
  test('STOP opts the number out of this shop and stamps the profile', async () => {
    await Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone: PHONE } } });
    expect((await post(text('Stop'))).status).toBe(200);
    expect(await WhatsAppOptOut.exists({ shopDomain: SHOP, phone: PHONE })).toBeTruthy();
    expect((await Profile.findOne({ shopDomain: SHOP }).lean()).channels.whatsapp.optedOutAt).toBeInstanceOf(Date);
  });

  test('the "Stop promotions" quick-reply button opts out', async () => {
    await post(reply({ type: 'button', button: { text: 'Stop promotions', payload: 'Stop promotions' } }));
    expect(await WhatsAppOptOut.exists({ shopDomain: SHOP, phone: PHONE })).toBeTruthy();
  });

  test('a normal message containing "stop" does not opt out, and its text is not stored', async () => {
    await post(text('please stop the blue kurta order, send red'));
    expect(await WhatsAppOptOut.countDocuments()).toBe(0);
    expect(await WhatsAppMessage.countDocuments()).toBe(0);
  });

  test('START lifts the opt-out', async () => {
    await post(text('STOP'));
    await post(text('start'));
    expect(await WhatsAppOptOut.countDocuments()).toBe(0);
  });

  test('a STOP to an unconnected number is ignored', async () => {
    await post(text('STOP', '999'));
    expect(await WhatsAppOptOut.countDocuments()).toBe(0);
  });
});

describe('account changes', () => {
  test('PARTNER_REMOVED wipes the token and disconnects the shop', async () => {
    const body = {
      object: 'whatsapp_business_account',
      entry: [{ id: WABA, changes: [{ field: 'account_update', value: { event: 'PARTNER_REMOVED' } }] }],
    };
    expect((await post(body)).status).toBe(200);
    const acc = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(acc).toMatchObject({ status: 'disconnected', accessTokenEnc: null });
  });

  test('account_review_update APPROVED marks a held number for registration (phase W4d)', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status: 'in_review', reviewStatus: 'PENDING' } });
    const body = {
      object: 'whatsapp_business_account',
      entry: [{ id: WABA, changes: [{ field: 'account_review_update', value: { decision: 'APPROVED' } }] }],
    };
    expect((await post(body)).status).toBe(200);
    const acc = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(acc).toMatchObject({ status: 'in_review', reviewStatus: 'APPROVED', registerAsap: true });
    expect(acc.reviewCheckAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  test('account_review_update leaves a connected number alone', async () => {
    const body = {
      object: 'whatsapp_business_account',
      entry: [{ id: WABA, changes: [{ field: 'account_review_update', value: { decision: 'REJECTED' } }] }],
    };
    expect((await post(body)).status).toBe(200);
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('connected');
  });

  test('message_template_status_update saves Meta review of our template (phase W3)', async () => {
    const WhatsAppTemplate = require('../models/WhatsAppTemplate');
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'order_confirmation', name: 'srb_order_confirmation_v1', language: 'en', status: 'PENDING' });
    const body = {
      object: 'whatsapp_business_account',
      entry: [{ id: WABA, changes: [{ field: 'message_template_status_update', value: {
        event: 'APPROVED', message_template_id: 123, message_template_name: 'srb_order_confirmation_v1', message_template_language: 'en', reason: 'NONE',
      } }] }],
    };
    expect((await post(body)).status).toBe(200);
    expect(await WhatsAppTemplate.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ status: 'APPROVED', metaTemplateId: '123', reason: null });
  });

  test('unrelated objects are accepted and ignored', async () => {
    expect((await post({ object: 'page', entry: [] })).status).toBe(200);
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('connected');
  });
});
