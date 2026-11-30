/**
 * Phase 32 — Automation as one list. Old settings → rows → saved back gives the same values, and a row's
 * on/off writes both switches the brain checks (AutomationConfig.enabledSignals + SignalConfig.enabled).
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const AutomationConfig = require('../models/AutomationConfig');
const SignalConfig = require('../models/SignalConfig');
const Signal = require('../models/Signal');
const ev = require('../utils/automationEvents');
const automationRouter = require('../routes/automation');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');

const SHOP = 'one-list.myshopify.com';
const OTHER = 'other.myshopify.com';
let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([AutomationConfig.init(), SignalConfig.init(), Signal.init()]);
}, 60000);
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(async () => {
  await Promise.all([AutomationConfig.deleteMany({}), SignalConfig.deleteMany({}), Signal.deleteMany({})]);
});

function handlerFor(path, method) {
  const layer = automationRouter.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}
function mockRes() {
  const res = { body: null, statusCode: 200 };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}
const asInput = (rows) => rows.map(({ key, on, when, minutes }) => ({ key, on, when, minutes }));

describe('one row per event', () => {
  it('every event once, no "Website visit" (nothing sends it)', () => {
    const rows = ev.toRows(null, []);
    expect(rows.map((r) => r.key)).toEqual(ev.KEYS);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    expect(rows.find((r) => r.key === 'page_visit')).toBeUndefined();
  });

  it('defaults: all on, cart/checkout/browse planned at the best time with their delays', () => {
    const rows = ev.toRows(null, []);
    expect(rows.every((r) => r.on)).toBe(true);
    const cart = rows.find((r) => r.key === 'cart_abandon');
    expect(cart).toMatchObject({ canSendSoon: true, when: 'best', minutes: 60 });
    expect(rows.find((r) => r.key === 'browse_abandon').minutes).toBe(30);
    expect(rows.find((r) => r.key === 'lapsing')).toMatchObject({ canSendSoon: false, when: 'best', minutes: null });
  });

  it('off in either old switch shows as off', () => {
    const rows = ev.toRows({ enabledSignals: { winback: false } }, [{ signalType: 'lapsing', enabled: false }]);
    expect(rows.find((r) => r.key === 'winback').on).toBe(false);
    expect(rows.find((r) => r.key === 'lapsing').on).toBe(false);
    expect(rows.find((r) => r.key === 'cart_abandon').on).toBe(true);
  });

  it('channel note follows the brain (and a per-event override)', () => {
    expect(ev.channelNote('cart_abandon')).toMatch(/^Push first/);
    expect(ev.channelNote('lapsing')).toMatch(/^Email first/);
    expect(ev.channelNote('cart_abandon', 'email')).toMatch(/^Email first/);
  });
});

describe('save round-trip', () => {
  it('old settings → one list → saved again keeps every value', async () => {
    await AutomationConfig.create({
      shopDomain: SHOP, enabled: true, brainRunHour: 4,
      cartAbandonDelay: 45, checkoutAbandonDelay: 120, browseAbandonDelay: 20, pageVisitDelay: 15,
      enabledSignals: { winback: false, page_visit: false },
      realtimeTriggers: { cart_abandon: true, page_visit: true },
    });
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'high_intent', enabled: false, channelOverride: 'email' });
    const before = await AutomationConfig.findOne({ shopDomain: SHOP }).lean();

    const loaded = await ev.loadEvents(SHOP);
    await ev.saveEvents(SHOP, ev.cleanRows(asInput(loaded.rows)).rows, loaded.enabled);

    const after = await AutomationConfig.findOne({ shopDomain: SHOP }).lean();
    for (const f of ['enabled', 'brainRunHour', 'cartAbandonDelay', 'checkoutAbandonDelay', 'browseAbandonDelay', 'pageVisitDelay']) {
      expect(after[f]).toBe(before[f]);
    }
    expect(after.realtimeTriggers.cart_abandon).toBe(true);
    expect(after.realtimeTriggers.page_visit).toBe(true); // not listed, untouched
    expect(after.enabledSignals.page_visit).toBe(false);
    expect(after.enabledSignals.winback).toBe(false);
    // high_intent was off only in SignalConfig: now off in both, and the channel override is kept
    expect(after.enabledSignals.high_intent).toBe(false);
    const hi = await SignalConfig.findOne({ shopDomain: SHOP, signalType: 'high_intent' }).lean();
    expect(hi).toMatchObject({ enabled: false, channelOverride: 'email' });
    const wb = await SignalConfig.findOne({ shopDomain: SHOP, signalType: 'winback' }).lean();
    expect(wb.enabled).toBe(false);
  });

  it('turning an event on turns on both switches; "after" sets the instant trigger and wait', async () => {
    await AutomationConfig.create({ shopDomain: SHOP, enabledSignals: { browse_abandon: false } });
    await SignalConfig.create({ shopDomain: SHOP, signalType: 'browse_abandon', enabled: false });
    const res = await ev.saveEvents(SHOP, [{ key: 'browse_abandon', on: true, when: 'after', minutes: 90 }]);
    const cfg = await AutomationConfig.findOne({ shopDomain: SHOP }).lean();
    expect(cfg.enabledSignals.browse_abandon).toBe(true);
    expect(cfg.realtimeTriggers.browse_abandon).toBe(true);
    expect(cfg.browseAbandonDelay).toBe(90);
    expect((await SignalConfig.findOne({ shopDomain: SHOP, signalType: 'browse_abandon' }).lean()).enabled).toBe(true);
    expect(res.rows.find((r) => r.key === 'browse_abandon')).toMatchObject({ on: true, when: 'after', minutes: 90 });
  });

  it('people waiting now are counted per event (expired ones not)', async () => {
    const pid = new mongoose.Types.ObjectId();
    const future = new Date(Date.now() + 3600e3);
    await Signal.create([
      { shopDomain: SHOP, profileId: pid, type: 'cart_abandon', strength: 0.5, expiresAt: future },
      { shopDomain: SHOP, profileId: new mongoose.Types.ObjectId(), type: 'cart_abandon', strength: 0.5, expiresAt: future },
      { shopDomain: SHOP, profileId: pid, type: 'lapsing', strength: 0.5, expiresAt: new Date(Date.now() - 1000) },
      { shopDomain: OTHER, profileId: pid, type: 'cart_abandon', strength: 0.5, expiresAt: future },
    ]);
    const { rows } = await ev.loadEvents(SHOP);
    expect(rows.find((r) => r.key === 'cart_abandon').waiting).toBe(2);
    expect(rows.find((r) => r.key === 'lapsing').waiting).toBe(0);
  });
});

describe('validation', () => {
  it('rejects a bad wait and a missing on/off; ignores unknown events', () => {
    expect(ev.cleanRows('x').error).toBeTruthy();
    expect(ev.cleanRows([{ key: 'cart_abandon', on: true, when: 'after', minutes: 0 }]).error).toMatch(/1 minute and 7 days/);
    expect(ev.cleanRows([{ key: 'cart_abandon', on: 'yes', when: 'best' }]).error).toMatch(/on\/off/);
    expect(ev.cleanRows([{ key: 'cart_abandon', on: true, when: 'soon' }]).error).toMatch(/Choose when/);
    expect(ev.cleanRows([{ key: 'page_visit', on: true }, { key: '$where', on: true }]).rows).toEqual([]);
  });
});

describe('routes (scoped to the signed-in store)', () => {
  it('GET returns the list for req.store only', async () => {
    await AutomationConfig.create({ shopDomain: OTHER, enabled: false });
    const res = mockRes();
    await handlerFor('/:shopDomain/events', 'get')({ params: { shopDomain: OTHER }, store: { shopDomain: SHOP } }, res);
    expect(res.body.enabled).toBe(true);
    expect(res.body.rows).toHaveLength(ev.KEYS.length);
  });

  it('PUT saves the master switch and rows; bad input → 400', async () => {
    const put = handlerFor('/:shopDomain/events', 'put');
    const res = mockRes();
    await put({ store: { shopDomain: SHOP }, body: { enabled: false, rows: [{ key: 'winback', on: false }] } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.enabled).toBe(false);
    expect(res.body.rows.find((r) => r.key === 'winback').on).toBe(false);
    const bad = mockRes();
    await put({ store: { shopDomain: SHOP }, body: { rows: [{ key: 'cart_abandon', on: true, when: 'after', minutes: 99999 }] } }, bad);
    expect(bad.statusCode).toBe(400);
  });

  it('both routes use requireAuth + requireStoreOwner', () => {
    for (const m of ['get', 'put']) {
      const layer = automationRouter.stack.find((l) => l.route && l.route.path === '/:shopDomain/events' && l.route.methods[m]);
      const fns = layer.route.stack.map((s) => s.handle);
      expect(fns).toEqual(expect.arrayContaining([requireAuth, requireStoreOwner]));
    }
  });
});
