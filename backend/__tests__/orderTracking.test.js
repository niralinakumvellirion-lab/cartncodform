'use strict';

/**
 * Phase 144 — Order tracking: rules (utils/orderTracking), the page (utils/trackingPage), the public lookup with
 * its limits, and the admin routes. Real in-memory MongoDB and real proxy signatures; Shopify is a stand-in.
 */

process.env.APP_CREDENTIALS_KEY = 'e'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'track-secret';

jest.mock('axios');
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  refreshAccessTokenIfNeeded: jest.fn(async (store) => `tok-${store.shopDomain}`),
}));
jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (req, res, next) => (req.get('authorization') ? next() : res.status(401).json({ error: 'auth' })),
  // The store comes from the token, never from the address.
  requireStoreOwner: (req, _res, next) => { req.store = { shopDomain: 'track-shop.myshopify.com', shopName: 'Rangoli', timezone: 'Asia/Kolkata' }; next(); },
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
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { ADVANCE_TITLE } = require('../services/codShopifyOrder');
const T = require('../utils/orderTracking');
const P = require('../utils/trackingPage');
const { strictProxyShop, proxyBase, visitorAddress } = require('../utils/proxyGuard');
const tracking = require('../services/orderTracking');
const { inr, ago, line, parcel, event, order, fakeShopify, PRIVATE } = require('./helpers/trackingOrders');

const SHOP = 'track-shop.myshopify.com';
const OTHER = 'other-shop.myshopify.com';
const PHONE = '98765 43210';
const TZ = 'Asia/Kolkata';
const NOW = new Date('2026-12-22T06:30:00Z'); // Tue, 22 Dec, 12:00 pm in India
const view = (o, more = {}) => T.toShopperView(o, { tz: TZ, ...more });

/* ---------- rules ---------- */

describe('what the shopper typed', () => {
  test('order numbers: #, spaces and case do not matter; anything else is refused', () => {
    expect(['#1042', ' 1042 ', '# 1042', 'en1042', 'EN-1042/26', '１０４２', 1042].map(T.parseOrderNumber))
      .toEqual(['1042', '1042', '1042', 'EN1042', 'EN-1042/26', '1042', '1042']);
    ['', '#', 'abc', '10*', '1042" OR name:*', "1042'", '1042\\', '-1042', '10:42', '1'.repeat(31), null, {}, ['1042']]
      .forEach((v) => expect(T.parseOrderNumber(v)).toBeNull());
  });
  test('phones: last 10 digits however they are written', () => {
    ['9876543210', '+91 98765 43210', '098765-43210', '0091 98765 43210', '９８７６５４３２１０']
      .forEach((v) => expect(T.lastTen(v)).toBe('9876543210'));
    ['', '98765', '3210', null, {}, ['9876543210'], '1'.repeat(16)].forEach((v) => expect(T.lastTen(v)).toBeNull());
  });
  test('the number must be the whole number, inside the store\'s own prefix and suffix', () => {
    const f = { prefix: 'RG-', suffix: '/26' };
    const o = { name: 'RG-1042/26', number: 1042 };
    expect(['1042', 'RG-1042/26'].map((t) => T.isSameNumber(o, t, f))).toEqual([true, true]);
    expect(['042', '104', '10421', '26', 'RG-1042', '104226'].map((t) => T.isSameNumber(o, t, f))).toEqual([false, false, false, false, false, false]);
    // The prefix changed later: Shopify's own number still matches.
    expect(T.isSameNumber({ name: '#1042', number: 1042 }, '1042', f)).toBe(true);
    expect(T.isSameNumber({ name: '#11042', number: 11042 }, '1042', { prefix: '#', suffix: '' })).toBe(false);
  });
  test('phone: order, shipping, billing or our own COD order; an order without one never matches', () => {
    const ten = '9876543210';
    expect(T.phoneMatches({ phone: '+919876543210' }, null, ten)).toBe(true);
    expect(T.phoneMatches({ shippingAddress: { phone: '098765 43210' } }, null, ten)).toBe(true);
    expect(T.phoneMatches({ billingAddress: { phone: ten } }, null, ten)).toBe(true);
    expect(T.phoneMatches({ phone: null, shippingAddress: null }, { phone: ten }, ten)).toBe(true);
    expect(T.phoneMatches({ phone: null, shippingAddress: null, billingAddress: null }, null, ten)).toBe(false);
    expect(T.phoneMatches({ phone: '43210' }, null, null)).toBe(false);
  });
});

describe('courier links', () => {
  test('only plain http and https addresses', () => {
    expect(T.safeLink('https://www.dtdc.in/t?x=1&y=2')).toBe('https://www.dtdc.in/t?x=1&y=2');
    expect(T.safeLink('http://courier.in/a"onclick="x')).not.toContain('"');
    ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', 'ftp://a.in', '//a.in/x', 'www.a.in', '', null,
      'https://user:pw@a.in/', `https://a.in/${'x'.repeat(2100)}`].forEach((u) => expect(T.safeLink(u)).toBe(''));
  });
  test('a bad link is dropped; the courier and number stay', () => {
    const o = order(1, { fulfillments: [parcel(1, 'IN_TRANSIT', { trackingInfo: [{ company: 'Bluedart', number: 'B1', url: 'javascript:alert(1)' }] })] });
    expect(view(o).parcels[0].tracks).toEqual([{ company: 'Bluedart', number: 'B1', url: '', button: 'Track on Bluedart' }]);
  });
});

describe('what the shopper sees', () => {
  const steps = (v) => v.steps.map((s) => `${s.done ? '+' : '-'}${s.title}`);
  test('placed, then each stage a courier reports', () => {
    expect(steps(view(order(1)))).toEqual(['+Order placed', '-Shipped', '-Out for delivery', '-Delivered']);
    expect(steps(view(order(1, { fulfillments: [parcel(1, 'IN_TRANSIT')] })))).toEqual(['+Order placed', '+Shipped', '-Out for delivery', '-Delivered']);
    expect(steps(view(order(1, { fulfillments: [parcel(1, 'OUT_FOR_DELIVERY')] })))).toEqual(['+Order placed', '+Shipped', '+Out for delivery', '-Delivered']);
    expect(steps(view(order(1, { fulfillments: [parcel(1, 'ATTEMPTED_DELIVERY', { events: { nodes: [event('OUT_FOR_DELIVERY', ago(1)), event('ATTEMPTED_DELIVERY', ago(0, 2))] } })] }))))
      .toEqual(['+Order placed', '+Shipped', '+Out for delivery', '+Delivery attempted', '-Delivered']);
    // Marked delivered with no "out for delivery" report: that step is not claimed.
    expect(steps(view(order(1, { fulfillments: [parcel(1, 'DELIVERED', { deliveredAt: ago(0, 1) })] })))).toEqual(['+Order placed', '+Shipped', '+Delivered']);
  });
  test('a courier that sends only a link, and a parcel with no tracking at all', () => {
    const link = view(order(1, { fulfillments: [parcel(1, null, { trackingInfo: [{ company: 'Other', number: '', url: 'https://trk.in/9' }] })] }));
    expect(steps(link)).toEqual(['+Order placed', '+Shipped']);
    expect(link.parcels[0]).toMatchObject({ linkOnly: true, tracks: [{ company: '', url: 'https://trk.in/9', button: 'Track parcel' }] });
    const none = view(order(1, { fulfillments: [parcel(1, null, { trackingInfo: [] })] }));
    expect(steps(none)).toEqual(['+Order placed', '+Shipped']);
    expect(none.parcels[0].tracks).toEqual([]);
  });
  test('FAILURE is a failed request, not a failed delivery', () => {
    expect(view(order(1, { fulfillments: [parcel(1, 'FAILURE')] })).title).toBe('Shipped');
    expect(view(order(1, { fulfillments: [parcel(1, 'NOT_DELIVERED')] })).title).toBe('Not delivered');
  });
  test('dates in the store\'s time zone; an estimate that has passed is not shown', () => {
    const at = (estimatedDeliveryAt, status = 'IN_TRANSIT') => view(order(1, { createdAt: '2026-12-18T19:40:00Z', fulfillments: [parcel(1, status, { estimatedDeliveryAt })] }), { now: NOW });
    expect(at('2026-12-22T00:00:00Z').steps[0].when).toBe('Sat, 19 Dec, 1:10 am');
    expect(at('2026-12-22T00:00:00Z').estimate).toBe('Tue, 22 Dec');
    expect(at('2026-12-20T00:00:00Z').estimate).toBe('');
    expect(at('2026-12-24T00:00:00Z', 'DELIVERED').estimate).toBe('');
  });
  test('history: newest first, without the courier\'s free text; no city is fine', () => {
    const nodes = [event('CARRIER_PICKED_UP', ago(3), 'Jaipur'), event('IN_TRANSIT', ago(1), null), event('LABEL_PRINTED', ago(4))];
    const h = view(order(1, { fulfillments: [parcel(1, 'IN_TRANSIT', { events: { nodes } })] })).parcels[0].history;
    expect(h.map((e) => [e.title, e.place])).toEqual([['In transit', ''], ['Picked up by courier', 'Jaipur']]);
    expect(JSON.stringify(h)).not.toMatch(PRIVATE);
  });

  test('cash: only for COD, only what is still owed', () => {
    const cash = (more, opts) => view(order(1, more), opts).cash;
    expect(cash({ owed: 0 })).toBeNull(); // paid
    expect(cash({ owed: 1499 })).toBeNull(); // unpaid, but not COD
    expect(cash({ owed: 1499, paymentGatewayNames: ['Cash on Delivery (COD)'] })).toEqual({ title: 'Keep ready in cash', amount: '₹1,499' });
    expect(cash({ owed: 1499, tags: ['CartnCodForm'] })).toEqual({ title: 'Keep ready in cash', amount: '₹1,499' });
    expect(cash({ owed: 1300.5 }, { cod: { total: 1499 } })).toEqual({ title: 'Keep ready in cash', amount: '₹1,300.50' });
    expect(cash({ owed: 1499, tags: ['COD'], fulfillments: [parcel(1, 'DELIVERED')] })).toBeNull();
    expect(cash({ owed: 1499, tags: ['COD'], cancelledAt: ago(1) })).toEqual({ title: 'Nothing to pay', amount: '' });
    expect(cash({ cancelledAt: ago(1) })).toBeNull();
  });
  test('Partial COD: cash is the rest, before and after the product is on the Shopify order', () => {
    const cod = { total: 1499, productName: 'Blue cotton kurta', quantity: 1, advance: { amount: 199 }, shopify: { mode: 'edit', status: 'pending' } };
    const before = view(order(1, { total: 199, owed: 0, lineItems: { nodes: [line(ADVANCE_TITLE, 199)] } }), { cod });
    expect(before).toMatchObject({ cash: { amount: '₹1,300' }, total: '₹1,499', items: [{ title: 'Blue cotton kurta', meta: 'Qty 1' }] });
    const after = view(order(1, { total: 1499, owed: 1300, lineItems: { nodes: [line(ADVANCE_TITLE, 199, { currentQuantity: 0 }), line('Blue cotton kurta', 1499)] } }),
      { cod: { ...cod, shopify: { mode: 'edit', status: 'created' } } });
    expect(after).toMatchObject({ cash: { amount: '₹1,300' }, total: '₹1,499' });
    expect(after.items.map((i) => i.title)).toEqual(['Blue cotton kurta']);
    expect(T.ADVANCE_TITLE).toBe(ADVANCE_TITLE);
  });

  test('split shipments: each parcel on its own, and what has not shipped', () => {
    const two = { fulfillments: [parcel(1, 'DELIVERED', { createdAt: ago(3) }), parcel(2, 'OUT_FOR_DELIVERY')] };
    const items = { 'gid://shopify/Fulfillment/1': [{ title: 'Kurta', qty: 1 }] };
    const v = view(order(1, two), { parcelItems: items });
    expect(v).toMatchObject({ title: '1 of 2 parcels delivered', steps: [], estimate: '' });
    expect(v.parcels.map((p) => p.title)).toEqual(['Delivered', 'Out for delivery']);
    expect(v.parcels[0].items).toEqual([{ title: 'Kurta', qty: 1 }]);
    const left = { lineItems: { nodes: [line('Kurta', 999), line('Juttis', 500, { currentQuantity: 2, unfulfilledQuantity: 2 })] } };
    expect(view(order(1, { ...left, fulfillments: [parcel(1, 'IN_TRANSIT')] }))).toMatchObject({ title: 'Partly shipped', waiting: [{ title: 'Juttis', qty: 2 }], parcels: [{ items: [{ title: 'Kurta', qty: 1 }] }] });
    expect(view(order(1, { ...left, fulfillments: [parcel(1, 'DELIVERED')] })).title).toBe('Partly delivered');
  });
  test('cancelled fulfillments and voided labels do not count', () => {
    const v = view(order(1, { fulfillments: [parcel(1, 'CANCELED', { status: 'CANCELLED' }), parcel(2, 'LABEL_VOIDED'), parcel(3, 'IN_TRANSIT')] }));
    expect(v.title).toBe('Shipped');
    expect(v.parcels).toHaveLength(1);
    expect(view(order(1, { fulfillments: [parcel(1, 'CANCELED', { status: 'CANCELLED' })] })).title).toBe('Order placed');
  });
  test('a cancelled order shows what it was; one with nothing to ship has no delivery steps', () => {
    const v = view(order(1, { cancelledAt: ago(1), currentTotalPriceSet: inr(0), lineItems: { nodes: [line('Kurta', 1499, { currentQuantity: 0 })] } }));
    expect(v).toMatchObject({ title: 'Cancelled', total: '₹1,499', items: [{ title: 'Kurta', price: '₹1,499' }] });
    expect(view(order(1, { requiresShipping: false, fulfillments: [parcel(1, null, { trackingInfo: [] })] })).steps.map((s) => s.title)).toEqual(['Order placed']);
  });
  test('removed items are gone; money and pictures are clean', () => {
    const v = view(order(1, { totalShippingPriceSet: inr(79), lineItems: { nodes: [
      line('Gone', 1, { currentQuantity: 0 }),
      line('Set of 3', 333.33, { quantity: 3, currentQuantity: 3, image: { url: 'javascript:x' } }),
    ] } }));
    expect(v.items).toEqual([{ title: 'Set of 3', meta: 'Qty 3', price: '₹1,000', image: '' }]);
    expect(v.shipping).toBe('₹79');
  });
  test('never a name, address, email or phone', () => {
    const v = view(order(1, { fulfillments: [parcel(1, 'DELIVERED', { events: { nodes: [event('DELIVERED', ago(0))] } })] }), { cod: { phone: '9876543210', customerName: 'Priya Sharma' } });
    expect(JSON.stringify(v)).not.toMatch(PRIVATE);
  });
});

describe('settings', () => {
  const good = { enabled: true, look: 'own', button: '#0f766e', buttonText: '#FFFFFF', corners: '26' };
  test('defaults, and only known values get through', () => {
    expect(T.withDefaults(null)).toEqual({ enabled: false, look: 'store', button: '#0F766E', buttonText: '#FFFFFF', corners: 10 });
    expect(T.withDefaults({ enabled: true, settings: { look: 'x', button: 'red;}', corners: 99 } })).toEqual({ ...T.DEFAULTS, enabled: true });
    expect(T.sanitizeSettings({ ...good, extra: 1 })).toEqual({ enabled: true, look: 'own', button: '#0F766E', buttonText: '#FFFFFF', corners: 26 });
    [[null, 'settings'], [{ ...good, enabled: 'yes' }, 'enabled'], [{ ...good, look: 'mine' }, 'look'], [{ ...good, button: '#FFF' }, 'button'],
      [{ ...good, buttonText: 'red' }, 'buttonText'], [{ ...good, corners: 12 }, 'corners']].forEach(([raw, field]) => {
      expect(() => T.sanitizeSettings(raw)).toThrow(expect.objectContaining({ isValidation: true, field }));
    });
  });
});

describe('the page', () => {
  const html = P.trackingLiquid({ base: '/apps/cartncodform', settings: T.withDefaults(null) });
  const liquid = html.replace(/{% raw %}[\s\S]*?{% endraw %}/g, '');
  test('Liquid only where it is meant to be, with the shop\'s own text escaped', () => {
    expect((html.match(/{% raw %}/g) || []).length).toBe((html.match(/{% endraw %}/g) || []).length);
    (liquid.match(/{{[^}]*}}/g) || []).forEach((t) => expect(t).toMatch(/\| escape }}$/));
    expect(liquid).not.toMatch(/customer/);
  });
  test('the phone can only be posted, and courier links are safe', () => {
    expect(html).toContain('<form class="ccft-form" method="post" action="/apps/cartncodform/track/lookup"');
    expect(html).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    expect((html.match(/target="_blank"/g) || []).length).toBe((html.match(/target="_blank" rel="noopener noreferrer"/g) || []).length);
  });
  test('own colours are printed; the preview escapes the store name and the order', () => {
    expect(P.trackingLiquid({ base: '/a/x', settings: { look: 'own', button: '#0F766E', buttonText: '#FFFFFF', corners: 26 } }))
      .toContain('data-look="own" style="--btn:#0F766E;--btnt:#FFFFFF;--r:26px" data-lookup="/a/x/track/lookup"');
    const doc = P.previewDocument({ storeName: '<script>x</script>', themeColor: 'red', order: { title: '</script><b>' } });
    expect(doc).not.toContain('<script>x');
    expect(doc).not.toContain('</script><b>');
  });
  test('only the admin preview hides its scroll bar, never the store\'s own page', () => {
    const settings = { enabled: true, look: 'store', button: '#0F766E', buttonText: '#FFFFFF', corners: 10 };
    expect(P.previewDocument({ storeName: 'Demo', order: {} })).toMatch(/html\{scrollbar-width:none\}::-webkit-scrollbar\{display:none\}/);
    expect(P.trackingLiquid({ base: '/apps/cartncodform', settings })).not.toMatch(/scrollbar/);
  });
});

/* ---------- the proxy check ---------- */

const sign = (params, secret = process.env.SHOPIFY_API_SECRET) => {
  const text = Object.keys(params).map((k) => `${k}=${params[k]}`).sort().join('');
  return { ...params, signature: crypto.createHmac('sha256', secret).update(text).digest('hex') };
};
const signed = (more = {}) => sign({ shop: SHOP, timestamp: String(Math.floor(Date.now() / 1000)), path_prefix: '/apps/cartncodform', logged_in_customer_id: '', ...more });

describe('proxy signature', () => {
  test('accepts Shopify\'s request; refuses unsigned, changed, old, doubled or ambiguous ones', () => {
    expect(strictProxyShop(signed())).toBe(SHOP);
    expect(strictProxyShop({ shop: SHOP, timestamp: '1' })).toBe('');
    expect(strictProxyShop({ ...signed(), shop: OTHER })).toBe('');
    expect(strictProxyShop(signed(), Date.now() + 5 * 60000)).toBe('');
    expect(strictProxyShop(sign({ shop: SHOP, timestamp: String(Math.floor(Date.now() / 1000)) }, 'wrong'))).toBe('');
    expect(strictProxyShop({ ...signed(), shop: [SHOP, OTHER] })).toBe('');
    // A parameter that spells out another shop: the signed text could also be read as a request for that shop.
    const now = Math.floor(Date.now() / 1000);
    expect(strictProxyShop(signed({ x: `1shop=${OTHER}timestamp=${now}` }))).toBe('');
    expect(strictProxyShop(signed({ utm_source: 'whatsapp' }))).toBe(SHOP);
    expect(strictProxyShop(undefined)).toBe('');
  });
  test('a store\'s own proxy path is used only when it looks like one', () => {
    expect(proxyBase({ path_prefix: '/a/track-it' })).toBe('/a/track-it');
    expect(proxyBase({ path_prefix: '/apps/x"><script>' })).toBe('/apps/cartncodform');
    expect(proxyBase({})).toBe('/apps/cartncodform');
  });
  test('behind the proxy req.ip is Shopify\'s server for everyone: the shopper is the first address', async () => {
    const app = express();
    app.set('trust proxy', 1); // as in server.js
    app.get('/', (req, res) => res.json({ ip: req.ip, visitor: visitorAddress(req) }));
    const srv = app.listen(0);
    const ask = async (xff) => (await fetch(`http://127.0.0.1:${srv.address().port}/`, { headers: { 'X-Forwarded-For': xff } })).json();
    expect(await ask('49.36.1.1, 23.227.38.1')).toEqual({ ip: '23.227.38.1', visitor: '49.36.1.1' });
    expect(await ask('49.36.2.2, 23.227.38.1')).toEqual({ ip: '23.227.38.1', visitor: '49.36.2.2' });
    srv.close();
  });
});

/* ---------- over HTTP ---------- */

describe('routes', () => {
  let mongod;
  let server;
  let base;
  let shopify;
  let logs;
  const use = (opts) => { shopify = fakeShopify(opts); axios.post.mockImplementation(shopify.post); };
  const turnOn = (shop = SHOP, enabled = true) => OrderTrackingConfig.create({ shopDomain: shop, enabled, settings: {} });
  const look = async (body, { shop = SHOP, ip = '49.36.1.1', query } = {}) => {
    const res = await fetch(`${base}/apps/cartncodform/track/lookup?${new URLSearchParams(query || signed({ shop }))}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `${ip}, 23.227.38.1` }, body: JSON.stringify(body),
    });
    return { status: res.status, headers: res.headers, body: await res.json() };
  };
  const admin = async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(`${base}/api/order-tracking/whatever.myshopify.com${path}`, {
      method, headers: { Authorization: 'x', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([Store.init(), CodOrder.init(), OrderTrackingConfig.init(), OrderTrackingLimit.init()]);
    const app = express();
    app.set('trust proxy', 1);
    app.use(express.json());
    app.use('/apps/cartncodform/track', require('../routes/orderTrackingProxy'));
    app.use('/api/order-tracking', require('../routes/orderTracking'));
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
    tracking._settings.missMs = 0;
  });
  afterAll(async () => {
    server.close();
    await mongoose.disconnect();
    await mongod.stop();
  });
  beforeEach(async () => {
    await Promise.all([Store, CodOrder, OrderTrackingConfig, OrderTrackingLimit].map((M) => M.deleteMany({})));
    tracking._formats.clear();
    refreshAccessTokenIfNeeded.mockClear();
    await Store.collection.insertMany([SHOP, OTHER].map((shopDomain) => ({ shopDomain, timezone: TZ, accessToken: 'x' })));
    logs = [];
    ['log', 'warn', 'error'].forEach((k) => jest.spyOn(console, k).mockImplementation((...a) => { logs.push(a.join(' ')); }));
    use({ orders: [order(1042, { owed: 1499, tags: ['COD'], fulfillments: [parcel(1, 'OUT_FOR_DELIVERY')] }), order(11042), order(10421)] });
  });
  afterEach(() => { jest.restoreAllMocks(); });

  test('number and phone together show the order: private, never cached, nothing logged', async () => {
    await turnOn();
    const r = await look({ order: '#1042', phone: PHONE });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, found: true, order: { name: '#1042', title: 'Out for delivery', cash: { amount: '₹1,499' } } });
    expect(JSON.stringify(r.body)).not.toMatch(PRIVATE);
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(logs.join('\n')).not.toMatch(/1042|98765|1490812/);
    // The phone goes to nobody, and Shopify is asked for this shop only.
    expect(JSON.stringify(shopify.asked)).not.toMatch(/98765|43210/);
    shopify.asked.forEach((a) => expect(a.url).toContain(`https://${SHOP}/`));
  });

  test('wrong number, wrong phone and an order that is too old get the very same answer, after the same calls', async () => {
    await turnOn();
    const seen = [];
    for (const body of [{ order: '7777', phone: PHONE }, { order: '1042', phone: '9000000000' }, { order: '900', phone: PHONE }]) {
      shopify.calls.length = 0;
      tracking._formats.clear();
      const r = await look(body);
      seen.push(JSON.stringify([r.status, r.body, shopify.calls]));
    }
    expect(new Set(seen).size).toBe(1);
    expect(JSON.parse(seen[0])[1]).toEqual({ ok: true, found: false, message: 'No order from the last 60 days matches this number and phone.' });
  });
  test('a miss takes at least the set time', async () => {
    await turnOn();
    tracking._settings.missMs = 300;
    const t = Date.now();
    await look({ order: '7777', phone: PHONE });
    tracking._settings.missMs = 0;
    expect(Date.now() - t).toBeGreaterThanOrEqual(290);
  });
  test('the store token is encrypted in the database and opened only for Shopify', async () => {
    await turnOn();
    await Store.collection.deleteMany({});
    await Store.create({ shopDomain: SHOP, accessToken: 'shpat_plain', accessTokenExpiresAt: new Date(Date.now() + 864e5) });
    expect((await Store.collection.findOne({ shopDomain: SHOP })).accessToken).toMatch(/^enc1:/);
    refreshAccessTokenIfNeeded.mockImplementation(jest.requireActual('../utils/shopify').refreshAccessTokenIfNeeded);
    expect((await look({ order: '1042', phone: PHONE })).body.found).toBe(true);
    refreshAccessTokenIfNeeded.mockImplementation(async (store) => `tok-${store.shopDomain}`);
    expect(new Set(shopify.asked.map((a) => a.token))).toEqual(new Set(['shpat_plain']));
  });
  test('part of a number never finds an order, though Shopify\'s search is loose', async () => {
    await turnOn();
    for (const n of ['104', '042', '42']) expect((await look({ order: n, phone: PHONE }, { ip: n })).body.found).toBe(false);
    expect((await look({ order: '1042', phone: PHONE })).body.order.name).toBe('#1042');
  });
  test('a store with a prefix and suffix: with or without them', async () => {
    await turnOn();
    use({ prefix: 'RG', suffix: '/26', orders: [order(1042, { name: 'RG1042/26' })] });
    expect((await look({ order: '1042', phone: PHONE })).body.order.name).toBe('RG1042/26');
    expect((await look({ order: 'rg1042/26', phone: PHONE })).body.found).toBe(true);
    expect((await look({ order: 'RG1042', phone: PHONE })).body.found).toBe(false);
  });
  test('the phone can come from our COD order when Shopify hides phones and cities', async () => {
    await turnOn();
    const o = order(1042, { owed: 1300, total: 1499, fulfillments: [parcel(1, 'IN_TRANSIT', { events: { nodes: [event('IN_TRANSIT', ago(1))] } })] });
    await CodOrder.collection.insertOne({ shopDomain: SHOP, phone: '9876543210', total: 1499, advance: { amount: 199 }, shopify: { orderId: o.id, mode: 'edit', status: 'created' } });
    for (const deniedAll of [false, true]) {
      use({ orders: [o], denied: ['phone', 'city'], deniedAll });
      const r = await look({ order: '1042', phone: PHONE });
      expect(r.body.order).toMatchObject({ title: 'Shipped', cash: { amount: '₹1,300' }, parcels: [{ history: [{ title: 'In transit', place: '' }] }] });
    }
    await CodOrder.deleteMany({});
    expect((await look({ order: '1042', phone: PHONE })).body.found).toBe(false); // no phone to compare: not shown
  });
  test('two parcels: what is in each', async () => {
    await turnOn();
    const inside = (title) => ({ fulfillmentLineItems: { nodes: [{ quantity: 1, lineItem: { title } }] } });
    use({ orders: [order(1042, { fulfillments: [parcel(1, 'DELIVERED', inside('Kurta')), parcel(2, 'IN_TRANSIT', inside('Juttis'))] })] });
    const { body } = await look({ order: '1042', phone: PHONE });
    expect(body.order.parcels.map((p) => p.items[0].title)).toEqual(['Kurta', 'Juttis']);
  });

  test('phase 186: the offer that came with the order, sealed until it opens', async () => {
    const OfferGrant = require('../models/OfferGrant');
    await turnOn();
    use({ orders: [order(1042)] });
    const orderId = order(1042).id.split('/').pop();
    const terms = { give: { kind: 'amount', value: 200 }, target: { kind: 'next' }, opens: 'done', days: 10, text: '₹200 off your next order', big: '₹200 off', on: 'your next order' };
    const g = await OfferGrant.create({ shopDomain: SHOP, orderId, offerId: '0'.repeat(24), terms, state: 'waiting', nextAt: new Date() });
    const seen = async () => (await look({ order: '1042', phone: PHONE })).body.order.offer;
    expect(await seen()).toEqual({ open: false, big: '₹200 off', on: 'your next order', opens: 'Opens when this arrives' });
    await OfferGrant.updateOne({ _id: g._id }, { state: 'open', code: 'PRIYA200-K7QD', lastDay: '7 January', endsAt: new Date(Date.now() + 1e6) });
    expect(await seen()).toMatchObject({ open: true, code: 'PRIYA200-K7QD', lastDay: '7 January', url: expect.stringContaining('/apps/cartncodform/offer?k=') });
    await OfferGrant.updateOne({ _id: g._id }, { state: 'used' });
    expect(await seen()).toBeUndefined();
  });

  test('phase 186: the offer is a ticket on the page, a link once it is open', () => {
    const { JSDOM } = require('jsdom');
    const ticket = (offer) => {
      const o = { state: 'shipped', title: 'On its way', name: '#1042', cash: null, parcels: [], waiting: [], steps: [], items: [], total: '₹799', offer };
      return new JSDOM(P.previewDocument({ storeName: 'Demo', order: o }), { runScripts: 'dangerously', pretendToBeVisual: true }).window.document.querySelector('.ccft-offer');
    };
    const shut = ticket({ open: false, big: '₹200 off', on: 'your next order', opens: 'Opens when this arrives' });
    expect([shut.tagName, shut.textContent]).toEqual(['DIV', '₹200 offyour next orderOpens when this arrives']);
    const url = 'https://demo.myshopify.com/apps/cartncodform/offer?k=abc';
    const open = ticket({ open: true, big: '<b>₹200 off', on: 'your next order', code: 'PRIYA200-K7QD', lastDay: '7 January', url });
    expect([open.tagName, open.getAttribute('href'), open.querySelector('em').textContent, open.textContent]).toEqual(['A', url, 'PRIYA200-K7QD', expect.stringContaining('<b>₹200 off')]);
    expect(ticket(undefined)).toBeNull();
  });

  test('turned off, never set up or uninstalled: the page and the lookup both refuse, and Shopify is not asked', async () => {
    const page = () => fetch(`${base}/apps/cartncodform/track?${new URLSearchParams(signed())}`);
    const refused = async () => {
      expect((await look({ order: '1042', phone: PHONE })).status).toBe(404);
      const p = await page();
      expect(p.status).toBe(404);
      expect(await p.text()).not.toContain('ccft');
    };
    await refused();
    await turnOn(SHOP, false);
    await refused();
    await OrderTrackingConfig.updateOne({ shopDomain: SHOP }, { enabled: true });
    expect((await page()).status).toBe(200);
    await Store.updateOne({ shopDomain: SHOP }, { uninstalledAt: new Date() });
    await refused();
    expect(shopify.calls).toEqual([]);
  });
  test('the page: Liquid for the theme, not cached, not indexed', async () => {
    await turnOn();
    const p = await fetch(`${base}/apps/cartncodform/track?${new URLSearchParams(signed({ path_prefix: '/a/where' }))}`);
    expect(p.headers.get('content-type')).toContain('application/liquid');
    expect(p.headers.get('cache-control')).toContain('no-store');
    expect(p.headers.get('x-robots-tag')).toBe('noindex');
    expect(await p.text()).toContain('data-lookup="/a/where/track/lookup"');
  });
  test('no valid signature: nothing at all', async () => {
    await turnOn();
    expect((await look({ order: '1042', phone: PHONE }, { query: { shop: SHOP } })).status).toBe(401);
    expect((await fetch(`${base}/apps/cartncodform/track?shop=${SHOP}`)).status).toBe(401);
    expect(await OrderTrackingLimit.countDocuments()).toBe(0);
  });
  test('one store can not read another\'s orders', async () => {
    await turnOn(OTHER);
    const o = order(1042);
    await CodOrder.collection.insertOne({ shopDomain: SHOP, phone: '9000000001', total: 1, shopify: { orderId: o.id } });
    use({ orders: [o] });
    // The COD order belongs to SHOP: its phone opens nothing at OTHER, even for the same Shopify id.
    expect((await look({ order: '1042', phone: '9000000001' }, { shop: OTHER })).body.found).toBe(false);
    shopify.asked.forEach((a) => expect(a.url).toContain(`https://${OTHER}/`));
    expect((await look({ order: '1042', phone: PHONE })).status).toBe(404); // SHOP itself is off
  });
  test('missing or odd input is refused before Shopify is asked', async () => {
    await turnOn();
    expect((await look({ phone: PHONE })).body).toMatchObject({ error: 'order', message: 'Enter your order number.' });
    expect((await look({ order: '1042', phone: '12345' })).body).toMatchObject({ error: 'phone' });
    expect((await look({ order: { $gt: '' }, phone: PHONE })).status).toBe(400);
    expect((await look([])).status).toBe(400);
    expect(shopify.calls).toEqual([]);
  });

  test('five wrong tries lock an order number, whoever tries, even with the right phone after', async () => {
    await turnOn();
    for (let i = 0; i < 5; i += 1) expect((await look({ order: '1042', phone: `900000000${i}` }, { ip: `10.0.0.${i}` })).status).toBe(200);
    const locked = await look({ order: '#1042', phone: PHONE }, { ip: '10.9.9.9' });
    expect(locked.status).toBe(429);
    expect(locked.body.message).toBe('Too many tries. Please wait 15 minutes and try again.');
    expect((await look({ order: '11042', phone: PHONE }, { ip: '10.9.9.9' })).body.found).toBe(true); // others are fine
    await OrderTrackingLimit.updateMany({}, { expiresAt: new Date(Date.now() - 1) });
    expect((await look({ order: '1042', phone: PHONE })).body.found).toBe(true); // after the wait
  });
  test('tries sent at the same moment all count', async () => {
    await turnOn();
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => look({ order: '1042', phone: `90000000${10 + i}` }, { ip: `10.0.1.${i}` })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(5);
  });
  test('one phone against many numbers, and one visitor with many of both, are stopped too', async () => {
    await turnOn();
    let ok = 0;
    for (let i = 0; i < 12; i += 1) if ((await look({ order: String(5000 + i), phone: PHONE }, { ip: `10.0.2.${i}` })).status === 200) ok += 1;
    expect(ok).toBe(10);
    ok = 0;
    for (let i = 0; i < 24; i += 1) if ((await look({ order: String(6000 + i), phone: `90000001${10 + i}` }, { ip: '10.0.3.1' })).status === 200) ok += 1;
    expect(ok).toBe(20);
  });
  test('a shop gets at most 60 lookups a minute, so its Shopify allowance is safe', async () => {
    await turnOn();
    await look({ order: '7777', phone: PHONE });
    await OrderTrackingLimit.updateMany({}, { count: 60 });
    const r = await look({ order: '1042', phone: '9111111111' }, { ip: '10.0.4.1' });
    expect(r).toMatchObject({ status: 429, body: { error: 'busy' } });
  });
  test('finding the order does not use up tries; limits of one store do not touch another', async () => {
    await turnOn();
    await turnOn(OTHER);
    for (let i = 0; i < 8; i += 1) expect((await look({ order: '1042', phone: PHONE })).body.found).toBe(true);
    for (let i = 0; i < 6; i += 1) await look({ order: '1042', phone: '9000000000' }, { ip: `10.0.5.${i}` });
    expect((await look({ order: '1042', phone: PHONE })).status).toBe(429);
    expect((await look({ order: '1042', phone: PHONE }, { shop: OTHER })).body.found).toBe(true);
  });
  test('limits are saved without the phone, number or address in them, and expire', async () => {
    await turnOn();
    await look({ order: '7777', phone: PHONE });
    const rows = await OrderTrackingLimit.find().lean();
    expect(rows).toHaveLength(4);
    rows.forEach((r) => { expect(r._id).toMatch(/^[0-9a-f]{64}$/); expect(r.expiresAt.getTime()).toBeGreaterThan(Date.now()); });
    expect(JSON.stringify(rows.map(({ _id, ...r }) => r))).not.toMatch(/7777|98765|49\.36/);
  });
  test('Shopify down: says try again, costs no try, logs no details', async () => {
    await turnOn();
    use({ fail: 'x' });
    const r = await look({ order: '1042', phone: PHONE });
    expect(r).toMatchObject({ status: 503, body: { error: 'busy' } });
    expect((await OrderTrackingLimit.find().lean()).filter((x) => x.count > 0)).toHaveLength(1); // only the shop's own count
    expect(logs.join('\n')).toContain('lookup failed');
    expect(logs.join('\n')).not.toMatch(/1042|98765/);
  });
  test('limits can\'t be counted: nobody gets in', async () => {
    await turnOn();
    jest.spyOn(OrderTrackingLimit, 'findOneAndUpdate').mockImplementation(() => ({ lean: async () => { throw new Error('db down'); } }));
    expect((await look({ order: '1042', phone: PHONE })).status).toBe(503);
    expect(shopify.calls).toEqual([]);
  });

  test('admin: settings are read and saved for the store in the token', async () => {
    expect((await fetch(`${base}/api/order-tracking/${SHOP}/config`)).status).toBe(401);
    const first = await admin('/config');
    expect(first.body).toEqual({ settings: { ...T.DEFAULTS }, saved: false, pageUrl: `https://${SHOP}/apps/cartncodform/track` });
    const put = await admin('/config', { method: 'PUT', body: { settings: { ...T.DEFAULTS, enabled: true, look: 'own', corners: 26 } } });
    expect(put.body).toMatchObject({ saved: true, settings: { enabled: true, look: 'own', corners: 26 } });
    expect((await admin('/config')).body).toMatchObject({ saved: true, settings: { corners: 26 } });
    expect(await OrderTrackingConfig.countDocuments({ shopDomain: SHOP })).toBe(1);
    expect((await admin('/config', { method: 'PUT', body: { settings: { enabled: 1 } } }))).toMatchObject({ status: 400, body: { field: 'enabled' } });
  });
  test('admin: the list is one Shopify call a page, has no customer details and pages on', async () => {
    const orders = Array.from({ length: 5 }, (_, i) => order(2000 + i, { owed: i ? 0 : 1300, tags: ['COD'], fulfillments: [parcel(i, i === 1 ? 'DELIVERED' : 'IN_TRANSIT', { deliveredAt: i === 1 ? new Date().toISOString() : null })] }));
    use({ orders, pageSize: 3 });
    const one = await admin('/orders');
    expect(shopify.calls).toEqual(['CcfTrackList']);
    expect(one.body.orders).toHaveLength(3);
    expect(one.body.orders[0]).toMatchObject({ id: '11000', name: '#2000', items: 'Blue cotton kurta', courier: 'Delhivery', status: 'In transit', date: '', collect: '₹1,300' });
    expect(one.body.orders[1]).toMatchObject({ status: 'Delivered', date: 'Today', collect: 'Paid' });
    expect(JSON.stringify(one.body)).not.toMatch(PRIVATE);
    const two = await admin(`/orders?after=${one.body.next}`);
    expect(two.body).toMatchObject({ next: null, orders: [{ name: '#2003' }, { name: '#2004' }] });
    expect((await admin('/orders?after=%22%7D')).status).toBe(400);
  });
  test('admin: cancelled orders are left out, and a page of only those is skipped', async () => {
    const gone = { cancelledAt: ago(1), fulfillments: [parcel(1, 'IN_TRANSIT')] };
    use({ orders: [order(1, gone), order(2, gone), order(3, { fulfillments: [parcel(3, 'ATTEMPTED_DELIVERY')] })], pageSize: 2 });
    expect((await admin('/orders')).body).toMatchObject({ next: null, orders: [{ name: '#3', status: 'Delivery attempted' }] });
    use({ fail: 'x' });
    expect(await admin('/orders')).toMatchObject({ status: 502, body: { error: 'Could not load orders from Shopify. Please try again.' } });
  });
  test('admin: the preview is the real page with a made-up order', async () => {
    const { body } = await admin('/preview');
    expect(body.html).toContain('Rangoli');
    expect(body.html).toContain('Keep ready in cash');
    expect(body.html).toContain(P.CSS);
  });
});

describe('the seller\'s list row', () => {
  test('several parcels: the one that needs attention; a link-only courier; unpaid without COD', () => {
    const row = (more, cod) => T.toSellerRow(order(1, more), cod, { now: NOW, tz: TZ });
    expect(row({ fulfillments: [parcel(1, 'DELIVERED'), parcel(2, 'ATTEMPTED_DELIVERY')] }).status).toBe('Delivery attempted');
    expect(row({ owed: 500, fulfillments: [parcel(1, null, { trackingInfo: [{ company: 'Other', number: '', url: 'https://t.in/1' }] })] }))
      .toMatchObject({ status: 'Shipped', courier: 'Courier link', url: 'https://t.in/1', collect: 'Payment pending' });
    expect(row({ lineItems: { nodes: [line('Kurta', 1, { currentQuantity: 2 }), line('Juttis', 1)] }, fulfillments: [parcel(1, 'IN_TRANSIT', { estimatedDeliveryAt: '2026-12-24T05:00:00Z' })] }))
      .toMatchObject({ items: 'Kurta × 2 + 1', date: 'Thu, 24 Dec' });
    expect(row({})).toBeNull();
  });
});
