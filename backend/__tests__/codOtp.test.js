'use strict';

/**
 * Phase 113 — phone OTP + saved address on the COD form: utils/codOtp.js, utils/sms.js (MSG91 faked),
 * the admin route, POST /otp/send, /otp/verify, the order's phoneVerified and the form. Real in-memory MongoDB.
 */

process.env.APP_CREDENTIALS_KEY = 'a'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'otp-test-secret';

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })), // no real Shopify call (phase AR9b)
}));
jest.mock('../middleware/requireOwner', () => {
  const Store = require('../models/Store');
  const owner = async (req, res, next) => {
    req.store = await Store.findOne({ shopDomain: req.params.shopDomain });
    if (!req.store) return res.status(404).json({ error: 'Store not found' });
    return next();
  };
  return {
    requireAuth: (req, _res, next) => next(),
    requireStoreOwner: owner,
    requireStoreOwnerAnyPlan: owner,
    requireNotSuspended: (_req, _res, next) => next(),
  };
});
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const CodOtp = require('../models/CodOtp');
const CodOtpSettings = require('../models/CodOtpSettings');
const SavedAddress = require('../models/SavedAddress');
const otp = require('../utils/codOtp');

const SHOP = 'otp-shop.myshopify.com';
const PHONE = '9825031847';
const E164 = '+919825031847';

let mongod;
let server;
let base;
const realFetch = global.fetch;
let sms = []; // { mobiles, otp }
let smsOk = true;

const store = (tier = 'starter') => Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: tier, currencyCode: 'INR' });
const turnOn = (over = {}) => CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all', above: 500, ...over });

async function req(method, path, body) {
  const q = path.startsWith('/apps/') ? `?${new URLSearchParams({ shop: SHOP, signature: 'valid' })}` : '';
  const r = await realFetch(`${base}${path}${q}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch (_) { json = { text }; }
  return { status: r.status, body: json };
}
const send = (phone = PHONE) => req('POST', '/apps/cartncodform/otp/send', { phone });
const verify = (code, phone = PHONE) => req('POST', '/apps/cartncodform/otp/verify', { phone, code });
const order = (over = {}) => req('POST', '/apps/cartncodform/cod-order', {
  shopDomain: SHOP, name: 'Asha', phone: PHONE, pincode: '380015', address: 'Street 1', city: 'Ahmedabad',
  email: 'a@b.in', productName: 'Choli', productPrice: 1000, quantity: 1, ...over,
});
const lastCode = () => sms[sms.length - 1].otp;

beforeAll(async () => {
  // mongod gets 60 s to start (default 10 s): a slow start on a busy machine failed the whole file.
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init(), CodOtp.init(), CodOtpSettings.init(), SavedAddress.init()]);
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  app.use('/api/cod-otp', require('../routes/codOtp'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  global.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.MSG91_AUTH_KEY = 'msg91-test';
  process.env.MSG91_OTP_TEMPLATE_ID = 'tpl-1';
  otp._ipHits.clear();
  sms = [];
  smsOk = true;
  global.fetch = jest.fn(async (url, opts) => {
    if (String(url).startsWith('https://control.msg91.com/')) {
      const b = JSON.parse(opts.body);
      if (smsOk) sms.push(b.recipients[0]);
      return { ok: smsOk, status: smsOk ? 200 : 401, json: async () => (smsOk ? { type: 'success' } : { type: 'error', message: 'bad' }) };
    }
    return realFetch(url, opts);
  });
  await Promise.all([Store, CodOrder, CodOtp, CodOtpSettings, SavedAddress].map((m) => m.deleteMany({})));
});
afterEach(() => jest.restoreAllMocks());

describe('settings', () => {
  it('sanitize: all / above with a whole-rupee amount', () => {
    expect(otp.sanitizeSettings({ enabled: true, mode: 'all' })).toEqual({ ok: true, settings: { enabled: true, mode: 'all', above: 500 } });
    expect(otp.sanitizeSettings({ enabled: true, mode: 'above', above: 800 }).settings.above).toBe(800);
    expect(otp.sanitizeSettings({ mode: 'above', above: 0 }).ok).toBe(false);
    expect(otp.sanitizeSettings({ mode: 'above', above: 12.5 }).ok).toBe(false);
  });

  it('admin: Free plan is locked; Starter saves and shows the month quota', async () => {
    await store('free');
    let r = await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all' });
    expect(r.status).toBe(402);
    await Store.updateOne({ shopDomain: SHOP }, { planTier: 'starter' });
    r = await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'above', above: 700 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ settings: { enabled: true, mode: 'above', above: 700 }, used: 0, quota: 300, allowed: true, smsReady: true });
  });

  it('available: only for a store that can send a code, or already turned it on (phase 129)', async () => {
    const saved = { key: process.env.MSG91_AUTH_KEY, beta: process.env.WHATSAPP_BETA_SHOPS };
    const available = async () => (await req('GET', `/api/cod-otp/${SHOP}`)).body.available;
    try {
      await store();
      expect(await available()).toBe(true); // SMS is set up
      delete process.env.MSG91_AUTH_KEY;
      delete process.env.WHATSAPP_BETA_SHOPS;
      expect(await available()).toBe(false);
      process.env.WHATSAPP_BETA_SHOPS = `other.myshopify.com, ${SHOP.toUpperCase()}`;
      expect(await available()).toBe(true);
      delete process.env.WHATSAPP_BETA_SHOPS;
      Object.assign(process.env, { META_APP_ID: '2205743563355364', WHATSAPP_ES_CONFIG_ID: '29556832653958576', META_APP_SECRET: 's' });
      expect(await available()).toBe(true); // W9: any store can connect WhatsApp
      for (const k of ['META_APP_ID', 'WHATSAPP_ES_CONFIG_ID', 'META_APP_SECRET']) delete process.env[k];
      await turnOn();
      expect(await available()).toBe(true); // the switch stays reachable
    } finally {
      process.env.MSG91_AUTH_KEY = saved.key;
      if (saved.beta === undefined) delete process.env.WHATSAPP_BETA_SHOPS; else process.env.WHATSAPP_BETA_SHOPS = saved.beta;
    }
  });

  it('smsReady is false without the MSG91 keys, and the form gets no OTP', async () => {
    delete process.env.MSG91_AUTH_KEY;
    await store();
    await turnOn();
    expect((await req('GET', `/api/cod-otp/${SHOP}`)).body.smsReady).toBe(false);
    expect(await otp.formBoot(SHOP)).toBeNull();
  });
});

describe('send and verify', () => {
  it('sends a 6-digit code to +91 by MSG91; the right code verifies and gives a token', async () => {
    await store();
    await turnOn();
    const s = await send();
    expect(s.status).toBe(200);
    expect(s.body).toEqual({ ok: true, resendIn: 30, channel: 'sms' });
    expect(sms).toHaveLength(1);
    expect(sms[0].mobiles).toBe('919825031847');
    expect(sms[0].otp).toMatch(/^\d{6}$/);
    const row = await CodOtp.findOne({ shopDomain: SHOP }).lean();
    expect(row.codeHash).not.toContain(sms[0].otp); // stored hashed
    const v = await verify(lastCode());
    expect(v.status).toBe(200);
    expect(v.body.ok).toBe(true);
    expect(v.body.token).toMatch(/^[0-9a-f]{48}$/);
    expect(v.body.saved).toBeNull();
  });

  it('wrong code -> WRONG; 5 wrong -> TOO_MANY even with the right code', async () => {
    await store();
    await turnOn();
    await send();
    const good = lastCode();
    const bad = good === '000000' ? '111111' : '000000';
    expect((await verify(bad)).body.code).toBe('WRONG');
    for (let i = 0; i < 4; i++) await verify(bad);
    const r = await verify(good);
    expect(r.body).toMatchObject({ ok: false, code: 'TOO_MANY' });
  });

  it('resend waits 30 s; 5 codes an hour per phone at most', async () => {
    await store();
    await turnOn();
    const t0 = new Date('2026-12-17T10:00:00Z');
    expect((await otp.sendCode({ shopDomain: SHOP, phone: PHONE, ip: '1.1.1.1', now: t0 })).ok).toBe(true);
    const soon = await otp.sendCode({ shopDomain: SHOP, phone: PHONE, ip: '1.1.1.1', now: new Date(t0.getTime() + 10000) });
    expect(soon).toMatchObject({ ok: false, code: 'TOO_SOON', wait: 20 });
    for (let i = 1; i < 5; i++) {
      expect((await otp.sendCode({ shopDomain: SHOP, phone: PHONE, ip: `2.2.2.${i}`, now: new Date(t0.getTime() + i * 60000) })).ok).toBe(true);
    }
    const sixth = await otp.sendCode({ shopDomain: SHOP, phone: PHONE, ip: '3.3.3.3', now: new Date(t0.getTime() + 6 * 60000) });
    expect(sixth.code).toBe('TOO_MANY');
  });

  it('expired code -> EXPIRED', async () => {
    await store();
    await turnOn();
    await send();
    await CodOtp.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await verify(lastCode())).body.code).toBe('EXPIRED');
  });

  it('bad phone, OTP off, or SMS refused -> no code; the SMS failure gives the quota back', async () => {
    await store();
    expect((await send('12345')).body.code).toBe('PHONE');
    expect((await send('+14155550123')).body.code).toBe('PHONE'); // SMS route is India only
    expect((await send()).body.code).toBe('OFF');
    await turnOn();
    smsOk = false;
    const r = await send();
    expect(r.body.code).toBe('SMS_FAILED');
    expect((await otp.getSettings(SHOP)).used).toBe(0);
    expect(await CodOtp.countDocuments()).toBe(0);
  });

  it('plan quota: Starter 300 a month, then the form stops asking', async () => {
    await store();
    await turnOn({ usageMonth: otp.monthKey(), usageSent: 299 });
    expect((await send()).body.ok).toBe(true);
    expect((await otp.getSettings(SHOP)).used).toBe(300);
    expect(await otp.formBoot(SHOP)).toBeNull();
    expect((await send('9876501234')).body.code).toBe('OFF');
  });

  it('a new month starts the count again', async () => {
    await store();
    await turnOn({ usageMonth: '2020-01', usageSent: 300 });
    expect((await send()).body.ok).toBe(true);
    expect((await otp.getSettings(SHOP)).used).toBe(1);
  });

  it('phase 178: MSG91 refuses 3 in a row -> SMS rests 10 minutes; one that goes out clears it', async () => {
    const { smsUp, sendOtpSms, REST_MS } = require('../utils/sms');
    await store();
    await turnOn();
    await sendOtpSms('+919825031847', '111111'); // a clean count
    smsOk = false;
    await sendOtpSms('+919825031847', '111111');
    await sendOtpSms('+919825031847', '111111');
    expect(smsUp()).toBe(true);
    expect((await otp.formBoot(SHOP)).channel).toBe('sms');
    expect((await send()).body.code).toBe('SMS_FAILED');
    expect(smsUp()).toBe(false);
    expect(await otp.formBoot(SHOP)).toBeNull(); // no WhatsApp here: the form goes on without a code
    expect((await otp.getSettings(SHOP)).used).toBe(0);
    expect(smsUp(Date.now() + REST_MS + 1000)).toBe(true); // tried again after the rest
    smsOk = true;
    await sendOtpSms('+919825031847', '111111');
    expect(smsUp()).toBe(true);
  });

  it('phase 178: a bad number is no refusal by MSG91', async () => {
    const { smsUp, sendOtpSms } = require('../utils/sms');
    for (let i = 0; i < 4; i += 1) expect(await sendOtpSms('+14155550123', '111111')).toBe(false);
    expect(smsUp()).toBe(true);
  });

  it('one browser can not use up the SMS (10 an hour per IP)', async () => {
    await store();
    await turnOn();
    const t0 = new Date('2026-12-17T10:00:00Z');
    for (let i = 0; i < 10; i++) {
      const phone = `98250318${String(10 + i)}`;
      expect((await otp.sendCode({ shopDomain: SHOP, phone, ip: '9.9.9.9', now: t0 })).ok).toBe(true);
    }
    expect((await otp.sendCode({ shopDomain: SHOP, phone: '9825031899', ip: '9.9.9.9', now: t0 })).code).toBe('TOO_MANY');
  });
});

describe('order and saved address', () => {
  async function verifiedToken(phone = PHONE) {
    await send(phone);
    return (await verify(lastCode(), phone)).body;
  }

  it('verified order -> phoneVerified true and the details are saved for this store', async () => {
    await store();
    await turnOn();
    const { token } = await verifiedToken();
    const r = await order({ otpToken: token });
    expect(r.body.success).toBe(true);
    expect((await CodOrder.findOne({}).lean()).phoneVerified).toBe(true);
    await new Promise((res) => setTimeout(res, 50));
    const saved = await SavedAddress.findOne({ shopDomain: SHOP, phone: E164 }).lean();
    expect(saved).toMatchObject({ name: 'Asha', address: 'Street 1', city: 'Ahmedabad', pincode: '380015', email: 'a@b.in' });
  });

  it('next time: a correct code gives the saved address back', async () => {
    await store();
    await turnOn();
    await SavedAddress.create({ shopDomain: SHOP, phone: E164, name: 'Asha', address: 'Street 1', city: 'Ahmedabad', pincode: '380015' });
    const v = await verifiedToken();
    expect(v.saved).toMatchObject({ name: 'Asha', address: 'Street 1', pincode: '380015' });
  });

  it('another store never sees it', async () => {
    await store();
    await turnOn();
    await SavedAddress.create({ shopDomain: 'other.myshopify.com', phone: E164, name: 'Asha', address: 'X' });
    expect((await verifiedToken()).saved).toBeNull();
  });

  it('skipped OTP -> order still placed, phoneVerified false, nothing saved', async () => {
    await store();
    await turnOn();
    const r = await order();
    expect(r.body.success).toBe(true);
    expect((await CodOrder.findOne({}).lean()).phoneVerified).toBe(false);
    expect(await SavedAddress.countDocuments()).toBe(0);
  });

  it('token for another phone does not count', async () => {
    await store();
    await turnOn();
    const { token } = await verifiedToken('9876501234');
    await order({ otpToken: token });
    expect((await CodOrder.findOne({}).lean()).phoneVerified).toBe(false);
  });

  it('OTP off or order below the amount -> phoneVerified null', async () => {
    await store();
    await order();
    expect((await CodOrder.findOne({}).lean()).phoneVerified).toBeNull();
    await CodOrder.deleteMany({});
    await turnOn({ mode: 'above', above: 5000 });
    await order();
    expect((await CodOrder.findOne({}).lean()).phoneVerified).toBeNull();
  });
});

describe('COD form page', () => {
  async function html() {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000' });
    return (await realFetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
  }

  it('on: carries the mode and amount and has the OTP box; the script parses', async () => {
    await store();
    await turnOn({ mode: 'above', above: 700 });
    const h = await html();
    expect(h).toContain('"otp":{"mode":"above","above":700,"channel":"sms"}');
    expect(h).toContain('id="ccf-otp"');
    const m = /<script>([\s\S]*?)<\/script>/.exec(h);
    expect(() => new Function(m[1])).not.toThrow(); // eslint-disable-line no-new-func
  });

  it('off -> otp is null', async () => {
    await store();
    expect(await html()).toContain('"otp":null');
  });
});

describe('COD form: the OTP step in a browser (jsdom)', () => {
  const { JSDOM } = require('jsdom');
  const flush = () => new Promise((r) => setTimeout(r, 20));

  async function openForm(replies) {
    await store();
    await turnOn({ mode: 'all' });
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000' });
    const html = await (await realFetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    const calls = [];
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      url: 'https://otp-shop.myshopify.com/apps/cartncodform/cod-form',
      beforeParse(win) {
        win.fetch = (url, opts) => {
          const body = opts && opts.body ? JSON.parse(opts.body) : null;
          calls.push({ url: String(url), body });
          const key = Object.keys(replies).find((k) => String(url).includes(k));
          const r = key ? replies[key] : {};
          return Promise.resolve({ ok: true, json: () => Promise.resolve(typeof r === 'function' ? r(body) : r) });
        };
      },
    });
    const doc = dom.window.document;
    const $ = (id) => doc.getElementById(id);
    const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
    const fillForm = () => { type('ccf-name', 'Asha'); type('ccf-phone', PHONE); type('ccf-address', 'Street 1'); type('ccf-pincode', '380015'); };
    const submit = () => $('cod-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    return { dom, $, type, fillForm, submit, calls };
  }

  it('send -> verify -> the saved address fills in, and the order carries the token', async () => {
    const token = 'a'.repeat(48);
    const f = await openForm({
      '/otp/send': { ok: true, resendIn: 30 },
      '/otp/verify': { ok: true, token, saved: { address: 'Flat 4, MG Road', city: 'Ahmedabad', pincode: '380015', email: 'a@b.in' } },
      '/cod-order': { success: true },
      '/pincode': { found: true, city: 'Ahmedabad', state: 'Gujarat' },
    });
    expect(f.$('ccf-otp').hidden).toBe(false);
    expect(f.$('ccf-rest').hidden).toBe(true); // W6b: phone step first
    f.type('ccf-name', 'Asha');
    f.type('ccf-phone', PHONE);
    f.$('ccf-otp-send').click();
    await flush();
    expect(f.calls.find((c) => c.url.includes('/otp/send')).body).toEqual({ phone: PHONE });
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    f.type('ccf-otp-code', '123456');
    f.$('ccf-otp-check').click();
    await flush();
    expect(f.$('ccf-otp-done').hidden).toBe(false);
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.$('ccf-address').value).toBe('Flat 4, MG Road');
    expect(f.$('ccf-name').value).toBe('Asha'); // typed fields are never replaced
    expect(f.$('ccf-otp-msg').textContent).toBe(''); // W6b: the filled fields say it, no extra line
    f.submit();
    await flush();
    const sent = f.calls.find((c) => c.url.includes('/cod-order'));
    expect(sent.body.otpToken).toBe(token);
  });

  it('no OTP yet -> no order; Enter on the phone step asks for the code (W6b)', async () => {
    const f = await openForm({ '/otp/send': { ok: true, resendIn: 30 }, '/cod-order': { success: true } });
    f.fillForm();
    f.submit();
    await flush();
    expect(f.calls.some((c) => c.url.includes('/cod-order'))).toBe(false);
    expect(f.calls.filter((c) => c.url.includes('/otp/send'))).toHaveLength(1);
    expect(f.$('ccf-rest').hidden).toBe(true);
  });

  it('SMS could not be sent -> "Continue without code" -> the order goes through without a token', async () => {
    const f = await openForm({
      '/otp/send': { ok: false, code: 'SMS_FAILED', error: 'We could not send the code. You can place your order without it.' },
      '/cod-order': { success: true },
    });
    f.fillForm();
    f.$('ccf-otp-send').click();
    await flush();
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    f.$('ccf-otp-skip').click();
    f.submit();
    await flush();
    const sent = f.calls.find((c) => c.url.includes('/cod-order'));
    expect(sent).toBeTruthy();
    expect(sent.body.otpToken).toBeNull();
  });

  it('changing the number after verifying asks again', async () => {
    const f = await openForm({ '/otp/send': { ok: true, resendIn: 30 }, '/otp/verify': { ok: true, token: 'b'.repeat(48), saved: null } });
    f.type('ccf-phone', PHONE);
    f.$('ccf-otp-send').click();
    await flush();
    f.type('ccf-otp-code', '123456');
    f.$('ccf-otp-check').click();
    await flush();
    expect(f.$('ccf-otp-done').hidden).toBe(false);
    f.type('ccf-phone', '9876501234');
    expect(f.$('ccf-otp-done').hidden).toBe(true);
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
  });
});
