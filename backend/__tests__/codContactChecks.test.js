'use strict';

/**
 * COD form: real phone and pincode checks (utils/codChecks.js). The server refuses a number the seller
 * can't call and a missing or malformed pincode before anything is saved; the storefront form shows the
 * same message before sending and marks the field. Real in-memory MongoDB; Shopify, email, push replaced.
 */

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })), // no real Shopify call (phase AR9b)
}));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({
  ...jest.requireActual('../utils/email'),
  sendNewCodOrderEmail: jest.fn(),
}));
jest.mock('../utils/pushNotification', () => ({
  ...jest.requireActual('../utils/pushNotification'),
  sendPushToStore: jest.fn(async () => null),
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const {
  checkCodPhone, checkPincode, checkCodContact, PHONE_ERROR, PINCODE_ERROR, PINCODE_UNKNOWN_ERROR,
} = require('../utils/codChecks');

const SHOP = 'checks-shop.myshopify.com';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init()]);
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  app.use('/api/cod', require('../routes/cod'));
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
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await Promise.all([Store.deleteMany({}), CodOrder.deleteMany({})]);
  await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'INR' });
});
afterEach(() => jest.restoreAllMocks());

// [typed, accepted?]
const PHONES = [
  ['9825031847', true],
  ['98250 31847', true],
  ['+91 98250-31847', true],
  ['919825031847', true],
  ['09825031847', true],
  ['6000012345', true],
  ['+44 7911 123456', true], // other countries: valid numbers pass
  ['9999999999', false],
  ['+919999999999', false],
  ['9876543210', false],
  ['1234567890', false],
  ['2226543210', false], // Indian landline: the courier calls a mobile
  ['98250318', false],
  ['abc', false],
  ['', false],
];
const PINCODES = [
  ['380015', true],
  ['380 015', true],
  [' 110001 ', true],
  ['080015', false],
  ['38001', false],
  ['3800155', false],
  ['abcdef', false],
  ['', false],
];

describe('codChecks', () => {
  it.each(PHONES)('phone %j -> %s', (typed, ok) => {
    expect(checkCodPhone(typed).ok).toBe(ok);
  });
  it('a good Indian mobile comes back in +91 form', () => {
    expect(checkCodPhone('098250 31847')).toEqual({ ok: true, phone: '+919825031847', national: '9825031847' });
  });
  it.each(PINCODES)('pincode %j -> %s', (typed, ok) => {
    expect(checkPincode(typed).ok).toBe(ok);
  });
  it('both together: the first problem names its field', () => {
    expect(checkCodContact({ phone: '9999999999', pincode: '' })).toEqual({ ok: false, field: 'phone', error: PHONE_ERROR });
    expect(checkCodContact({ phone: '9825031847', pincode: '12' })).toEqual({ ok: false, field: 'pincode', error: PINCODE_ERROR });
    expect(checkCodContact({ phone: '9825031847', pincode: '380 015' })).toEqual({
      ok: true, phone: '+919825031847', pincode: '380015', city: 'Ahmedabad', state: 'Gujarat',
    });
  });
});

const order = (over = {}) => ({
  shopDomain: SHOP, name: 'Asha', phone: '9825031847', pincode: '380015', address: 'Street 1',
  productName: 'Choli', productPrice: 1299, quantity: 1, ...over,
});
const postProxy = (body) => fetch(`${base}/apps/cartncodform/cod-order?${new URLSearchParams({ shop: SHOP, signature: 'valid' })}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const postApi = (body) => fetch(`${base}/api/cod/order`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

describe('POST /apps/cartncodform/cod-order (storefront popup)', () => {
  it('refuses a fake phone number and saves nothing', async () => {
    const r = await postProxy(order({ phone: '9999999999' }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ success: false, field: 'phone', error: PHONE_ERROR });
    expect(await CodOrder.countDocuments()).toBe(0);
  });
  it('refuses a missing pincode and saves nothing', async () => {
    const r = await postProxy(order({ pincode: '' }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ success: false, field: 'pincode', error: PINCODE_ERROR });
    expect(await CodOrder.countDocuments()).toBe(0);
  });
  it('takes a real order and stores the pincode without spaces', async () => {
    const r = await postProxy(order({ phone: '+91 98250 31847', pincode: '380 015' }));
    expect(r.status).toBe(201);
    expect((await r.json()).success).toBe(true);
    const saved = await CodOrder.findOne({ shopDomain: SHOP }).lean();
    expect(saved.pincode).toBe('380015');
    expect(saved.phone).toBe('+91 98250 31847'); // stored as typed, as before (profile matching unchanged)
  });
});

describe('Phase AR10 — the old open POST /api/cod/order is gone', () => {
  it('a valid-looking order saves nothing and tells the seller nothing', async () => {
    const { sendNewCodOrderEmail } = require('../utils/email');
    const { sendPushToStore } = require('../utils/pushNotification');
    sendNewCodOrderEmail.mockClear(); // earlier storefront orders in this file called them
    sendPushToStore.mockClear();
    await Store.updateOne({ shopDomain: SHOP }, { $set: { ownerEmail: 'owner@example.com' } }, { upsert: true });
    const r = await postApi(order());
    expect(r.status).toBe(404);
    expect(await CodOrder.countDocuments()).toBe(0);
    expect(sendNewCodOrderEmail).not.toHaveBeenCalled();
    expect(sendPushToStore).not.toHaveBeenCalled();
  });

  it('the route file has no POST handler; the seller\'s PATCH stays', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../routes/cod.js'), 'utf8');
    expect(src).not.toMatch(/router\.post\(/);
    expect(src).toMatch(/router\.patch\('\/order\/:id', requireAuth,/);
  });

  it('the hosted /cod-form/[shop] page is gone from the admin app', () => {
    const fs = require('fs');
    const path = require('path');
    expect(fs.existsSync(path.join(__dirname, '../../frontend/app/cod-form'))).toBe(false);
  });
});

describe('COD form shows the same checks before sending', () => {
  async function openForm() {
    const { JSDOM } = require('jsdom');
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1299', quantity: '1' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    const sent = [];
    const lookups = [];
    let reply = { success: false, error: 'Server said no.' };
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      url: 'https://store.example/apps/cartncodform/cod-form',
      beforeParse(w) {
        w.fetch = (url, opts) => {
          if (String(url).endsWith('/pincode')) { // answered like the real route
            const pin = JSON.parse(opts.body).pincode;
            lookups.push(pin);
            const r = checkPincode(pin);
            const body = r.ok ? { found: true, pincode: r.pincode, city: r.city, state: r.state } : { found: false, error: r.error };
            return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
          }
          sent.push(JSON.parse(opts.body));
          return Promise.resolve({ ok: !!reply.success, json: () => Promise.resolve(reply) });
        };
      },
    });
    const d = dom.window.document;
    const fill = (phone, pincode) => {
      d.getElementById('ccf-name').value = 'Asha';
      d.getElementById('ccf-address').value = 'Street 1';
      d.getElementById('ccf-phone').value = phone;
      d.getElementById('ccf-pincode').value = pincode;
    };
    const submit = async () => {
      d.getElementById('cod-form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    };
    const typePin = async (v) => {
      const el = d.getElementById('ccf-pincode');
      el.value = v;
      el.dispatchEvent(new dom.window.Event('input'));
      await new Promise((r) => setTimeout(r, 20));
    };
    return { dom, d, sent, lookups, fill, submit, typePin, setReply: (x) => { reply = x; } };
  }

  it('pincode is a required field now', async () => {
    const { d, dom } = await openForm();
    expect(d.querySelector('label[for="ccf-pincode"]').textContent).toMatch(/Pincode\s*\*/);
    expect(d.querySelector('label[for="ccf-pincode"]').textContent).not.toMatch(/optional/);
    dom.window.close();
  });

  it('a fake number or missing pincode is stopped in the form, with the server’s message and a red field', async () => {
    const { d, dom, sent, fill, submit } = await openForm();
    fill('9999999999', '380015');
    await submit();
    expect(sent).toHaveLength(0);
    expect(d.getElementById('err').textContent).toBe(PHONE_ERROR);
    expect(d.getElementById('ccf-phone').getAttribute('aria-invalid')).toBe('true');
    d.getElementById('ccf-phone').dispatchEvent(new dom.window.Event('input'));
    expect(d.getElementById('ccf-phone').hasAttribute('aria-invalid')).toBe(false);

    fill('9825031847', '');
    await submit();
    expect(sent).toHaveLength(0);
    expect(d.getElementById('err').textContent).toBe(PINCODE_ERROR);
    expect(d.getElementById('ccf-pincode').getAttribute('aria-invalid')).toBe('true');
    dom.window.close();
  });

  it('the form and the server agree on every sample', async () => {
    const { dom, sent, fill, submit } = await openForm();
    const cases = [
      ...PHONES.map(([p]) => [p, '380015']),
      ...PINCODES.map(([pin]) => ['9825031847', pin]),
    ];
    for (const [phone, pin] of cases) {
      const before = sent.length;
      fill(phone, pin);
      await submit();
      const formSent = sent.length > before;
      const serverOk = checkCodContact({ phone, pincode: pin }).ok;
      // The form may let a foreign number through for the server to judge; it never blocks a good one.
      if (serverOk) expect([phone, pin, formSent]).toEqual([phone, pin, true]);
      if (!serverOk && !phone.startsWith('+44')) expect([phone, pin, formSent]).toEqual([phone, pin, false]);
    }
    dom.window.close();
  });

  it('when the server names a field, the form marks it', async () => {
    const { d, dom, fill, submit, setReply } = await openForm();
    setReply({ success: false, field: 'pincode', error: PINCODE_ERROR });
    fill('9825031847', '380015');
    await submit();
    expect(d.getElementById('ccf-pincode').getAttribute('aria-invalid')).toBe('true');
    expect(d.getElementById('err').textContent).toBe(PINCODE_ERROR);
    dom.window.close();
  });
});

describe('pincode on India Post\u2019s list (utils/pincodes.js)', () => {
  it('a 6-digit pincode that does not exist is refused, a real one gives its city', () => {
    expect(checkPincode('999999')).toEqual({ ok: false, error: PINCODE_UNKNOWN_ERROR });
    expect(checkPincode('123456').ok).toBe(false);
    expect(checkPincode('560001')).toEqual({ ok: true, pincode: '560001', city: 'Bengaluru', state: 'Karnataka' });
    expect(checkCodContact({ phone: '9825031847', pincode: '999999' })).toEqual({ ok: false, field: 'pincode', error: PINCODE_UNKNOWN_ERROR });
  });

  it('storefront order: unknown pincode refused, blank city filled, typed city kept', async () => {
    let r = await postProxy(order({ pincode: '999999' }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ success: false, field: 'pincode', error: PINCODE_UNKNOWN_ERROR });
    expect(await CodOrder.countDocuments()).toBe(0);

    r = await postProxy(order({ pincode: '380015', city: '' }));
    expect(r.status).toBe(201);
    r = await postProxy(order({ pincode: '380015', city: 'Navrangpura' }));
    expect(r.status).toBe(201);
    const cities = (await CodOrder.find({ shopDomain: SHOP }).sort({ createdAt: 1 }).lean()).map((o) => o.city);
    expect(cities).toEqual(['Ahmedabad', 'Navrangpura']);
  });

  it('POST /pincode: signed only; found -> city and state; not found -> message', async () => {
    const ask = (pincode, signature = 'valid') => fetch(`${base}/apps/cartncodform/pincode?${new URLSearchParams({ shop: SHOP, signature })}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pincode }),
    });
    expect((await ask('380015', 'bad')).status).toBe(403);
    expect(await (await ask('380 015')).json()).toEqual({ found: true, pincode: '380015', city: 'Ahmedabad', state: 'Gujarat' });
    expect(await (await ask('999999')).json()).toEqual({ found: false, error: PINCODE_UNKNOWN_ERROR });
    expect(await (await ask('38001')).json()).toEqual({ found: false, error: PINCODE_ERROR });
  });
});

describe('COD form fills City from the pincode', () => {
  async function openForm({ refuse = false } = {}) {
    const { JSDOM } = require('jsdom');
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1299', quantity: '1' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    const lookups = [];
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      url: 'https://store.example/apps/cartncodform/cod-form',
      beforeParse(w) {
        w.fetch = (url, opts) => {
          const pin = JSON.parse(opts.body).pincode;
          lookups.push([url, pin]);
          if (refuse) return Promise.resolve({ ok: false, json: () => Promise.resolve({ found: false, error: 'Invalid signature' }) });
          const r = checkPincode(pin);
          const body = r.ok ? { found: true, pincode: r.pincode, city: r.city, state: r.state } : { found: false, error: r.error };
          return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
        };
      },
    });
    const d = dom.window.document;
    const typePin = async (v) => {
      const el = d.getElementById('ccf-pincode');
      el.value = v;
      el.dispatchEvent(new dom.window.Event('input'));
      await new Promise((r) => setTimeout(r, 20));
    };
    const hint = () => d.getElementById('ccf-pin-hint');
    return { dom, d, lookups, typePin, hint };
  }

  it('asks once 6 digits are typed, fills an empty City and shows city, state', async () => {
    const { dom, d, lookups, typePin, hint } = await openForm();
    await typePin('3800');
    expect(lookups).toHaveLength(0);
    await typePin('380015');
    expect(lookups).toEqual([['/apps/cartncodform/pincode', '380015']]);
    expect(d.getElementById('ccf-city').value).toBe('Ahmedabad');
    expect(hint().textContent).toBe('Ahmedabad, Gujarat');
    expect(hint().style.display).toBe('block');
    await typePin('560001'); // City was ours, so it follows the new pincode
    expect(d.getElementById('ccf-city').value).toBe('Bengaluru');
    await typePin('999999'); // and goes away when the pincode stops being real
    expect(d.getElementById('ccf-city').value).toBe('');
    await typePin('380015');
    await typePin('38001');
    expect(d.getElementById('ccf-city').value).toBe('');
    dom.window.close();
  });

  it('never overwrites a city the shopper typed', async () => {
    const { dom, d, typePin, hint } = await openForm();
    d.getElementById('ccf-city').value = 'Navrangpura';
    await typePin('380015');
    expect(d.getElementById('ccf-city').value).toBe('Navrangpura');
    expect(hint().textContent).toBe('Ahmedabad, Gujarat');
    await typePin('999999');
    expect(d.getElementById('ccf-city').value).toBe('Navrangpura');
    dom.window.close();
  });

  it('if the lookup is refused, the shopper sees nothing from it', async () => {
    const { dom, d, lookups, typePin, hint } = await openForm({ refuse: true });
    await typePin('380015');
    expect(lookups).toHaveLength(1);
    expect(hint().textContent).toBe('');
    expect(d.getElementById('ccf-pincode').hasAttribute('aria-invalid')).toBe(false);
    dom.window.close();
  });

  it('a pincode India Post does not have: message under the row and a red field', async () => {
    const { dom, d, typePin, hint } = await openForm();
    await typePin('999999');
    expect(hint().textContent).toBe(PINCODE_UNKNOWN_ERROR);
    expect(hint().className).toContain('bad');
    expect(d.getElementById('ccf-pincode').getAttribute('aria-invalid')).toBe('true');
    expect(d.getElementById('ccf-city').value).toBe('');
    await typePin('99999'); // back under 6 digits: the note goes away
    expect(hint().style.display).toBe('none');
    dom.window.close();
  });
});
