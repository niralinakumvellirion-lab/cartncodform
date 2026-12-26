/**
 * Phase 185: Shipped, Out for delivery and Delivered, from Shopify's webhook to what the customer gets, with a real
 * database and the real poller. Shopify, Meta, the push service and the email service are stand-ins.
 */
process.env.SHOPIFY_API_SECRET = 'test-secret';
process.env.RESEND_API_KEY = 'test-key';
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');
delete process.env.LLM_API_KEY;

const mockSend = jest.fn();
jest.mock('resend', () => ({ Resend: jest.fn().mockImplementation(() => ({ emails: { send: mockSend } })) }));
jest.mock('../utils/pushNotification', () => ({ sendPushToCustomers: jest.fn(), sendPushToProfile: jest.fn(), sendPushToStore: jest.fn(), buildClickUrl: jest.fn() }));
jest.mock('../utils/productImage', () => ({
  ...jest.requireActual('../utils/productImage'),
  fetchProductImage: jest.fn().mockResolvedValue(null),
  fetchProductImageWithTimeout: jest.fn().mockResolvedValue('https://cdn.shopify.com/kurta.jpg'),
}));
jest.mock('../utils/timezone', () => ({ ...jest.requireActual('../utils/timezone'), isQuietNow: jest.fn(() => false) }));
jest.mock('../services/signalEngine', () => ({ runNightlySignals: jest.fn(), computeSignalsForProfile: jest.fn() }));
jest.mock('../utils/whatsappCloud', () => ({ ...jest.requireActual('../utils/whatsappCloud'), sendTemplate: jest.fn(), createTemplate: jest.fn(), getTemplatesByName: jest.fn(), uploadTemplateMedia: jest.fn() }));

const crypto = require('crypto');
const express = require('express');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const Shipment = require('../models/Shipment');
const SignalConfig = require('../models/SignalConfig');
const AutomationConfig = require('../models/AutomationConfig');
const Store = require('../models/Store');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const { encryptSecret } = require('../utils/appCredentials');
const { sendPushToCustomers, sendPushToProfile } = require('../utils/pushNotification');
const { sendTemplate } = require('../utils/whatsappCloud');
const { processWhatsAppOutbox } = require('../services/whatsappAutomation');
const { noteOrder, processShipments, _internals } = require('../services/shippingUpdates');
const { _processScheduledJobs: tick } = require('../server');

const SHOP = 'jaipur-threads.myshopify.com';
const PHONE = '+919825031847';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
let mongod;
let graphql;
let shopify; // Shopify's own view of the orders, by number

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Shipment.init(), WhatsAppOutbox.init(), ScheduledJob.init()]);
}, 60000);
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); }, 60000);
beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  jest.clearAllMocks();
  mockSend.mockResolvedValue({ data: { id: 'e1' }, error: null });
  sendPushToCustomers.mockResolvedValue({ success: true, sent: 1, tokensFound: 1 });
  sendPushToProfile.mockResolvedValue({ success: true, sent: 1, tokensFound: 1 });
  sendTemplate.mockResolvedValue({ wamid: 'wamid.1' });
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  shopify = {};
  graphql = jest.fn(async (shop, token, query, { ids }) => ({ data: { nodes: ids.map((id) => shopify[id.split('/').pop()] || null) }, errors: [] }));
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_real', shopName: 'Jaipur Threads', currencyCode: 'INR', plan: 'pro', subscriptionStatus: 'active' });
});
afterEach(() => jest.restoreAllMocks());

const run = (now = new Date(), over = {}) => processShipments(now, { graphql, token: async () => 'shpat_real', ...over });

/** The order as the webhook tells it. */
const hook = (id = 5001, extra = {}) => ({
  id, name: `#${id}`, email: 'delivered@resend.dev', currency: 'INR', total_price: '1299.00', financial_status: 'pending',
  payment_gateway_names: ['Cash on Delivery (COD)'], customer: { id: 77, first_name: 'Priya' },
  shipping_address: { first_name: 'Priya', phone: '9825031847', country_code: 'IN' },
  line_items: [{ product_id: 987654, title: 'Blue Cotton Kurta', quantity: 1, current_quantity: 1, price: '1299.00' }],
  fulfillments: [{ id: 1, status: 'success', shipment_status: null, created_at: ago(MIN) }], ...extra,
});
/** The same order as Shopify's API has it. */
const parcel = (displayStatus, extra = {}) => ({
  id: 'gid://shopify/Fulfillment/1', status: 'SUCCESS', displayStatus, createdAt: ago(MIN), deliveredAt: null, estimatedDeliveryAt: null,
  trackingInfo: [{ number: 'BD1', url: null }], events: { nodes: [] }, ...extra,
});
const has = (id, parcels, extra = {}) => {
  shopify[id] = { id: `gid://shopify/Order/${id}`, cancelledAt: null, requiresShipping: true, displayFulfillmentStatus: 'FULFILLED', fulfillments: parcels, ...extra };
};
const event = (status, when) => ({ events: { nodes: [{ status, happenedAt: when }] } });
const shopper = (extra = {}) => Profile.create({
  shopDomain: SHOP, identifiers: { customerId: '77', emails: ['delivered@resend.dev'], cartTokens: ['cart_1'] },
  channels: { push: { subscribed: true }, email: { address: 'delivered@resend.dev' }, whatsapp: { phone: PHONE, consentedAt: new Date() } }, ...extra,
});
const KINDS = ['order_shipped', 'order_arriving', 'order_delivered'];
async function whatsapp(messages = { orderShipped: true, orderArriving: true, orderDelivered: true }, template = {}) {
  await WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: '1920206902685580', phoneNumberId: '1469284262945449', accessTokenEnc: encryptSecret('EAAG-token-long-enough-12345'), status: 'connected', messages,
  });
  await WhatsAppTemplate.create(KINDS.map((key) => ({ shopDomain: SHOP, key, name: `srb_${key}_v1`, language: 'en', status: 'APPROVED', category: 'UTILITY', ...template })));
}
const soon = () => Shipment.updateMany({}, { nextCheckAt: new Date(Date.now() - 1000) });
const jobs = () => ScheduledJob.find({ shopDomain: SHOP }).sort({ createdAt: 1 }).lean();

describe('from shipped to delivered', () => {
  test('each step is told once, on WhatsApp and as a notification', async () => {
    await shopper();
    await whatsapp();
    has(5001, [parcel('FULFILLED', { estimatedDeliveryAt: new Date(Date.now() + 2 * DAY).toISOString() })]);
    expect(await noteOrder(SHOP, hook())).toBe('new');
    expect(await run()).toBe(1);

    const [first] = await jobs();
    expect(first).toMatchObject({ signalType: 'order_shipped', channel: 'push', cartToken: 'cart_1', origin: 'automated', status: 'pending', payload: { imageUrl: 'https://cdn.shopify.com/kurta.jpg' } });
    expect(first.payload.url).toMatch(new RegExp(`^https://${SHOP}/apps/cartncodform/track\\?k=.+`));
    await tick();
    expect(sendPushToCustomers.mock.calls[0].slice(1, 4)).toEqual(['Your order is on its way', 'Tap to see where it is.', expect.stringContaining('&ccf_src=push&ccf_job=')]);
    expect(mockSend).not.toHaveBeenCalled(); // Shopify emails this itself

    await processWhatsAppOutbox();
    const sent = sendTemplate.mock.calls[0][0];
    expect(sent.name || sent.templateName || sent.template?.name).toBe('srb_order_shipped_v1');
    const text = JSON.stringify(sent.components);
    expect(text).toContain('Priya');
    expect(text).toContain('Blue Cotton Kurta');
    expect(text).toContain('#5001');
    expect(text).toMatch(/(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, \d+ \w+/);
    expect(sent.components.filter((c) => c.type === 'button')).toHaveLength(1);
    expect(sent.components.find((c) => c.type === 'header').parameters[0].image.link).toMatch('https://cdn.shopify.com/kurta.jpg');

    // The same webhook again, and a look with nothing new: silence.
    expect(await noteOrder(SHOP, hook())).toBe('seen');
    await soon();
    expect(await run()).toBe(0);

    has(5001, [parcel('OUT_FOR_DELIVERY', event('OUT_FOR_DELIVERY', ago(MIN)))]);
    await soon();
    expect(await run()).toBe(1);
    has(5001, [parcel('DELIVERED', { deliveredAt: ago(MIN) })]);
    await soon();
    expect(await run()).toBe(1);
    expect((await WhatsAppOutbox.find().sort({ createdAt: 1 }).lean()).map((r) => r.kind)).toEqual(KINDS);
    expect((await jobs()).map((j) => j.signalType)).toEqual(KINDS);
    // Finished: nothing about the customer is kept.
    expect(await Shipment.findOne().lean()).toMatchObject({ done: true, phone: null, values: null, stage: 'delivered' });
    await soon();
    graphql.mockClear();
    expect(await run()).toBe(0);
    expect(graphql).not.toHaveBeenCalled();
  });

  test('missed a step (quiet hours): only the newest one goes out', async () => {
    await shopper();
    has(5001, [parcel('FULFILLED')]);
    await noteOrder(SHOP, hook());
    expect(await run(new Date(), { isQuietNow: () => true })).toBe(0);
    expect(graphql).not.toHaveBeenCalled();
    has(5001, [parcel('OUT_FOR_DELIVERY', event('OUT_FOR_DELIVERY', ago(MIN)))]);
    expect(await run(new Date(Date.now() + 16 * MIN))).toBe(1);
    expect((await jobs()).map((j) => j.signalType)).toEqual(['order_arriving']);
  });

  test('several parcels: arrived only when all of them have', async () => {
    const one = parcel('DELIVERED', { deliveredAt: ago(HOUR) });
    const stage = (parcels, extra = {}) => _internals.stageOf({ requiresShipping: true, displayFulfillmentStatus: 'FULFILLED', fulfillments: parcels, ...extra })?.stage;
    expect(stage([one, parcel('IN_TRANSIT')])).toBe('shipped');
    expect(stage([one, parcel('OUT_FOR_DELIVERY')])).toBe('arriving');
    expect(stage([one], { displayFulfillmentStatus: 'PARTIALLY_FULFILLED' })).toBe('shipped');
    expect(stage([one, one])).toBe('delivered');
    expect(stage([parcel('READY_FOR_PICKUP')])).toBeUndefined();
    expect(stage([one], { requiresShipping: false })).toBeUndefined();
  });
});

describe('nothing for orders that are not news', () => {
  test('an order shipped last week and edited today is quiet, its delivery is not', async () => {
    await shopper();
    has(5001, [parcel('IN_TRANSIT', { createdAt: ago(6 * DAY) })]);
    expect(await noteOrder(SHOP, hook(5001, { fulfillments: [{ id: 1, status: 'success', created_at: ago(6 * DAY) }] }))).toBe('new');
    expect(await run()).toBe(0);
    has(5001, [parcel('DELIVERED', { createdAt: ago(6 * DAY), deliveredAt: ago(HOUR) })]);
    await soon();
    expect(await run()).toBe(1);
    expect((await jobs()).map((j) => j.signalType)).toEqual(['order_delivered']);
  });

  test('not shipped, long ago, cancelled, or nobody to tell: nothing is kept', async () => {
    expect(await noteOrder(SHOP, hook(1))).toBe('nobody');
    await shopper();
    expect(await noteOrder(SHOP, hook(2, { fulfillments: [] }))).toBe('none');
    expect(await noteOrder(SHOP, hook(3, { fulfillments: [{ id: 1, status: 'cancelled' }] }))).toBe('none');
    expect(await noteOrder(SHOP, hook(4, { fulfillments: [{ id: 1, status: 'success', created_at: ago(30 * DAY) }] }))).toBe('old');
    expect(await noteOrder(SHOP, {})).toBe('none');
    expect(await Shipment.countDocuments()).toBe(0);
    await noteOrder(SHOP, hook(6));
    expect(await noteOrder(SHOP, hook(6, { cancelled_at: ago(0) }))).toBe('cancelled');
    expect(await run()).toBe(0);
  });

  test('cancelled at Shopify, or gone: stops', async () => {
    await shopper();
    await noteOrder(SHOP, hook(1));
    await noteOrder(SHOP, hook(2));
    has(1, [parcel('FULFILLED')], { cancelledAt: ago(0) });
    expect(await run()).toBe(0);
    expect(await Shipment.countDocuments({ done: true, phone: null })).toBe(2);
  });
});

describe('the seller decides', () => {
  test('"Send automatically" off, or the store has no plan: silence', async () => {
    await shopper();
    await whatsapp();
    await AutomationConfig.create({ shopDomain: SHOP, enabled: false });
    has(5001, [parcel('FULFILLED')]);
    await noteOrder(SHOP, hook());
    await run();
    expect(await ScheduledJob.countDocuments()).toBe(0);
    expect(await WhatsAppOutbox.countDocuments()).toBe(0);
    await Store.updateOne({ shopDomain: SHOP }, { uninstalledAt: new Date() });
    await soon();
    graphql.mockClear();
    await run();
    expect(graphql).not.toHaveBeenCalled();
  });

  test('email on: the same news by email, with a link to the order', async () => {
    await shopper();
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'order_shipped', offChannels: [] });
    has(5001, [parcel('FULFILLED')]);
    await noteOrder(SHOP, hook());
    await run();
    await tick();
    expect(sendPushToCustomers).toHaveBeenCalledTimes(1);
    const mail = mockSend.mock.calls[0][0];
    expect(mail.subject).toBe('Your order is on its way');
    expect(mail.html).toContain('Track your order');
    expect(mail.html).toContain('/apps/cartncodform/track?k=');
    expect(mail.html).toContain('because you ordered from Jaipur Threads');
  });

  test('every way off: no job', async () => {
    await shopper();
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'order_shipped', enabled: false });
    has(5001, [parcel('FULFILLED')]);
    await noteOrder(SHOP, hook());
    await run();
    expect(await ScheduledJob.countDocuments()).toBe(0);
  });

  test('goes out over the daily limit, unless order updates count as messages', async () => {
    const p = await shopper();
    const sent = (n) => ScheduledJob.create({ shopDomain: SHOP, profileId: p._id, signalType: `m${n}`, channel: 'push', status: 'sent', sentAt: new Date(), runAt: new Date() });
    await sent(1);
    await sent(2);
    has(5001, [parcel('FULFILLED')]);
    await noteOrder(SHOP, hook());
    await run();
    await tick();
    expect(sendPushToCustomers).toHaveBeenCalledTimes(1);
    await Store.updateOne({ shopDomain: SHOP }, { 'caps.countOrderUpdates': true });
    has(5001, [parcel('DELIVERED', { deliveredAt: ago(MIN) })]);
    await soon();
    await run();
    await tick();
    expect(sendPushToCustomers).toHaveBeenCalledTimes(1);
    expect(await ScheduledJob.findOne({ signalType: 'order_delivered' }).lean()).toMatchObject({ status: 'skipped', error: 'daily_limit' });
  });

  test('WhatsApp switched off, no consent, or filed by Meta as an ad: not on WhatsApp', async () => {
    await whatsapp({ orderShipped: true, orderArriving: false, orderDelivered: true }, { category: 'MARKETING' });
    await shopper();
    has(5001, [parcel('FULFILLED')]);
    await noteOrder(SHOP, hook());
    await run();
    expect(await WhatsAppOutbox.countDocuments()).toBe(0);
    await WhatsAppTemplate.updateMany({}, { category: 'UTILITY' });
    await Profile.updateMany({}, { 'channels.whatsapp.optedOutAt': new Date() });
    has(5001, [parcel('DELIVERED', { deliveredAt: ago(MIN) })]);
    await soon();
    await run();
    expect(await WhatsAppOutbox.countDocuments()).toBe(0);
  });
});

test('a customer without a cart gets it on their own devices, never the whole store', async () => {
  const p = await shopper({ identifiers: { customerId: '77', pushTokens: ['device_1'] } });
  has(5001, [parcel('FULFILLED')]);
  await noteOrder(SHOP, hook());
  await run();
  await tick();
  expect(sendPushToCustomers).not.toHaveBeenCalled();
  expect(sendPushToProfile).toHaveBeenCalledWith(SHOP, p._id, expect.objectContaining({ title: 'Your order is on its way' }));
});

test('Shopify does not answer: tried again later, nothing lost', async () => {
  await shopper();
  has(5001, [parcel('FULFILLED')]);
  await noteOrder(SHOP, hook());
  graphql.mockRejectedValueOnce(new Error('down'));
  expect(await run()).toBe(0);
  expect(await run(new Date(Date.now() + 16 * MIN))).toBe(1);
});

test('the date it arrives, in words', () => {
  const now = new Date('2026-12-26T08:00:00Z');
  expect(_internals.arrivalText('2026-12-28T12:00:00Z', now, 'Asia/Kolkata')).toBe('Monday, 28 December');
  expect(_internals.arrivalText(null, now, 'Asia/Kolkata')).toBe('soon');
  expect(_internals.arrivalText('2026-12-20T12:00:00Z', now, 'Asia/Kolkata')).toBe('soon');
});

describe('webhooks', () => {
  let server; let base;
  beforeAll(async () => {
    const app = express();
    app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } }));
    app.use('/api/webhooks', require('../routes/webhooks'));
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}/api/webhooks`;
  });
  afterAll(() => new Promise((r) => server.close(r)));
  const post = (path, body, sign = true) => {
    const raw = JSON.stringify(body);
    const hmac = sign ? crypto.createHmac('sha256', 'test-secret').update(raw, 'utf8').digest('base64') : 'nope';
    return fetch(`${base}/${path}`, { method: 'POST', body: raw, headers: { 'Content-Type': 'application/json', 'X-Shopify-Shop-Domain': SHOP, 'X-Shopify-Hmac-Sha256': hmac } });
  };

  test('orders/updated is noted, and refused without a valid signature', async () => {
    await shopper();
    expect((await post('order-updated', hook(), false)).status).toBe(401);
    expect(await Shipment.countDocuments()).toBe(0);
    expect((await post('order-updated', hook())).status).toBe(200);
    expect(await Shipment.findOne().lean()).toMatchObject({ orderId: '5001', phone: PHONE, productId: '987654', done: false });
    const said = JSON.stringify([...console.log.mock.calls, ...console.warn.mock.calls, ...console.error.mock.calls]);
    expect(said).not.toMatch(/9825031847|delivered@resend|Priya/);
  });

  test('a customer who asks to be forgotten: their order on the way goes too, others stay', async () => {
    const ComplianceRequest = require('../models/ComplianceRequest');
    await shopper();
    await noteOrder(SHOP, hook());
    await Shipment.create({ shopDomain: SHOP, orderId: '9', phone: '+919876543210', nextCheckAt: new Date() });
    const cr = await ComplianceRequest.create({ shopDomain: SHOP, topic: 'customers/redact', identifiers: { customerId: '77', email: 'delivered@resend.dev', phone: PHONE } });
    await require('../routes/webhooks').runCustomersRedact(cr);
    expect((await Shipment.find().lean()).map((r) => r.orderId)).toEqual(['9']);
  });
});
