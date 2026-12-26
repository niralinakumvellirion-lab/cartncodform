'use strict';
/** Phase 158 — fixes from the all-feature check: words per event, dead push devices, widgets seen, skip reasons. */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
jest.setTimeout(60000);

const Store = require('../models/Store');
const Profile = require('../models/Profile');
const CustomerPushSubscription = require('../models/CustomerPushSubscription');
const { fallbackCopy, isCartSignal, plainEmailHtml } = require('../utils/signalCopy');
const { KEYS } = require('../utils/automationEvents');
const { markWidgetSeen, widgetSeenAt } = require('../utils/widgetSeen');
const { markNoLiveDevice, clearPushSuppression } = require('../services/pushHygiene');
const { skipReason } = require('../utils/skipReason');
const { moneySummary } = require('../services/moneySummary');

const SHOP = 'check.myshopify.com';
let mongod;
beforeAll(async () => { mongod = await MongoMemoryServer.create(); await mongoose.connect(mongod.getUri()); });
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  await Promise.all([Store.deleteMany({}), Profile.deleteMany({}), CustomerPushSubscription.deleteMany({})]);
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', currencyCode: 'USD' });
});

describe('built-in words', () => {
  it.each(KEYS)('%s has its own push and email', (key) => {
    const push = fallbackCopy(key, 'push');
    const email = fallbackCopy(key, 'email');
    expect(push.title && push.body && email.subject && email.body).toBeTruthy();
    expect(push.title.length).toBeLessThanOrEqual(50);
    expect(push.body.length).toBeLessThanOrEqual(90);
    if (key !== 'cart_abandon') {
      expect(`${push.title} ${push.body} ${email.subject} ${email.body}`).not.toMatch(/left something|in your cart|complete your order\./i);
    }
  });
  it('only cart events count as a cart message', () => {
    expect(KEYS.filter(isCartSignal)).toEqual(['cart_abandon', 'checkout_abandon']);
    expect(isCartSignal(undefined)).toBe(true); // old jobs without an event were cart reminders
  });
  it('the plain email is escaped and links to the store', () => {
    const html = plainEmailHtml('Hi <b>\n\nThanks', 'https://check.myshopify.com/?a=1&b=2');
    expect(html).toMatch(/<p [^>]*>Hi &lt;b&gt;<\/p><p [^>]*>Thanks<\/p>/);
    expect(html).toContain('href="https://check.myshopify.com/?a=1&amp;b=2"');
  });
});

describe('a shopper with no live push device', () => {
  const profile = (extra) => Profile.create({
    shopDomain: SHOP,
    identifiers: { cartTokens: ['old', 'new'], pushTokens: ['tok'] },
    channels: { push: { subscribed: true }, email: { address: 'a@example.com' } },
    ...extra,
  });
  it('push goes off, and a visit does not turn it on again', async () => {
    const p = await profile();
    expect(await markNoLiveDevice(SHOP, 'new')).toEqual({ noDevice: true });
    expect((await Profile.findById(p._id).lean()).channels.push.subscribed).toBe(false);
    await clearPushSuppression(p._id, SHOP);
    expect((await Profile.findById(p._id).lean()).channels.push.subscribed).toBe(false);
  });
  it.each([[{ cartToken: 'old', token: 'x' }], [{ cartToken: 'other', token: 'tok' }]])('a live device keeps push on: %j', async (sub) => {
    const p = await profile();
    await CustomerPushSubscription.create({ shopDomain: SHOP, ...sub });
    expect(await markNoLiveDevice(SHOP, 'new')).toEqual({ noDevice: false });
    expect((await Profile.findById(p._id).lean()).channels.push.subscribed).toBe(true);
  });
});

describe('widgets seen on the store', () => {
  it('saves a date per block, once an hour', async () => {
    const t = new Date('2026-12-23T10:00:00Z');
    expect(await markWidgetSeen(SHOP, 'reviews', t)).toBe(true);
    expect(await markWidgetSeen(SHOP, 'reviews', new Date(+t + 60000))).toBe(false);
    expect(await markWidgetSeen(SHOP, 'reviews', new Date(+t + 2 * 3600000))).toBe(true);
    const s = await Store.findOne({ shopDomain: SHOP });
    expect(widgetSeenAt(s, 'reviews')).toEqual(new Date(+t + 2 * 3600000));
    expect(widgetSeenAt(s, 'size')).toBeNull();
  });
  it('knows the game too (phase 168)', async () => {
    expect(await markWidgetSeen(SHOP, 'game')).toBe(true);
    expect(widgetSeenAt(await Store.findOne({ shopDomain: SHOP }), 'game')).toBeInstanceOf(Date);
  });
  it('ignores an unknown block or shop', async () => {
    expect(await markWidgetSeen(SHOP, 'accessToken')).toBe(false);
    expect(await markWidgetSeen('evil.com', 'size')).toBe(false);
  });
});

it('money shows the store currency when nothing was sold this month', async () => {
  expect((await moneySummary(SHOP, {})).currency).toBe('USD');
});

it('a skip reason is plain words, and an unknown error is never shown', () => {
  expect(skipReason('No customer email for this cart')).toBe('no email for this cart');
  expect(skipReason('something about a@example.com')).toBe('');
  expect(skipReason(undefined)).toBe('');
});
