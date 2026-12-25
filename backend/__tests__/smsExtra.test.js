'use strict';

/**
 * Phase 179 — extra code SMS above the plan's month: bought packs (early access, UPI) and "keep sending" on the
 * Shopify bill. Real in-memory MongoDB; MSG91, Shopify and the owner's email are faked.
 */
process.env.APP_CREDENTIALS_KEY = 'a'.repeat(64);
process.env.SHOPIFY_API_KEY = 'main-client-id';
process.env.SHOPIFY_API_SECRET = 'extra-sms-secret';

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn(async () => ({ shop: { id: 'gid://shopify/Shop/77' } })) }));
jest.mock('../utils/shopify', () => ({ ...jest.requireActual('../utils/shopify'), refreshAccessTokenIfNeeded: jest.fn(async () => 'offline') }));
jest.mock('../utils/partnerApi', () => ({ isPartnerApiConfigured: () => true, getPartnerActiveSubscription: jest.fn() }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendSmsTopupEmail: jest.fn(async () => ({ success: true })) }));
jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (_q, _s, next) => next(),
  requireStoreOwner: async (req, res, next) => {
    req.store = await require('../models/Store').findOne({ shopDomain: req.params.shopDomain });
    return req.store ? next() : res.status(404).json({ error: 'Store not found' });
  },
}));
jest.mock('../middleware/requireStaff', () => ({
  requireStaff: (req, _s, next) => { req.staff = { email: 'owner@p.test', role: 'owner' }; next(); },
  requireRole: () => (_q, _s, next) => next(),
}));
jest.mock('../utils/betaAccess', () => ({ ...jest.requireActual('../utils/betaAccess'), syncBetaStore: jest.fn(async () => null) }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const BetaApp = require('../models/BetaApp');
const Staff = require('../models/Staff');
const CodOtp = require('../models/CodOtp');
const CodOtpSettings = require('../models/CodOtpSettings');
const PlatformSetting = require('../models/PlatformSetting');
const SmsCharge = require('../models/SmsCharge');
const { getPartnerActiveSubscription } = require('../utils/partnerApi');
const { sendSmsTopupEmail } = require('../utils/email');
const otp = require('../utils/codOtp');
const extra = require('../utils/smsExtra');
const billing = require('../services/smsBilling');

const SHOP = 'extra-sms.myshopify.com';
const NOW = new Date();
const MONTH = otp.monthKey(NOW);
const realFetch = global.fetch;
let mongod; let server; let base;
let smsOk; let events; let tokens; let eventStatus;

const shopifyStore = (over = {}) => Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: 'all-in-one', ...over });
const earlyStore = async () => {
  await BetaApp.create({ code: 'T007', clientId: 'betaclientid0000000000000000000b', secretEnc: 'x', shopDomain: SHOP });
  return Store.create({ shopDomain: SHOP, accessToken: 't', shopName: 'Choli House', betaTier: 'pro' });
};
const settings = (over = {}) => CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all', usageMonth: MONTH, usageSent: 500, ...over });
const row = () => CodOtpSettings.findOne({ shopDomain: SHOP }).lean();
let n = 0;
const send = () => { n += 1; return otp.sendCode({ shopDomain: SHOP, phone: `98250${String(10000 + n)}`, ip: `1.1.1.${n}` }); };
async function req(method, path, body) {
  const r = await realFetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}
const put = (over) => req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all', above: 500, ...over });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  await mongoose.connect(mongod.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/cod-otp', require('../routes/codOtp'));
  app.use('/api/beta-apps', require('../routes/platform/betaApps'));
  await new Promise((done) => { server = app.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 70000);
afterAll(async () => {
  global.fetch = realFetch;
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((done) => { server.close(done); });
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(async () => {
  await Promise.all([Store, BetaApp, Staff, CodOtp, CodOtpSettings, PlatformSetting, SmsCharge].map((m) => m.deleteMany({})));
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  process.env.MSG91_AUTH_KEY = 'k';
  process.env.MSG91_OTP_TEMPLATE_ID = 't';
  smsOk = true; events = []; tokens = 0; eventStatus = () => 202;
  billing._resetToken();
  otp._ipHits.clear();
  global.fetch = jest.fn(async (url, o) => {
    if (String(url).includes('msg91')) return { ok: smsOk, status: smsOk ? 200 : 401, json: async () => ({ type: smsOk ? 'success' : 'error' }) };
    if (String(url).endsWith('/auth/access_token')) { tokens += 1; return { ok: true, status: 200, json: async () => ({ access_token: `tok${tokens}` }) }; }
    if (String(url).includes('/events')) {
      const e = { ...JSON.parse(o.body), auth: o.headers.Authorization };
      const status = eventStatus(e);
      if (status === 'down') throw new Error('network');
      events.push(e);
      return { ok: status < 300, status, json: async () => ({}) };
    }
    throw new Error(`unexpected call: ${url}`);
  });
});

describe('price and UPI link', () => {
  it('₹0.60 an SMS, whole SMS only within a limit', () => {
    expect(extra.PACKS.map(extra.amountOf)).toEqual([300, 600, 1200]);
    expect([60, 300, 301, 6000].map(extra.smsFor)).toEqual([100, 500, 501, 10000]);
    expect([0, null, undefined, 'x'].map(extra.smsFor)).toEqual([0, 0, 0, 0]);
  });
  it('the link has the ID, amount and note; a bad ID is refused', async () => {
    expect(extra.upiLink({ upiId: 'shop.pay@okbank', amount: 300, note: 'SMS T007' }))
      .toBe('upi://pay?pa=shop.pay@okbank&pn=ShopiReachBoost&am=300.00&cu=INR&tn=SMS%20T007');
    for (const bad of ['name', 'a@b', 'x y@bank', 'me@bank&am=1', 'me@bank.com']) expect(await extra.setUpiId(bad)).toBe(false);
    expect(await extra.setUpiId(' shop.pay@okbank ')).toBe(true);
    expect(await extra.getUpiId()).toBe('shop.pay@okbank');
  });
  it('who pays which way', () => {
    const paid = { plan: 'pro', planTier: 'all-in-one' };
    expect(extra.extraWay(paid)).toBe('shopify');
    expect(extra.extraWay({ betaTier: 'pro' })).toBe('upi');
    expect([null, {}, { plan: 'pro', planTier: 'starter' }, { ...paid, isInternal: true }].map(extra.extraWay)).toEqual([null, null, null, null]);
  });
});

describe('which SMS go first', () => {
  it('the month first, then the bought ones, then none', async () => {
    await earlyStore();
    await settings({ usageSent: 499, extraLeft: 1 });
    expect(await send()).toMatchObject({ ok: true, channel: 'sms' });
    expect(await row()).toMatchObject({ usageSent: 500, extraLeft: 1 });
    expect(await send()).toMatchObject({ ok: true, channel: 'sms' });
    expect(await row()).toMatchObject({ usageSent: 500, extraLeft: 0 });
    expect(await send()).toMatchObject({ ok: false, code: 'OFF' });
    expect(await otp.formBoot(SHOP)).toBeNull();
    expect(await SmsCharge.countDocuments()).toBe(0); // bought SMS never go on a Shopify bill
  });

  it('bought SMS are kept in a new month, and the bill starts at zero', async () => {
    await shopifyStore();
    await settings({ usageMonth: '2020-01', usageOver: 40, extraLeft: 7, overOn: true });
    await send();
    expect(await row()).toMatchObject({ usageMonth: MONTH, usageSent: 1, usageOver: 0, extraLeft: 7 });
  });

  it('keep sending: stops at the seller\'s limit, also with many at once', async () => {
    await shopifyStore();
    await settings({ overOn: true, overLimit: 60, usageOver: 97 });
    const all = await Promise.all([1, 2, 3, 4, 5, 6].map(send));
    expect(all.filter((r) => r.ok)).toHaveLength(3);
    expect(await row()).toMatchObject({ usageSent: 500, usageOver: 100 });
    expect(await SmsCharge.countDocuments({ shopDomain: SHOP, status: 'pending' })).toBe(3);
    expect(await otp.formBoot(SHOP)).toBeNull();
  });

  it('switched off, or a store that can\'t be billed: nothing above the month', async () => {
    await shopifyStore();
    await settings({ overOn: false });
    expect(await send()).toMatchObject({ ok: false, code: 'OFF' });
    await CodOtpSettings.updateOne({}, { overOn: true });
    await Store.updateOne({}, { planTier: 'growth' });
    expect(await send()).toMatchObject({ ok: false, code: 'OFF' });
    expect((await row()).usageOver).toBe(0);
  });

  it('an SMS that didn\'t go out goes back where it came from and is never billed', async () => {
    await shopifyStore();
    await settings({ extraLeft: 1, overOn: true });
    smsOk = false;
    expect(await send()).toMatchObject({ ok: false, code: 'SMS_FAILED' });
    expect(await row()).toMatchObject({ usageSent: 500, extraLeft: 1, usageOver: 0 });
    await CodOtpSettings.updateOne({}, { extraLeft: 0 });
    expect(await send()).toMatchObject({ ok: false, code: 'SMS_FAILED' });
    expect(await row()).toMatchObject({ usageSent: 500, extraLeft: 0, usageOver: 0 });
    expect(await SmsCharge.countDocuments()).toBe(0);
    smsOk = true; // clears the refusal count for the next tests
    expect(await send()).toMatchObject({ ok: true });
  });
});

describe('Keep sending (Shopify stores)', () => {
  it('asks Shopify for the charge once, when it is switched on', async () => {
    await shopifyStore();
    await settings();
    expect((await put({ overOn: true, overLimit: 59 })).status).toBe(400);
    expect((await put({ overOn: true, overLimit: 6001 })).status).toBe(400);
    getPartnerActiveSubscription.mockResolvedValueOnce({ handles: ['all-in-one'] });
    expect((await put({ overOn: true, overLimit: 300 })).status).toBe(409);
    getPartnerActiveSubscription.mockRejectedValueOnce(new Error('down'));
    expect((await put({ overOn: true, overLimit: 300 })).status).toBe(409);
    expect((await row()).overOn).toBe(false);

    getPartnerActiveSubscription.mockResolvedValueOnce({ handles: ['all-in-one', 'extra_sms'] });
    const on = await put({ overOn: true, overLimit: 300 });
    expect(on.body.extra).toEqual({ way: 'shopify', price: 0.6, left: 0, on: true, limit: 300, used: 0, max: 500 });
    expect(on.body.way).toBe('sms');
    expect(getPartnerActiveSubscription).toHaveBeenLastCalledWith('gid://shopify/Shop/77');
    const calls = getPartnerActiveSubscription.mock.calls.length;
    expect((await put({ overOn: true, overLimit: 600 })).body.extra).toMatchObject({ limit: 600, max: 1000 });
    expect(getPartnerActiveSubscription).toHaveBeenCalledTimes(calls);
  });

  it('a save without it (the row switch) leaves it alone; off is always possible', async () => {
    await shopifyStore();
    await settings({ overOn: true, overLimit: 120 });
    expect((await put({})).body.extra).toMatchObject({ on: true, limit: 120 });
    expect((await put({ overOn: false })).body.extra).toMatchObject({ on: false, limit: 120 });
  });

  it('an early access store can\'t switch it on', async () => {
    await earlyStore();
    await settings();
    expect((await put({ overOn: true, overLimit: 300 })).status).toBe(200);
    expect((await row()).overOn).toBe(false);
  });
});

describe('packs by UPI (early access)', () => {
  const buy = (sms) => req('POST', `/api/cod-otp/${SHOP}/topup`, { sms });
  const appRow = () => BetaApp.findOne({ shopDomain: SHOP }).lean();
  beforeEach(async () => {
    await Staff.create({ email: 'owner@p.test', role: 'owner' });
    await Staff.create({ email: 'helper@p.test', role: 'support' });
  });

  it('nothing on sale until the owner saves a UPI ID', async () => {
    await earlyStore();
    await settings();
    expect((await req('GET', `/api/cod-otp/${SHOP}`)).body).toMatchObject({ planName: 'Early access', extra: { way: 'upi', packs: [], upiId: '', pending: null } });
    expect((await buy(500)).status).toBe(409);
    expect((await req('PUT', '/api/beta-apps/upi', { upiId: 'nope' })).status).toBe(400);
    expect((await req('PUT', '/api/beta-apps/upi', { upiId: 'pay@okbank' })).body).toEqual({ upiId: 'pay@okbank' });
    const { extra: e } = (await req('GET', `/api/cod-otp/${SHOP}`)).body;
    expect(e.packs.map((p) => [p.sms, p.amount])).toEqual([[500, 300], [1000, 600], [2000, 1200]]);
    expect(e.packs[0].link).toContain('pa=pay@okbank&pn=ShopiReachBoost&am=300.00&cu=INR&tn=SMS%20T007');
    expect(e.packs[0].qr).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it('paid -> the owner is told -> added once, and the form sends SMS again', async () => {
    await earlyStore();
    await settings();
    await extra.setUpiId('pay@okbank');
    expect((await buy(700)).status).toBe(400);
    const paid = await buy(1000);
    expect(paid.body.extra).toMatchObject({ left: 0, packs: [], pending: { sms: 1000, amount: 600 } });
    expect(sendSmsTopupEmail).toHaveBeenCalledWith(['owner@p.test'], { code: 'T007', shopName: 'Choli House', sms: 1000, amount: 600 });
    expect((await buy(500)).status).toBe(409); // one open request
    expect((await row()).extraLeft).toBe(0);
    expect(await otp.formBoot(SHOP)).toBeNull();

    const list = (await req('GET', '/api/beta-apps')).body;
    expect(list.upiId).toBe('pay@okbank');
    const { id, smsTopup } = list.apps[0];
    expect(smsTopup).toMatchObject({ sms: 1000, amount: 600 });
    const path = `/api/beta-apps/${id}/sms-topups/${smsTopup.id}`;
    expect((await req('POST', path, {})).status).toBe(400);
    const both = await Promise.all([req('POST', path, { add: true }), req('POST', path, { add: true })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await row()).extraLeft).toBe(1000);
    expect((await appRow()).smsTopups[0]).toMatchObject({ status: 'added', by: 'owner@p.test' });
    expect(await otp.formBoot(SHOP)).toMatchObject({ channel: 'sms' });
    expect((await buy(500)).status).toBe(200); // the next one can start
  });

  it('declined: no SMS', async () => {
    await earlyStore();
    await settings();
    await extra.setUpiId('pay@okbank');
    await buy(500);
    const { id, smsTopup } = (await req('GET', '/api/beta-apps')).body.apps[0];
    const r = await req('POST', `/api/beta-apps/${id}/sms-topups/${smsTopup.id}`, { add: false });
    expect(r.body.smsTopup).toBeNull();
    expect((await row()).extraLeft).toBe(0);
  });

  it('a Shopify store can\'t buy this way', async () => {
    await shopifyStore();
    await extra.setUpiId('pay@okbank');
    expect((await buy(500)).status).toBe(400);
  });
});

describe('on the Shopify bill', () => {
  const at = new Date(Date.now() - 1000);
  const charge = (key, over = {}) => SmsCharge.create({ shopDomain: SHOP, key, at, nextTryAt: at, ...over });
  const get = (key) => SmsCharge.findOne({ key }).lean();
  beforeEach(() => shopifyStore({ shopGid: 'gid://shopify/Shop/77' }));

  it('one event per SMS, one token for all, never sent twice', async () => {
    await charge('a'); await charge('b');
    expect(await billing.processSmsCharges()).toBe(2);
    expect(events[0]).toEqual({
      shop_id: 'gid://shopify/Shop/77', event_handle: 'extra_sms', timestamp: at.toISOString(), idempotency_key: 'a', attributes: { value: 1 }, auth: 'Bearer tok1',
    });
    expect(tokens).toBe(1);
    expect(await billing.processSmsCharges()).toBe(0);
    expect(events).toHaveLength(2);
  });

  it('Shopify down, busy or token ended: tried again later with the same key', async () => {
    await charge('a');
    let answer = 'down';
    eventStatus = () => answer;
    let now = new Date();
    for (const next of [429, 503, 401, 409, 202]) {
      expect(await billing.processSmsCharges(now)).toBe(0);
      expect(await get('a')).toMatchObject({ status: 'pending' });
      expect(await billing.processSmsCharges(now)).toBe(0); // waits first
      answer = next;
      now = new Date(now.getTime() + 61 * 60 * 1000);
    }
    expect(await billing.processSmsCharges(now)).toBe(1);
    expect(await get('a')).toMatchObject({ status: 'sent' });
    expect(new Set(events.map((e) => e.idempotency_key))).toEqual(new Set(['a']));
  });

  it('refused, or too old: marked, not tried again', async () => {
    await charge('old', { at: new Date(Date.now() - 49 * 60 * 60 * 1000) });
    await charge('a');
    eventStatus = () => 403;
    expect(await billing.processSmsCharges()).toBe(0);
    expect(await get('old')).toMatchObject({ status: 'failed', reason: 'too old' });
    expect(await get('a')).toMatchObject({ status: 'failed', reason: '403' });
    expect(events).toHaveLength(1);
  });
});
