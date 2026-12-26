// Phase W3: automatic WhatsApp messages (services/whatsappAutomation.js).
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');
process.env.SHOPIFY_API_SECRET = 'auto-secret';

jest.mock('../utils/whatsappCloud', () => {
  const actual = jest.requireActual('../utils/whatsappCloud');
  return { ...actual, createTemplate: jest.fn(), getTemplatesByName: jest.fn(), uploadTemplateMedia: jest.fn() };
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
const orderLink = require('../utils/orderLink');
const T = require('../utils/whatsappTemplates');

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
    const name = { order_confirmation: 'srb_order_confirmation_v1', abandoned_cart: 'srb_abandoned_cart_v1', abandoned_cart_image: 'srb_abandoned_cart_v2' }[key];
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
    expect(cloud.createTemplate).toHaveBeenCalledTimes(2); // and Meta's ready-made one (phase 177)
    // Second call: already created, Meta is not asked again.
    await auto.ensureTemplate(SHOP, 'order_confirmation');
    expect(cloud.createTemplate).toHaveBeenCalledTimes(2);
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
    ...Object.fromEntries(['orderShipped', 'orderArriving', 'orderDelivered'].map((k) => [k, { status: 'NOT_CREATED', reason: null, category: 'UTILITY' }])),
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
  // W7: no Shopify photo lookup and no Meta template request unless a test asks for them.
  const run = (now = new Date(), extra = {}) => auto.processWhatsAppOutbox(now, {
    sendWhatsAppTemplate: send, isQuietNow: notQuiet, productImage: jest.fn().mockResolvedValue(null), addImageTemplate: jest.fn(), ...extra,
  });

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
      { shopDomain: SHOP, kind: 'order_confirmation', refId: 'b', phone: PHONE, sendAfter: new Date(now - 25 * 60 * MIN), status: 'queued' },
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

  describe('right away (phase 194)', () => {
    const now = (id, extra = {}) => auto.sendNow(SHOP, 'order_confirmation', id, new Date(), {
      sendWhatsAppTemplate: send, isQuietNow: notQuiet, productImage: jest.fn().mockResolvedValue(null), ...extra,
    });

    test('sends that order only, and the poller never sends it again', async () => {
      await setup();
      await auto.queueOrderConfirmation(SHOP, order());
      await auto.queueOrderConfirmation(SHOP, order({ id: 2 }));
      send.mockResolvedValue({ sent: true, wamid: 'w' });
      expect(await now(5550001)).toBe('sent');
      expect(send).toHaveBeenCalledTimes(1);
      expect(await WhatsAppOutbox.findOne({ refId: '5550001' }).lean()).toMatchObject({ status: 'sent', wamid: 'w', attempts: 1 });
      expect(await now(5550001)).toBe('later');
      expect(await run()).toMatchObject({ sent: 1 }); // the other one
      expect(send).toHaveBeenCalledTimes(2);
    });

    test('together with the poller: one message', async () => {
      await setup();
      await auto.queueOrderConfirmation(SHOP, order());
      send.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 20)); return { sent: true, wamid: 'w' }; });
      await Promise.all([now(5550001), run(), now(5550001)]);
      expect(send).toHaveBeenCalledTimes(1);
    });

    test('keeps the rules of the poller: consent, and a temporary Meta error waits for it', async () => {
      await setup();
      await auto.queueOrderConfirmation(SHOP, order());
      send.mockResolvedValue({ sent: false, reason: 'api_error', errorCode: 131016 });
      expect(await now(5550001)).toBe('deferred');
      send.mockResolvedValue({ sent: true, wamid: 'w' });
      expect(await run(later(6 * MIN))).toMatchObject({ sent: 1 });
      await auto.queueOrderConfirmation(SHOP, order({ id: 3 }));
      await Profile.deleteMany({});
      expect(await now(3)).toBe('skipped');
    });

    test('something breaks: it never throws', async () => {
      await setup();
      await auto.queueOrderConfirmation(SHOP, order());
      send.mockRejectedValue(new Error('boom'));
      expect(await now(5550001)).toBe('failed');
      expect(await now(undefined)).toBe('later');
    });

    test('confirmOrder answers once it is queued and sends once, also when Shopify calls twice', async () => {
      const sender = require('../services/whatsappSender');
      let open;
      const gate = new Promise((r) => { open = r; });
      const real = jest.spyOn(sender, 'sendWhatsAppTemplate').mockImplementation(async () => { await gate; return { sent: true, wamid: 'w' }; });
      await setup();
      expect(await auto.confirmOrder(SHOP, order())).toEqual({ queued: true, reason: null }); // Meta has not answered yet
      expect((await auto.confirmOrder(SHOP, order())).queued).toBe(false);
      open();
      for (let i = 0; i < 100 && !(await WhatsAppOutbox.exists({ status: 'sent' })); i += 1) await new Promise((r) => setTimeout(r, 20));
      expect(await WhatsAppOutbox.find().lean()).toMatchObject([{ status: 'sent', attempts: 1 }]);
      expect(real).toHaveBeenCalledTimes(1);
    });
  });
});

// ---------------------------------------------------------------- W7: cart reminder with the product photo

describe('cart reminder with the product photo (phase W7)', () => {
  const APP_ID = '2205743563355364';
  const HANDLE = '4::aW1hZ2UvanBlZw==:ARZ';
  const PHOTO = 'https://cdn.shopify.com/s/files/1/0001/files/blue-kurta.jpg?v=1699';
  const SENT_PHOTO = `${PHOTO}&width=1000`;
  const VARS = ['Priya', 'Blue Kurta', 'Demo Store', 'https://auto.myshopify.com/1/checkouts/chk_1/recover?key=k'];
  const body = { type: 'body', parameters: VARS.map((text) => ({ type: 'text', text })) };
  const header = (link) => ({ type: 'header', parameters: [{ type: 'image', image: { link } }] });
  const send = jest.fn();
  const later = (ms) => new Date(Date.now() + ms);
  const cart = (extra = {}) => checkout({ line_items: [{ title: 'Blue Kurta', product_id: 632910392 }], ...extra });
  const run = (now, extra = {}) => auto.processWhatsAppOutbox(now, {
    sendWhatsAppTemplate: send, isQuietNow: () => false, productImage: jest.fn().mockResolvedValue(PHOTO), addImageTemplate: jest.fn(), ...extra,
  });
  const sentTemplate = () => send.mock.calls[0][0].template;
  const v2Row = () => WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'abandoned_cart_image' }).lean();

  beforeEach(() => {
    process.env.META_APP_ID = APP_ID;
    send.mockReset().mockResolvedValue({ sent: true, wamid: 'wamid.cart' });
    cloud.uploadTemplateMedia.mockResolvedValue(HANDLE);
    cloud.getTemplatesByName.mockResolvedValue([]);
  });
  afterEach(() => delete process.env.META_APP_ID);

  describe('making v2', () => {
    test('uploads the example image with our app id and the seller token, then creates v2 with the handle', async () => {
      await setup({ approved: [] });
      cloud.createTemplate.mockResolvedValue({ id: '7001', status: 'PENDING', category: 'MARKETING' });
      const row = await auto.ensureTemplate(SHOP, 'abandoned_cart_image');
      expect(row).toMatchObject({ name: 'srb_abandoned_cart_v2', status: 'PENDING', metaTemplateId: '7001' });
      const upload = cloud.uploadTemplateMedia.mock.calls[0][0];
      expect(upload).toMatchObject({ appId: APP_ID, accessToken: TOKEN, fileName: 'cart-image-example.jpg', fileType: 'image/jpeg' });
      expect(upload.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
      const created = cloud.createTemplate.mock.calls[0][0];
      expect(created).toMatchObject({ wabaId: WABA, accessToken: TOKEN });
      expect(created.body.components[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: [HANDLE] } });
    });

    test('making the cart reminder template makes v1 and v2 (switch-on and connect both call this)', async () => {
      await setup({ approved: [] });
      cloud.createTemplate.mockResolvedValueOnce({ id: '1', status: 'PENDING' }).mockResolvedValueOnce({ id: '2', status: 'PENDING' });
      const row = await auto.ensureTemplate(SHOP, 'abandoned_cart');
      expect(row).toMatchObject({ key: 'abandoned_cart', name: 'srb_abandoned_cart_v1', status: 'PENDING' });
      expect(cloud.createTemplate.mock.calls.map((c) => c[0].body.name)).toEqual(['srb_abandoned_cart_v1', 'srb_abandoned_cart_v2']);
      expect(await v2Row()).toMatchObject({ status: 'PENDING', metaTemplateId: '2' });
      // The order confirmation: its photo version (phase 182) and Meta's ready-made one (phase 177).
      cloud.createTemplate.mockResolvedValue({ id: '3', status: 'PENDING' });
      await auto.ensureTemplate(SHOP, 'order_confirmation');
      expect(cloud.createTemplate.mock.calls.slice(2).map((c) => c[0].body.name)).toEqual(['srb_order_confirmation_v1', 'srb_order_confirmation_v2', 'srb_order_confirmed_ready_v1']);
    });

    test('an upload Meta refuses leaves v2 CREATE_FAILED with the reason; v1 is made anyway', async () => {
      await setup({ approved: [] });
      cloud.uploadTemplateMedia.mockRejectedValue(new cloud.WhatsAppApiError(200, 'Permissions error'));
      cloud.createTemplate.mockResolvedValue({ id: '1', status: 'PENDING' });
      const row = await auto.ensureTemplate(SHOP, 'abandoned_cart');
      expect(row).toMatchObject({ key: 'abandoned_cart', status: 'PENDING' });
      expect(cloud.createTemplate).toHaveBeenCalledTimes(1);
      expect(await v2Row()).toMatchObject({ status: 'CREATE_FAILED', reason: 'Permissions error' });
    });

    test('a v2 already in the WABA is adopted', async () => {
      await setup({ approved: [] });
      cloud.createTemplate.mockRejectedValue(new cloud.WhatsAppApiError(100, 'Content in this language already exists'));
      cloud.getTemplatesByName.mockResolvedValue([{ id: '88', name: 'srb_abandoned_cart_v2', language: 'en', status: 'APPROVED', category: 'MARKETING' }]);
      expect(await auto.ensureTemplate(SHOP, 'abandoned_cart_image')).toMatchObject({ status: 'APPROVED', metaTemplateId: '88' });
    });

    test("Meta's approval webhook for v2 updates the v2 row only", async () => {
      await setup({ approved: ['abandoned_cart'] });
      await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'abandoned_cart_image', name: 'srb_abandoned_cart_v2', language: 'en', status: 'PENDING', metaTemplateId: '7001' });
      const n = await auto.applyTemplateStatusEvent(WABA, { event: 'APPROVED', message_template_name: 'srb_abandoned_cart_v2', message_template_language: 'en', message_template_id: 7001 });
      expect(n).toBe(1);
      expect((await v2Row()).status).toBe('APPROVED');
      expect((await WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'abandoned_cart' }).lean()).status).toBe('APPROVED');
    });
  });

  test('the queued reminder keeps the product of the first named item for its photo', async () => {
    await setup();
    await auto.queueAbandonedCart(SHOP, checkout({ line_items: [{ title: 'Blue Kurta', product_id: 632910392 }, { title: 'Dupatta', product_id: 5 }] }));
    expect((await WhatsAppOutbox.findOne().lean()).productId).toBe('632910392');
    // The cart changed: the reminder follows the new first item.
    await auto.queueAbandonedCart(SHOP, checkout({ line_items: [{ title: 'Gift wrap' }] }));
    expect((await WhatsAppOutbox.findOne().lean()).productId).toBeNull();
  });

  describe('sending: v1 to v2', () => {
    test('a seller already sending v1 keeps sending v1 and the poller asks Meta for v2, once', async () => {
      await setup(); // v1 approved before W7, no v2 row
      cloud.createTemplate.mockResolvedValue({ id: '7001', status: 'PENDING' });
      await auto.queueAbandonedCart(SHOP, cart());
      // The poller's own v2 request (no stub): uploads the example and creates v2.
      const realRun = (now) => auto.processWhatsAppOutbox(now, { sendWhatsAppTemplate: send, isQuietNow: () => false, productImage: jest.fn() });
      await realRun(later(6 * MIN));
      expect(sentTemplate()).toEqual({ name: 'srb_abandoned_cart_v1', language: 'en', components: [body] });
      expect(cloud.createTemplate).toHaveBeenCalledTimes(1);
      expect(cloud.createTemplate.mock.calls[0][0].body.name).toBe('srb_abandoned_cart_v2');
      expect(await v2Row()).toMatchObject({ status: 'PENDING' });

      // Next cart while Meta reviews v2: still v1, Meta not asked again.
      await auto.queueAbandonedCart(SHOP, cart({ token: 'chk_2', cart_token: 'cart_2' }));
      await realRun(later(6 * MIN));
      expect(send.mock.calls[1][0].template.name).toBe('srb_abandoned_cart_v1');
      expect(cloud.createTemplate).toHaveBeenCalledTimes(1);
    });

    test('once Meta approves v2, the reminder goes with the product photo in the header', async () => {
      await setup({ approved: ['abandoned_cart', 'abandoned_cart_image'] });
      const productImage = jest.fn().mockResolvedValue(PHOTO);
      const addImageTemplate = jest.fn();
      await auto.queueAbandonedCart(SHOP, cart());
      expect(await run(later(6 * MIN), { productImage, addImageTemplate })).toMatchObject({ sent: 1 });
      expect(productImage).toHaveBeenCalledWith(SHOP, '632910392');
      expect(send).toHaveBeenCalledWith({
        shopDomain: SHOP, to: PHONE, kind: 'abandoned_cart',
        template: { name: 'srb_abandoned_cart_v2', language: 'en', components: [header(SENT_PHOTO), body] },
      });
      expect(addImageTemplate).not.toHaveBeenCalled();
    });

    test.each([
      ['no photo on the product', null],
      ['a WebP photo', 'https://cdn.shopify.com/s/files/1/0001/files/blue-kurta.webp?v=1'],
      ['a plain http photo', 'http://cdn.shopify.com/s/files/1/0001/files/blue-kurta.jpg'],
    ])('v2 approved but %s: v1, without a header', async (_, photo) => {
      await setup({ approved: ['abandoned_cart', 'abandoned_cart_image'] });
      await auto.queueAbandonedCart(SHOP, cart());
      await run(later(6 * MIN), { productImage: jest.fn().mockResolvedValue(photo) });
      expect(sentTemplate()).toEqual({ name: 'srb_abandoned_cart_v1', language: 'en', components: [body] });
    });

    test('v2 approved but the photo lookup fails: v1', async () => {
      await setup({ approved: ['abandoned_cart', 'abandoned_cart_image'] });
      await auto.queueAbandonedCart(SHOP, cart());
      await run(later(6 * MIN), { productImage: jest.fn().mockRejectedValue(new Error('Shopify down')) });
      expect(sentTemplate().name).toBe('srb_abandoned_cart_v1');
    });

    test('v2 approved, custom item with no product: v1, Shopify not asked', async () => {
      await setup({ approved: ['abandoned_cart', 'abandoned_cart_image'] });
      const productImage = jest.fn().mockResolvedValue(PHOTO);
      await auto.queueAbandonedCart(SHOP, checkout({ line_items: [{ title: 'Gift wrap' }] }));
      await run(later(6 * MIN), { productImage });
      expect(productImage).not.toHaveBeenCalled();
      expect(sentTemplate().name).toBe('srb_abandoned_cart_v1');
    });

    test('only v2 approved (v1 not): sent with a photo, skipped without one, never v2 without its header', async () => {
      await setup({ approved: ['abandoned_cart_image'] });
      await auto.queueAbandonedCart(SHOP, cart());
      await auto.queueAbandonedCart(SHOP, cart({ token: 'chk_2', cart_token: 'cart_2' }));
      expect(await WhatsAppOutbox.countDocuments({ status: 'queued' })).toBe(2);
      const productImage = jest.fn().mockResolvedValueOnce(PHOTO).mockResolvedValueOnce(null);
      expect(await run(later(6 * MIN), { productImage })).toMatchObject({ sent: 1, skipped: 1 });
      expect(send).toHaveBeenCalledTimes(1);
      expect(sentTemplate().name).toBe('srb_abandoned_cart_v2');
      expect(sentTemplate().components[0]).toEqual(header(SENT_PHOTO));
      expect((await WhatsAppOutbox.findOne({ status: 'skipped' }).lean()).reason).toBe('no_image');
    });

    test('order confirmations are unchanged: no photo lookup, no header', async () => {
      await setup({ approved: ['order_confirmation', 'abandoned_cart', 'abandoned_cart_image'] });
      const productImage = jest.fn().mockResolvedValue(PHOTO);
      await auto.queueOrderConfirmation(SHOP, order());
      await run(new Date(), { productImage });
      expect(productImage).not.toHaveBeenCalled();
      expect(sentTemplate().components.map((c) => c.type)).toEqual(['body']);
    });

    test('quiet hours hold the reminder before any photo lookup or template request', async () => {
      await setup();
      const productImage = jest.fn();
      const addImageTemplate = jest.fn();
      await auto.queueAbandonedCart(SHOP, cart());
      expect(await run(later(6 * MIN), { isQuietNow: () => true, productImage, addImageTemplate })).toMatchObject({ deferred: 1 });
      expect(productImage).not.toHaveBeenCalled();
      expect(addImageTemplate).not.toHaveBeenCalled();
    });
  });

  describe('when the poller asks Meta for v2', () => {
    const { imageTemplateDue } = auto._internals;
    const now = new Date('2026-12-21T10:00:00Z');
    const hoursAgo = (h) => new Date(now.getTime() - h * 60 * MIN);

    test('no v2 yet: ask. Meta refused it: ask again after a day. Pending, approved or deleted by the seller: never', () => {
      expect(imageTemplateDue(null, now)).toBe(true);
      expect(imageTemplateDue({ status: 'CREATE_FAILED', lastSyncedAt: hoursAgo(2) }, now)).toBe(false);
      expect(imageTemplateDue({ status: 'CREATE_FAILED', lastSyncedAt: hoursAgo(25) }, now)).toBe(true);
      expect(imageTemplateDue({ status: 'CREATE_FAILED', lastSyncedAt: null }, now)).toBe(true);
      for (const status of ['PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'NOT_CREATED']) {
        expect(imageTemplateDue({ status, lastSyncedAt: hoursAgo(100) }, now)).toBe(false);
      }
    });

    test('a failing request never stops the v1 reminder', async () => {
      await setup();
      await auto.queueAbandonedCart(SHOP, cart());
      const addImageTemplate = jest.fn().mockRejectedValue(new Error('boom'));
      expect(await run(later(6 * MIN), { addImageTemplate })).toMatchObject({ sent: 1 });
      expect(addImageTemplate).toHaveBeenCalledWith(SHOP);
      expect(sentTemplate().name).toBe('srb_abandoned_cart_v1');
    });
  });
});

// ---------------------------------------------------------------- phase 182: the order message with photo and buttons

describe('order message with photo and buttons (phase 182)', () => {
  const PHOTO = 'https://cdn.shopify.com/s/files/1/0001/products/kurta.jpg?v=1';
  const send = jest.fn();
  const rich = (extra = {}) => WhatsAppTemplate.create({
    shopDomain: SHOP, key: 'order_confirmation_image', name: 'srb_order_confirmation_v2', language: 'en', category: 'UTILITY', status: 'APPROVED', metaTemplateId: 't-v2', ...extra,
  });
  const cod = (extra = {}) => order({ line_items: [{ title: 'Blue Kurta', product_id: 632910392 }, { title: 'Dupatta' }], tags: 'COD, CartnCodForm', financial_status: 'pending', ...extra });
  const run = (productImage = jest.fn().mockResolvedValue(PHOTO)) => auto.processWhatsAppOutbox(new Date(Date.now() + MIN), {
    sendWhatsAppTemplate: send, isQuietNow: () => false, productImage, addImageTemplate: jest.fn(), syncPendingCustom: jest.fn(),
  });
  const sent = () => send.mock.calls[0][0].template;

  beforeEach(() => {
    send.mockReset().mockResolvedValue({ sent: true, wamid: 'wamid.o' });
    cloud.uploadTemplateMedia.mockResolvedValue('4::h');
    cloud.getTemplatesByName.mockResolvedValue([]);
  });

  test('goes out with the photo, what was ordered, how it is paid and a signed code for both buttons', async () => {
    await setup();
    await rich();
    await auto.queueOrderConfirmation(SHOP, cod());
    await run();
    const [head, text, track, item] = sent().components;
    expect(sent()).toMatchObject({ name: 'srb_order_confirmation_v2', language: 'en' });
    expect(head.parameters[0].image.link).toBe(`${PHOTO}&width=1000`);
    expect(text.parameters.map((p) => p.text)).toEqual(['Priya', 'Blue Kurta and 1 more item', '#1042', '₹1,299.00 (cash on delivery)', 'Demo Store']);
    expect([track, item].map((b) => [b.type, b.sub_type, b.index])).toEqual([['button', 'url', '0'], ['button', 'url', '1']]);
    expect(track.parameters).toEqual(item.parameters);
    expect(orderLink.verify(track.parameters[0].text)).toEqual({ shop: SHOP, orderId: '5550001', productId: '632910392' });
    expect(sent().components).toHaveLength(4);
  });

  test('no photo: our own picture, never the plain message', async () => {
    await setup();
    await rich();
    await auto.queueOrderConfirmation(SHOP, cod());
    await run(jest.fn().mockResolvedValue('https://cdn.shopify.com/s/files/1/0001/products/kurta.webp'));
    expect(sent().name).toBe('srb_order_confirmation_v2');
    expect(sent().components[0].parameters[0].image.link).toBe(T.ORDER_IMAGE.fallbackImage);
  });

  test('the plain message goes out while Meta reviews it, when Meta files it as marketing, and for an old queued row', async () => {
    await setup();
    await rich({ status: 'PENDING' });
    await auto.queueOrderConfirmation(SHOP, cod());
    await run();
    expect(sent().name).toBe('srb_order_confirmation_v1');

    send.mockClear();
    await auto.applyTemplateStatusEvent(WABA, { event: 'APPROVED', message_template_name: 'srb_order_confirmation_v2', message_template_language: 'en', message_template_category: 'MARKETING' });
    await auto.queueOrderConfirmation(SHOP, cod({ id: 5550002 }));
    await run();
    expect(sent().name).toBe('srb_order_confirmation_v1');

    send.mockClear();
    await WhatsAppTemplate.updateOne({ key: 'order_confirmation_image' }, { category: 'UTILITY' });
    await auto.queueOrderConfirmation(SHOP, cod({ id: 5550003 }));
    await WhatsAppOutbox.updateOne({ refId: '5550003' }, { $unset: { 'values.items': 1, 'values.total_line': 1 } });
    await run();
    expect(sent().name).toBe('srb_order_confirmation_v1');
  });

  test('Send test shows it, without an order behind its buttons', async () => {
    await setup();
    await rich();
    const { name, components } = await auto.testTemplate(SHOP);
    expect(name).toBe('srb_order_confirmation_v2');
    expect(components[0].parameters[0].image.link).toBe(T.ORDER_IMAGE.fallbackImage);
    expect(components[1].parameters.map((p) => p.text)).toEqual(['there', 'A test item', '#TEST', '₹1.00', 'Demo Store']);
    expect(orderLink.verify(components[2].parameters[0].text)).toEqual({ shop: SHOP, orderId: null, productId: null });
    await WhatsAppTemplate.updateOne({ key: 'order_confirmation_image' }, { status: 'PENDING' });
    expect((await auto.testTemplate(SHOP)).name).toBe('srb_order_confirmation_v1');
  });

  test('the poller asks Meta for it once for sellers who had the message on before', async () => {
    await setup();
    cloud.createTemplate.mockResolvedValue({ id: '8001', status: 'PENDING', category: 'UTILITY' });
    const now = new Date();
    expect(await auto.addMissingPhotoTemplates(now, { force: true })).toBe(1);
    expect(cloud.createTemplate.mock.calls.map((c) => c[0].body.name)).toEqual(['srb_order_confirmation_v2']);
    expect(await auto.addMissingPhotoTemplates(now, { force: true })).toBe(0);
    // Between looks it does nothing; a refused one is asked for again a day later, a deleted one never.
    await WhatsAppTemplate.deleteMany({ key: 'order_confirmation_image' });
    expect(await auto.addMissingPhotoTemplates(new Date(Number(now) + MIN))).toBe(0);
    await rich({ status: 'CREATE_FAILED', metaTemplateId: null, lastSyncedAt: now });
    expect(await auto.addMissingPhotoTemplates(new Date(Number(now) + 23 * 60 * MIN), { force: true })).toBe(0);
    expect(await auto.addMissingPhotoTemplates(new Date(Number(now) + 25 * 60 * MIN), { force: true })).toBe(1);
    await WhatsAppTemplate.updateOne({ key: 'order_confirmation_image' }, { status: 'NOT_CREATED', metaTemplateId: null });
    expect(await auto.addMissingPhotoTemplates(new Date(Number(now) + 90 * 60 * MIN), { force: true })).toBe(0);
  });

  test('a store with the message off, disconnected or with an old token is not asked for', async () => {
    await setup({ messages: { orderConfirmation: false, abandonedCart: true } });
    const look = () => auto.addMissingPhotoTemplates(new Date(), { force: true });
    expect(await look()).toBe(0);
    await WhatsAppAccount.updateOne({}, { $set: { 'messages.orderConfirmation': true, status: 'disconnected' } });
    expect(await look()).toBe(0);
    await WhatsAppAccount.updateOne({}, { $set: { status: 'connected', tokenExpiresAt: new Date(Date.now() - MIN) } });
    expect(await look()).toBe(0);
    expect(cloud.createTemplate).not.toHaveBeenCalled();
  });
});
