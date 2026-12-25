'use strict';

/**
 * Phase W6e — the COD form where the shopper sends the code to the store's WhatsApp: the app's pick
 * (codOtp.formBoot), POST /otp/start with a QR for desktop, and the form step in jsdom (phone: the button is the
 * wa.me link; desktop: QR), polling, repeat taps, other number / no number / expired, Continue without code at
 * 30 s, and coming back to a reloaded page (sessionStorage). Real in-memory MongoDB + the proxy route for the page;
 * the form's fetch, window.open and timers are faked.
 * Phase W6g: on a phone the form makes the code itself (crypto, faked here: first 482913 / ref "a"x48, then
 * 111111 / "b"x48, …), so the button is a real wa.me link before any tap; the tap sends the number to /otp/start.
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
jest.mock('../utils/sms', () => ({ smsReady: jest.fn(() => false), smsUp: jest.fn(() => false), sendOtpSms: jest.fn(async () => true) }));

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
  sms.smsUp.mockReturnValue(false);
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
const MINTS = [['a', '482913'], ['b', '111111'], ['c', '222222'], ['d', '333333']];
const linkFor = (code) => `https://wa.me/919825031800?text=Verify%20my%20number%3A%20${code}`;

async function openForm({ desk = false, storage = null, nocrypto = false, html: given = null } = {}) {
  const html = given || await page();
  const calls = [];
  const opened = [];
  const timers = new Map();
  let tid = 0;
  let mint = 0;
  let release = null;
  const srv = {
    // 'hang': no answer until srv.release(); 'fail': the request fails (offline)
    start: { ok: true, channel: 'whatsapp_in', ref: REF, code: '482913', text: 'Verify my number: 482913', waLink: LINK, expiresIn: 600 },
    status: { ok: true, state: 'waiting' },
    release: () => release && release(),
  };
  const startReply = (body) => {
    if (srv.start && srv.start.ok && body && body.code) { // the server takes the form's code
      return { ...srv.start, ref: body.ref, code: body.code, text: `Verify my number: ${body.code}`, waLink: linkFor(body.code) };
    }
    return { ...srv.start, ...(body && body.qr ? { qr: QR } : {}) };
  };
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: `https://${SHOP}/apps/cartncodform/cod-form`,
    virtualConsole: new VirtualConsole(), // jsdom says "navigation not implemented" when a link is followed
    beforeParse(win) {
      win.fetch = (url, opts) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        calls.push({ url: String(url), body, keepalive: !!(opts && opts.keepalive) });
        let r = {};
        if (String(url).includes('/otp/start')) {
          if (srv.start === 'fail') return Promise.reject(new TypeError('Failed to fetch'));
          if (srv.start === 'hang') {
            return new Promise((resolve) => {
              release = () => { srv.start = { ok: true }; resolve({ ok: true, json: () => Promise.resolve(startReply(body)) }); };
            });
          }
          r = startReply(body);
        } else if (String(url).includes('/otp/status')) r = srv.status;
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
      Object.defineProperty(win, 'crypto', {
        configurable: true,
        value: nocrypto ? undefined : {
          getRandomValues(arr) {
            const [hex, code] = MINTS[Math.min(mint, MINTS.length - 1)];
            mint += 1;
            const n = Number(code);
            arr.fill(parseInt(hex + hex, 16));
            arr[24] = 0; arr[25] = (n >> 16) & 255; arr[26] = (n >> 8) & 255; arr[27] = n & 255;
            return arr;
          },
        },
      });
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
  // A tap: the click handlers run, then (as in a browser) the link is followed and zero-delay timers run.
  // ev.atEnd is the screen when the handlers are done, i.e. when the browser follows the link. hold: those timers
  // are held up (a browser busy opening WhatsApp).
  const tap = async (id, { hold = false } = {}) => {
    const ev = new win.MouseEvent('click', { bubbles: true, cancelable: true });
    $(id).dispatchEvent(ev);
    const send = $('ccf-otp-send');
    ev.atEnd = {
      linkShown: !send.closest('[hidden]'), href: send.getAttribute('href'),
      waiting: !$('ccf-otp-enter').hidden, saved: JSON.parse(win.sessionStorage.getItem(KEY) || 'null'),
    };
    if (hold) await flush(); else await run(0);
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

  test('phase 178: SMS comes first; the shopper-sends way is the backup; none without either', async () => {
    sms.smsUp.mockReturnValue(true);
    await connect();
    expect((await otp.formBoot(SHOP)).channel).toBe('sms');
    expect(await page()).toContain('>Get code by SMS</button>');
    sms.smsUp.mockReturnValue(false); // not set up, or MSG91 refusing
    expect((await otp.formBoot(SHOP)).channel).toBe('whatsapp_in');
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status: 'disconnected' } });
    expect(await otp.formBoot(SHOP)).toBeNull();
    sms.smsUp.mockReturnValue(true);
    expect((await otp.formBoot(SHOP)).channel).toBe('sms');
  });

  test('phase 178: a form opened with the WhatsApp button still works when SMS takes over', async () => {
    await connect();
    sms.smsUp.mockReturnValue(true);
    expect((await proxyPost('/otp/start', { phone: PHONE })).body).toEqual(expect.objectContaining({ ok: true, channel: 'whatsapp_in' }));
    expect(sms.sendOtpSms).not.toHaveBeenCalled();
  });

  test('a connected number without a known phone number is not offered', async () => {
    await connect({ displayPhoneNumber: null });
    expect(await otp.formBoot(SHOP)).toBeNull();
  });

  test('never an SMS on this way (the month is used up): /otp/send refuses, nothing sent, no row', async () => {
    sms.smsUp.mockReturnValue(true);
    await connect();
    await CodOtpSettings.updateOne({ shopDomain: SHOP }, { $set: { usageMonth: otp.monthKey(), usageSent: 100000 } });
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

describe('W6g: no zoom on phone fields', () => {
  test('every field is 16px on phones (iPhones zoom into smaller ones); pinch zoom stays allowed', async () => {
    const h = await page();
    expect(h).toContain('@media (max-width: 479px), (pointer: coarse) {\n    input, textarea, select, .bday-row select { font-size: 16px; }');
    expect(h.indexOf('input, textarea, select, .bday-row select { font-size: 16px; }')).toBeGreaterThan(h.indexOf('.bday-row select { flex: 1'));
    expect(h.indexOf('input, textarea, select, .bday-row select { font-size: 16px; }')).toBeGreaterThan(h.indexOf('font-size: 15px'));
    const viewport = h.match(/<meta name="viewport" content="([^"]*)"/)[1];
    expect(viewport).toBe('width=device-width, initial-scale=1');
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

  test('W6g: a real WhatsApp link before any tap; one tap opens it and sends the number; then it waits and moves on', async () => {
    const f = await openForm();
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK); // ready before anything is typed
    await f.type('98250');
    await f.type(PHONE);
    expect(f.sent('/otp/start')).toHaveLength(0); // nothing before the tap: opening the form uses no limit
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK);

    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(false); // the browser follows the link: WhatsApp opens from the tap itself
    expect(f.opened).toHaveLength(0);
    expect(f.sent('/otp/start')).toHaveLength(1);
    expect(f.sent('/otp/start')[0].body).toEqual({ phone: PHONE, code: '482913', ref: REF });
    expect(f.sent('/otp/start')[0].keepalive).toBe(true); // still sent while WhatsApp takes the screen
    expect(f.$('ccf-otp-ask').hidden).toBe(true);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.$('ccf-otp-waittext').textContent).toBe('Waiting for your WhatsApp message…');
    expect(f.$('ccf-otp-qr').hidden).toBe(true);
    expect(f.$('ccf-otp-open').hidden).toBe(false);
    expect(f.$('ccf-otp-open').textContent).toBe('Open WhatsApp');
    expect(f.$('ccf-otp-open').getAttribute('href')).toBe(LINK);
    expect(f.$('ccf-otp-skip').hidden).toBe(true);
    expect(f.$('ccf-otp-msg').textContent).toBe('');
    expect(f.sent('/otp/status')).toHaveLength(1); // asks once the number is with the server
    expect(f.sent('/otp/status')[0].body).toEqual({ ref: REF });
    expect(f.$('ccf-rest').hidden).toBe(true);

    await f.run(2000);
    expect(f.sent('/otp/status')).toHaveLength(2); // every 2 s
    expect(f.sent('/otp/start')).toHaveLength(1);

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

  test('W6g: the tapped link is still on screen with its WhatsApp address when the tap handler ends; "Waiting…" right after', async () => {
    const f = await openForm();
    await f.type(PHONE);
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(false);
    expect(ev.atEnd.linkShown).toBe(true); // what the browser follows is still there
    expect(ev.atEnd.href).toBe(LINK);
    expect(ev.atEnd.waiting).toBe(false);
    expect(ev.atEnd.saved).toEqual(expect.objectContaining({ phone: PHONE, ref: REF, waLink: LINK })); // saved in the tap
    expect(f.sent('/otp/start')).toHaveLength(1); // and the number sent in the tap
    expect(f.sent('/otp/start')[0].body).toEqual({ phone: PHONE, code: '482913', ref: REF });
    expect(f.$('ccf-otp-ask').hidden).toBe(true); // then the step changes
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.sent('/otp/start')).toHaveLength(1);

    // The repeat tap (same number, after a slip) too.
    await f.type('98250 31848');
    await f.type(PHONE);
    const again = await f.tap('ccf-otp-send');
    expect(again.defaultPrevented).toBe(false);
    expect(again.atEnd.linkShown).toBe(true);
    expect(again.atEnd.href).toBe(LINK);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.sent('/otp/start')).toHaveLength(1);
  });

  test('W6g: the waiting step still shows when the shopper is back, even if the timer after the tap was held up', async () => {
    for (const back of ['visibilitychange', 'focus']) {
      const f = await openForm();
      await f.type(PHONE);
      const ev = await f.tap('ccf-otp-send', { hold: true });
      expect(ev.atEnd.linkShown).toBe(true);
      expect(f.$('ccf-otp-enter').hidden).toBe(true); // the timer has not run
      if (back === 'focus') f.win.dispatchEvent(new f.win.Event('focus'));
      else f.doc.dispatchEvent(new f.win.Event('visibilitychange'));
      await flush();
      expect(f.$('ccf-otp-ask').hidden).toBe(true);
      expect(f.$('ccf-otp-enter').hidden).toBe(false);
      expect(f.polling()).toBe(true);
      expect(f.sent('/otp/start')).toHaveLength(1); // not sent twice
      await f.run(0); // the held timer finally runs: nothing more
      expect(f.$('ccf-otp-enter').hidden).toBe(false);
      expect(f.sent('/otp/start')).toHaveLength(1);
    }
  });

  test('W6g: refused before the timer ran: back to the button, the waiting step never shows', async () => {
    const f = await openForm();
    f.srv.start = { ok: false, code: 'TOO_MANY', error: 'Too many tries. You can place your order without the OTP.' };
    await f.type(PHONE);
    await f.tap('ccf-otp-send', { hold: true }); // the refusal lands first
    expect(f.$('ccf-otp-msg').textContent).toBe('Too many tries. You can place your order without the OTP.');
    await f.run(0);
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
    expect(f.$('ccf-otp-enter').hidden).toBe(true);
    expect(f.polling()).toBe(false);
  });

  test('W6g: a tap straight after autofill (+91, no typing event at all) opens WhatsApp from the tap', async () => {
    const f = await openForm();
    f.$('ccf-phone').value = '+91 98250 31847'; // filled in by the phone, no input event
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(false);
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK);
    expect(f.opened).toHaveLength(0);
    expect(f.sent('/otp/start')[0].body).toEqual({ phone: '+91 98250 31847', code: '482913', ref: REF });
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.$('ccf-otp-msg').textContent).toBe('');

    const g = await openForm(); // autofill that does send an input event, tapped in the same moment
    await g.type('+91 98250 31847');
    expect((await g.tap('ccf-otp-send')).defaultPrevented).toBe(false);
    expect(g.sent('/otp/start')).toHaveLength(1);
  });

  test('W6g: a tap while the start is still on its way: WhatsApp opens anyway; the number is sent again until it answers', async () => {
    const f = await openForm();
    f.srv.start = 'hang';
    await f.type(PHONE);
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(false);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.sent('/otp/status')).toHaveLength(0); // no point asking before the number is there
    await f.run(2000);
    expect(f.sent('/otp/start')).toHaveLength(1); // still on its way: not sent twice at once
    const later = Date.now() + 9000;
    f.win.Date.now = () => later;
    await f.run(2000);
    expect(f.sent('/otp/start')).toHaveLength(2); // given up after 8 s: again, the same code and ref
    expect(f.sent('/otp/start')[1].body).toEqual({ phone: PHONE, code: '482913', ref: REF });
    f.srv.release();
    await flush();
    expect(f.sent('/otp/status')).toHaveLength(1);
    expect(f.stored()).toEqual(expect.objectContaining({ started: true, ref: REF }));
  });

  test('W6g: the start fails (offline, or WhatsApp took over): WhatsApp opened anyway; sent again when the shopper is back', async () => {
    const f = await openForm();
    f.srv.start = 'fail';
    await f.type(PHONE);
    expect((await f.tap('ccf-otp-send')).defaultPrevented).toBe(false);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.$('ccf-otp-msg').textContent).toBe(''); // no error: it is tried again
    expect(f.stored()).toEqual(expect.objectContaining({ phone: PHONE, ref: REF, started: false }));
    Object.defineProperty(f.doc, 'hidden', { configurable: true, get: () => true }); // in WhatsApp
    await f.run(2000);
    expect(f.sent('/otp/start')).toHaveLength(1);
    f.srv.start = { ok: true };
    Object.defineProperty(f.doc, 'hidden', { configurable: true, get: () => false }); // back
    f.doc.dispatchEvent(new f.win.Event('visibilitychange'));
    await flush();
    expect(f.sent('/otp/start')).toHaveLength(2);
    expect(f.sent('/otp/start')[1].body).toEqual({ phone: PHONE, code: '482913', ref: REF });
    expect(f.sent('/otp/status')).toHaveLength(1);
    f.srv.status = { ok: true, state: 'verified', token: 'e'.repeat(48), saved: null }; // the held message counted
    await f.run(2000);
    expect(f.$('ccf-otp-done').hidden).toBe(false);
  });

  test('W6g: the page reloaded before the server answered: the step comes back and sends the number', async () => {
    const f = await openForm();
    f.srv.start = 'fail';
    await f.type(PHONE);
    await f.tap('ccf-otp-send');
    const back = await openForm({ storage: { [KEY]: JSON.stringify(f.stored()) } });
    expect(back.$('ccf-phone').value).toBe(PHONE);
    expect(back.$('ccf-otp-enter').hidden).toBe(false);
    expect(back.sent('/otp/start')).toHaveLength(1);
    expect(back.sent('/otp/start')[0].body).toEqual({ phone: PHONE, code: '482913', ref: REF });
    await flush(); // its answer, then the first check
    expect(back.sent('/otp/status')).toHaveLength(1);
  });

  test('Continue without code after 30 s; the order then goes without a token', async () => {
    const f = await openForm();
    await f.type(PHONE);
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

  test('a repeat tap within the code\'s life reopens the same message: no new code, no error; another number gets its own', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.tap('ccf-otp-send');
    await f.type('98250 31848'); // a slip: back to the button, with the next code
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(linkFor('111111'));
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
    await f.type('98250 31848'); // the other number, tapped: its own code
    await f.tap('ccf-otp-send');
    expect(f.sent('/otp/start').pop().body).toEqual({ phone: '98250 31848', code: '111111', ref: 'b'.repeat(48) });
  });

  test('W6f: after a reload the same number gets the same message (no new code)', async () => {
    const f = await openForm();
    await f.type(PHONE);
    await f.tap('ccf-otp-send');
    await f.type('98250 31848'); // left the step, then the page reloaded
    const pre = f.win.sessionStorage.getItem(`ccf-otp-in-pre:${SHOP}`);
    expect(JSON.parse(pre)[PHONE]).toEqual(expect.objectContaining({ ref: REF, waLink: LINK, started: true }));
    const back = await openForm({ storage: { [`ccf-otp-in-pre:${SHOP}`]: pre } });
    expect(back.$('ccf-otp-ask').hidden).toBe(false);
    await back.type(PHONE);
    expect(back.$('ccf-otp-send').getAttribute('href')).toBe(LINK);
    expect((await back.tap('ccf-otp-send')).defaultPrevented).toBe(false);
    expect(back.sent('/otp/start')).toHaveLength(0);
    expect(back.$('ccf-otp-enter').hidden).toBe(false);
  });

  test('W6f: a number the browser kept after the reload has a real link without typing', async () => {
    const html = (await page()).replace('id="ccf-phone" name="phone"', `id="ccf-phone" value="${PHONE}" name="phone"`);
    const f = await openForm({ html });
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK);
    expect((await f.tap('ccf-otp-send')).defaultPrevented).toBe(false);
  });

  test('W6f: an expired or broken saved code is not reused', async () => {
    const old = { phone: PHONE, ref: 'f'.repeat(48), waLink: linkFor('999999'), qr: '', at: Date.now() - 700000, until: Date.now() - 100000, keep: Date.now() + 3000000 };
    const bad = { ...old, until: Date.now() + 300000, waLink: 'javascript:alert(1)' };
    for (const s of [old, bad]) {
      const f = await openForm({ storage: { [`ccf-otp-in-pre:${SHOP}`]: JSON.stringify({ [PHONE]: s }) } });
      await f.type(PHONE);
      expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK); // the form's new code
      await f.tap('ccf-otp-send');
      expect(f.sent('/otp/start')[0].body.ref).toBe(REF);
    }
  });

  test('no crypto in the browser: the old way (start once the number is valid, then the link)', async () => {
    const f = await openForm({ nocrypto: true });
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe('#');
    await f.type(PHONE);
    await f.run(500);
    expect(f.sent('/otp/start')[0].body).toEqual({ phone: PHONE, qr: 0 });
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(LINK);
    expect((await f.tap('ccf-otp-send')).defaultPrevented).toBe(false);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
  });

  test('sent from another number: says so and keeps waiting', async () => {
    const f = await openForm();
    await f.type(PHONE);
    f.srv.status = { ok: true, state: 'other_number' };
    await f.tap('ccf-otp-send');
    expect(f.$('ccf-otp-msg').textContent).toBe(`This message came from a different number. Send it from WhatsApp on ${PHONE}.`);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.polling()).toBe(true);
  });

  test('WhatsApp left the number out: says so, Continue at once, stops asking', async () => {
    const f = await openForm();
    await f.type(PHONE);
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
    f.srv.status = { ok: true, state: 'expired' };
    await f.tap('ccf-otp-send');
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
    expect(f.$('ccf-otp-msg').textContent).toBe('This code has expired. Tap Verify on WhatsApp again.');
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    expect(f.polling()).toBe(false);
    expect(f.stored()).toBeNull();
    expect(f.$('ccf-otp-send').getAttribute('href')).toBe(linkFor('111111')); // a new code, ready for the next tap
    expect(f.sent('/otp/start')).toHaveLength(1);
  });

  test('W6g: refused (limits): back to the button, the message, and Continue at once', async () => {
    const f = await openForm();
    f.srv.start = { ok: false, code: 'TOO_MANY', error: 'Too many tries. You can place your order without the OTP.' };
    await f.type(PHONE);
    await f.tap('ccf-otp-send');
    expect(f.$('ccf-otp-ask').hidden).toBe(false);
    expect(f.$('ccf-otp-enter').hidden).toBe(true);
    expect(f.$('ccf-otp-msg').textContent).toBe('Too many tries. You can place your order without the OTP.');
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    expect(f.polling()).toBe(false);
    expect(f.stored()).toBeNull();
  });

  test('W6g: the code was taken meanwhile (very rare): Open WhatsApp has the new message, and says so', async () => {
    const f = await openForm();
    await f.type(PHONE);
    f.srv.start = { ok: true, channel: 'whatsapp_in', ref: REF, code: '765432', waLink: linkFor('765432'), expiresIn: 600 };
    const real = f.win.fetch;
    f.win.fetch = (url, opts) => (String(url).includes('/otp/start')
      ? Promise.resolve({ ok: true, json: () => Promise.resolve(f.srv.start) }) : real(url, opts));
    await f.tap('ccf-otp-send');
    expect(f.$('ccf-otp-open').getAttribute('href')).toBe(linkFor('765432'));
    expect(f.$('ccf-otp-msg').textContent).toBe('Tap Open WhatsApp and send this new message.');
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
  });

  test('a bad number: no start, the phone error', async () => {
    const f = await openForm();
    await f.type('12345');
    const ev = await f.tap('ccf-otp-send');
    expect(ev.defaultPrevented).toBe(true);
    expect(f.sent('/otp/start')).toHaveLength(0);
    expect(f.$('ccf-otp-msg').className).toBe('ccf-otp-msg bad');
  });

  test('asks only while the page is visible, and at once when the shopper comes back', async () => {
    const f = await openForm();
    await f.type(PHONE);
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
    await f.tap('ccf-otp-send');
    const saved = f.stored();
    expect(saved).toEqual(expect.objectContaining({ phone: PHONE, ref: REF, waLink: LINK, started: true }));
    expect(Object.keys(saved).sort()).toEqual(['at', 'code', 'keep', 'phone', 'qr', 'ref', 'started', 'until', 'waLink']);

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
