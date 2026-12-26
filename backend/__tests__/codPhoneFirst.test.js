'use strict';

/**
 * Phase W6b — COD form, phone step first: with OTP on, only the phone step shows; the rest of the form
 * (#ccf-rest) opens inline after a correct code, Continue without code, or when the order is too small for
 * the code. Wording follows the channel (WhatsApp since W6a). OTP off keeps today's layout.
 * Real in-memory MongoDB + the proxy route; the form script runs in jsdom with fetch faked.
 */

process.env.APP_CREDENTIALS_KEY = 'c'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'phone-first-secret';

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

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { JSDOM } = require('jsdom');
const Store = require('../models/Store');
const CodOtpSettings = require('../models/CodOtpSettings');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const { encryptSecret } = require('../utils/appCredentials');

const SHOP = 'phone-first.myshopify.com';
const PHONE = '9825031847';

let mongod;
let server;
let base;
const flush = (ms = 20) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  // mongod gets 60 s to start (default 10 s): a slow start on a busy machine failed the whole file.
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
});

beforeEach(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  delete process.env.MSG91_AUTH_KEY;
  delete process.env.MSG91_OTP_TEMPLATE_ID;
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  await Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: 'starter', currencyCode: 'INR' });
});
afterEach(() => jest.restoreAllMocks());

/** OTP on, sent on WhatsApp (connected + approved template). */
async function whatsappOtp(settings = {}) {
  await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all', above: 500, ...settings });
  await WhatsAppAccount.create({ shopDomain: SHOP, wabaId: '1920206902685580', phoneNumberId: '1469284262945449', accessTokenEnc: encryptSecret('EAAG-test-token-1234567890'), status: 'connected' });
  await WhatsAppTemplate.create({ shopDomain: SHOP, key: 'cod_otp', name: 'srb_cod_otp_v1', language: 'en_US', status: 'APPROVED' });
}

async function page(params = {}) {
  const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000', ...params });
  return (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
}

async function openForm(replies, params) {
  const html = await page(params);
  const calls = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: `https://${SHOP}/apps/cartncodform/cod-form`,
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
  const win = dom.window;
  const doc = win.document;
  const $ = (id) => doc.getElementById(id);
  const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new win.Event('input', { bubbles: true })); };
  const fill = () => { type('ccf-name', 'Asha'); type('ccf-address', 'Street 1'); type('ccf-pincode', '380015'); };
  const submit = () => $('cod-form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  const enter = (id) => $(id).dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const sent = (part) => calls.filter((c) => c.url.includes(part));
  return { win, doc, $, type, fill, submit, enter, sent };
}

describe('markup', () => {
  it('OTP off: today\'s layout, name before phone, nothing closed', async () => {
    const h = await page();
    expect(h.indexOf('id="ccf-name"')).toBeLessThan(h.indexOf('id="ccf-phone"'));
    expect(h).toContain('id="ccf-rest"');
    expect(h).toContain('placeholder="We call to confirm your order"');
    const f = await openForm({});
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.$('ccf-otp').hidden).toBe(true);
  });

  it('OTP on WhatsApp: phone first, WhatsApp wording, no helper sentence, no SMS', async () => {
    await whatsappOtp();
    const h = await page();
    expect(h.indexOf('id="ccf-phone"')).toBeLessThan(h.indexOf('id="ccf-name"'));
    expect(h.indexOf('id="ccf-otp"')).toBeLessThan(h.indexOf('id="ccf-rest"'));
    expect(h).toContain('>Get code on WhatsApp</button>');
    expect(h).toContain('<label for="ccf-otp-code">Code from WhatsApp</label>');
    expect(h).toContain('>Continue without code</button>');
    expect(h).toContain('placeholder="10-digit mobile number"');
    const step = h.slice(h.indexOf('<div class="ccf-otp"'), h.indexOf('id="ccf-rest"'));
    expect(step).not.toMatch(/SMS|OTP|Ordered before/);
    expect(h).not.toContain('Verify your number by SMS');
  });

  it('OTP by SMS (no WhatsApp) says SMS', async () => {
    process.env.MSG91_AUTH_KEY = 'k';
    process.env.MSG91_OTP_TEMPLATE_ID = 't';
    await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all' });
    const h = await page();
    expect(h).toContain('>Get code by SMS</button>');
    expect(h).toContain('<label for="ccf-otp-code">Code from the SMS</label>');
  });
});

describe('the phone step in a browser (jsdom)', () => {
  it('only the phone step shows; Enter sends the code; a correct code opens the rest and focuses name', async () => {
    await whatsappOtp();
    const token = 'd'.repeat(48);
    const f = await openForm({
      '/otp/send': { ok: true, resendIn: 30, channel: 'whatsapp' },
      '/otp/verify': { ok: true, token, saved: null },
      '/cod-order': { success: true },
    });
    expect(f.$('ccf-rest').hidden).toBe(true);
    expect(f.$('ccf-otp').hidden).toBe(false);
    expect(f.$('ccf-otp').classList.contains('ccf-otp-inline')).toBe(false); // the main button of the step
    f.type('ccf-phone', PHONE);
    f.enter('ccf-phone');
    await flush();
    expect(f.sent('/otp/send')).toHaveLength(1);
    expect(f.$('ccf-otp-enter').hidden).toBe(false);
    expect(f.$('ccf-otp-ask').hidden).toBe(true);
    expect(f.$('ccf-otp-msg').textContent).toBe('');
    expect(f.$('ccf-otp-send').textContent).toBe('Get code on WhatsApp');

    f.type('ccf-otp-code', '12');
    f.$('ccf-otp-check').click();
    expect(f.$('ccf-otp-msg').textContent).toBe('Enter the 6-digit code from WhatsApp.');
    expect(f.$('ccf-rest').hidden).toBe(true);

    f.type('ccf-otp-code', '123456');
    f.enter('ccf-otp-code');
    await flush();
    expect(f.$('ccf-otp-done').hidden).toBe(false);
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.doc.activeElement.id).toBe('ccf-name');

    f.fill();
    f.submit();
    await flush();
    expect(f.sent('/cod-order')[0].body).toMatchObject({ phone: PHONE, name: 'Asha', otpToken: token });
  });

  describe('phase 190: the six boxes', () => {
    const boxes = (f) => [...f.$('ccf-otp-boxes').querySelectorAll('span')].map((b) => b.textContent).join('|');
    const atCode = async (replies) => {
      await whatsappOtp();
      const f = await openForm({ '/otp/send': { ok: true, resendIn: 0.05, channel: 'whatsapp' }, ...replies });
      f.type('ccf-phone', PHONE);
      f.enter('ccf-phone');
      await flush();
      return f;
    };

    it('one real field the phone can fill; the boxes show its digits; the sixth digit checks the code once', async () => {
      const f = await atCode({ '/otp/verify': { ok: true, token: 'd'.repeat(48), saved: null } });
      expect(f.$('ccf-otp-code').getAttribute('autocomplete')).toBe('one-time-code');
      expect(f.$('ccf-otp-code').getAttribute('maxlength')).toBeNull(); // a pasted "482 913" is not cut
      f.type('ccf-otp-code', '482');
      expect(boxes(f)).toBe('4|8|2|||');
      expect(f.sent('/otp/verify')).toHaveLength(0);
      f.type('ccf-otp-code', '482 913');
      expect(boxes(f)).toBe('4|8|2|9|1|3');
      expect(f.$('ccf-otp-check').textContent).toBe('Checking…');
      f.enter('ccf-otp-code'); // Enter while it is being checked: not a second try
      await flush();
      expect(f.sent('/otp/verify').map((c) => c.body.code)).toEqual(['482913']);
      expect(f.$('ccf-otp-done').hidden).toBe(false);
      expect(f.$('ccf-rest').hidden).toBe(false);
    });

    it('wrong code: red and empty, ready to type again; typing takes the red away', async () => {
      const f = await atCode({ '/otp/verify': { ok: false, code: 'WRONG', error: 'Wrong code. Please check WhatsApp and try again.' } });
      f.type('ccf-otp-code', '111111');
      await flush();
      expect(boxes(f)).toBe('|||||');
      expect(f.$('ccf-otp-boxes').classList.contains('bad')).toBe(true);
      expect(f.$('ccf-otp-code').getAttribute('aria-invalid')).toBe('true');
      expect(f.doc.activeElement.id).toBe('ccf-otp-code');
      expect(f.$('ccf-otp-msg').textContent).toMatch(/^Wrong code/);
      f.type('ccf-otp-code', '4');
      expect(f.$('ccf-otp-boxes').classList.contains('bad')).toBe(false);
      expect(f.$('ccf-otp-msg').textContent).toBe('');
    });

    it('no answer from the server: the digits stay and Verify tries again', async () => {
      const f = await atCode({ '/otp/verify': {} });
      f.type('ccf-otp-code', '482913');
      await flush();
      expect(boxes(f)).toBe('4|8|2|9|1|3');
      expect(f.$('ccf-otp-check').textContent).toBe('Verify');
      f.$('ccf-otp-check').click();
      await flush();
      expect(f.sent('/otp/verify')).toHaveLength(2);
    });

    it('a new code or another number starts with empty boxes', async () => {
      const f = await atCode({});
      f.type('ccf-otp-code', '48');
      f.$('ccf-otp-resend').click();
      await flush();
      expect(boxes(f)).toBe('|||||');
      f.type('ccf-otp-code', '48');
      f.type('ccf-phone', '9825031848');
      expect(boxes(f)).toBe('|||||');
      expect(f.$('ccf-otp-ask').hidden).toBe(false);
    });
  });

  it('no code -> "Continue without code" after the wait -> the rest opens and the order has no token', async () => {
    await whatsappOtp();
    const f = await openForm({ '/otp/send': { ok: true, resendIn: 0.05 }, '/cod-order': { success: true } });
    f.type('ccf-phone', PHONE);
    f.$('ccf-otp-send').click();
    await flush();
    expect(f.$('ccf-otp-skip').hidden).toBe(true);
    await flush(120);
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    expect(f.$('ccf-otp-resend').hidden).toBe(false);
    f.$('ccf-otp-skip').click();
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.$('ccf-otp-msg').textContent).toBe('');
    expect(f.doc.activeElement.id).toBe('ccf-name');
    f.fill();
    f.submit();
    await flush();
    expect(f.sent('/cod-order')[0].body.otpToken).toBeNull();
  });

  it('a failed send shows the reason and Continue without code at once', async () => {
    await whatsappOtp();
    const error = 'We could not send the code on WhatsApp. You can place your order without it.';
    const f = await openForm({ '/otp/send': { ok: false, code: 'SEND_FAILED', channel: 'whatsapp', error } });
    f.type('ccf-phone', PHONE);
    f.$('ccf-otp-send').click();
    await flush();
    expect(f.$('ccf-otp-msg').textContent).toBe(error);
    expect(f.$('ccf-otp-skip').hidden).toBe(false);
    expect(f.$('ccf-otp-send').disabled).toBe(false);
    expect(f.$('ccf-rest').hidden).toBe(true);
  });

  it('a bad number never calls the server', async () => {
    await whatsappOtp();
    const f = await openForm({});
    f.type('ccf-phone', '12345');
    f.$('ccf-otp-send').click();
    await flush();
    expect(f.sent('/otp/send')).toHaveLength(0);
    expect(f.$('ccf-otp-msg').textContent).toBe('Enter a valid 10-digit mobile number.');
    expect(f.$('ccf-rest').hidden).toBe(true);
  });

  it('an order below the OTP amount opens straight away', async () => {
    await whatsappOtp({ mode: 'above', above: 5000 });
    const f = await openForm({});
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.$('ccf-otp').hidden).toBe(true);
  });

  it('raising the quantity past the amount shows the step inline; the order waits for it', async () => {
    await whatsappOtp({ mode: 'above', above: 5000 });
    const f = await openForm({ '/cod-order': { success: true } });
    f.type('ccf-qty', '6');
    expect(f.$('ccf-otp').hidden).toBe(false);
    expect(f.$('ccf-otp').classList.contains('ccf-otp-inline')).toBe(true);
    expect(f.$('ccf-rest').hidden).toBe(false); // never closes once open
    f.type('ccf-phone', PHONE);
    f.fill();
    f.submit();
    await flush();
    expect(f.sent('/cod-order')).toHaveLength(0);
    expect(f.$('err').textContent).toBe('Verify your number first: tap Get code on WhatsApp.');
  });

  it('a big order that gets smaller opens the rest without moving the focus', async () => {
    await whatsappOtp({ mode: 'above', above: 5000 });
    const f = await openForm({}, { quantity: '6' });
    expect(f.$('ccf-rest').hidden).toBe(true);
    f.$('ccf-qty').focus();
    f.type('ccf-qty', '1');
    expect(f.$('ccf-rest').hidden).toBe(false);
    expect(f.$('ccf-otp').hidden).toBe(true);
    expect(f.doc.activeElement.id).toBe('ccf-qty');
  });
});
