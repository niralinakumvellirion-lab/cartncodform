'use strict';

/**
 * Phase 180 — the setup guide: what the seller picked, and each step saving the feature's real settings
 * (services/setupGuide.js, routes/onboarding.js). Real in-memory MongoDB; auth, Shopify and Meta are replaced.
 */

jest.mock('../middleware/requireOwner', () => {
  const Store = require('../models/Store');
  const owner = async (req, res, next) => {
    req.store = await Store.findOne({ shopDomain: req.params.shopDomain });
    if (!req.store) return res.status(404).json({ error: 'Store not found' });
    return next();
  };
  return { requireAuth: (_req, _res, next) => next(), requireStoreOwner: owner, requireStoreOwnerAnyPlan: owner };
});
jest.mock('../services/offerSync', () => ({ syncOffers: jest.fn(async () => ({ synced: true, results: [] })), removeOfferDiscount: jest.fn() }));
jest.mock('../services/hideCodCustomization', () => ({ ensureHideCod: jest.fn(async () => {}) }));
jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn(async () => ({})) }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const Offer = require('../models/Offer');
const CodOtpSettings = require('../models/CodOtpSettings');
const DiscountConfig = require('../models/DiscountConfig');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const { syncOffers } = require('../services/offerSync');
const { ensureHideCod } = require('../services/hideCodCustomization');
const whatsapp = require('../services/whatsappAutomation');
const otp = require('../utils/codOtp');
const partial = require('../utils/partialCod');
const prepaid = require('../utils/prepaidOffer');
const fake = require('../utils/fakeOrderCheck');
const pincode = require('../utils/pincodeChecker');
const { loadEvents } = require('../utils/automationEvents');
const { getFeatureStatus } = require('../utils/featureStatus');
const { GOALS, picksOf } = require('../utils/onboarding');
const { rangesFor } = require('../services/setupGuide');

const SHOP = 'guide-shop.myshopify.com';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/onboarding', require('../routes/onboarding'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api/onboarding/${SHOP}/guide`;
}, 60000);
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  syncOffers.mockClear();
  ensureHideCod.mockClear();
  await Store.create({ shopDomain: SHOP, accessToken: 't', installedAt: new Date(Date.now() - 60000), betaTier: 'pro', currencyCode: 'INR' });
});
afterEach(() => jest.restoreAllMocks());

const call = async (path = '', method = 'GET', body) => {
  const r = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const pick = (goals, more = {}) => call('/goals', 'PUT', { goals, ...more });
const save = (id, values, finish) => call(`/steps/${id}`, 'PUT', { values, finish });

describe('what the seller wants', () => {
  test('a new store: nothing picked, good first values', async () => {
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body).toMatchObject({ goals: [], other: '', picked: false, done: [], closed: false, currency: 'INR', joinPct: 10 });
    expect(body.values).toMatchObject({ flag: true, adv: false, advance: 99, note: true, join: true, pct: 5, max: 100, two: 10, three: 15, order: true, cart: true, stars: true, pin: true, size: false });
    expect(body.ranges.advance).toEqual({ min: 49, max: 499, step: 10 });
  });

  test('saved per store, in the order of the steps; unknown or empty answers are refused', async () => {
    expect((await pick(['trust', 'cod'], { other: '  <b>Loyalty</b>\npoints ' })).body).toMatchObject({ goals: ['cod', 'trust'], other: 'b Loyalty /b points', picked: true });
    expect((await pick(['sell-everything'])).status).toBe(400);
    expect((await pick([])).status).toBe(400);
    expect((await pick([], { something: true })).body).toMatchObject({ goals: [], picked: true });
    expect((await pick([], { other: 'x'.repeat(900) })).body.other).toHaveLength(300);
  });

  test('a reinstall asks again', async () => {
    await pick(['cod']);
    await save('cod', {});
    await call('/close', 'POST', {});
    expect((await call()).body).toMatchObject({ picked: true, done: ['cod'], closed: true });
    await Store.updateOne({ shopDomain: SHOP }, { $set: { installedAt: new Date(Date.now() + 1000) } });
    expect((await call()).body).toMatchObject({ goals: [], picked: false, done: [], closed: false });
  });

  test('the older setup steps and the guide do not wipe each other', async () => {
    await pick(['cod']);
    const r = await fetch(`${base.replace(/\/guide$/, '')}/steps/embed`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"done":true}' });
    expect(r.status).toBe(200);
    expect((await save('cod', {})).body).toMatchObject({ goals: ['cod'], done: ['theme', 'cod'] });
    const s = await Store.findOne({ shopDomain: SHOP });
    expect(picksOf(s)).toMatchObject({ goals: ['cod'], done: ['theme', 'cod'] });
    expect(s.onboarding.steps).toHaveLength(1);
  });

  test('a step done from Home is added to the picks', async () => {
    await pick(['cod']);
    expect((await save('prepaid', { pct: 5, max: 100 })).body.goals).toEqual(['cod', 'prepaid']);
  });
});

describe('steps save the real settings', () => {
  test('stop fake orders: check, codes for every order, a small advance', async () => {
    const r = await save('fake', { flag: true, otp: true, adv: true, advance: 149 });
    expect(r.status).toBe(200);
    expect(r.body.done).toEqual(['fake']);
    expect((await fake.getSettings(SHOP)).enabled).toBe(true);
    expect(await otp.getSettings(SHOP)).toMatchObject({ enabled: true, mode: 'all' });
    expect(await partial.getSettings(SHOP)).toMatchObject({ enabled: true, advanceType: 'fixed', value: 149 });
    expect(ensureHideCod).toHaveBeenCalledTimes(1);
    expect((await save('fake', { flag: false, otp: false, adv: false, advance: 149 })).body.values).toMatchObject({ flag: false, otp: false, adv: false, advance: 149 });
    expect((await fake.getSettings(SHOP)).enabled).toBe(false);
  });

  test('a rule chosen earlier stays: codes above an amount, an advance in percent', async () => {
    await CodOtpSettings.create({ shopDomain: SHOP, enabled: false, mode: 'above', above: 1500 });
    await partial.saveSettings(SHOP, { enabled: true, advanceType: 'percent', value: 10, maxAdvance: 200, mustAbove: 0 });
    expect((await call()).body.values.advance).toBeNull();
    await save('fake', { flag: true, otp: true, adv: true });
    expect(await otp.getSettings(SHOP)).toMatchObject({ enabled: true, mode: 'above', above: 1500 });
    expect(await partial.getSettings(SHOP)).toMatchObject({ enabled: true, advanceType: 'percent', value: 10, maxAdvance: 200 });
  });

  test('phone codes are offered only when one can be sent', async () => {
    jest.spyOn(otp, 'otpWay').mockResolvedValue(null);
    let g = (await call()).body;
    expect(g.can.otp).toBe(false);
    expect(g.values.otp).toBe(false);
    otp.otpWay.mockResolvedValue('sms');
    g = (await call()).body;
    expect(g.can.otp).toBe(true);
    expect(g.values.otp).toBe(true);
  });

  test('bring shoppers back: cart reminders keep their send time, and 10% for new visitors', async () => {
    const before = (await loadEvents(SHOP)).rows.find((r) => r.key === 'cart_abandon');
    await save('back', { note: false, join: true });
    let ev = await loadEvents(SHOP);
    expect(ev.rows.find((r) => r.key === 'cart_abandon')).toMatchObject({ on: false, when: before.when, minutes: before.minutes });
    expect(ev.enabled).toBe(true);
    const d = await DiscountConfig.findOne({ shopDomain: SHOP }).lean();
    expect(d).toMatchObject({ pushDiscount: { enabled: true, percentage: 10, prefix: 'PUSH' }, emailDiscount: { enabled: true, percentage: 10, prefix: 'EMAIL' } });
    await save('back', { note: true, join: false });
    ev = await loadEvents(SHOP);
    expect(ev.rows.filter((r) => ['cart_abandon', 'checkout_abandon'].includes(r.key)).every((r) => r.on)).toBe(true);
    expect((await getFeatureStatus(SHOP)).popupoffer).toBe(false);
  });

  test('the seller’s own welcome discount is not changed', async () => {
    await DiscountConfig.create({ shopDomain: SHOP, emailDiscount: { enabled: true, percentage: 20 } });
    expect((await call()).body.joinPct).toBe(20);
    await save('back', { note: true, join: true });
    expect(await DiscountConfig.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ pushDiscount: { enabled: false }, emailDiscount: { enabled: true, percentage: 20 } });
  });

  test('the popup is off: the offer switches it on', async () => {
    await Store.updateOne({ shopDomain: SHOP }, { $set: { 'popup.enabled': false } });
    await save('back', { note: true, join: true });
    expect((await getFeatureStatus(SHOP)).popup).toBe(true);
    expect(syncOffers).toHaveBeenCalledTimes(1);
  });

  test('prepaid offer: percent and limit; wrong amounts are refused', async () => {
    await save('prepaid', { pct: 7, max: 150 });
    expect(await prepaid.getSettings(SHOP)).toMatchObject({ enabled: true, discountType: 'percent', value: 7, maxDiscount: 150, heading: 'Pay online and save' });
    const r = await save('prepaid', { pct: 0, max: 150 });
    expect(r.status).toBe(400);
    expect((await save('prepaid', {})).status).toBe(400);
  });

  test('a fixed prepaid amount set earlier is left alone', async () => {
    await prepaid.saveSettings(SHOP, { ...(await prepaid.getSettings(SHOP)), enabled: true, discountType: 'fixed', value: 50 });
    expect((await call()).body.own.prepaid).toBe(true);
    expect((await save('prepaid', { pct: 5, max: 100 })).body.done).toEqual(['prepaid']);
    expect(await prepaid.getSettings(SHOP)).toMatchObject({ discountType: 'fixed', value: 50 });
  });

  test('buy more: one offer for every product, changed again later, never doubled', async () => {
    await save('more', { two: 10, three: 15 });
    let all = await Offer.find({ shopDomain: SHOP }).lean();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ name: 'Buy more, save more', enabled: true, target: { mode: 'all' }, volume: { needsDetails: false } });
    expect(all[0].volume.tiers.map((t) => [t.minQty, t.percent])).toEqual([[2, 10], [3, 15]]);
    expect(syncOffers).toHaveBeenCalledTimes(1);
    await save('more', { two: 10, three: 15 });
    expect(syncOffers).toHaveBeenCalledTimes(1);
    const g = await save('more', { two: 12, three: 20 });
    expect(g.body.values).toMatchObject({ two: 12, three: 20 });
    all = await Offer.find({ shopDomain: SHOP }).lean();
    expect(all).toHaveLength(1);
    expect((await save('more', { two: 20, three: 20 })).status).toBe(400);
  });

  test('another kind of offer for every product is the seller’s own', async () => {
    await Offer.create({ shopDomain: SHOP, name: 'Set price', enabled: true, volume: { discountType: 'bundle', tiers: [{ minQty: 2, percent: 0, price: 999 }] } });
    expect((await call()).body.own.more).toBe(true);
    await save('more', { two: 10, three: 15 });
    expect(await Offer.countDocuments({ shopDomain: SHOP })).toBe(1);
  });

  test('an offer with the same name that is off: the new one gets a number', async () => {
    await Offer.create({ shopDomain: SHOP, name: 'Buy more, save more', enabled: false, volume: { tiers: [{ minQty: 2, percent: 5 }] } });
    await save('more', { two: 10, three: 15 });
    expect((await Offer.findOne({ shopDomain: SHOP, enabled: true }).lean()).name).toBe('Buy more, save more 2');
  });

  test('WhatsApp needs a connected number; then the messages go to Meta', async () => {
    const ask = jest.spyOn(whatsapp, 'ensureTemplate').mockResolvedValue(null);
    expect((await save('wa', { order: true, cart: true })).status).toBe(409);
    await WhatsAppAccount.create({ shopDomain: SHOP, status: 'connected', wabaId: '1', phoneNumberId: '2' });
    const r = await save('wa', { order: true, cart: false });
    expect(r.body).toMatchObject({ done: ['wa'], whatsapp: { connected: true, waiting: true }, values: { order: true, cart: false } });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith(SHOP, expect.any(String));
  });

  test('trust: reviews, delivery dates and a size finder that knows what the store sells', async () => {
    expect((await save('trust', { stars: true, pin: true, size: true })).body.error).toBe('Choose what you sell.');
    await save('trust', { stars: false, pin: true, size: true, sizeType: 'shoes' });
    expect(await getFeatureStatus(SHOP)).toMatchObject({ reviews: false, pincode: true, size: true });
    expect((await pincode.loadSettings(SHOP)).enabled).toBe(true);
    expect((await call()).body.values).toMatchObject({ stars: false, pin: true, size: true, sizeType: 'shoes' });
    await save('trust', { stars: true, pin: false, size: false });
    expect(await getFeatureStatus(SHOP)).toMatchObject({ reviews: true, pincode: false, size: false });
  });

  test('COD form switched off earlier is switched on again', async () => {
    await Store.updateOne({ shopDomain: SHOP }, { $set: { codFormOff: true } });
    await save('cod', {});
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).codFormOff).toBe(false);
  });

  test('finish false saves the switches without ticking the step; an unknown step is refused', async () => {
    const r = await save('trust', { stars: true, pin: true, size: false }, false);
    expect(r.body.done).toEqual([]);
    expect((await getFeatureStatus(SHOP)).pincode).toBe(true);
    expect((await save('theme', {})).status).toBe(400);
  });
});

describe('amounts', () => {
  test('a store outside India: small amounts, no pincodes', async () => {
    await Store.updateOne({ shopDomain: SHOP }, { $set: { currencyCode: 'USD' } });
    const g = (await call()).body;
    expect(g.values).toMatchObject({ advance: 2, max: 5, pin: false });
    expect(g.can.pin).toBe(false);
  });

  test('a saved amount outside the slider widens it', () => {
    expect(rangesFor('INR', { max: 1234 }).max).toEqual({ min: 20, max: 1234, step: 1 });
    expect(rangesFor('INR', { advance: 99 }).advance.step).toBe(10);
  });

  test('every goal has a step that saves', async () => {
    const values = { flag: true, otp: false, adv: false, note: true, join: true, pct: 5, max: 100, two: 10, three: 15, order: true, cart: true, stars: true, pin: true, size: false };
    await WhatsAppAccount.create({ shopDomain: SHOP, status: 'connected', wabaId: '1', phoneNumberId: '2' });
    jest.spyOn(whatsapp, 'ensureTemplate').mockResolvedValue(null);
    for (const id of GOALS) expect((await save(id, values)).status).toBe(200);
    expect((await call()).body.done).toEqual([...GOALS]);
  });
});
