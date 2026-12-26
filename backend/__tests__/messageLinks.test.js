'use strict';

/**
 * Phase 182 — the buttons under the WhatsApp order message: the signed code (utils/orderLink), where it leads
 * (routes/messageLinks) and the tracking page it opens. Real proxy signatures and MongoDB; Shopify is a stand-in.
 */
process.env.APP_CREDENTIALS_KEY = 'e'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'link-secret';

jest.mock('axios');
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  refreshAccessTokenIfNeeded: jest.fn(async (store) => `tok-${store.shopDomain}`),
}));

const crypto = require('crypto');
const axios = require('axios');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const OrderTrackingConfig = require('../models/OrderTrackingConfig');
const OrderTrackingLimit = require('../models/OrderTrackingLimit');
const orderLink = require('../utils/orderLink');
const visitLink = require('../utils/visitLink');
const { order, fakeShopify, PRIVATE } = require('./helpers/trackingOrders');

const SHOP = 'track-shop.myshopify.com';
const OTHER = 'other-shop.myshopify.com';

describe('the code', () => {
  test('carries store, order and product, and nothing else gets in', () => {
    const code = orderLink.sign({ shop: SHOP, orderId: 5550001, productId: '632910392' });
    expect(code).toMatch(/^[\w-]+\.[\w-]{22}$/);
    expect(orderLink.verify(code)).toEqual({ shop: SHOP, orderId: '5550001', productId: '632910392' });
    expect(orderLink.verify(orderLink.sign({ shop: SHOP }))).toEqual({ shop: SHOP, orderId: null, productId: null });
    expect(orderLink.verify(orderLink.sign({ shop: SHOP, orderId: '1|2', productId: 'x' }))).toEqual({ shop: SHOP, orderId: null, productId: null });
    expect(orderLink.sign({ shop: 'evil.com/a', orderId: 1 })).toBeNull();
    expect(orderLink.sign({})).toBeNull();
  });
  test('a changed, made-up or odd code is refused, also one signed with another secret', () => {
    const code = orderLink.sign({ shop: SHOP, orderId: 1, productId: 2 });
    const [, sig] = code.split('.');
    const other = `${Buffer.from('track-shop|2|2').toString('base64url')}.${sig}`;
    [other, code.slice(0, -1), `${code}x`, code.replace('.', ''), 'example', '', null, undefined, [code], {}].forEach((c) => expect(orderLink.verify(c)).toBeNull());
    process.env.SHOPIFY_API_SECRET = 'another';
    expect(orderLink.verify(code)).toBeNull();
    delete process.env.SHOPIFY_API_SECRET;
    expect(orderLink.verify(code)).toBeNull();
    expect(orderLink.sign({ shop: SHOP, orderId: 1 })).toBeNull();
    process.env.SHOPIFY_API_SECRET = 'link-secret';
  });
});

describe('the buttons', () => {
  let mongod;
  let server;
  let base;
  let shopify;
  let product;
  let logs;
  const signed = (extra = {}) => {
    const q = { shop: SHOP, path_prefix: '/apps/cartncodform', timestamp: String(Math.floor(Date.now() / 1000)), logged_in_customer_id: '', ...extra };
    const text = Object.keys(q).map((k) => `${k}=${q[k]}`).sort().join('');
    return { ...q, signature: crypto.createHmac('sha256', process.env.SHOPIFY_API_SECRET).update(text).digest('hex') };
  };
  const go = async (path) => {
    const res = await fetch(`${base}/go/${path}`, { redirect: 'manual' });
    return { status: res.status, to: res.headers.get('location'), text: await res.text(), headers: res.headers };
  };
  const page = async (k, shop = SHOP) => {
    const res = await fetch(`${base}/apps/cartncodform/track?${new URLSearchParams(signed({ shop, k }))}`);
    return { status: res.status, text: await res.text() };
  };
  const open = async (key, shop = SHOP) => {
    const res = await fetch(`${base}/apps/cartncodform/track/lookup?${new URLSearchParams(signed({ shop }))}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }),
    });
    return { status: res.status, body: await res.json() };
  };
  const o = order(1042, { owed: 1499, tags: ['COD'] });
  // Phase 195: every order's link also says whose message it was. The address without that mark:
  const unmarked = (to, orderId) => {
    const [, page, mark] = /^(.*)[?&]ccf_me=([\w.-]+)$/.exec(to);
    expect(visitLink.verify(mark)).toEqual({ shop: SHOP, orderId: String(orderId).split('/').pop() });
    return page;
  };
  const codeFor = (id, extra = {}) => orderLink.sign({ shop: SHOP, orderId: String(id).split('/').pop(), productId: 632910392, ...extra });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([Store.init(), OrderTrackingConfig.init(), OrderTrackingLimit.init()]);
    const app = express();
    app.use(express.json());
    app.use('/go', require('../routes/messageLinks'));
    app.use('/apps/cartncodform/track', require('../routes/orderTrackingProxy'));
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(async () => {
    server.close();
    await mongoose.disconnect();
    await mongod.stop();
  });
  beforeEach(async () => {
    await Promise.all([Store, CodOrder, OrderTrackingConfig, OrderTrackingLimit].map((M) => M.deleteMany({})));
    await Store.collection.insertMany([SHOP, OTHER].map((shopDomain) => ({ shopDomain, timezone: 'Asia/Kolkata', accessToken: 'x' })));
    logs = [];
    ['log', 'warn', 'error'].forEach((k) => jest.spyOn(console, k).mockImplementation((...a) => { logs.push(a.join(' ')); }));
    product = { handle: 'blue-kurta', status: 'ACTIVE' };
    shopify = fakeShopify({ orders: [o] });
    axios.post.mockReset().mockImplementation((url, body, config) => (
      /CcfProductHandle/.test(body.query) ? Promise.resolve({ data: { data: { product } } }) : shopify.post(url, body, config)));
  });
  afterEach(() => { jest.restoreAllMocks(); });

  test('Track order goes to that store\'s tracking page with the code; a test message to the page itself', async () => {
    const code = codeFor(o.id);
    const r = await go(`track/${code}`);
    expect(r.status).toBe(302);
    expect(unmarked(r.to, o.id)).toBe(`https://${SHOP}/apps/cartncodform/track?k=${code}`);
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect((await go(`track/${orderLink.sign({ shop: SHOP })}`)).to).toBe(`https://${SHOP}/apps/cartncodform/track`);
  });

  test('View product goes to the product, or to the store when it is hidden, gone or unknown', async () => {
    const item = await go(`item/${codeFor(1)}`);
    expect(item.status).toBe(302);
    expect(unmarked(item.to, 1)).toBe(`https://${SHOP}/products/blue-kurta`);
    expect(item.to).not.toContain(codeFor(1)); // the code that opens the order never shows on a product page
    await go(`item/${codeFor(2)}`);
    expect(axios.post).toHaveBeenCalledTimes(1); // asked once, then remembered
    product = { handle: 'draft', status: 'DRAFT' };
    expect(unmarked((await go(`item/${codeFor(1, { productId: 7 })}`)).to, 1)).toBe(`https://${SHOP}/`);
    product = null;
    expect(unmarked((await go(`item/${codeFor(1, { productId: 8 })}`)).to, 1)).toBe(`https://${SHOP}/`);
    axios.post.mockRejectedValue(new Error('down'));
    expect(unmarked((await go(`item/${codeFor(1, { productId: 9 })}`)).to, 1)).toBe(`https://${SHOP}/`);
    expect(unmarked((await go(`item/${orderLink.sign({ shop: SHOP, orderId: 1 })}`)).to, 1)).toBe(`https://${SHOP}/`);
  });

  test('a code we did not make leads nowhere', async () => {
    for (const path of ['track/example', 'item/example', `track/${codeFor(1).slice(0, -2)}AA`]) {
      const r = await go(path);
      expect(r).toMatchObject({ status: 404, to: null });
      expect(r.text).toContain('This link does not work');
    }
  });

  test('the page opens on the order without a number or phone, also with the public page turned off', async () => {
    const code = codeFor(o.id);
    let p = await page(code);
    expect(p.status).toBe(200);
    expect(p.text).toContain(`data-key="${code}" data-only`);
    const r = await open(code);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, found: true, order: { name: '#1042' } });
    expect(JSON.stringify(r.body)).not.toMatch(PRIVATE);
    expect(logs.join('\n')).not.toContain(code);

    await OrderTrackingConfig.create({ shopDomain: SHOP, enabled: true, settings: {} });
    p = await page(code);
    expect(p.text).toContain(`data-key="${code}"`);
    expect(p.text).not.toContain('" data-only');
  });

  test('another store\'s code, or a changed one, opens nothing', async () => {
    const foreign = orderLink.sign({ shop: OTHER, orderId: o.id.split('/').pop() });
    for (const bad of [foreign, 'x"><script>', orderLink.sign({ shop: SHOP })]) {
      expect((await page(bad)).status).toBe(404); // the public page is off
      expect((await open(bad)).status).toBe(404);
    }
    await OrderTrackingConfig.create({ shopDomain: SHOP, enabled: true, settings: {} });
    const p = await page('x"><script>');
    expect(p.status).toBe(200);
    expect(p.text).not.toContain('data-key=');
    expect((await open(foreign)).body).toMatchObject({ ok: false, error: 'order' }); // back to number and phone
    expect(shopify.calls).toEqual([]);
  });

  test('an order Shopify no longer gives us, a store that left and Shopify being down each say so', async () => {
    expect((await open(codeFor(999))).body).toMatchObject({ ok: true, found: false, error: 'gone' });
    axios.post.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 502 } }));
    expect(await open(codeFor(o.id))).toMatchObject({ status: 503, body: { error: 'busy' } });
    await Store.updateOne({ shopDomain: SHOP }, { uninstalledAt: new Date() });
    expect((await page(codeFor(o.id))).status).toBe(404);
    expect((await open(codeFor(o.id))).status).toBe(404);
  });
});
