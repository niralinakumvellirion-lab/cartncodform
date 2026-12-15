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
const { checkCodPhone, checkPincode, checkCodContact, PHONE_ERROR, PINCODE_ERROR } = require('../utils/codChecks');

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
    expect(checkCodContact({ phone: '9825031847', pincode: '380 015' })).toEqual({ ok: true, phone: '+919825031847', pincode: '380015' });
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

describe('POST /api/cod/order (standalone page)', () => {
  it('refuses a landline and a bad pincode, takes a real order', async () => {
    let r = await postApi(order({ phone: '2226543210' }));
    expect(r.status).toBe(400);
    expect((await r.json()).field).toBe('phone');
    r = await postApi(order({ pincode: '080015' }));
    expect(r.status).toBe(400);
    expect((await r.json()).field).toBe('pincode');
    expect(await CodOrder.countDocuments()).toBe(0);
    r = await postApi(order());
    expect(r.status).toBe(201);
    expect(await CodOrder.countDocuments()).toBe(1);
  });
});

describe('COD form shows the same checks before sending', () => {
  async function openForm() {
    const { JSDOM } = require('jsdom');
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1299', quantity: '1' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    const sent = [];
    let reply = { success: false, error: 'Server said no.' };
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      url: 'https://store.example/apps/cartncodform/cod-form',
      beforeParse(w) {
        w.fetch = (url, opts) => {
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
    return { dom, d, sent, fill, submit, setReply: (x) => { reply = x; } };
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
