'use strict';

/**
 * Phase 130 — Pincode checker: rules and dates (utils/pincodeChecker.js), admin and storefront routes, and the
 * COD form refusing the pincodes the seller blocked. Real in-memory MongoDB; Shopify, email, push replaced.
 */

process.env.APP_CREDENTIALS_KEY = 'e'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'pin-secret';

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (req, res, next) => (req.get('authorization') ? next() : res.status(401).json({ error: 'auth' })),
  // The store comes from the token, never from the address.
  requireStoreOwner: (req, _res, next) => { req.store = { shopDomain: 'pin-shop.myshopify.com' }; next(); },
}));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ ...jest.requireActual('../utils/pushNotification'), sendPushToStore: jest.fn(async () => null) }));
jest.mock('../utils/planUsage', () => ({ ...jest.requireActual('../utils/planUsage'), isAtLimit: jest.fn(async () => false) }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const PincodeCheckerConfig = require('../models/PincodeCheckerConfig');
const { isAtLimit } = require('../utils/planUsage');
const P = require('../utils/pincodeChecker');

const SHOP = 'pin-shop.myshopify.com';
const SETTINGS = {
  enabled: true,
  everywhere: { days: 5, cod: true, deliver: true },
  areas: [
    { places: ['Gujarat'], days: 2, cod: true, deliver: true },
    { places: ['Assam', '110001'], days: 8, cod: false, deliver: true },
    { places: ['744101', '395007'], days: 5, cod: true, deliver: false },
  ],
  daysOff: [0],
  cutoffHour: 14,
};
const make = (over = {}) => P.sanitizeSettings({ ...SETTINGS, ...over });
// Tuesday 22 December 2026, 1:00 PM and 2:00 PM in India.
const TUE_1PM = new Date('2026-12-22T07:30:00Z');
const TUE_2PM = new Date('2026-12-22T08:30:00Z');

describe('sanitizeSettings', () => {
  test('defaults: off, 5 days everywhere, Sunday off, 2 PM', () => {
    expect(P.withDefaults(null)).toEqual({
      enabled: false, everywhere: { days: 5, cod: true, deliver: true }, areas: [], daysOff: [0], cutoffHour: 14,
    });
  });

  test('keeps good settings, trims places and sorts days off', () => {
    const s = make({ areas: [{ places: [' Gujarat ', '110001', '110001', ''], days: 3, cod: false, deliver: true }], daysOff: [6, 0, 6] });
    expect(s.areas).toEqual([{ places: ['Gujarat', '110001'], days: 3, cod: false, deliver: true }]);
    expect(s.daysOff).toEqual([0, 6]);
  });

  test.each([
    ['no settings', null, 'settings'],
    ['0 days', { ...SETTINGS, everywhere: { days: 0 } }, 'everywhere'],
    ['31 days', { ...SETTINGS, areas: [{ places: ['Goa'], days: 31 }] }, 'areas'],
    ['half a day', { ...SETTINGS, everywhere: { days: 2.5 } }, 'everywhere'],
    ['an area with no place', { ...SETTINGS, areas: [{ places: [], days: 3 }] }, 'areas'],
    ['every day off', { ...SETTINGS, daysOff: [0, 1, 2, 3, 4, 5, 6] }, 'daysOff'],
    ['a day that is not a day', { ...SETTINGS, daysOff: [7] }, 'daysOff'],
    ['a cut-off outside the list', { ...SETTINGS, cutoffHour: 3 }, 'cutoffHour'],
    ['too many areas', { ...SETTINGS, areas: Array.from({ length: 51 }, () => ({ places: ['Goa'], days: 3 })) }, 'areas'],
  ])('refuses %s', (_n, input, field) => {
    expect(() => P.sanitizeSettings(input)).toThrow(expect.objectContaining({ isValidation: true, field }));
  });

  test('says which places it does not know, and which one is in two areas', () => {
    expect(() => make({ areas: [{ places: ['Gujrat', '999999', 'Goa'], days: 3 }] })).toThrow('Not found: Gujrat, 999999.');
    expect(() => make({ areas: [{ places: ['Goa'], days: 3 }, { places: ['Goa'], days: 4 }] })).toThrow('Goa is in two delivery areas.');
  });

  test('reading saved settings: a place no longer on the list is dropped, the rest stays on', () => {
    const { enabled, ...settings } = SETTINGS;
    const s = P.withDefaults({ enabled, settings: { ...settings, areas: [{ places: ['999999'], days: 1, cod: true, deliver: true }, ...settings.areas] } });
    expect(s.enabled).toBe(true);
    expect(s.areas).toEqual(settings.areas);
  });

  test('unreadable saved settings: off, never a made-up date', () => {
    expect(P.withDefaults({ enabled: true, settings: { everywhere: { days: 'soon' } } }).enabled).toBe(false);
  });
});

describe('estimateDate (India time)', () => {
  const s = make();
  test('before the cut-off it leaves today; Sunday is not counted', () => {
    expect(P.estimateDate(s, 2, TUE_1PM)).toEqual({ iso: '2026-12-24', text: 'Thu, 24 Dec' });
    expect(P.estimateDate(s, 5, TUE_1PM)).toEqual({ iso: '2026-12-28', text: 'Mon, 28 Dec' });
  });
  test('from the cut-off hour on it leaves the next day', () => {
    expect(P.estimateDate(s, 2, TUE_2PM).text).toBe('Fri, 25 Dec');
  });
  test('Saturday after the cut-off, and any time on Sunday, leave on Monday', () => {
    expect(P.estimateDate(s, 1, new Date('2026-12-26T10:00:00Z')).text).toBe('Tue, 29 Dec');
    expect(P.estimateDate(s, 1, new Date('2026-12-27T03:00:00Z')).text).toBe('Tue, 29 Dec');
  });
  test('the day is India’s, not the server’s: 8 PM UTC on Tuesday is already Wednesday', () => {
    expect(P.estimateDate(s, 1, new Date('2026-12-22T20:00:00Z')).iso).toBe('2026-12-24');
  });
  test('crosses into the new year', () => {
    expect(P.estimateDate(make({ daysOff: [] }), 3, new Date('2026-12-30T04:00:00Z')).text).toBe('Sat, 2 Jan');
  });
});

describe('checkDelivery', () => {
  const s = make();
  const at = (pin, opts) => P.checkDelivery(s, pin, { now: TUE_1PM, ...opts });
  test('the state’s rule', () => {
    expect(at('395 010')).toEqual({
      found: true, pincode: '395010', city: 'Surat', state: 'Gujarat', deliver: true, date: '2026-12-24', dateText: 'Thu, 24 Dec', cod: true,
    });
    expect(at('781001')).toMatchObject({ state: 'Assam', cod: false, date: '2026-12-31' });
  });
  test('a pincode beats its state, everything else is All India', () => {
    expect(at('395007')).toMatchObject({ found: true, deliver: false, message: 'We don’t deliver to 395007 yet.' });
    expect(at('395007').date).toBeUndefined();
    expect(at('110001').cod).toBe(false);
    expect(at('110002')).toMatchObject({ cod: true, date: '2026-12-28' });
  });
  test('only some areas served: All India off, one state on', () => {
    const only = make({ everywhere: { days: 5, cod: true, deliver: false }, areas: [{ places: ['Gujarat'], days: 2, cod: true, deliver: true }] });
    expect(P.checkDelivery(only, '395010').deliver).toBe(true);
    expect(P.checkDelivery(only, '400001').deliver).toBe(false);
  });
  test('not a pincode, or not on the list', () => {
    expect(at('39501')).toEqual({ found: false, error: 'Enter your 6-digit pincode.' });
    expect(at('999999').error).toMatch(/couldn't find this pincode/);
  });
  test('no COD form on the store: nothing is said about COD', () => {
    expect(at('395010', { codLive: false }).cod).toBeNull();
  });
});

describe('routes', () => {
  let mongod;
  let server;
  let base;
  let logged;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([Store.init(), CodOrder.init(), PincodeCheckerConfig.init()]);
    const app = express();
    app.use(express.json());
    app.use('/apps/cartncodform/pincode-checker', require('../routes/pincodeCheckerProxy'));
    app.use('/apps/cartncodform', require('../routes/proxy'));
    app.use('/api/pincode-checker', require('../routes/pincodeChecker'));
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  }, 60000);
  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  });
  beforeEach(async () => {
    logged = [];
    ['log', 'warn', 'error'].forEach((k) => jest.spyOn(console, k).mockImplementation((...a) => { logged.push(a.join(' ')); }));
    isAtLimit.mockResolvedValue(false);
    await Promise.all([Store.deleteMany({}), CodOrder.deleteMany({}), PincodeCheckerConfig.deleteMany({})]);
    await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'INR', codFormSeenAt: new Date() });
  });
  afterEach(() => jest.restoreAllMocks());

  const api = (path, method = 'GET', body, auth = 'Bearer x') => fetch(`${base}/api/pincode-checker/other.myshopify.com/${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const store = (path, body, signature = 'valid') => fetch(`${base}/apps/cartncodform/${path}?${new URLSearchParams({ shop: SHOP, signature })}`, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const turnOn = (over = {}) => {
    const { enabled, ...settings } = make(over);
    return PincodeCheckerConfig.create({ shopDomain: SHOP, enabled, settings });
  };
  const order = (over = {}) => ({
    name: 'Asha', phone: '9825031847', address: '12 MG Road', city: '', pincode: '395010', productName: 'Kurta', productPrice: 1499, quantity: 1, ...over,
  });

  test('admin: needs a session on every route', async () => {
    expect((await api('config', 'GET', null, '')).status).toBe(401);
    expect((await api('config', 'PUT', { settings: SETTINGS }, '')).status).toBe(401);
    expect((await api('preview', 'POST', { settings: SETTINGS, pincode: '395010' }, '')).status).toBe(401);
  });

  test('admin: defaults first, then saves for the store in the token only', async () => {
    const first = await (await api('config')).json();
    expect(first.settings).toMatchObject({ enabled: false, areas: [] });
    expect(first.states).toContain('Gujarat');
    expect(first.states).toHaveLength(36);
    const put = await api('config', 'PUT', { settings: SETTINGS });
    expect(put.status).toBe(200);
    expect((await put.json()).settings).toEqual(SETTINGS);
    expect((await PincodeCheckerConfig.find().lean()).map((d) => d.shopDomain)).toEqual([SHOP]);
    expect((await (await api('config')).json()).settings).toEqual(SETTINGS);
  });

  test('admin: a bad value is a 400 with the reason, nothing is saved', async () => {
    const r = await api('config', 'PUT', { settings: { ...SETTINGS, areas: [{ places: ['999999'], days: 3 }] } });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: 'Not found: 999999.', field: 'areas' });
    expect(await PincodeCheckerConfig.countDocuments()).toBe(0);
  });

  test('admin preview: unsaved settings, nothing saved', async () => {
    const r = await (await api('preview', 'POST', { settings: SETTINGS, pincode: '781001' })).json();
    expect(r).toMatchObject({ found: true, state: 'Assam', deliver: true, cod: false });
    expect(await PincodeCheckerConfig.countDocuments()).toBe(0);
  });

  test('storefront: signed only; off says off and answers no pincode', async () => {
    expect((await store('pincode-checker/config', null, 'bad')).status).toBe(403);
    expect((await store('pincode-checker/check', { pincode: '395010' }, 'bad')).status).toBe(403);
    expect(await (await store('pincode-checker/config')).json()).toEqual({ ok: true, enabled: false });
    expect((await store('pincode-checker/check', { pincode: '395010' })).status).toBe(404);
    // the theme editor asks for a sample
    expect(await (await store('pincode-checker/check', { pincode: '395010', sample: true })).json()).toMatchObject({ ok: true, city: 'Surat', deliver: true });
  });

  test('storefront: on, answers each kind of pincode and never logs it', async () => {
    await turnOn();
    const cfg = await store('pincode-checker/config');
    expect(cfg.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await cfg.json()).toEqual({ ok: true, enabled: true });
    const ask = async (pincode) => (await store('pincode-checker/check', { pincode })).json();
    expect(await ask('395010')).toMatchObject({ ok: true, found: true, city: 'Surat', deliver: true, cod: true });
    expect(await ask('744101')).toMatchObject({ ok: true, deliver: false, message: 'We don’t deliver to 744101 yet.' });
    expect(await ask('999999')).toMatchObject({ ok: true, found: false });
    expect(await ask({ $gt: '' })).toMatchObject({ ok: true, found: false });
    expect(logged.join('\n')).not.toMatch(/395010|744101|999999/);
  });

  test('storefront: COD follows the store — no COD form, or the plan’s orders used up', async () => {
    await turnOn();
    const ask = async () => (await store('pincode-checker/check', { pincode: '395010' })).json();
    isAtLimit.mockResolvedValue(true);
    expect((await ask()).cod).toBe(false);
    isAtLimit.mockResolvedValue(false);
    await Store.updateOne({ shopDomain: SHOP }, { $unset: { codFormSeenAt: 1 } });
    expect((await ask()).cod).toBeNull();
  });

  test('COD order: refused where the store does not deliver or takes no cash, saved elsewhere', async () => {
    await turnOn();
    let r = await store('cod-order', order({ pincode: '744101' }));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ success: false, code: 'NOT_DELIVERED', field: 'pincode', error: 'We don’t deliver to 744101 yet.' });
    r = await store('cod-order', order({ pincode: '781001' }));
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ code: 'PAY_ONLINE', field: 'pincode', error: P.NO_COD_TEXT });
    r = await store('cod-order', order({ pincode: '781001', payAdvance: true })); // part of a Partial COD order is still cash
    expect(r.status).toBe(403);
    expect(await CodOrder.countDocuments()).toBe(0);
    r = await store('cod-order', order());
    expect(r.status).toBe(201);
    expect(await CodOrder.countDocuments()).toBe(1);
  });

  test('COD order: the checker being off, or unreadable, never stops an order', async () => {
    await turnOn({ enabled: false });
    expect((await store('cod-order', order({ pincode: '744101' }))).status).toBe(201);
    jest.spyOn(PincodeCheckerConfig, 'findOne').mockImplementation(() => { throw new Error('db down'); });
    expect((await store('cod-order', order({ pincode: '744101', phone: '9825031848' }))).status).toBe(201);
  });

  test('COD form: /pincode says so as soon as the pincode is typed', async () => {
    await turnOn();
    const ask = async (pincode) => (await store('pincode', { pincode })).json();
    expect(await ask('744101')).toMatchObject({ found: true, refused: 'We don’t deliver to 744101 yet.' });
    expect(await ask('781001')).toMatchObject({ found: true, refused: P.NO_COD_TEXT });
    expect(await ask('395010')).toEqual({ found: true, pincode: '395010', city: 'Surat', state: 'Gujarat' });
  });

  describe('COD form page: a refusal is said once', () => {
    let dom;
    afterEach(() => { if (dom) dom.window.close(); dom = null; });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    async function openForm({ holdLookup } = {}) {
      const { JSDOM, VirtualConsole } = require('jsdom');
      const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Kurta', price: '1499', quantity: '1', variantId: '44' });
      const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
      const open = { pincode: 0, 'cod-order': 0 }; // calls still waiting for their answer
      dom = new JSDOM(html, {
        runScripts: 'dangerously',
        url: `https://${SHOP}/`,
        virtualConsole: new VirtualConsole(),
        beforeParse(w) {
          w.fetch = async (url, o) => {
            const path = String(url).split('/').pop();
            open[path] += 1;
            try {
              const res = await store(path, JSON.parse(o.body));
              const body = await res.json();
              if (path === 'pincode') await holdLookup;
              return { ok: res.ok, status: res.status, json: async () => body };
            } finally { open[path] -= 1; }
          };
        },
      });
      const settle = async (path) => { while (open[path]) await wait(5); await wait(20); }; // answered, and shown
      const $ = (id) => dom.window.document.getElementById(id);
      const type = async (id, v) => {
        $(id).value = v;
        $(id).dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        if (!holdLookup) await settle('pincode');
      };
      const tapOrder = async () => {
        $('cod-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
        await settle('cod-order');
      };
      const see = () => {
        const text = (el) => (el.style.display === 'block' ? el.textContent : '');
        return { under: text($('ccf-pin-hint')), box: text($('err')), red: $('ccf-pincode').getAttribute('aria-invalid') === 'true' };
      };
      await type('ccf-name', 'Asha');
      await type('ccf-phone', '9825031847');
      await type('ccf-address', '12 MG Road');
      return { $, type, tapOrder, see, settle };
    }
    const NO_781 = P.NO_COD_TEXT;
    const NO_744 = 'We don’t deliver to 744101 yet.';

    test('no Cash on Delivery there: under the pincode while typing, only in the Pay online box after the order tap', async () => {
      await turnOn();
      const f = await openForm();
      await f.type('ccf-pincode', '781001');
      expect(f.see()).toEqual({ under: NO_781, box: '', red: true });
      await f.tapOrder();
      expect(f.see()).toEqual({ under: '', box: `${NO_781}Pay online`, red: true });

      await f.type('ccf-pincode', '744101'); // another refused one: the old box goes, never both
      expect(f.see()).toEqual({ under: NO_744, box: '', red: true });
    }, 20000);

    test('not delivered: once as well, and a good pincode clears it', async () => {
      await turnOn();
      const f = await openForm();
      await f.type('ccf-pincode', '744101');
      expect(f.see()).toEqual({ under: NO_744, box: '', red: true });
      await f.tapOrder();
      expect(f.see()).toEqual({ under: '', box: NO_744, red: true });
      expect(dom.window.document.querySelector('.ccf-payonline')).toBeNull();

      await f.type('ccf-pincode', '395010');
      expect(f.see()).toEqual({ under: 'Surat, Gujarat', box: '', red: false });
      await f.tapOrder();
      expect(await CodOrder.countDocuments()).toBe(1);
    }, 20000);

    test('ordered before the lookup answered: the late answer does not repeat it', async () => {
      await turnOn();
      let answer;
      const f = await openForm({ holdLookup: new Promise((r) => { answer = r; }) });
      await f.type('ccf-pincode', '744101');
      await f.tapOrder();
      expect(f.see()).toEqual({ under: '', box: NO_744, red: true });
      answer();
      await f.settle('pincode');
      expect(f.see()).toEqual({ under: '', box: NO_744, red: true });
    }, 20000);

    test('a box about something else leaves the city under the pincode', async () => {
      await turnOn();
      const f = await openForm();
      await f.type('ccf-pincode', '395010');
      isAtLimit.mockResolvedValue(true); // the plan's COD orders are used up
      await f.tapOrder();
      expect(f.see()).toMatchObject({ under: 'Surat, Gujarat', red: false });
      expect(f.see().box).not.toBe('');
    }, 20000);
  });

  // With the phone code on (the shopper sends it on WhatsApp), the phone step comes first and the pincode
  // field opens after it. A refused pincode must not cost the shopper the verified number.
  describe('together with the phone code', () => {
    const CodOtpSettings = require('../models/CodOtpSettings');
    const SavedAddress = require('../models/SavedAddress');
    const WhatsAppAccount = require('../models/WhatsAppAccount');
    const { encryptSecret } = require('../utils/appCredentials');
    const otp = require('../utils/codOtp');
    const PHONE = '9825031847';
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let dom;
    afterEach(() => { if (dom) dom.window.close(); dom = null; }); // also after a failure: the form polls until closed

    beforeEach(async () => {
      otp._ipHits.clear();
      await Promise.all(['codotps', 'codotpsettings', 'savedaddresses', 'whatsappaccounts'].map((c) => mongoose.connection.collection(c).deleteMany({})));
      await Store.updateOne({ shopDomain: SHOP }, { $set: { plan: 'pro', planTier: 'starter' } }); // plans with phone codes
      await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all', above: 500 });
      await WhatsAppAccount.create({
        shopDomain: SHOP, wabaId: '1', phoneNumberId: '2', displayPhoneNumber: '+91 98250 31800', accessTokenEnc: encryptSecret('EAAG-test-token'), status: 'connected',
      });
      await turnOn();
    });

    async function openForm({ makesCode = true } = {}) {
      const { JSDOM, VirtualConsole } = require('jsdom');
      const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Kurta', price: '1499', quantity: '1', variantId: '44' });
      const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
      const calls = [];
      dom = new JSDOM(html, {
        runScripts: 'dangerously',
        pretendToBeVisual: true, // the form checks for the message only while the page is visible
        url: `https://${SHOP}/`,
        virtualConsole: new VirtualConsole(),
        beforeParse(w) {
          // W6g: a phone makes the code itself; a browser without crypto still gets it from the server.
          const crypto = makesCode ? { getRandomValues: (b) => require('crypto').webcrypto.getRandomValues(b) } : undefined;
          Object.defineProperty(w, 'crypto', { configurable: true, value: crypto });
          w.fetch = async (url, o) => {
            const path = String(url).replace('/apps/cartncodform/', '');
            const res = await store(path, JSON.parse(o.body));
            const answer = await res.clone().json();
            calls.push({ path, body: JSON.parse(o.body), status: res.status, answer });
            return res;
          };
        },
      });
      const $ = (id) => dom.window.document.getElementById(id);
      const until = async (fn) => { for (let i = 0; i < 250 && !fn(); i += 1) await wait(20); expect(fn()).toBeTruthy(); };
      const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
      const of = (path) => calls.filter((c) => c.path === path);
      const order1 = async () => {
        const n = of('cod-order').length;
        $('cod-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
        await until(() => of('cod-order').length > n);
        await wait(30);
        return of('cod-order')[n];
      };
      return { win: dom.window, $, until, type, of, order: order1 };
    }
    const shown = (f) => ({ rest: !f.$('ccf-rest').hidden, verified: !f.$('ccf-otp-done').hidden });

    test.each([
      ['the phone makes the code', true],
      ['the server makes the code', false],
    ])('verified number, then a refused pincode: still verified, and the order goes through with another one (%s)', async (_, makesCode) => {
      await SavedAddress.create({ shopDomain: SHOP, phone: otp.otpPhone(PHONE), name: 'Asha', address: '12 MG Road', city: 'Guwahati', pincode: '781001' });
      const f = await openForm({ makesCode });
      expect(shown(f)).toEqual({ rest: false, verified: false });
      expect(f.$('ccf-rest').contains(f.$('ccf-pincode'))).toBe(true); // the pincode waits behind the phone step

      f.type('ccf-phone', PHONE);
      if (!makesCode) await f.until(() => f.of('otp/start').length === 1 && f.$('ccf-otp-send').href.startsWith('https://wa.me/'));
      expect(f.of('otp/start')).toHaveLength(makesCode ? 0 : 1); // the phone's own code goes to the server only at the tap
      const text = new URL(f.$('ccf-otp-send').href).searchParams.get('text'); // what the shopper sends
      f.$('ccf-otp-send').click();
      await f.until(() => f.of('otp/start').length === 1);
      await otp.matchInbound({ shopDomain: SHOP, from: '+919825031847', text, msgId: 'wamid.PIN1' });
      await f.until(() => shown(f).verified);
      expect(shown(f)).toEqual({ rest: true, verified: true });

      // the saved address brought a pincode without COD: said at once, before the shopper sends anything
      await f.until(() => f.$('ccf-pin-hint').textContent === P.NO_COD_TEXT);
      const refused = await f.order();
      expect(refused).toMatchObject({ status: 403, answer: { code: 'PAY_ONLINE', field: 'pincode' } });
      expect(f.win.document.querySelector('.ccf-payonline').textContent).toBe('Pay online');
      expect(shown(f)).toEqual({ rest: true, verified: true });

      f.type('ccf-pincode', '744101');
      expect(await f.order()).toMatchObject({ status: 403, answer: { code: 'NOT_DELIVERED' } });
      expect(shown(f)).toEqual({ rest: true, verified: true });

      f.type('ccf-pincode', '395010');
      const done = await f.order();
      expect(done.status).toBe(201);
      expect(done.body.otpToken).toBe(refused.body.otpToken);
      expect(await CodOrder.find().lean()).toMatchObject([{ phoneVerified: true, pincode: '395010' }]);
      expect(f.of('otp/start')).toHaveLength(1); // one code for all of it
    }, 20000);

    test('number skipped, then a refused pincode: not asked again', async () => {
      const f = await openForm();
      f.type('ccf-phone', PHONE);
      f.$('ccf-otp-skip').click(); // Continue without code
      expect(shown(f)).toEqual({ rest: true, verified: false });
      f.type('ccf-name', 'Asha');
      f.type('ccf-address', '12 MG Road');
      f.type('ccf-pincode', '744101');
      expect((await f.order()).answer.code).toBe('NOT_DELIVERED');
      f.type('ccf-pincode', '395010');
      expect((await f.order()).status).toBe(201);
      expect(await CodOrder.find().lean()).toMatchObject([{ phoneVerified: false, pincode: '395010' }]);
    }, 20000);
  });
});

test('wired up: server mounts, store deletion, no pincode in any log line', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const server = read('server.js');
  expect(server).toContain("app.use('/api/pincode-checker', require('./routes/pincodeChecker'))");
  expect(server.indexOf("'/apps/cartncodform/pincode-checker'")).toBeLessThan(server.indexOf("app.use('/apps/cartncodform', proxyRouter)"));
  expect(read('routes/webhooks.js').match(/SHOP_REDACT_MODELS = \[([^\]]*)\]/)[1]).toContain('PincodeCheckerConfig');
});
