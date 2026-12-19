'use strict';

/**
 * Phase W3c — the COD form asks "Message me on WhatsApp about offers and order updates" (unticked), only when the
 * store has WhatsApp connected. A ticked box records consent for the +91 number, which is exactly the number the
 * order confirmation looks up (services/whatsappAutomation.js). Real in-memory MongoDB and profile service;
 * Shopify, email and push replaced.
 */

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({
  ...jest.requireActual('../utils/pushNotification'),
  sendPushToStore: jest.fn(async () => null),
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const Profile = require('../models/Profile');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const { upsertProfile } = require('../services/profileService');
const { _internals: { consentedPhone } } = require('../services/whatsappAutomation');

const SHOP = 'wa-consent-shop.myshopify.com';
const SIGNED = new URLSearchParams({ shop: SHOP, signature: 'valid' });
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init(), Profile.init(), WhatsAppAccount.init()]);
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
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await Promise.all([Store.deleteMany({}), CodOrder.deleteMany({}), Profile.deleteMany({}), WhatsAppAccount.deleteMany({})]);
  await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'INR' });
});
afterEach(() => jest.restoreAllMocks());

const connect = (status = 'connected') => WhatsAppAccount.create({ shopDomain: SHOP, status });
const order = (over = {}) => fetch(`${base}/apps/cartncodform/cod-order?${SIGNED}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    shopDomain: SHOP, name: 'Asha', phone: '98250 31847', pincode: '380015', address: 'Street 1',
    productName: 'Choli', productPrice: 1299, quantity: 1, ...over,
  }),
});
const consented = () => consentedPhone(SHOP, ['9825031847'], 'IN');

async function openForm() {
  const { JSDOM } = require('jsdom');
  const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1299', quantity: '1' });
  const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
  const sent = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'https://store.example/apps/cartncodform/cod-form',
    beforeParse(w) {
      w.fetch = (url, opts) => {
        if (String(url).endsWith('/pincode')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ found: true, pincode: '380015', city: 'Ahmedabad', state: 'Gujarat' }) });
        }
        sent.push(JSON.parse(opts.body));
        return Promise.resolve({ ok: false, json: () => Promise.resolve({ success: false, error: 'stop here' }) });
      };
    },
  });
  const d = dom.window.document;
  const submit = async () => {
    d.getElementById('ccf-name').value = 'Asha';
    d.getElementById('ccf-address').value = 'Street 1';
    d.getElementById('ccf-phone').value = '9825031847';
    d.getElementById('ccf-pincode').value = '380015';
    d.getElementById('cod-form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
    await new Promise((r) => setTimeout(r, 20));
  };
  return { dom, d, sent, submit };
}

describe('the COD form', () => {
  it('no WhatsApp connected: no tick, and nothing about WhatsApp is sent', async () => {
    const { dom, d, sent, submit } = await openForm();
    expect(d.getElementById('ccf-wa').hidden).toBe(true);
    await submit();
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty('whatsappConsent');
    dom.window.close();
  });

  it('WhatsApp connected: the tick shows unticked, with the popup’s wording; only a ticked box is sent', async () => {
    await connect();
    const { dom, d, sent, submit } = await openForm();
    const tick = d.getElementById('ccf-wa');
    expect(tick.hidden).toBe(false);
    expect(d.getElementById('ccf-wa-ok').checked).toBe(false);
    expect(tick.textContent).toBe('Message me on WhatsApp about offers and order updates. Reply STOP anytime.');
    await submit();
    expect(sent[0]).not.toHaveProperty('whatsappConsent');
    d.getElementById('ccf-wa-ok').checked = true;
    await submit();
    expect(sent[1].whatsappConsent).toBe(true);
    dom.window.close();
  });

  it('a disconnected account shows no tick', async () => {
    await connect('disconnected');
    const { dom, d } = await openForm();
    expect(d.getElementById('ccf-wa').hidden).toBe(true);
    dom.window.close();
  });
});

describe('placing the order', () => {
  it('ticked: consent is saved for the +91 number the order confirmation looks up', async () => {
    await connect();
    const r = await order({ whatsappConsent: true });
    expect(r.status).toBe(201);
    const p = await Profile.findOne({ shopDomain: SHOP, 'channels.whatsapp.phone': '+919825031847' }).lean();
    expect(p.channels.whatsapp.source).toBe('cod');
    expect(p.channels.whatsapp.consentedAt).toBeInstanceOf(Date);
    expect(await consented()).toBe('+919825031847');
  });

  it('not ticked: no consent', async () => {
    await connect();
    expect((await order()).status).toBe(201);
    expect(await consented()).toBeNull();
  });

  it('only true counts, and a store without WhatsApp records none even if the request says so', async () => {
    await connect();
    expect((await order({ whatsappConsent: 'yes' })).status).toBe(201);
    expect(await consented()).toBeNull();
    await WhatsAppAccount.deleteMany({});
    expect((await order({ whatsappConsent: true })).status).toBe(201);
    expect(await consented()).toBeNull();
  });

  it('a refused order saves no consent', async () => {
    await connect();
    expect((await order({ whatsappConsent: true, phone: '9999999999' })).status).toBe(400);
    expect(await Profile.countDocuments({ 'channels.whatsapp.consentedAt': { $ne: null } })).toBe(0);
  });

  it('a number that replied STOP stays stopped', async () => {
    await connect();
    const stoppedAt = new Date('2026-12-01T00:00:00Z');
    await upsertProfile(SHOP, { phone: '9825031847' }, {
      'channels.whatsapp.phone': '+919825031847',
      'channels.whatsapp.consentedAt': stoppedAt,
      'channels.whatsapp.optedOutAt': stoppedAt,
    });
    expect((await order({ whatsappConsent: true })).status).toBe(201);
    expect(await consented()).toBeNull();
    const p = await Profile.findOne({ shopDomain: SHOP, 'channels.whatsapp.phone': '+919825031847' }).lean();
    expect(p.channels.whatsapp.optedOutAt).toEqual(stoppedAt);
  });
});
