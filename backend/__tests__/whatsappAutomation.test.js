// Phase W3: automatic WhatsApp messages (services/whatsappAutomation.js).
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');

jest.mock('../utils/whatsappCloud', () => {
  const actual = jest.requireActual('../utils/whatsappCloud');
  return { ...actual, createTemplate: jest.fn(), getTemplatesByName: jest.fn() };
});

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const AbandonedCustomer = require('../models/AbandonedCustomer');
const Profile = require('../models/Profile');
const Store = require('../models/Store');
const { encryptSecret } = require('../utils/appCredentials');
const cloud = require('../utils/whatsappCloud');
const auto = require('../services/whatsappAutomation');

const SHOP = 'auto.myshopify.com';
const WABA = '1920206902685580';
const TOKEN = 'EAAG-test-token-that-is-long-enough-1234567890';
const PHONE = '+919876543210';
const MIN = 60 * 1000;

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([WhatsAppTemplate.init(), WhatsAppOutbox.init(), WhatsAppAccount.init()]);
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

async function setup({ messages = { orderConfirmation: true, abandonedCart: true }, approved = ['order_confirmation', 'abandoned_cart'], consent = true, store = {} } = {}) {
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', shopName: 'Demo Store', timezone: 'Asia/Kolkata', ...store });
  await WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: WABA, phoneNumberId: '1469284262945449', accessTokenEnc: encryptSecret(TOKEN),
    status: 'connected', messages,
  });
  for (const key of approved) {
    const name = key === 'order_confirmation' ? 'srb_order_confirmation_v1' : 'srb_abandoned_cart_v1';
    await WhatsAppTemplate.create({ shopDomain: SHOP, key, name, language: 'en', status: 'APPROVED', metaTemplateId: `t-${key}` });
  }
  if (consent) {
    await Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone: PHONE, consentedAt: new Date(), source: 'popup' } } });
  }
}

const order = (extra = {}) => ({
  id: 5550001,
  name: '#1042',
  phone: '98765 43210',
  customer: { first_name: 'Priya' },
  current_total_price_set: { shop_money: { amount: '1299.00', currency_code: 'INR' } },
  checkout_token: 'chk_1',
  cart_token: 'cart_1',
  ...extra,
});

const checkout = (extra = {}) => ({
  token: 'chk_1',
  cart_token: 'cart_1',
  phone: '+91 98765 43210',
  billing_address: { first_name: 'Priya', country_code: 'IN' },
  line_items: [{ title: 'Blue Kurta' }],
  abandoned_checkout_url: 'https://auto.myshopify.com/1/checkouts/chk_1/recover?key=k',
  ...extra,
});

// ---------------------------------------------------------------- templates

describe('ensureTemplate', () => {
  test('creates the template in the WABA and stores Meta id and PENDING', async () => {
    await setup({ approved: [] });
    cloud.createTemplate.mockResolvedValue({ id: '998877', status: 'PENDING', category: 'UTILITY' });
    const row = await auto.ensureTemplate(SHOP, 'order_confirmation');
    expect(row).toMatchObject({ name: 'srb_order_confirmation_v1', status: 'PENDING', metaTemplateId: '998877' });
    const args = cloud.createTemplate.mock.calls[0][0];
    expect(args).toMatchObject({ wabaId: WABA, accessToken: TOKEN });
    expect(args.body.name).toBe('srb_order_confirmation_v1');
    // Second call: already created, Meta is not asked again.
    await auto.ensureTemplate(SHOP, 'order_confirmation');
    expect(cloud.createTemplate).toHaveBeenCalledTimes(1);
  });

  test('adopts a template that already exists in the WABA under our name', async () => {
    await setup({ approved: [] });
    cloud.createTemplate.mockRejectedValue(new cloud.WhatsAppApiError(100, 'Content in this language already exists'));
    cloud.getTemplatesByName.mockResolvedValue([{ id: '42', name: 'srb_abandoned_cart_v1', language: 'en', status: 'APPROVED', category: 'MARKETING' }]);
    const row = await auto.ensureTemplate(SHOP, 'abandoned_cart');
    expect(row).toMatchObject({ status: 'APPROVED', metaTemplateId: '42' });
  });

  test('saves CREATE_FAILED with a reason, and tries again on the next switch-on', async () => {
    await setup({ approved: [] });
    cloud.createTemplate.mockRejectedValueOnce(new cloud.WhatsAppApiError(200, 'Permissions error'));
    cloud.getTemplatesByName.mockResolvedValue([]);
    const row = await auto.ensureTemplate(SHOP, 'order_confirmation');
    expect(row.status).toBe('CREATE_FAILED');
    expect(row.reason).toMatch(/Permissions error/);
    cloud.createTemplate.mockResolvedValueOnce({ id: '7', status: 'PENDING' });
    expect((await auto.ensureTemplate(SHOP, 'order_confirmation')).status).toBe('PENDING');
  });

  test('an expired token marks the account as needing attention', async () => {
    await setup({ approved: [] });
    cloud.createTemplate.mockRejectedValue(new cloud.WhatsAppApiError(190, 'Session has expired'));
    await auto.ensureTemplate(SHOP, 'order_confirmation');
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('error');
    expect(cloud.getTemplatesByName).not.toHaveBeenCalled();
  });

  test('does nothing for a shop that is not connected', async () => {
    expect(await auto.ensureTemplate(SHOP, 'order_confirmation')).toBeNull();
    expect(cloud.createTemplate).not.toHaveBeenCalled();
  });
});

describe('syncTemplates', () => {
  test('copies Meta status, at most once a minute', async () => {
    await setup({ approved: [] });
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'order_confirmation', name: 'srb_order_confirmation_v1', language: 'en', status: 'PENDING', metaTemplateId: '1' });
    cloud.getTemplatesByName.mockResolvedValue([{ id: '1', name: 'srb_order_confirmation_v1', language: 'en', status: 'APPROVED' }]);
    const now = new Date();
    expect(await auto.syncTemplates(SHOP, { now })).toBe(1);
    expect((await WhatsAppTemplate.findOne({ shopDomain: SHOP }).lean()).status).toBe('APPROVED');
    expect(await auto.syncTemplates(SHOP, { now: new Date(now.getTime() + 30 * 1000) })).toBe(0);
    expect(cloud.getTemplatesByName).toHaveBeenCalledTimes(1);
  });

  test('stores the rejection reason', async () => {
    await setup({ approved: [] });
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'abandoned_cart', name: 'srb_abandoned_cart_v1', language: 'en', status: 'PENDING', metaTemplateId: '2' });
    cloud.getTemplatesByName.mockResolvedValue([{ id: '2', name: 'srb_abandoned_cart_v1', language: 'en', status: 'REJECTED', rejectedReason: 'INVALID_FORMAT' }]);
    await auto.syncTemplates(SHOP, { force: true });
    expect(await WhatsAppTemplate.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ status: 'REJECTED', reason: 'INVALID_FORMAT' });
  });

  test('a template deleted in WhatsApp Manager goes back to NOT_CREATED', async () => {
    await setup({ approved: ['order_confirmation'] });
    cloud.getTemplatesByName.mockResolvedValue([]);
    await auto.syncTemplates(SHOP, { force: true });
    expect(await WhatsAppTemplate.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ status: 'NOT_CREATED', metaTemplateId: null });
  });
});

describe('applyTemplateStatusEvent (Meta webhook)', () => {
  test('updates our template for every shop on that WABA', async () => {
    await setup({ approved: [] });
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'abandoned_cart', name: 'srb_abandoned_cart_v1', language: 'en', status: 'PENDING' });
    const n = await auto.applyTemplateStatusEvent(WABA, {
      event: 'REJECTED', message_template_id: 99, message_template_name: 'srb_abandoned_cart_v1', message_template_language: 'en', reason: 'INCORRECT_CATEGORY',
    });
    expect(n).toBe(1);
    expect(await WhatsAppTemplate.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ status: 'REJECTED', reason: 'INCORRECT_CATEGORY', metaTemplateId: '99' });
  });

  test('ignores templates that are not ours and unknown WABAs', async () => {
    await setup({ approved: [] });
    await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'abandoned_cart', name: 'srb_abandoned_cart_v1', language: 'en', status: 'PENDING' });
    expect(await auto.applyTemplateStatusEvent(WABA, { event: 'APPROVED', message_template_name: 'hello_world' })).toBe(0);
    expect(await auto.applyTemplateStatusEvent('123456', { event: 'APPROVED', message_template_name: 'srb_abandoned_cart_v1' })).toBe(0);
    expect(await auto.applyTemplateStatusEvent(WABA, { event: 'APPROVED', message_template_name: 'srb_abandoned_cart_v1', message_template_language: 'hi' })).toBe(0);
    expect((await WhatsAppTemplate.findOne({ shopDomain: SHOP }).lean()).status).toBe('PENDING');
  });
});

test('templateSummary gives every automatic message a status', async () => {
  await setup({ approved: ['order_confirmation'] });
  expect(await auto.templateSummary(SHOP)).toEqual({
    orderConfirmation: { status: 'APPROVED', reason: null, category: 'UTILITY' },
    abandonedCart: { status: 'NOT_CREATED', reason: null, category: 'MARKETING' },
  });
});

// ---------------------------------------------------------------- queue

describe('queueOrderConfirmation', () => {
  test('queues one message with the order variables for a consented number', async () => {
    await setup();
    expect(await auto.queueOrderConfirmation(SHOP, order())).toEqual({ queued: true, reason: null });
    const row = await WhatsAppOutbox.findOne({ shopDomain: SHOP }).lean();
    expect(row).toMatchObject({ kind: 'order_confirmation', refId: '5550001', phone: PHONE, status: 'queued', vars: ['Priya', '#1042', 'Demo Store', '₹1,299.00'] });
  });

  test('a webhook delivered twice queues once', async () => {
    await setup();
    await auto.queueOrderConfirmation(SHOP, order());
    expect((await auto.queueOrderConfirmation(SHOP, order())).queued).toBe(false);
    expect(await WhatsAppOutbox.countDocuments()).toBe(1);
  });

  test.each([
    ['switch off', { messages: { orderConfirmation: false } }, 'not_ready'],
    ['template not approved', { approved: [] }, 'not_ready'],
    ['no WhatsApp consent', { consent: false }, 'no_consent'],
  ])('nothing queued: %s', async (_label, opts, reason) => {
    await setup(opts);
    expect(await auto.queueOrderConfirmation(SHOP, order())).toEqual({ queued: false, reason });
    expect(await WhatsAppOutbox.countDocuments()).toBe(0);
  });

  test('a shopper who opted out is not queued', async () => {
    await setup();
    await Profile.updateOne({ shopDomain: SHOP }, { $set: { 'channels.whatsapp.optedOutAt': new Date() } });
    expect((await auto.queueOrderConfirmation(SHOP, order())).reason).toBe('no_consent');
  });

  test('consent is for the exact number: a different number on the order is not messaged', async () => {
    await setup();
    expect((await auto.queueOrderConfirmation(SHOP, order({ phone: '98111 11111' }))).reason).toBe('no_consent');
  });
});

describe('queueAbandonedCart', () => {
  test('queues one reminder 5 minutes after the last checkout update', async () => {
    await setup();
    const before = Date.now();
    await auto.queueAbandonedCart(SHOP, checkout());
    const row = await WhatsAppOutbox.findOne({ shopDomain: SHOP }).lean();
    expect(row).toMatchObject({ kind: 'abandoned_cart', refId: 'chk_1', cartToken: 'cart_1', phone: PHONE, status: 'queued' });
    expect(row.vars).toEqual(['Priya', 'Blue Kurta', 'Demo Store', checkout().abandoned_checkout_url]);
    expect(row.sendAfter.getTime()).toBeGreaterThanOrEqual(before + 5 * MIN - 1000);
    expect(row.sendAfter.getTime()).toBeLessThanOrEqual(Date.now() + 5 * MIN);
  });

  test('a later update pushes the reminder back and refreshes the cart', async () => {
    await setup();
    await auto.queueAbandonedCart(SHOP, checkout());
    const first = (await WhatsAppOutbox.findOne().lean()).sendAfter;
    await new Promise((r) => setTimeout(r, 15));
    await auto.queueAbandonedCart(SHOP, checkout({ line_items: [{ title: 'Red Saree' }] }));
    const rows = await WhatsAppOutbox.find().lean();
    expect(rows).toHaveLength(1);
    expect(rows[0].vars[1]).toBe('Red Saree');
    expect(rows[0].sendAfter.getTime()).toBeGreaterThan(first.getTime());
  });

  test('a checkout whose reminder already went out is never queued again', async () => {
    await setup();
    await auto.queueAbandonedCart(SHOP, checkout());
    await WhatsAppOutbox.updateOne({}, { $set: { status: 'sent' } });
    expect((await auto.queueAbandonedCart(SHOP, checkout())).queued).toBe(false);
    expect(await WhatsAppOutbox.countDocuments()).toBe(1);
    expect((await WhatsAppOutbox.findOne().lean()).status).toBe('sent');
  });

  test('completed checkouts and checkouts without consent are not queued', async () => {
    await setup({ consent: false });
    expect((await auto.queueAbandonedCart(SHOP, checkout())).reason).toBe('no_consent');
    expect((await auto.queueAbandonedCart(SHOP, checkout({ completed_at: '2026-12-14T10:00:00Z' }))).reason).toBe('completed');
  });
});

test('cancelCartReminders skips the waiting reminder by checkout or cart token', async () => {
  await setup();
  await auto.queueAbandonedCart(SHOP, checkout());
  await auto.queueAbandonedCart(SHOP, checkout({ token: 'chk_2', cart_token: 'cart_2' }));
  expect(await auto.cancelCartReminders(SHOP, ['cart_1?key=x'])).toBe(1);
  expect(await auto.cancelCartReminders(SHOP, ['chk_2', null])).toBe(1);
  const rows = await WhatsAppOutbox.find().lean();
  expect(rows.map((r) => [r.status, r.reason])).toEqual([['skipped', 'order_placed'], ['skipped', 'order_placed']]);
});

// ---------------------------------------------------------------- sender

describe('processWhatsAppOutbox', () => {
  const later = (ms) => new Date(Date.now() + ms);
  const send = jest.fn();
  const notQuiet = () => false;
  const run = (now = new Date(), extra = {}) => auto.processWhatsAppOutbox(now, { sendWhatsAppTemplate: send, isQuietNow: notQuiet, ...extra });

  beforeEach(() => send.mockReset());

  test('sends a due order confirmation with the approved template and variables', async () => {
    await setup();
    await auto.queueOrderConfirmation(SHOP, order());
    send.mockResolvedValue({ sent: true, wamid: 'wamid.1' });
    expect(await run()).toMatchObject({ sent: 1 });
    expect(send).toHaveBeenCalledWith({
      shopDomain: SHOP, to: PHONE, kind: 'order_confirmation',
      template: { name: 'srb_order_confirmation_v1', language: 'en', components: [{ type: 'body', parameters: ['Priya', '#1042', 'Demo Store', '₹1,299.00'].map((text) => ({ type: 'text', text })) }] },
    });
    expect(await WhatsAppOutbox.findOne().lean()).toMatchObject({ status: 'sent', wamid: 'wamid.1', attempts: 1 });
    // Nothing left to send on the next tick.
    expect(await run()).toMatchObject({ sent: 0 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  test('a cart reminder waits its 5 minutes', async () => {
    await setup();
    await auto.queueAbandonedCart(SHOP, checkout());
    send.mockResolvedValue({ sent: true, wamid: 'w' });
    await run();
    expect(send).not.toHaveBeenCalled();
    await run(later(4 * MIN));
    expect(send).not.toHaveBeenCalled();
    await run(later(6 * MIN));
    expect(send).toHaveBeenCalledTimes(1);
  });

  test('re-checks at send time: switched off, consent withdrawn, order placed', async () => {
    await setup();
    await auto.queueOrderConfirmation(SHOP, order());
    await auto.queueOrderConfirmation(SHOP, order({ id: 2 }));
    await auto.queueAbandonedCart(SHOP, checkout());
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { 'messages.orderConfirmation': false } });
    await AbandonedCustomer.create({ shopDomain: SHOP, sessionId: 'cart_1', status: 'recovered' });
    await run(later(61 * MIN));
    expect(send).not.toHaveBeenCalled();
    const reasons = (await WhatsAppOutbox.find().sort({ kind: 1 }).lean()).map((r) => `${r.kind}:${r.status}:${r.reason}`);
    expect(reasons).toEqual([
      'abandoned_cart:skipped:order_placed',
      'order_confirmation:skipped:switched_off_or_not_approved',
      'order_confirmation:skipped:switched_off_or_not_approved',
    ]);
  });

  test('consent withdrawn after queueing: skipped', async () => {
    await setup();
    await auto.queueOrderConfirmation(SHOP, order());
    await Profile.updateOne({ shopDomain: SHOP }, { $set: { 'channels.whatsapp.optedOutAt': new Date() } });
    await run();
    expect(send).not.toHaveBeenCalled();
    expect(await WhatsAppOutbox.findOne().lean()).toMatchObject({ status: 'skipped', reason: 'no_consent' });
  });

  test('an uninstalled store sends nothing', async () => {
    await setup({ store: { subscriptionStatus: 'uninstalled' } });
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    expect(send).not.toHaveBeenCalled();
    expect((await WhatsAppOutbox.findOne().lean()).reason).toBe('store_inactive');
  });

  test('quiet hours hold a cart reminder without using up a try', async () => {
    await setup();
    await auto.queueAbandonedCart(SHOP, checkout());
    const now = later(61 * MIN);
    expect(await run(now, { isQuietNow: () => true })).toMatchObject({ deferred: 1 });
    const row = await WhatsAppOutbox.findOne().lean();
    expect(row).toMatchObject({ status: 'queued', reason: 'quiet_hours', attempts: 0 });
    expect(row.sendAfter.getTime()).toBe(now.getTime() + 15 * MIN);
  });

  test('a temporary Meta error is retried, then given up after 3 tries', async () => {
    await setup();
    await auto.queueOrderConfirmation(SHOP, order());
    send.mockResolvedValue({ sent: false, reason: 'api_error', errorCode: 130429 });
    let now = new Date();
    for (let i = 0; i < 3; i += 1) {
      await run(now);
      now = new Date(now.getTime() + 6 * MIN);
    }
    expect(send).toHaveBeenCalledTimes(3);
    expect(await WhatsAppOutbox.findOne().lean()).toMatchObject({ status: 'failed', reason: 'api_error_130429', attempts: 3 });
  });

  test('a permanent error fails at once; STOP replies are skipped', async () => {
    await setup();
    await auto.queueOrderConfirmation(SHOP, order());
    await auto.queueOrderConfirmation(SHOP, order({ id: 2 }));
    send.mockResolvedValueOnce({ sent: false, reason: 'api_error', errorCode: 132001 }).mockResolvedValueOnce({ sent: false, reason: 'opted_out' });
    await run();
    const rows = (await WhatsAppOutbox.find().lean()).map((r) => `${r.status}:${r.reason}`).sort();
    expect(rows).toEqual(['failed:api_error_132001', 'skipped:opted_out']);
  });

  test('a row left mid-send is failed, never sent twice; old rows expire', async () => {
    await setup();
    const now = new Date();
    await WhatsAppOutbox.create([
      { shopDomain: SHOP, kind: 'order_confirmation', refId: 'a', phone: PHONE, sendAfter: now, status: 'sending', claimedAt: new Date(now - 11 * MIN) },
      { shopDomain: SHOP, kind: 'order_confirmation', refId: 'b', phone: PHONE, sendAfter: now, status: 'queued', createdAt: new Date(now - 25 * 60 * MIN) },
    ]);
    await run(now);
    expect(send).not.toHaveBeenCalled();
    const rows = (await WhatsAppOutbox.find().sort({ refId: 1 }).lean()).map((r) => `${r.status}:${r.reason}`);
    expect(rows).toEqual(['failed:interrupted', 'skipped:expired']);
  });

  test('two pollers at once send each row once', async () => {
    await setup();
    await auto.queueOrderConfirmation(SHOP, order());
    send.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { sent: true, wamid: 'w' };
    });
    await Promise.all([run(), run()]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
