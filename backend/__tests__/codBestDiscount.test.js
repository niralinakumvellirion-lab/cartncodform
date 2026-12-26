'use strict';

/**
 * Phase 36 — the COD form uses ONE discount, the bigger saving: the quantity tier or the shopper's popup
 * code (checked with Shopify). Amounts in the store's currency. Real in-memory MongoDB; Shopify replaced.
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

// The order's own way to Shopify is codShopifyOrder.test.js; here Shopify is only asked about codes.
jest.mock('../services/codShopifyOrder', () => ({ ...jest.requireActual('../services/codShopifyOrder'), pushNow: jest.fn(async () => 'later') }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const DiscountConfig = require('../models/DiscountConfig');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { pickBestDiscount, percentFromNode, lookupCodePercent, cleanCode } = require('../utils/codDiscount');
const { codTotal, codDiscountLine, formatMoney } = require('../utils/codMoney');

const SHOP = 'best-shop.myshopify.com';
let mongod;
let server;
let base;

const node = (over = {}) => ({
  codeDiscountNodeByCode: {
    codeDiscount: {
      __typename: 'DiscountCodeBasic',
      status: 'ACTIVE',
      customerGets: {
        value: { __typename: 'DiscountPercentage', percentage: 0.15 },
        items: { __typename: 'AllDiscountItems', allItems: true },
      },
      ...over,
    },
  },
});

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init()]);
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
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await Promise.all([Store.deleteMany({}), CodOrder.deleteMany({}), DiscountConfig.deleteMany({})]);
  await Store.create({ shopDomain: SHOP, accessToken: 't', currencyCode: 'USD' });
  await DiscountConfig.create({
    shopDomain: SHOP,
    quantityTiers: { enabled: true, tiers: [{ minQty: 2, percent: 10 }, { minQty: 4, percent: 25 }] },
  });
  shopifyGraphQL.mockResolvedValue(node());
});
afterEach(() => jest.restoreAllMocks());

describe('pickBestDiscount — one discount, the bigger saving', () => {
  it("the user's case: 2 × 20.79, tier 10% (4.16) vs code 15% (6.23) → the code; same as Shopify's cart", () => {
    // Shopify's cart showed EMAIL_PKKHDN −$6.23, total $35.35 for this order: rounded down.
    expect(pickBestDiscount(20.79, 2, { percent: 10, amount: 4.16 }, { code: 'EMAIL_A', percent: 15 }))
      .toEqual({ source: 'code', code: 'EMAIL_A', percent: 15, amount: 6.23, total: 35.35 });
  });
  it('exact cents are not rounded down by float error (15% of 20.00 = 3.00)', () => {
    expect(pickBestDiscount(20, 1, { percent: 0, amount: 0 }, { code: 'C', percent: 15 }).amount).toBe(3);
    expect(pickBestDiscount(19.99, 3, { percent: 0, amount: 0 }, { code: 'C', percent: 10 }).amount).toBe(5.99);
  });
  it('tier saves more → the tier', () => {
    expect(pickBestDiscount(20.79, 4, { percent: 25, amount: 20.79 }, { code: 'EMAIL_A', percent: 15 }))
      .toMatchObject({ source: 'tier', code: '', percent: 25, amount: 20.79, total: 62.37 });
  });
  it('tie → the tier (it can carry free shipping or a gift)', () => {
    expect(pickBestDiscount(10, 2, { percent: 15, amount: 3 }, { code: 'C', percent: 15 }).source).toBe('tier');
  });
  it('no code → tier; no tier → code; neither → full price', () => {
    expect(pickBestDiscount(10, 2, { percent: 10, amount: 2 }, null)).toMatchObject({ source: 'tier', total: 18 });
    expect(pickBestDiscount(10, 1, { percent: 0, amount: 0 }, { code: 'C', percent: 15 })).toMatchObject({ source: 'code', amount: 1.5, total: 8.5 });
    expect(pickBestDiscount(10, 1, { percent: 0, amount: 0 }, null)).toEqual({ source: '', code: '', percent: 0, amount: 0, total: 10 });
  });
});

describe('the code is checked with Shopify', () => {
  it('reads an active % off everything', () => {
    expect(percentFromNode(node())).toBe(15);
  });
  it.each([
    ['expired', { status: 'EXPIRED' }],
    ['not a percentage', { customerGets: { value: { __typename: 'DiscountAmount' }, items: { __typename: 'AllDiscountItems', allItems: true } } }],
    ['only some products', { customerGets: { value: { __typename: 'DiscountPercentage', percentage: 0.15 }, items: { __typename: 'DiscountProducts' } } }],
    ['another discount type', { __typename: 'DiscountCodeBxgy' }],
  ])('%s → not used', (_n, over) => {
    expect(percentFromNode(node(over))).toBeNull();
  });
  it('unknown code → not used', () => {
    expect(percentFromNode({ codeDiscountNodeByCode: null })).toBeNull();
  });
  it('odd characters are refused before asking Shopify', async () => {
    expect(cleanCode('A B')).toBe('');
    expect(await lookupCodePercent(SHOP, '"><script>')).toBeNull();
    expect(shopifyGraphQL).not.toHaveBeenCalled();
  });
  it('a code already used on a COD order is not used again', async () => {
    await CodOrder.create({ shopDomain: SHOP, name: 'A', phone: '1', address: 'x', discount: { source: 'code', code: 'EMAIL_A', percent: 15, amount: 1 } });
    expect(await lookupCodePercent(SHOP, 'EMAIL_A')).toBeNull();
    expect(await lookupCodePercent(SHOP, 'EMAIL_B')).toBe(15);
  });
  it('Shopify down → no code (the order still goes through with the tier)', async () => {
    shopifyGraphQL.mockRejectedValue(new Error('timeout'));
    expect(await lookupCodePercent(SHOP, 'EMAIL_A')).toBeNull();
  });
});

describe('POST /cod-order', () => {
  async function order(body) {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid' });
    const r = await fetch(`${base}/apps/cartncodform/cod-order?${q}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shopDomain: SHOP, name: 'Test', phone: '9825031847', pincode: '380015', address: 'Street 1', productName: 'Choli', productPrice: 20.79, quantity: 2, ...body }),
    });
    return { status: r.status, body: await r.json() };
  }

  it('code saves more → the code is applied, the tier is not', async () => {
    const r = await order({ discountCode: 'EMAIL_A' });
    expect(r.status).toBe(201);
    expect(r.body.total).toBe(35.35);
    const o = await CodOrder.findOne({ shopDomain: SHOP }).lean();
    expect(o.discount).toMatchObject({ source: 'code', code: 'EMAIL_A', percent: 15, amount: 6.23 });
    expect(o.tierDiscount.amount).toBe(0);
    expect(o.total).toBe(35.35);
  });

  it('no code → the tier, as before', async () => {
    const r = await order({});
    expect(r.body.total).toBe(37.42);
    const o = await CodOrder.findOne({ shopDomain: SHOP }).lean();
    expect(o.discount.source).toBe('tier');
    expect(o.tierDiscount.percent).toBe(10);
    expect(shopifyGraphQL).not.toHaveBeenCalled();
  });

  it('a code Shopify does not accept → the tier', async () => {
    shopifyGraphQL.mockResolvedValue(node({ status: 'EXPIRED' }));
    const r = await order({ discountCode: 'EMAIL_OLD' });
    expect(r.body.total).toBe(37.42);
    expect(r.body.discount.source).toBe('tier');
  });

  it('the same code twice → the second order gets the tier', async () => {
    await order({ discountCode: 'EMAIL_A' });
    const r = await order({ discountCode: 'EMAIL_A' });
    expect(r.body.discount.source).toBe('tier');
  });
});

describe('COD form page', () => {
  it('carries the store currency', async () => {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20.79', quantity: '2' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    const boot = JSON.parse(/var BOOT = (\{.*?\});\n/s.exec(html)[1]);
    expect(boot.currency).toBe('USD');
    expect(html).not.toContain("'\\u20b9' +");
    expect(html).toContain("'ccf_claimed_discount'");
  });

  it('phase 186: the offer from an earlier order counts, also an amount off, only on its product, and only when it saves more', async () => {
    const { JSDOM } = require('jsdom');
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', productId: '55', price: '1000', quantity: '1' })}`)).text();
    const exp = Date.now() + 1000000;
    const total = (offer, popup) => {
      const dom = new JSDOM(html, {
        runScripts: 'dangerously', url: 'https://store.example/apps/cartncodform/cod-form',
        beforeParse(w) {
          w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
          if (offer) w.localStorage.setItem('ccf_order_offer', JSON.stringify({ exp, ...offer }));
          if (popup) w.localStorage.setItem('ccf_claimed_discount', JSON.stringify({ exp, ...popup }));
        },
      });
      const text = dom.window.document.body.textContent;
      dom.window.close();
      return [/800\.00/.test(text), /900\.00/.test(text), /200(\.00)? off/.test(text)];
    };
    expect(total({ code: 'PRIYA200-K7QD', amt: 200, pid: '55' })).toEqual([true, false, true]);
    expect(total({ code: 'PRIYA200-K7QD', amt: 200, pid: '56' })).toEqual([false, false, false]);
    expect(total({ code: 'PRIYA200-K7QD', amt: 200 }, { code: 'POPUP10', pct: 10 })).toEqual([true, false, true]);
    expect(total({ code: 'PRIYA50-K7QD', amt: 50 }, { code: 'POPUP10', pct: 10 })).toEqual([false, true, false]);
    expect(total({ code: 'PRIYA200-K7QD', amt: 200, exp: 1 })).toEqual([false, false, false]);
  });

  it('embed=1 (inside the popup): no page background or outer card; checkout opens in the whole window', async () => {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20.79', quantity: '1', embed: '1' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    expect(html).toContain('<html lang="en" class="ccf-embed">');
    expect(html).toContain('.ccf-embed body { background: #fff;');
    expect(html).toContain('(window.top || window).location.href = url');
    const plain = await (await fetch(`${base}/apps/cartncodform/cod-form?${new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20.79' })}`)).text();
    expect(plain).toContain('<html lang="en">');
  });

  it('phase 51 design: − / + quantity updates the total and the order; labelled fields; new button and thank-you', async () => {
    const { JSDOM } = require('jsdom');
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20', quantity: '1' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    expect(html).toContain('<h1>Cash on Delivery</h1>');
    expect(html).not.toContain('class="shop"');
    const sent = [];
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      url: 'https://store.example/apps/cartncodform/cod-form',
      beforeParse(w) {
        w.fetch = (url, opts) => { sent.push({ url, body: JSON.parse(opts.body) }); return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) }); };
      },
    });
    const d = dom.window.document;
    const qty = d.getElementById('ccf-qty');
    expect(d.getElementById('qty-minus').disabled).toBe(true); // can't go below 1
    d.getElementById('qty-plus').click();
    d.getElementById('qty-plus').click();
    expect(qty.value).toBe('3');
    expect(d.getElementById('qty-minus').disabled).toBe(false);
    expect(d.getElementById('ccf-price-line').textContent).toMatch(/3 × |× 3/); // the total follows the stepper
    // every field has a label
    for (const id of ['ccf-name', 'ccf-phone', 'ccf-email', 'ccf-address', 'ccf-city', 'ccf-pincode']) {
      expect(d.querySelector(`label[for="${id}"]`)).not.toBeNull();
    }
    expect(d.getElementById('submit-btn').textContent).toBe('Place order · Pay on delivery');
    d.getElementById('ccf-name').value = 'Asha';
    d.getElementById('ccf-phone').value = '9825031847';
    d.getElementById('ccf-pincode').value = '380015';
    d.getElementById('ccf-address').value = 'Street 1';
    d.getElementById('cod-form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
    await new Promise((r) => setTimeout(r, 20));
    expect(sent[0].url).toBe('/apps/cartncodform/cod-order');
    expect(sent[0].body.quantity).toBe(3);
    expect(d.querySelector('.ok h2').textContent).toBe('Order placed!');
    expect(d.querySelector('.ok .tick svg')).not.toBeNull();
    dom.window.close();
  });

  it("the form's own script is valid JavaScript", async () => {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20.79', quantity: '2' });
    const html = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    // eslint-disable-next-line no-new-func
    for (const s of scripts) expect(() => new Function(s)).not.toThrow();
  });
});

describe('owner email money', () => {
  it('formats in the store currency', () => {
    expect(formatMoney(35.34, 'USD')).toBe('$35.34');
    expect(formatMoney(1499, 'INR')).toBe('₹1,499.00');
    expect(formatMoney(5, null)).toBe('₹5.00');
  });
  it('total and discount line: new orders, and old orders without a total', () => {
    const coded = { productPrice: 20.79, quantity: 2, total: 35.34, discount: { source: 'code', code: 'EMAIL_A', percent: 15, amount: 6.24 } };
    expect(codTotal(coded)).toBe(35.34);
    expect(codDiscountLine(coded)).toEqual({ label: 'Code EMAIL_A (15%)', amount: 6.24 });
    const old = { productPrice: 20.79, quantity: 2, tierDiscount: { percent: 10, amount: 4.16 } };
    expect(codTotal(old)).toBe(37.42);
    expect(codDiscountLine(old)).toEqual({ label: 'Quantity discount (10%)', amount: 4.16 });
    expect(codDiscountLine({ productPrice: 5, quantity: 1 })).toBeNull();
  });
});
