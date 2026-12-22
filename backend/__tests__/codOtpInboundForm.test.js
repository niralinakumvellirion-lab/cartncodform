'use strict';

/**
 * Phase W6e — the COD form where the shopper sends the code to the store's WhatsApp: the app's pick
 * (codOtp.formBoot), POST /otp/start with a QR for desktop, and the form step in jsdom (phone: the button is the
 * wa.me link; desktop: QR), polling, repeat taps, other number / no number / expired, Continue without code at
 * 30 s, and coming back to a reloaded page (sessionStorage). Real in-memory MongoDB + the proxy route for the page;
 * the form's fetch, window.open and timers are faked.
 */

process.env.APP_CREDENTIALS_KEY = 'e'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'otp-in-form-secret';

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));
jest.mock('../utils/sms', () => ({ smsReady: jest.fn(() => false), sendOtpSms: jest.fn(async () => true) }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { JSDOM, VirtualConsole } = require('jsdom');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const CodOtp = require('../models/CodOtp');
const CodOtpSettings = require('../models/CodOtpSettings');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const { encryptSecret } = require('../utils/appCredentials');
const sms = require('../utils/sms');
const otp = require('../utils/codOtp');

const SHOP = 'otp-in-form.myshopify.com';
const PHONE = '98250 31847'; // test fixture, as a shopper types it
const KEY = `ccf-otp-in:${SHOP}`;
const REF = 'a'.repeat(48);
const LINK = 'https://wa.me/919825031800?text=Verify%20my%20number%3A%20482913';
const QR = 'data:image/svg+xml;base64,PHN2Zy8+';

let mongod;
let server;
let base;
const flush = (ms = 20) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  await mongoose.connect(mongod.getUri());
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  sms.smsReady.mockReturnValue(false);
  sms.sendOtpSms.mockClear();
  otp._ipHits.clear();
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  await Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: 'starter', currencyCode: 'INR' });
  await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all', above: 500 });
});
afterEach(() => jest.restoreAllMocks());

const connect = (over = {}) => WhatsAppAccount.create({
  shopDomain: SHOP, wabaId: '1920206902685580', phoneNumberId: '1469284262945449', displayPhoneNumber: '+91 98250 31800',
  accessTokenEnc: encryptSecret('EAAG-test-token-1234567890'), status: 'connected', ...over,
});
const approveTemplate = () => WhatsAppTemplate.create({ shopDomain: SHOP, key: 'cod_otp', name: 'srb_cod_otp_v1', language: 'en_US', status: 'APPROVED' });

async function page() {
  const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000' });
  return (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
}

async function proxyPost(path, body) {
  const r = await fetch(`${base}/apps/cartncodform${path}?shop=${SHOP}&signature=valid`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}

/**
 * The form in jsdom. `server.status` is what /otp/status answers (change it during a test); timers only run when
 * the test calls run(ms), so 2 s polls and the 30 s Continue are explicit.
 */
async function openForm({ desk = false, storage = null } = {}) {
  const html = await page();
  const calls = [];
  const opened = [];
  const timers = new Map();
  let tid = 0;
  const srv = {
    start: { ok: true, channel: 'whatsapp_in', ref: REF, code: '482913', text: 'Verify my number: 482913', waLink: LINK, expiresIn: 600 },
    status: { ok: true, state: 'waiting' },
  };
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: `https://${SHOP}/apps/cartncodform/cod-form`,
    virtualConsole: new VirtualConsole(), // jsdom says "navigation not implemented" when a link is followed
    beforeParse(win) {
      win.fetch = (url, opts) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        calls.push({ url: String(url), body });
        let r = {};
        if (String(url).includes('/otp/start')) r = { ...srv.start, ...(body && body.qr ? { qr: QR } : {}) };
        else if (String(url).includes('/otp/status')) r = srv.status;
        else if (String(url).includes('/cod-order')) r = { success: true, orderId: 'o1' };
        return Promise.resolve({ ok: true, json: () => Promise.resolve(r) });
      };
      win.open = (u) => { opened.push(u); return null; };
      win.matchMedia = (q) => ({ matches: desk && /pointer: fine/.test(q), media: q, addListener() {}, removeListener() {} });
      win.setTimeout = (fn, ms) => { tid += 1; timers.set(tid, { fn, ms: Number(ms) || 0, every: false }); return tid; };
      win.clearTimeout = (id) => { timers.delete(id); };
      win.setInterval = (fn, ms) => { tid += 1; timers.set(tid, { fn, ms: Number(ms) || 0, every: true }); return tid; };
      win.clearInterval = (id) => { timers.delete(id); };
      if (storage) Object.entries(storage).forEach(([k, v]) => win.sessionStorage.setItem(k, v));
    },
  });
  const win = dom.window;
  const doc = win.document;
  const $ = (id) => doc.getElementById(id);
  const run = async (ms) => {
    for (const [id, t] of [...timers]) {
      if (t.ms <= ms) { if (!t.every) timers.delete(id); t.fn(); }
    }
    await flush();
  };
  const type = async (v) => {
    $('ccf-phone').value = v;
    $('ccf-phone').dispatchEvent(new win.Event('input', { bubbles: true }));
    await flush();
  };
  const tap = async (id) => {
    const ev = new win.MouseEvent('click', { bubbles: true, cancelable: true });
    $(id).dispatchEvent(ev);
    await flush();
    return ev;
  };
  const sent = (part) => calls.filter((c) => c.url.includes(part));
  const polling = () => [...timers.values()].some((t) => t.every);
  const stored = () => JSON.parse(win.sessionStorage.getItem(KEY) || 'null');
  return { win, doc, $, srv, run, type, tap, sent, opened, polling, stored };
}

describe('the app picks the way (no seller setting)', () => {
  test('WhatsApp connected, OTP template not approved: the shopper sends the code', async () => {
    await connect();
    expect((await otp.formBoot(SHOP)).channel).toBe('whatsapp_in');
    const h = await page();
    const step = h.slice(h.indexOf('<div class="ccf-otp"'), h.indexOf('id="ccf-rest"'));
    expect(step).toContain('<a class="ccf-otp-send ccf-otp-go" id="ccf-otp-send" href="#" target="_blank" rel="noopener" role="button">');
    expect(step).toContain('<span>Verify on WhatsApp</span>');
    expect(step).toContain('>Continue without code</button>');
    expect(step).not.toContain('id="ccf-otp-code"'); // nothing to type
    expect(step).not.toMatch(/SMS|OTP/);
    expect(h.indexOf('id="ccf-phone"')).toBeLessThan(h.indexOf('id="ccf-name"')); // phone first, as W6b
  });

  test('template approved: today\'s code on WhatsApp, unchanged', async () => {
    await connect();
    await approveTemplate();
    expect((await otp.formBoot(SHOP)).channel).toBe('whatsapp');
    const h = await page();
    expect(h).toContain('>Get code on WhatsApp</button>');
    expect(h).toContain('id="ccf-otp-code"');
    expect(h).not.toContain('id="ccf-otp-open"');
  });

  test('shopper-sends comes before SMS; SMS when WhatsApp is not connected; none without either', async () => {
    sms.smsReady.mockReturnValue(true);
    await connect();
    expect((await otp.formBoot(SHOP)).channel).toBe('whatsapp_in');
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status: 'disconnected' } });
    expect((await otp.formBoot(SHOP)).channel).toBe('sms');
    sms.smsReady.mockReturnValue(false);
    expect(await otp.formBoot(SHOP)).toBeNull();
  });

  test('a connected number without a known phone number is not offered', async () => {
    await connect({ displayPhoneNumber: null });
    expect(await otp.formBoot(SHOP)).toBeNull();
  });

  test('never an SMS on this way: /otp/send refuses, nothing sent, no row', async () => {
    sms.smsReady.mockReturnValue(true);
    await connect();
    const r = await proxyPost('/otp/send', { phone: PHONE });
    expect(r.body).toEqual(expect.objectContaining({ ok: false, code: 'OFF', channel: 'whatsapp_in' }));
    expect(sms.sendOtpSms).not.toHaveBeenCalled();
    expect(await CodOtp.countDocuments()).toBe(0);
  });

  test('POST /otp/start: a QR of the same link only when the form asks (desktop)', async () => {
    await connect();
    const phone = await proxyPost('/otp/start', { phone: PHONE });
    expect(phone.body.ok).toBe(true);
    expect(phone.body.qr).toBeUndefined();
    const desk = await proxyPost('/otp/start', { phone: '9825031848', qr: 1 });
    expect(desk.body.qr).toMatch(/^data:image\/svg\+xml;base64,/);
    const svg = Buffer.from(desk.body.qr.split(',')[1], 'base64').toString('utf8');
    expect(svg).toMatch(/^<svg[^>]+viewBox/);
    expect(svg).not.toMatch(/<script|on[a-z]+=/i);
  });

  test('template approved: /otp/start refuses (the form uses the normal code)', async () => {
    await connect();
    await approveTemplate();
    expect((await proxyPost('/otp/start', { phone: PHONE })).body.code).toBe('OFF');
  });
});

describe('the order', () => {
  beforeEach(() => connect());
  const order = (over = {}) => proxyPost('/cod-order', {
    shopDomain: SHOP, name: 'Asha', phone: PHONE, pincode: '380015', address: 'Street 1', city: 'Ahmedabad',
    productName: 'Choli', productPrice: 1000, quantity: 1, ...over,
  });

  test('sent from the typed number -> the order is phone verified', async () => {
    const start = (await proxyPost('/otp/start', { phone: PHONE })).body;
    await otp.matchInbound({ shopDomain: SHOP, from: '+919825031847', text: start.text, msgId: 'wamid.ORDER1' });
    const st = (await proxyPost('/otp/status', { ref: start.ref })).body;
    expect(st.state).toBe('verified');
    expect((await order({ otpToken: st.token })).status).toBe(201);
    expect((await CodOrder.findOne({}).lean()).phoneVerified).toBe(true);
  });

  test('Continue without code -> the order goes through as "Phone not verified"', async () => {
    expect((await order({ otpToken: null })).status).toBe(201);
    expect((await CodOrder.findOne({}).lean()).phoneVerified).toBe(false);
  });
});

describe('phone: the button is the WhatsApp link', () => {
  beforeEach(() => connect());

  test('a valid number starts the code, so one tap opens WhatsApp; then it waits and moves on by itself', async () => {
    const f = await openForm();
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe('#');
    await f.type('98250');
    await f.run(500);
    expect(f.sent('/otp/start')).toHaveLength(0); // not a full number yet
    await f.type(PHONE);
    await f.run(500);
    expect(f.sent('/otp/start')).toHaveLength(1);
    expect(f.sent('/otp/start')[0].body).toEqual({ phone: PHONE, qr: 0 });
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK);

    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(false); // the browser follows the link: WhatsApp opens from the tap itself
    expect(f.opened).toHaveLength(0);
    expect(f.$('ccf-otp-ask').hidden).toBe(true);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.$('ccf-otp-waittext').textContent).toBe('Waiting for your WhatsApp message…');
    expect(f.$('ccf-otp-qr').hidden).toBe(true);
    expect(f.$('ccf-otp-open').hidden).toBe(false);
    expect(f.$('ccf-otp-open').textContent).toBe('Open WhatsApp');
    expect(f.$('ccf-otp-open').getAttribute('href')).toBe(LINK);
    expect(f.$('ccf-otp-skip').hidden).toBe(true);
    expect(f.sent('/otp/status')).toHaveLength(1); // asks at once
    expect(f.sent('/otp/status')[0].body).toEqual({ ref: REF });
    expect(f.$('ccf-rest').hidden).toBe(true);

    await f.run(2000);
    expect(f.sent('/otp/status')).toHaveLength(2); // every 2 s

    f.srv.status = { ok: true, state: 'verified', token: 'b'.repeat(48), saved: { name: 'Asha', address: '12 Ring Road', pincode: '395007' } };
    await f.run(2000);
    expect(f.$('ccf-otp-done').hidden).toBe(false);
    expect(f.$('ccf-otp-enter').hidden).toBe(true);
    expect(f.$('ccf-otp-open').hidden).toBe(true);
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.$('ccf-name').value).toBe('Asha');
    expect(f.polling()).toBe(false);

    f.$('ccf-pincode').value = '395007';
    f.$('cod-form').dispatchEvent(new f.win.Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(f.sent('/cod-order')[0].body.otpToken).toBe('b'.repeat(48));
  });

  test('Continue without code after 30 s; the order then goes without a token', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    await f.tap('ccf-otp-send');
    await f.run(29000);
    expect(f.$('ccf-otp-skip').hidden).toBe(true);
    await f.run(30000);
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    await f.tap('ccf-otp-skip');
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.polling()).toBe(false);
    expect(f.stored()).toBeNull();
    f.$('ccf-name').value = 'Asha';
    f.$('ccf-address').value = 'Street 1';
    f.$('ccf-pincode').value = '380015';
    f.$('cod-form').dispatchEvent(new f.win.Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(f.sent('/cod-order')[0].body.otpToken).toBeNull();
  });

  test('tapped before the link was ready: starts, then opens WhatsApp itself', async () => {
    const f = await openForm();
    await f.type(PHONE); // no run(500): the link isn't there yet
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(true);
    expect(f.sent('/otp/start')).toHaveLength(1);
    expect(f.opened).toEqual([LINK]);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
  });

  test('a repeat tap within the code\'s life reopens the same message: no new code, no error', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    await f.tap('ccf-otp-send');
    await f.type('98250 31848'); // a slip: back to the button
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
    await f.type(PHONE); // and back
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK);
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(false);
    // Enter in the field opens it too, as the same message
    await f.type('98250 31848');
    await f.type(PHONE);
    f.$('ccf-phone').dispatchEvent(new f.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await flush();
    expect(f.opened).toEqual([LINK]);
    expect(f.sent('/otp/start').filter((c) => c.body.phone === PHONE)).toHaveLength(1);
    expect(f.$('ccf-otp-msg').textContent).toBe('');
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
  });

  test('W6f: a reload between the start and the tap reuses the same message (no "Please wait")', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500); // the code started, the shopper hasn't tapped yet
    expect(f.sent('/otp/start')).toHaveLength(1);
    const pre = f.win.sessionStorage.getItem(`ccf-otp-in-pre:${SHOP}`);
    expect(JSON.parse(pre)[PHONE]).toEqual(expect.objectContaining({ ref: REF, waLink: LINK }));

    const back = await openForm({ storage: { [`ccf-otp-in-pre:${SHOP}`]: pre } }); // reloaded
    back.srv.start = { ok: false, code: 'TOO_SOON', wait: 25, error: 'Please wait 25 seconds to try again.' };
    expect(back.$('ccf-otp-ask').hidden).toBe(false); // not tapped: still the button
    await back.type(PHONE);
    expect(back.$('ccf-otp-send').getAttribute('href')).toBe(LINK); // at once, no new start
    const ev = await back.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(false);
    expect(back.sent('/otp/start')).toHaveLength(0);
    expect(back.$('ccf-otp-msg').textContent).toBe('');
    expect(back.$('ccf-otp-enter').hidden).toBe(false);
  });

  test('W6f: a number the browser kept after the reload gets its link without typing', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    const pre = f.win.sessionStorage.getItem(`ccf-otp-in-pre:${SHOP}`);
    const html = await page();
    const kept = html.replace('id="ccf-phone" name="phone"', `id="ccf-phone" value="${PHONE}" name="phone"`);
    const dom = new JSDOM(kept, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: `https://${SHOP}/apps/cartncodform/cod-form`,
      virtualConsole: new VirtualConsole(),
      beforeParse(win) {
        win.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        win.setTimeout = () => 0; win.setInterval = () => 0;
        win.sessionStorage.setItem(`ccf-otp-in-pre:${SHOP}`, pre);
      },
    });
    expect(dom.window.document.getElementById('ccf-otp-send').getAttribute('href')).toBe(LINK);
  });

  test('W6f: an expired or broken saved code is not reused', async () => {
    const old = { phone: PHONE, ref: REF, waLink: LINK, qr: '', at: Date.now() - 700000, until: Date.now() - 100000, keep: Date.now() + 3000000 };
    const bad = { ...old, until: Date.now() + 300000, waLink: 'javascript:alert(1)' };
    for (const s of [old, bad]) {
      const f = await openForm({ storage: { [`ccf-otp-in-pre:${SHOP}`]: JSON.stringify({ [PHONE]: s }) } });
      await f.type(PHONE);
      expect(f.$('ccf-otp-send').getAttribute('href')).toBe('#');
      await f.run(500);
      expect(f.sent('/otp/start')).toHaveLength(1); // a new code instead
    }
  });

  test('sent from another number: says so and keeps waiting', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    f.srv.status = { ok: true, state: 'other_number' };
    await f.tap('ccf-otp-send');
    expect(f.$('ccf-otp-msg').textContent).toBe(`This message came from a different number. Send it from WhatsApp on ${PHONE}.`);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.polling()).toBe(true);
  });

  test('WhatsApp left the number out: says so, Continue at once, stops asking', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    f.srv.status = { ok: true, state: 'no_phone' };
    await f.tap('ccf-otp-send');
    expect(f.$('ccf-otp-msg').textContent).toBe("We couldn't see your number on WhatsApp. You can place your order without the code.");
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    expect(f.$('ccf-otp-enter').hidden).toBe(true);
    expect(f.polling()).toBe(false);
  });

  test('expired: back to the button with a fresh link, Continue shown', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    f.srv.status = { ok: true, state: 'expired' };
    await f.tap('ccf-otp-send');
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
    expect(f.$('ccf-otp-msg').textContent).toBe('This code has expired. Tap Verify on WhatsApp again.');
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    expect(f.polling()).toBe(false);
    expect(f.stored()).toBeNull();
    await f.run(500);
    expect(f.sent('/otp/start')).toHaveLength(2);
  });

  test('no start possible (limits): the message, and Continue at once', async () => {
    const f = await openForm();
    f.srv.start = { ok: false, code: 'TOO_MANY', error: 'Too many tries. You can place your order without the OTP.' };
    await f.type(PHONE);
    await f.run(500);
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(true);
    expect(f.$('ccf-otp-msg').textContent).toBe('Too many tries. You can place your order without the OTP.');
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    expect(f.opened).toHaveLength(0);
  });

  test('a bad number: no start, the phone error', async () => {
    const f = await openForm();
    await f.type('12345');
    await f.run(500);
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(true);
    expect(f.sent('/otp/start')).toHaveLength(0);
    expect(f.$('ccf-otp-msg').className).toBe('ccf-otp-msg bad');
  });

  test('asks only while the page is visible, and at once when the shopper comes back', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    await f.tap('ccf-otp-send');
    const before = f.sent('/otp/status').length;
    Object.defineProperty(f.doc, 'hidden', { configurable: true, get: () => true }); // in WhatsApp
    await f.run(2000);
    await f.run(2000);
    expect(f.sent('/otp/status')).toHaveLength(before);
    Object.defineProperty(f.doc, 'hidden', { configurable: true, get: () => false }); // back
    f.doc.dispatchEvent(new f.win.Event('visibilitychange'));
    await flush();
    expect(f.sent('/otp/status')).toHaveLength(before + 1);
  });

  test('a status call that never answers does not stop the checking', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    const realFetch = f.win.fetch;
    f.win.fetch = (url, opts) => (String(url).includes('/otp/status') ? new Promise(() => {}) : realFetch(url, opts));
    await f.tap('ccf-otp-send');
    f.win.fetch = realFetch;
    const later = Date.now() + 9000; // the form's own clock (jsdom has its own Date)
    f.win.Date.now = () => later;
    f.srv.status = { ok: true, state: 'verified', token: 'd'.repeat(48), saved: null };
    await f.run(2000);
    expect(f.$('ccf-otp-done').hidden).toBe(false);
  });
});

describe('desktop: a QR to scan with the phone', () => {
  beforeEach(() => connect());

  test('typing starts nothing; Verify shows the QR, the wait and "Use WhatsApp on this computer"', async () => {
    const f = await openForm({ desk: true });
    await f.type(PHONE);
    await f.run(500);
    expect(f.sent('/otp/start')).toHaveLength(0);
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(true);
    expect(f.sent('/otp/start')[0].body).toEqual({ phone: PHONE, qr: 1 });
    expect(f.opened).toHaveLength(0); // nothing opens by itself on a computer
    expect(f.$('ccf-otp-qr').hidden).toBe(false);
    expect(f.$('ccf-otp-qrimg').getAttribute('src')).toBe(QR);
    expect(f.$('ccf-otp-scan').hidden).toBe(false);
    expect(f.$('ccf-otp-waittext').textContent).toBe('Waiting for your message…');
    expect(f.$('ccf-otp-open').textContent).toBe('Use WhatsApp on this computer');
    expect(f.$('ccf-otp-open').getAttribute('href')).toBe(LINK);
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe('#');
    expect(f.sent('/otp/status')).toHaveLength(1);
  });
});

describe('coming back to a reloaded page', () => {
  beforeEach(() => connect());

  test('the waiting step comes back with the number, asks at once, and keeps the 30 s count', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    await f.tap('ccf-otp-send');
    const saved = f.stored();
    expect(saved).toEqual(expect.objectContaining({ phone: PHONE, ref: REF, waLink: LINK }));
    expect(Object.keys(saved).sort()).toEqual(['at', 'keep', 'phone', 'qr', 'ref', 'until', 'waLink']); // no code field

    const back = await openForm({ storage: { [KEY]: JSON.stringify({ ...saved, at: Date.now() - 31000 }) } });
    expect(back.$('ccf-phone').value).toBe(PHONE);
    expect(back.$('ccf-otp-ask').hidden).toBe(true);
    expect(back.$('ccf-otp-enter').hidden).toBe(false);
    expect(back.sent('/otp/status')).toHaveLength(1);
    expect(back.sent('/otp/start')).toHaveLength(0);
    await back.run(0);
    expect(back.$('ccf-otp-skip').hidden).toBe(false); // 30 s already passed
  });

  test('verified before the reload: "Number verified" and the rest open', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.run(500);
    await f.tap('ccf-otp-send');
    const saved = f.stored();
    const back = await openForm({ storage: { [KEY]: JSON.stringify(saved) } });
    await flush(); // the check on load answered "waiting"
    back.srv.status = { ok: true, state: 'verified', token: 'c'.repeat(48), saved: null };
    await back.run(2000);
    expect(back.$('ccf-otp-done').hidden).toBe(false);
    expect(back.$('ccf-rest').hidden).toBe(false);
  });

  test('the code\'s time is over: a check that went through comes back, otherwise a clean phone step', async () => {
    const old = JSON.stringify({ phone: PHONE, ref: REF, waLink: LINK, qr: '', at: Date.now() - 20 * 60000, until: Date.now() - 10 * 60000, keep: Date.now() + 50 * 60000 });
    const f = await openForm({ storage: { [KEY]: old } });
    await flush();
    expect(f.sent('/otp/status')).toHaveLength(1);
    expect(f.$('ccf-otp-ask').hidden).toBe(false); // waiting answer: not verified -> forget it
    expect(f.$('ccf-otp-msg').textContent).toBe('');
    expect(f.stored()).toBeNull();
  });

  test('nothing stored, a bad entry, or another store: the normal phone step', async () => {
    const bad = JSON.stringify({ phone: PHONE, ref: REF, waLink: 'javascript:alert(1)', at: Date.now(), until: Date.now() + 600000, keep: Date.now() + 3600000 });
    const f = await openForm({ storage: { [KEY]: bad, 'ccf-otp-in:other.myshopify.com': JSON.stringify({ phone: PHONE }) } });
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
    expect(f.$('ccf-phone').value).toBe('');
    expect(f.sent('/otp/status')).toHaveLength(0);
  });
});
