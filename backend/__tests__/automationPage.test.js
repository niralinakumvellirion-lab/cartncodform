/** Phase 184: the Automation page's data and saving (services/automationPage.js + routes/automation.js). */
process.env.SHOPIFY_API_SECRET = 'test-secret';
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');
delete process.env.LLM_API_KEY;

jest.mock('../utils/whatsappCloud', () => ({
  ...jest.requireActual('../utils/whatsappCloud'), createTemplate: jest.fn(), getTemplatesByName: jest.fn(), uploadTemplateMedia: jest.fn(),
}));

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const AttributedEvent = require('../models/AttributedEvent');
const AutomationConfig = require('../models/AutomationConfig');
const CopyCache = require('../models/CopyCache');
const PriceDropConfig = require('../models/PriceDropConfig');
const RestockConfig = require('../models/RestockConfig');
const ScheduledJob = require('../models/ScheduledJob');
const SignalConfig = require('../models/SignalConfig');
const Store = require('../models/Store');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppCustomTemplate = require('../models/WhatsAppCustomTemplate');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const cloud = require('../utils/whatsappCloud');
const { encryptSecret } = require('../utils/appCredentials');
const { PUSH, EMAIL } = require('../utils/signalCopy');
const P = require('../services/automationPage');
const router = require('../routes/automation');

const SHOP = 'jaipur-threads.myshopify.com';
const OTHER = 'someone-else.myshopify.com';
const NOW = new Date('2026-12-26T09:00:00Z');
let mongod;
let store;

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
  delete process.env.LLM_API_KEY;
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  store = await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', shopName: 'Jaipur Threads', currencyCode: 'INR', plan: 'pro', subscriptionStatus: 'active' });
});
afterEach(() => jest.restoreAllMocks());

const page = (opts) => P.page(store, { now: NOW, ...opts });
const one = async (id, opts) => (await page(opts)).messages.find((m) => m.id === id);
const ways = (m) => Object.fromEntries(Object.entries(m.ways).map(([k, w]) => [k, w.on]));
const save = (id, body) => P.saveMessage(store, id, body);
const connect = (messages = { orderConfirmation: true }) => WhatsAppAccount.create({
  shopDomain: SHOP, wabaId: '1', phoneNumberId: '2', accessTokenEnc: encryptSecret('EAAG-token-long-enough-1234567890'), status: 'connected', messages,
});

describe('a new store', () => {
  test('every message is there, on, with the words that really go out', async () => {
    const p = await page();
    expect(p).toMatchObject({ enabled: true, isNew: true, month: 'now', dayCount: 26, days: [], whatsapp: { connected: false } });
    expect(p.store).toEqual({ name: 'Jaipur Threads', logoUrl: null });
    expect(p.limits).toEqual({ perDay: 2, offers: 1, quiet: { start: 22, end: 8 }, orderUpdates: 'always' });
    expect(p.messages.map((m) => m.id)).toEqual([
      'browse_abandon', 'high_intent', 'price_hesitation', 'email_capture', 'cart_abandon', 'checkout_abandon', 'order_placed',
      'order_shipped', 'order_arriving', 'order_delivered',
      'cod_to_prepaid', 'post_purchase_d3', 'price_drop', 'back_in_stock', 'lapsing', 'winback',
    ]);
    const cart = p.messages.find((m) => m.id === 'cart_abandon');
    expect(cart).toMatchObject({ name: 'Cart left behind', group: 'cart', cart: true, timing: { when: 'best', minutes: 60 }, numbers: {} });
    expect(cart.ways.push).toEqual({ on: true, title: PUSH.cart_abandon.title, body: PUSH.cart_abandon.body, ready: true, mine: false });
    expect(cart.ways.email).toMatchObject({ on: true, title: EMAIL.cart_abandon.subject, body: EMAIL.cart_abandon.body });
    expect(p.messages.find((m) => m.id === 'email_capture').ways.email).toBeUndefined();
  });

  test('WhatsApp messages show their real words and are off until it is connected', async () => {
    const placed = await one('order_placed');
    expect(Object.keys(placed.ways)).toEqual(['whatsapp']);
    expect(placed.ways.whatsapp).toMatchObject({ on: false, photo: true, buttons: ['Track order', 'View product'], checking: false, mine: false });
    expect(placed.ways.whatsapp.body).toContain('your order is confirmed');
    expect(placed.ways.whatsapp.fields).toContainEqual({ name: 'Order number', token: '{Order number}' });
    expect(ways(await one('checkout_abandon'))).toEqual({ whatsapp: false, push: true, email: true });
  });

  test('Price drop and Back in stock ask to be set up first, until their button is on the store', async () => {
    expect(await one('price_drop')).toMatchObject({ setup: '/admin/price-drop', ways: { push: { on: false }, email: { on: false } } });
    store.widgetsSeenAt = { restock: new Date() };
    await store.save();
    expect((await one('back_in_stock')).setup).toBe(null);
  });
});

describe('numbers', () => {
  const job = (extra) => ScheduledJob.create({ shopDomain: SHOP, status: 'sent', signalType: 'cart_abandon', channel: 'push', sentAt: new Date('2026-12-10T10:00:00Z'), runAt: NOW, origin: 'automated', ...extra });
  const sale = (jobId, total, ts = '2026-12-12T08:00:00Z', extra = {}) => AttributedEvent.create({ shopDomain: SHOP, eventType: 'purchase', jobId, meta: { orderTotal: total }, ts: new Date(ts), ...extra });

  test('sent, tapped, orders and money, per message and way, for this and last month', async () => {
    const a = await job({ clickedAt: new Date() });
    await job({ outcome: 'converted' });
    await job();
    const mail = await job({ channel: 'email' });
    const old = await job({ sentAt: new Date('2026-11-20T10:00:00Z') });
    await job({ origin: 'manual' });
    await job({ shopDomain: OTHER });
    await sale(a._id, 799.5);
    await sale(mail._id, '1299');
    await sale(old._id, 500, '2026-11-21T08:00:00Z');
    await sale(null, 9999);
    const p = await page();
    expect(p.isNew).toBe(false);
    expect(p.messages.find((m) => m.id === 'cart_abandon').numbers).toEqual({
      push: { sent: 3, tapped: 2, orders: 1, earned: 799.5 }, email: { sent: 1, tapped: 0, orders: 1, earned: 1299 },
    });
    expect(p.days).toEqual(expect.arrayContaining([
      { day: 10, id: 'cart_abandon', way: 'push', sent: 3, earned: 0 }, { day: 12, id: 'cart_abandon', way: 'push', sent: 0, earned: 799.5 },
    ]));
    const last = await page({ month: 'last' });
    expect(last).toMatchObject({ month: 'last', dayCount: 30 });
    expect(last.messages.find((m) => m.id === 'cart_abandon').numbers).toEqual({ push: { sent: 1, tapped: 0, orders: 1, earned: 500 } });
  });

  test('WhatsApp: sent and read; tests and codes are not counted', async () => {
    const at = new Date('2026-12-20T10:00:00Z');
    await WhatsAppMessage.create([
      { shopDomain: SHOP, phone: '+919825031847', kind: 'order_confirmation', status: 'read', createdAt: at },
      { shopDomain: SHOP, phone: '+919825031847', kind: 'order_confirmation', status: 'delivered', createdAt: at },
      { shopDomain: SHOP, phone: '+919825031847', kind: 'order_confirmation', status: 'failed', createdAt: at },
      { shopDomain: SHOP, phone: '+919825031847', kind: 'test', status: 'read', createdAt: at },
    ]);
    expect((await one('order_placed')).numbers).toEqual({ whatsapp: { sent: 2, tapped: 1, orders: 0, earned: 0 } });
  });
});

describe('switches', () => {
  test('one way off, then both, then one on again; the older list agrees', async () => {
    expect((await save('cart_abandon', { ways: { email: false } })).message.ways).toMatchObject({ push: { on: true }, email: { on: false } });
    expect(ways((await save('cart_abandon', { ways: { push: false } })).message)).toEqual({ push: false, email: false });
    const { loadEvents } = require('../utils/automationEvents');
    expect((await loadEvents(SHOP)).rows.find((r) => r.key === 'cart_abandon').on).toBe(false);
    expect((await AutomationConfig.findOne({ shopDomain: SHOP }).lean()).enabledSignals.cart_abandon).toBe(false);
    expect(ways((await save('cart_abandon', { ways: { email: true } })).message)).toEqual({ push: false, email: true });
    expect((await loadEvents(SHOP)).rows.find((r) => r.key === 'cart_abandon').on).toBe(true);
    expect(ways(await one('browse_abandon'))).toEqual({ push: true, email: true });
  });

  test('Price drop uses the switches and words of its own page', async () => {
    await PriceDropConfig.create({ shopDomain: SHOP, enabled: true, channels: { push: true, email: true }, accentColor: '#112233' });
    const r = await save('price_drop', { ways: { email: false }, words: { way: 'push', title: 'Now {price}', body: 'It was {oldPrice}.' } });
    expect(r.message.ways.push).toMatchObject({ on: true, title: 'Now {price}', body: 'It was {oldPrice}.' });
    expect(r.message.ways.push.fields.map((f) => f.token)).toEqual(['{product}', '{price}', '{oldPrice}']);
    expect(await PriceDropConfig.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ enabled: true, channels: { push: true, email: false }, accentColor: '#112233', texts: { pushTitle: 'Now {price}' } });
    await save('price_drop', { ways: { push: false } });
    expect(await PriceDropConfig.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ enabled: false });
    expect(ways((await save('price_drop', { ways: { push: true } })).message)).toEqual({ push: true, email: false });
  });

  test('Back in stock, first time on: only the way that was asked for', async () => {
    expect(ways((await save('back_in_stock', { ways: { email: true } })).message)).toEqual({ push: false, email: true });
    expect(await RestockConfig.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ enabled: true, emailDelayMinutes: 60 });
  });

  test('WhatsApp needs a connected number', async () => {
    expect(await save('order_placed', { ways: { whatsapp: true } })).toEqual({ status: 409, error: 'Connect WhatsApp first.' });
    await connect();
    expect(ways((await save('order_placed', { ways: { whatsapp: false } })).message)).toEqual({ whatsapp: false });
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).messages.orderConfirmation).toBe(false);
  });

  test.each([
    [{ ways: {} }], [{ ways: { sms: true } }], [{ ways: { push: 'yes' } }], [{ timing: { when: 'later' } }],
    [{ timing: { when: 'after', minutes: 0 } }], [{ timing: { when: 'after', minutes: 99999 } }], [{ words: { way: 'whatsapp', body: 'x' } }],
    [{ words: { way: 'push', title: '', body: 'x' } }], [{ words: { way: 'push', title: 'x', body: '   ' } }], [{ words: { way: 'push', title: 'x', body: 'y'.repeat(161) } }],
  ])('refuses %j and saves nothing', async (body) => {
    expect(await save('cart_abandon', body)).toMatchObject({ status: 400, error: expect.any(String) });
    expect(await SignalConfig.countDocuments()).toBe(0);
    expect(await AutomationConfig.countDocuments()).toBe(0);
  });

  test('only cart, checkout and browse have a wait', async () => {
    expect(await save('lapsing', { timing: { when: 'after', minutes: 5 } })).toMatchObject({ status: 400 });
    expect((await save('cart_abandon', { timing: { when: 'after', minutes: 180 } })).message.timing).toEqual({ when: 'after', minutes: 180 });
    expect((await save('cart_abandon', { timing: { when: 'best' } })).message.timing).toEqual({ when: 'best', minutes: 180 });
  });
});

describe('words', () => {
  test("the seller's words replace ours", async () => {
    const r = await save('winback', { words: { way: 'email', title: ' We miss\nyou ', body: 'Namaste,\r\n\r\nCome by.' } });
    expect(r.message.ways.email).toMatchObject({ title: 'We miss you', body: 'Namaste,\n\nCome by.', mine: true, ready: true });
    expect(r.message.ways.push.mine).toBe(false);
  });

  test('AI words show once written; until then the page says so and never asks the AI by itself', async () => {
    process.env.LLM_API_KEY = 'k';
    const ask = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ content: [{ text: '{"title":"Hello again","subject":"Hello again","body":"Your cart is here."}' }], usage: { input_tokens: 5 } }) });
    expect((await one('cart_abandon')).ways.push).toMatchObject({ ready: false, body: '' });
    expect(ask).not.toHaveBeenCalled();
    expect((await P.words(store, 'cart_abandon')).ways.push).toMatchObject({ ready: true, title: 'Hello again', body: 'Your cart is here.' });
    expect(ask).toHaveBeenCalledTimes(2);
    expect((await one('cart_abandon')).ways.email).toMatchObject({ ready: true, title: 'Hello again' });
    expect(ask).toHaveBeenCalledTimes(2);
    const kept = await CopyCache.findOne({ shopDomain: SHOP }).lean();
    expect((kept.expiresAt - kept.createdAt) / 86400000).toBeGreaterThan(29);
  });

  test('the AI does not answer: our own words show, the ones that would go out', async () => {
    process.env.LLM_API_KEY = 'k';
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 500, json: async () => ({}), text: async () => '' });
    expect((await P.words(store, 'cart_abandon')).ways.push).toMatchObject({ ready: true, title: PUSH.cart_abandon.title });
  });

  test('WhatsApp words go to Meta; the old message shows until they are approved', async () => {
    await connect();
    cloud.uploadTemplateMedia.mockResolvedValue('4::handle');
    cloud.createTemplate.mockResolvedValue({ id: 't9', status: 'PENDING', category: 'UTILITY' });
    const body = 'Hello {Customer name}, we got your order {Order number}. Thank you!';
    const r = await save('order_placed', { words: { way: 'whatsapp', body } });
    expect(r.message.ways.whatsapp).toMatchObject({ checking: true, mine: false, latest: body });
    expect(r.message.ways.whatsapp.body).toContain('your order is confirmed');
    await WhatsAppCustomTemplate.updateOne({ shopDomain: SHOP }, { status: 'APPROVED' });
    expect((await one('order_placed')).ways.whatsapp).toMatchObject({ body, mine: true, checking: false, photo: true, latest: null });
  });
});

describe('the page itself', () => {
  test('limits and the main switch', async () => {
    expect(await P.savePage(store, { enabled: false, perDay: 1, quiet: { start: 0, end: 0 }, orderUpdates: 'count' }))
      .toEqual({ status: 200, enabled: false, limits: { perDay: 1, offers: 1, quiet: { start: 0, end: 0 }, orderUpdates: 'count' } });
    expect((await P.savePage(store, { offers: 3 })).limits.offers).toBe(3);
    expect((await P.savePage(store, { offers: 4 })).error).toContain('offers a week');
    const s = await Store.findOne({ shopDomain: SHOP }).lean();
    expect(s.caps).toMatchObject({ perDay: 1, perWeek: 5, countOrderUpdates: true });
  });

  test.each([[{ perDay: 0 }], [{ perDay: '2' }], [{ quiet: { start: 25, end: 8 } }], [{ orderUpdates: 'never' }], [{ enabled: 'no' }]])('refuses %j', async (body) => {
    expect(await P.savePage(store, body)).toMatchObject({ status: 400 });
  });

  test('every route asks who is calling and whose store it is', () => {
    const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
    const mine = router.stack.filter((l) => /\/(page|messages\/:id)$/.test(l.route.path));
    expect(mine).toHaveLength(4);
    for (const l of mine) expect(l.route.stack.slice(0, 2).map((x) => x.handle)).toEqual([requireAuth, requireStoreOwner]);
  });

  test('an unknown message is a 404', async () => {
    const h = router.stack.find((l) => l.route.path === '/:shopDomain/messages/:id' && l.route.methods.get).route.stack.at(-1).handle;
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await h({ store, params: { id: 'nope' }, method: 'GET' }, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
