/**
 * Phase 184: what the Automation page promises, checked on the real sender (server.js poller) with a real database:
 * switched-off ways stay silent, the daily limit counts every channel, and the seller's own words go out.
 * Only the push service and the email service are stand-ins.
 */
process.env.SHOPIFY_API_SECRET = 'test-secret';
process.env.RESEND_API_KEY = 'test-key';
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');
delete process.env.LLM_API_KEY;

const mockSend = jest.fn();
jest.mock('resend', () => ({ Resend: jest.fn().mockImplementation(() => ({ emails: { send: mockSend } })) }));
jest.mock('../utils/pushNotification', () => ({ sendPushToCustomers: jest.fn(), buildClickUrl: jest.fn() }));
jest.mock('../utils/productImage', () => ({ ...jest.requireActual('../utils/productImage'), fetchProductImage: jest.fn().mockResolvedValue(null) }));
jest.mock('../utils/timezone', () => ({ ...jest.requireActual('../utils/timezone'), isQuietNow: jest.fn(() => false) }));
jest.mock('../services/signalEngine', () => ({ runNightlySignals: jest.fn() }));

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const AbandonedCustomer = require('../models/AbandonedCustomer');
const AutomationConfig = require('../models/AutomationConfig');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const Signal = require('../models/Signal');
const SignalConfig = require('../models/SignalConfig');
const Store = require('../models/Store');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const { sendPushToCustomers } = require('../utils/pushNotification');
const { fetchProductImage } = require('../utils/productImage');
const { maybeScheduleRealtime } = require('../services/realtimeTrigger');
const { runBrainForProfile } = require('../services/brain');
const auto = require('../services/automaticMessages');
const { _processScheduledJobs: tick } = require('../server');

const SHOP = 'jaipur-threads.myshopify.com';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);
beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  jest.clearAllMocks();
  mockSend.mockResolvedValue({ data: { id: 'e1' }, error: null });
  sendPushToCustomers.mockResolvedValue({ success: true, sent: 1, tokensFound: 1 });
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_real', shopName: 'Jaipur Threads', currencyCode: 'INR', plan: 'pro', subscriptionStatus: 'active' });
});
afterEach(() => jest.restoreAllMocks());

const shopper = (extra = {}) => Profile.create({
  shopDomain: SHOP,
  identifiers: { emails: ['delivered@resend.dev'], cartTokens: ['cart_1'] },
  channels: { push: { subscribed: true }, email: { address: 'delivered@resend.dev' } },
  ...extra,
});
const cart = () => AbandonedCustomer.create({
  shopDomain: SHOP, sessionId: 'cart_1', email: 'delivered@resend.dev', cartValue: 799,
  productImageUrl: 'https://cdn.shopify.com/kurta.jpg', cartItems: [{ title: 'Blue Cotton Kurta', quantity: 1, price: 799 }],
});
const due = (profile, extra = {}) => ScheduledJob.create({
  shopDomain: SHOP, profileId: profile._id, signalType: 'cart_abandon', channel: 'push', cartToken: 'cart_1',
  status: 'pending', runAt: new Date(Date.now() - MIN), origin: 'automated', payload: { url: `https://${SHOP}` }, ...extra,
});
const wasSent = (profile, hoursAgo, extra = {}) => ScheduledJob.create({
  shopDomain: SHOP, profileId: profile._id, signalType: 'winback', channel: 'push', status: 'sent',
  sentAt: new Date(Date.now() - hoursAgo * HOUR), runAt: new Date(), ...extra,
});
const outcome = async (job) => { const j = await ScheduledJob.findById(job._id).lean(); return j.error ? `${j.status}:${j.error}` : j.status; };

describe('switches', () => {
  test('both ways on: a notification and the same message by email, with the cart in it', async () => {
    const p = await shopper();
    await cart();
    const job = await due(p);
    await tick();
    expect(await outcome(job)).toBe('sent');
    expect(sendPushToCustomers.mock.calls[0].slice(1, 3)).toEqual(['You left something behind', 'Come back and complete your order.']);
    expect(mockSend).toHaveBeenCalledTimes(1);
    const mail = mockSend.mock.calls[0][0];
    expect(mail.subject).toBe('You left items in your cart');
    expect(mail.from).toMatch(/^Jaipur Threads </);
    expect(mail.html).toContain('Blue Cotton Kurta');
    expect(mail.html).toContain('₹799.00');
    expect(mail.html).toContain('https://cdn.shopify.com/kurta.jpg');
    expect(mail.html).toContain('Complete your order');
    // Its own row, and the link carries that row: a sale from the email counts for the email.
    const row = await ScheduledJob.findOne({ shopDomain: SHOP, channel: 'email' }).lean();
    expect(row).toMatchObject({ status: 'sent', signalType: 'cart_abandon', payload: { subject: 'You left items in your cart' } });
    expect(mail.html).toContain(`/cart?ccf_src=email&amp;ccf_job=${row._id}`);
    expect((await Profile.findById(p._id).lean()).messages.map((m) => m.channel)).toEqual(['push', 'email']);
  });

  test('email switched off: only the notification', async () => {
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'cart_abandon', offChannels: ['email'] });
    await due(await shopper());
    await tick();
    expect(sendPushToCustomers).toHaveBeenCalledTimes(1);
    expect(mockSend).not.toHaveBeenCalled();
  });

  test.each([
    ['the notification way', () => SignalConfig.create({ shopDomain: SHOP, signalType: 'cart_abandon', offChannels: ['push'] })],
    ['the whole message', () => SignalConfig.create({ shopDomain: SHOP, signalType: 'cart_abandon', enabled: false })],
    ['"Send automatically"', () => AutomationConfig.create({ shopDomain: SHOP, enabled: false })],
  ])('%s switched off after it was planned: it does not go out', async (_, off) => {
    await off();
    const job = await due(await shopper());
    await tick();
    expect(await outcome(job)).toBe('skipped:switched_off');
    expect(sendPushToCustomers).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  test('a message the seller sends by hand ignores the switches', async () => {
    await AutomationConfig.create({ shopDomain: SHOP, enabled: false });
    const job = await due(await shopper(), { origin: 'manual' });
    await tick();
    expect(await outcome(job)).toBe('sent');
  });

  test('no email to someone who unsubscribed', async () => {
    await due(await shopper({ suppressed: true }));
    await tick();
    expect(mockSend).not.toHaveBeenCalled();
  });

  test('an email that fails is marked failed, not sent', async () => {
    mockSend.mockResolvedValue({ data: null, error: { message: 'refused' } });
    const job = await due(await shopper());
    await tick();
    expect(await outcome(job)).toBe('sent');
    expect(await ScheduledJob.findOne({ shopDomain: SHOP, channel: 'email' }).lean()).toMatchObject({ status: 'failed' });
  });
});

describe('the most messages for one customer', () => {
  test('2 a day by default, whichever way they went', async () => {
    const p = await shopper();
    await wasSent(p, 3);
    await wasSent(p, 5, { channel: 'email' });
    const job = await due(p);
    await tick();
    expect(await outcome(job)).toBe('skipped:daily_limit');
    expect(sendPushToCustomers).not.toHaveBeenCalled();
  });

  test('one left for today: the notification goes, the email does not', async () => {
    const p = await shopper();
    await wasSent(p, 3);
    await due(p);
    await tick();
    expect(sendPushToCustomers).toHaveBeenCalledTimes(1);
    expect(mockSend).not.toHaveBeenCalled();
  });

  test('a WhatsApp reminder counts; an order update only when the seller counts them', async () => {
    const p = await shopper({ channels: { push: { subscribed: true }, whatsapp: { phone: '+919825031847', consentedAt: new Date() } } });
    const who = { shopDomain: SHOP, profileId: p._id, cartToken: 'cart_1' };
    await wasSent(p, 1);
    await WhatsAppMessage.create({ shopDomain: SHOP, phone: '+919825031847', kind: 'order_confirmation', status: 'read' });
    expect(await auto.overLimit(who)).toBe(null);
    await Store.updateOne({ shopDomain: SHOP }, { 'caps.countOrderUpdates': true });
    expect(await auto.overLimit(who)).toBe('daily_limit');
    await Store.updateOne({ shopDomain: SHOP }, { 'caps.countOrderUpdates': false });
    await WhatsAppMessage.create({ shopDomain: SHOP, phone: '+919825031847', kind: 'abandoned_cart', status: 'failed' });
    expect(await auto.overLimit(who)).toBe(null);
    await WhatsAppMessage.create({ shopDomain: SHOP, phone: '+919825031847', kind: 'abandoned_cart', status: 'delivered' });
    expect(await auto.overLimit(who)).toBe('daily_limit');
    // The same customer found by phone, the way the WhatsApp queue asks.
    expect(await auto.overLimit({ shopDomain: SHOP, phone: '+919825031847' })).toBe('daily_limit');
  });

  test('the week has its own limit, but not for a message sent by hand', async () => {
    const p = await shopper();
    for (let i = 2; i < 7; i += 1) await wasSent(p, i * 24);
    const [own, hand] = [await due(p), await due(p, { origin: 'manual', signalType: 'lapsing' })];
    await tick();
    expect([await outcome(own), await outcome(hand)]).toEqual(['skipped:weekly_limit', 'sent']);
  });

  test('another customer is not affected', async () => {
    const p = await shopper();
    await wasSent(p, 1);
    await wasSent(p, 2);
    const other = await shopper({ identifiers: { cartTokens: ['cart_2'] } });
    const job = await due(other, { cartToken: 'cart_2' });
    await tick();
    expect(await outcome(job)).toBe('sent');
  });
});

describe('words', () => {
  test("the seller's own words go out on both ways", async () => {
    await SignalConfig.create({
      shopDomain: SHOP, signalType: 'cart_abandon',
      words: { push: { title: 'Priya, your kurta', body: 'Still here for you.' }, email: { subject: 'Your kurta', body: 'Namaste,\n\nIt is still here.' } },
    });
    await cart();
    await due(await shopper());
    await tick();
    expect(sendPushToCustomers.mock.calls[0].slice(1, 3)).toEqual(['Priya, your kurta', 'Still here for you.']);
    expect(mockSend.mock.calls[0][0].subject).toBe('Your kurta');
    expect(mockSend.mock.calls[0][0].html).toContain('Namaste,');
    expect(mockSend.mock.calls[0][0].html).toContain('It is still here.');
  });

  test('the product photo is asked for with the store’s real token', async () => {
    await due(await shopper(), { signalType: 'price_hesitation', payload: { url: `https://${SHOP}/products/987654` } });
    await tick();
    expect(fetchProductImage).toHaveBeenCalledWith(SHOP, 'shpat_real', '987654');
  });
});

describe('planning', () => {
  test('sent soon after: the way that is on, the product link and photo, words left for later', async () => {
    const p = await shopper();
    await cart();
    await AutomationConfig.create({ shopDomain: SHOP, realtimeTriggers: { cart_abandon: true }, cartAbandonDelay: 5 });
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'cart_abandon', offChannels: ['push'] });
    await Signal.create({ shopDomain: SHOP, profileId: p._id, type: 'cart_abandon', strength: 0.9, productId: '77', expiresAt: new Date(Date.now() + HOUR) });
    await maybeScheduleRealtime(SHOP, p._id, 'cart_abandon');
    const job = await ScheduledJob.findOne({ shopDomain: SHOP }).lean();
    expect(job).toMatchObject({ channel: 'email', origin: 'automated', payload: { title: '', body: '', url: `https://${SHOP}/products/77`, imageUrl: 'https://cdn.shopify.com/kurta.jpg' } });
    expect(Math.round((job.runAt - Date.now()) / MIN)).toBe(5);
  });

  test('sent soon after: nothing when every way is off', async () => {
    const p = await shopper();
    await AutomationConfig.create({ shopDomain: SHOP, realtimeTriggers: { cart_abandon: true } });
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'cart_abandon', enabled: false });
    await maybeScheduleRealtime(SHOP, p._id, 'cart_abandon');
    expect(await ScheduledJob.countDocuments()).toBe(0);
  });

  test('best time: a message with no way left makes room for the next one', async () => {
    const p = await shopper({ channels: { push: { subscribed: true } }, identifiers: { cartTokens: ['cart_1'] } });
    const expiresAt = new Date(Date.now() + HOUR);
    await Signal.create([
      { shopDomain: SHOP, profileId: p._id, type: 'checkout_abandon', strength: 1, expiresAt },
      { shopDomain: SHOP, profileId: p._id, type: 'browse_abandon', strength: 0.4, expiresAt },
    ]);
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'checkout_abandon', offChannels: ['push'] });
    expect(await runBrainForProfile(p._id, SHOP)).toMatchObject({ signalType: 'browse_abandon', channel: 'push' });
  });
});
