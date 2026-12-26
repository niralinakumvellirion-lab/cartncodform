'use strict';

/**
 * The Dashboard's one summary (phase 157): services/dashboardHome.js + GET /api/dashboard/:shop/home.
 */

jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (req, _res, next) => next(),
  requireStoreOwner: (req, _res, next) => { req.store = { shopDomain: 'demo.myshopify.com' }; return next(); },
}));

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const AttributedEvent = require('../models/AttributedEvent');
const CodOrder = require('../models/CodOrder');
const ScheduledJob = require('../models/ScheduledJob');
const Store = require('../models/Store');
const Profile = require('../models/Profile');
const Signal = require('../models/Signal');
const AbandonedCustomer = require('../models/AbandonedCustomer');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const { dashboardHome, runningTotals, subscribedAt } = require('../services/dashboardHome');
const router = require('../routes/dashboard');

const SHOP = 'demo.myshopify.com';
const NOW = new Date('2026-11-20T10:00:00Z');

function handler(path, method) {
  const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
  return layer.route.stack.map((s) => s.handle);
}
async function run(req) {
  const res = { statusCode: 200, body: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  const chain = handler('/:shopDomain/home', 'get');
  let i = 0;
  const next = async () => { const h = chain[i++]; if (h) await h(req, res, next); };
  await next();
  return res;
}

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
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await Promise.all([AttributedEvent, ScheduledJob, Store, Profile, Signal, AbandonedCustomer, WhatsAppMessage].map((M) => M.deleteMany({})));
});
afterEach(() => jest.restoreAllMocks());

async function job(signalType, sentAt = NOW, shopDomain = SHOP) {
  return ScheduledJob.create({ shopDomain, signalType, channel: 'push', status: 'sent', runAt: sentAt, sentAt });
}
async function purchase(j, total, ts, extra = {}) {
  return AttributedEvent.create({
    shopDomain: SHOP, eventType: 'purchase', jobId: j ? j._id : undefined, ts,
    meta: { orderId: String(Math.random()), orderTotal: total, currency: 'INR' }, ...extra,
  });
}

const day = (d) => new Date(`${d}T10:00:00Z`);

test('running totals: one number per day, only days in range', () => {
  const rows = [{ ts: day('2026-11-01'), n: 5 }, { ts: day('2026-11-03'), n: 2.5 }, { ts: day('2026-12-01'), n: 99 }];
  expect(runningTotals(rows, new Date('2026-11-01T00:00:00Z'), new Date('2026-11-05T00:00:00Z'))).toEqual([5, 5, 7.5, 7.5]);
});

test('a shopper subscribes once: the first yes on any channel', () => {
  expect(subscribedAt({ channels: { push: { subscribedAt: day('2026-11-04') }, email: { consentedAt: day('2026-10-02') } } })).toEqual(day('2026-10-02'));
  expect(subscribedAt({ channels: { email: { address: 'x' } } })).toBeNull();
});

describe('dashboardHome', () => {
  test('a new store: zeros, no activity, default switches', async () => {
    await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x' });
    const h = await dashboardHome(SHOP, { now: NOW });
    expect(h).toMatchObject({ month: '2026-11', isCurrent: true, daysInMonth: 30, hasActivity: false, recentOrders: [], signals: [], whatsappWaiting: 0 });
    expect(h.metrics.sales).toMatchObject({ total: 0, prevTotal: 0, changePct: null });
    expect(h.metrics.sales.days).toHaveLength(20);
    expect(h.metrics.sales.prevDays).toHaveLength(31);
    expect(h.starters).toEqual({ cart: true, popup: true, cod: { on: false, seen: false } });
  });

  test('day by day, compared with the same days of last month', async () => {
    const cart = await job('cart_abandon', day('2026-11-02'));
    await job('cart_abandon', day('2026-11-02'));
    await job('price_drop', day('2026-10-30'));
    await purchase(cart, 1000, day('2026-11-03'));
    await purchase(cart, 500, day('2026-11-20'));
    await purchase(cart, 1000, day('2026-10-10'));
    await purchase(cart, 9000, day('2026-10-28')); // after the 20th: not in the comparison
    await AttributedEvent.create({ shopDomain: 'other.myshopify.com', eventType: 'purchase', ts: day('2026-11-03'), meta: { orderTotal: 77 } });
    const h = await dashboardHome(SHOP, { now: NOW });
    expect(h.metrics.sales).toMatchObject({ total: 1500, prevTotal: 1000, changePct: 50 });
    expect(h.metrics.sales.days.slice(0, 4)).toEqual([0, 0, 1000, 1000]);
    expect(h.metrics.sales.prevDays[30]).toBe(10000);
    expect(h.metrics.orders).toMatchObject({ total: 2, prevTotal: 1 });
    expect(h.metrics.sent.total).toBe(2);
    expect(h.byFeature).toEqual([{ key: 'cart', label: 'Cart reminders', revenue: 1500, orders: 2, sent: 2 }]);
    expect(h.hasActivity).toBe(true);

    const last = await dashboardHome(SHOP, { month: '2026-10', now: NOW });
    expect(last).toMatchObject({ isCurrent: false, daysInMonth: 31 });
    expect(last.metrics.sales.total).toBe(10000);
    expect(last.metrics.sales.days).toHaveLength(31);
  });

  test('messages sent count automatic WhatsApp, not tests, phone codes or failures', async () => {
    const wa = (kind, status) => WhatsAppMessage.create({ shopDomain: SHOP, phone: '+910000000000', kind, status, createdAt: day('2026-11-05') });
    await wa('abandoned_cart', 'read');
    await wa('order_confirmation', 'sent');
    await wa('test', 'sent');
    await wa('cod_otp', 'delivered');
    await wa('abandoned_cart', 'failed');
    const h = await dashboardHome(SHOP, { now: NOW });
    expect(h.metrics.sent.total).toBe(2);
    expect(h.byFeature).toEqual([{ key: 'cart', label: 'Cart reminders', revenue: 0, orders: 0, sent: 1 }]); // no order confirmations here
  });

  test('new subscribers: this month only, each shopper once', async () => {
    await Profile.create({ shopDomain: SHOP, channels: { push: { subscribed: true, subscribedAt: day('2026-11-04') }, email: { address: 'a@x.in', consentedAt: day('2026-11-06') } } });
    await Profile.create({ shopDomain: SHOP, channels: { push: { subscribed: true, subscribedAt: day('2026-11-07') }, email: { address: 'b@x.in', consentedAt: day('2026-01-02') } } });
    await Profile.create({ shopDomain: SHOP });
    expect((await dashboardHome(SHOP, { now: NOW })).metrics.subscribers.total).toBe(1);
  });

  test('latest orders: who, what and why; unknown stays empty; five at most', async () => {
    const p = await Profile.create({ shopDomain: SHOP, name: 'Priya S.' });
    const j = await job('price_drop');
    await purchase(j, 2499, day('2026-11-19'), { profileId: p._id, meta: { orderId: '1', orderName: '#1001', product: 'Lehenga choli', orderTotal: 2499, currency: 'INR' } });
    await AbandonedCustomer.create({ shopDomain: SHOP, cartToken: 'c1', cartItems: [{ title: 'Dupatta' }], recoveredOrderId: '2', recoveredOrderName: '#1000' });
    await purchase(null, 899, day('2026-11-18'), { meta: { orderId: '2', orderTotal: 899, currency: 'INR' } });
    for (let i = 0; i < 5; i += 1) await purchase(j, 10, day('2026-11-02'));
    const { recentOrders } = await dashboardHome(SHOP, { now: NOW });
    expect(recentOrders).toHaveLength(5);
    expect(recentOrders[0]).toMatchObject({ shopper: 'Priya S.', order: '#1001', product: 'Lehenga choli', feature: 'price_drop', amount: 2499 });
    expect(recentOrders[1]).toMatchObject({ shopper: null, order: '#1000', product: 'Dupatta', feature: 'other', amount: 899 });
    expect(recentOrders[2]).toMatchObject({ shopper: null, order: null, product: null });
  });

  test('jobs to do: live signals and WhatsApp shoppers not messaged yet', async () => {
    const id = () => new mongoose.Types.ObjectId();
    const later = new Date('2026-12-20T00:00:00Z');
    await Signal.create([
      { shopDomain: SHOP, profileId: id(), type: 'cart_abandon', strength: 1, expiresAt: later },
      { shopDomain: SHOP, profileId: id(), type: 'cart_abandon', strength: 1, expiresAt: later },
      { shopDomain: SHOP, profileId: id(), type: 'lapsing', strength: 1, expiresAt: later },
      { shopDomain: SHOP, profileId: id(), type: 'winback', strength: 1, expiresAt: day('2026-11-01') },
    ]);
    const wa = (phone) => Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone, consentedAt: NOW } } });
    const [a] = [await wa('+911'), await wa('+912')];
    await ScheduledJob.create({ shopDomain: SHOP, profileId: a._id, channel: 'whatsapp', status: 'sent', runAt: NOW, sentAt: NOW });
    const h = await dashboardHome(SHOP, { now: NOW });
    expect(h.signals).toEqual([{ type: 'cart_abandon', count: 2 }, { type: 'lapsing', count: 1 }]);
    expect(h.whatsappWaiting).toBe(1);
  });

  test('switches follow the store: popup off, COD form live or switched off', async () => {
    await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', codFormSeenAt: NOW, popup: { enabled: false } });
    expect((await dashboardHome(SHOP, { now: NOW })).starters).toMatchObject({ popup: false, cod: { on: true, seen: true } });
    await Store.updateOne({ shopDomain: SHOP }, { codFormOff: true });
    expect((await dashboardHome(SHOP, { now: NOW })).starters.cod).toEqual({ on: false, seen: true });
    await require('../utils/automationEvents').saveEvents(SHOP, [{ key: 'cart_abandon', on: false }]);
    expect((await dashboardHome(SHOP, { now: NOW })).starters.cart).toBe(false);
  });
});

describe('setupDone: the normal Dashboard opens after the setup steps', () => {
  const ticked = (doneAt) => ({ shopDomain: SHOP, accessToken: 'shpat_x', installedAt: day('2026-11-10'), onboarding: { steps: [{ id: 'embed', done: true, doneAt }] } });
  const setup = async () => (await dashboardHome(SHOP, { now: NOW })).setupDone;

  test('theme step ticked and a feature on → done, even with nothing sent', async () => {
    await Store.create(ticked(day('2026-11-11')));
    expect(await dashboardHome(SHOP, { now: NOW })).toMatchObject({ setupDone: true, hasActivity: false });
  });

  test('theme step not ticked, or ticked before a reinstall → not done', async () => {
    expect(await setup()).toBe(false); // no store row
    await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x' });
    expect(await setup()).toBe(false);
    await Store.deleteMany({});
    await Store.create(ticked(day('2026-11-01')));
    expect(await setup()).toBe(false);
  });

  test('every first feature off → not done', async () => {
    await Store.create({ ...ticked(day('2026-11-11')), popup: { enabled: false } });
    await require('../utils/automationEvents').saveEvents(SHOP, [{ key: 'cart_abandon', on: false }]);
    expect(await setup()).toBe(false);
  });
});

describe('phase 180: the setup guide and COD orders', () => {
  const store = (over = {}) => ({ shopDomain: SHOP, accessToken: 'shpat_x', installedAt: day('2026-11-10'), ...over });
  const shows = async () => (await dashboardHome(SHOP, { now: NOW })).showGuide;
  const embed = { steps: [{ id: 'embed', done: true, doneAt: day('2026-11-11') }] };

  test('a new store sees it; skipped or finished → not again', async () => {
    await Store.create(store());
    expect(await shows()).toBe(true);
    await Store.updateOne({ shopDomain: SHOP }, { $set: { 'onboarding.guide.closedAt': day('2026-11-12') } });
    expect(await shows()).toBe(false);
  });

  test('picked but not finished: it goes on where it was left, also with the theme step done', async () => {
    await Store.create(store({ onboarding: { ...embed, guide: { goals: ['cod'], pickedAt: day('2026-11-12') } } }));
    expect(await shows()).toBe(true);
  });

  test('a store set up before the guide, or one that sent something, never sees it by itself', async () => {
    await Store.create(store({ onboarding: embed }));
    expect(await shows()).toBe(false);
    await Store.updateOne({ shopDomain: SHOP }, { $unset: { 'onboarding.steps': 1 } });
    expect(await shows()).toBe(true);
    await ScheduledJob.collection.insertOne({ shopDomain: SHOP, status: 'sent', sentAt: day('2026-11-12') });
    expect(await shows()).toBe(false);
  });

  test('COD orders of this month, without cancelled ones and other stores', async () => {
    const o = (over) => ({ shopDomain: SHOP, status: 'new', createdAt: day('2026-11-15'), ...over });
    await CodOrder.collection.insertMany([o(), o(), o({ status: 'cancelled' }), o({ createdAt: day('2026-10-05') }), o({ shopDomain: 'other.myshopify.com' })]);
    expect((await dashboardHome(SHOP, { now: NOW })).codOrders).toBe(2);
  });
});

test('route: a month can be picked; a bad month → 400', async () => {
  const ok = await run({ params: { shopDomain: SHOP }, query: { month: '2026-10' } });
  expect(ok.body).toMatchObject({ month: '2026-10' });
  const bad = await run({ params: { shopDomain: SHOP }, query: { month: 'nov' } });
  expect(bad.statusCode).toBe(400);
});

test('phase 195: how many visitors of the last 30 days have a name to us', async () => {
  const visitor = (n, identifiers = {}, lastSeenAt = day('2026-11-15'), shopDomain = SHOP) => Profile.create({ shopDomain, lastSeenAt, identifiers: { sessionIds: [`s${n}`], ...identifiers } });
  await Promise.all([
    visitor(1), visitor(2, {}, day('2026-10-22')), visitor(3), visitor(4, { emails: ['a@x.in'] }), visitor(5, { phones: ['+919825031847'] }), visitor(6, { customerId: '77' }),
    visitor(7, { emails: ['old@x.in'] }, day('2026-10-19')), // last here more than 30 days ago
    visitor(8, { sessionIds: [], emails: ['never@x.in'] }), // bought elsewhere, never seen on the store
    visitor(9, { emails: ['b@x.in'] }, day('2026-11-15'), 'other.myshopify.com'),
  ]);
  expect((await dashboardHome(SHOP, { month: '2026-11', now: NOW })).visitors).toEqual({ total: 6, known: 3 });
  expect((await dashboardHome('empty.myshopify.com', { month: '2026-11', now: NOW })).visitors).toEqual({ total: 0, known: 0 });
});
