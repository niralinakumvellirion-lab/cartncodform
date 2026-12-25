'use strict';

/**
 * Partial COD (phase 111; phase AR9: the advance is paid at Shopify checkout).
 * utils/partialCod.js, the admin routes, POST /cod-order with "Pay advance" (services/advanceCheckout.js),
 * orders/create for the advance order, the poller's order edit (codShopifyOrder.runAdvanceEdit), the
 * clean-up of unpaid checkouts and the COD form. Real in-memory MongoDB; Shopify and auth are replaced.
 */

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../middleware/requireOwner', () => {
  const Store = require('../models/Store');
  const owner = async (req, res, next) => {
    req.store = await Store.findOne({ shopDomain: req.params.shopDomain });
    if (!req.store) return res.status(404).json({ error: 'Store not found' });
    return next();
  };
  return {
    requireAuth: (req, _res, next) => next(),
    requireStoreOwner: owner,
    requireStoreOwnerAnyPlan: owner,
    requireNotSuspended: (_req, _res, next) => next(),
  };
});
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
// Phase AR9d: the payment customization is checked in its own suite (hideCodCustomization.test.js).
jest.mock('../services/hideCodCustomization', () => ({ ensureHideCod: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({
  ...jest.requireActual('../utils/email'),
  sendNewCodOrderEmail: jest.fn(),
}));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));
jest.mock('../services/whatsappAutomation', () => ({
  ...jest.requireActual('../services/whatsappAutomation'),
  queueOrderConfirmation: jest.fn(async () => ({ queued: true })),
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const PartialCod = require('../models/PartialCod');
const AdvanceCheckout = require('../models/AdvanceCheckout');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { fetchShopInfo } = require('../utils/shopify');
const { _lastRecheck } = require('../utils/storeCurrency');
const { sendNewCodOrderEmail } = require('../utils/email');
const { queueOrderConfirmation } = require('../services/whatsappAutomation');
const { ensureHideCod } = require('../services/hideCodCustomization');
const pc = require('../utils/partialCod');
const adv = require('../services/advanceCheckout');
const cso = require('../services/codShopifyOrder');

const SHOP = 'pc-shop.myshopify.com';
const PID = '111';
const VID = '222';
const INVOICE = `https://${SHOP}/12345/invoices/abc`;
const ORDER_GID = 'gid://shopify/Order/9001';

let mongod;
let server;
let base;
let calls;
let plus;
let draftReply;
let orderState;
let addVariantReply;
let commitReply;
let deleteReply;

const ON = { enabled: true, advanceType: 'fixed', value: 99, maxAdvance: 0, mustAbove: 0 };
const starter = (over = {}) => Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: 'starter', currencyCode: 'INR', ...over });
const settings = (over = {}) => PartialCod.create({ shopDomain: SHOP, ...ON, ...over });
const opsCalled = () => calls.map((c) => c.op);
const call = (op) => calls.find((c) => c.op === op);

async function req(method, path, body, { signature = 'valid' } = {}) {
  const q = path.startsWith('/apps/') ? `?${new URLSearchParams({ shop: SHOP, signature })}` : '';
  const r = await fetch(`${base}${path}${q}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch (_) { json = { text }; }
  return { status: r.status, body: json };
}
const order = (over = {}) => req('POST', '/apps/cartncodform/cod-order', {
  shopDomain: SHOP, name: 'Asha Patel', phone: '9825031847', pincode: '380015', address: 'Street 1',
  productName: 'Choli', productPrice: 1000, quantity: 1, productId: PID, variantId: VID, ...over,
});

const ADVANCE_LINE = { id: 'gid://shopify/CalculatedLineItem/1', title: cso.ADVANCE_TITLE, quantity: 1, variant: null };
const paidOrderState = () => ({
  id: ORDER_GID, name: '#1005', legacyResourceId: '9001', cancelledAt: null,
  totalPriceSet: { shopMoney: { amount: '99.00' } },
  lineItems: { nodes: [{ title: cso.ADVANCE_TITLE, currentQuantity: 1, variant: null }] },
});

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), CodOrder.init(), PartialCod.init(), AdvanceCheckout.init()]);
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  app.use('/api/partial-cod', require('../routes/partialCod'));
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
  pc._resetRateLimits();
  _lastRecheck.clear();
  fetchShopInfo.mockImplementation(async () => ({ currencyCode: null })); // Shopify gives no currency: the saved one
  calls = [];
  plus = false;
  draftReply = () => ({ draftOrder: { id: 'gid://shopify/DraftOrder/77', invoiceUrl: INVOICE }, userErrors: [] });
  orderState = paidOrderState();
  addVariantReply = () => ({ calculatedLineItem: { id: 'gid://shopify/CalculatedLineItem/2' }, userErrors: [] });
  commitReply = () => ({
    order: { id: ORDER_GID, name: '#1005', legacyResourceId: '9001', totalPriceSet: { shopMoney: { amount: '1000.00' } } },
    userErrors: [],
  });
  deleteReply = () => ({ deletedId: 'gid://shopify/DraftOrder/77', userErrors: [] });
  shopifyGraphQL.mockImplementation(async (_s, _t, query, vars) => {
    const op = (/(?:query|mutation)\s+(\w+)/.exec(query) || [])[1] || '';
    calls.push({ op, vars });
    if (query.includes('productVariant(')) {
      return { productVariant: { id: vars.id, price: '1000.00', availableForSale: true, product: { id: `gid://shopify/Product/${PID}`, handle: 'choli' } } };
    }
    switch (op) {
      case 'CcfShopPlan': return { shop: { plan: { shopifyPlus: plus } } };
      case 'CcfAdvanceDraft': return { draftOrderCreate: draftReply(vars.input) };
      case 'CcfAdvanceDraftDelete': return { draftOrderDelete: deleteReply() };
      case 'CcfAdvanceOrder': return { order: orderState };
      case 'CcfEditBegin':
        return { orderEditBegin: { calculatedOrder: { id: 'gid://shopify/CalculatedOrder/5', lineItems: { nodes: [ADVANCE_LINE] } }, userErrors: [] } };
      case 'CcfEditAddVariant': return { orderEditAddVariant: addVariantReply() };
      case 'CcfEditAddCustom': return { orderEditAddCustomItem: { calculatedLineItem: { id: 'gid://shopify/CalculatedLineItem/3' }, userErrors: [] } };
      case 'CcfEditDiscount': return { orderEditAddLineItemDiscount: { userErrors: [] } };
      case 'CcfEditRemove': return { orderEditSetQuantity: { userErrors: [] } };
      case 'CcfEditCommit': return { orderEditCommit: commitReply() };
      default: throw new Error(`unexpected query ${op}`);
    }
  });
  await Promise.all([Store, CodOrder, PartialCod, AdvanceCheckout].map((m) => m.deleteMany({})));
});
afterEach(() => jest.restoreAllMocks());

describe('settings checks', () => {
  it('a full valid form is accepted', () => {
    expect(pc.sanitizeSettings(ON)).toEqual({ ok: true, settings: ON });
  });

  it('old Razorpay fields in the form are ignored', () => {
    const r = pc.sanitizeSettings({ ...ON, keyId: 'rzp_test_AbCdEf123456', keySecret: 'whatever' });
    expect(r.settings).toEqual(ON);
  });

  it.each([
    ['enabled not a boolean', { enabled: 'yes' }],
    ['unknown type', { advanceType: 'bogus' }],
    ['percent over 90', { advanceType: 'percent', value: 91 }],
    ['fixed not whole', { value: 99.5 }],
    ['fixed below 1', { value: 0 }],
    ['negative top limit', { maxAdvance: -1 }],
    ['must-above not a number', { mustAbove: 'abc' }],
  ])('refused: %s', (_n, over) => {
    expect(pc.sanitizeSettings({ ...ON, ...over }).ok).toBe(false);
  });

  it('public settings carry only the advance rules', () => {
    expect(pc.publicSettings({ ...ON, keyId: 'rzp_test_x', keySecretEnc: 'x.y.z' })).toEqual(ON);
  });
});

describe('advance maths', () => {
  it.each([
    [{ advanceType: 'fixed', value: 99 }, 1000, 99],
    [{ advanceType: 'fixed', value: 99 }, 80, 0], // would cover the whole order
    [{ advanceType: 'fixed', value: 99 }, 99, 0],
    [{ advanceType: 'percent', value: 10 }, 1555, 155], // rounded down to whole units
    [{ advanceType: 'percent', value: 10, maxAdvance: 500 }, 10000, 500],
    [{ advanceType: 'percent', value: 10 }, 5, 0], // under 1
  ])('%j on %d -> %d', (s, total, want) => {
    expect(pc.computeAdvance(s, total)).toBe(want);
  });

  it('a must only at or above the amount', () => {
    const s = { advanceType: 'fixed', value: 99, mustAbove: 2000 };
    expect(pc.advanceRequired(s, 1999)).toBe(false);
    expect(pc.advanceRequired(s, 2000)).toBe(true);
    expect(pc.advanceRequired({ ...s, mustAbove: 0 }, 5000)).toBe(false);
  });

  it('a Shopify deposit is 1-99 % of the order', () => {
    expect(adv.depositPercent(99, 1000)).toBe(9.9);
    expect(adv.depositPercent(1, 1000)).toBeNull(); // 0.1 %
    expect(adv.depositPercent(0, 1000)).toBeNull();
  });
});

describe('admin routes', () => {
  it('GET returns the rules and the store currency, no keys', async () => {
    await starter({ currencyCode: 'USD' });
    await settings();
    await PartialCod.collection.updateOne({ shopDomain: SHOP }, { $set: { keyId: 'rzp_test_AbCdEf123456', keySecretEnc: 'a.b.c' } });
    const r = await req('GET', `/api/partial-cod/${SHOP}`);
    expect(r.status).toBe(200);
    expect(r.body.settings).toEqual(ON);
    expect(r.body.currency).toBe('USD');
    expect(JSON.stringify(r.body)).not.toMatch(/rzp_|a\.b\.c|keySecret/);
  });

  it('PUT saves the rules and deletes old Razorpay keys', async () => {
    await starter();
    await settings({ enabled: false });
    await PartialCod.collection.updateOne({ shopDomain: SHOP }, { $set: { keyId: 'rzp_test_AbCdEf123456', keySecretEnc: 'a.b.c' } });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, { ...ON, value: 149 });
    expect(r.status).toBe(200);
    expect(r.body.settings.value).toBe(149);
    const raw = await PartialCod.collection.findOne({ shopDomain: SHOP });
    expect(raw.keyId).toBeUndefined();
    expect(raw.keySecretEnc).toBeUndefined();
  });

  it('Free plan cannot turn it on', async () => {
    await starter({ plan: 'free', planTier: null });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, ON);
    expect(r.status).toBe(402);
  });

  it('a store selling in another currency can turn it on (Shopify checkout takes any currency)', async () => {
    await starter({ currencyCode: 'USD' });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, ON);
    expect(r.status).toBe(200);
    expect(r.body.settings.enabled).toBe(true);
  });

  it('clearRazorpayKeys removes the old keys from every store', async () => {
    await PartialCod.collection.insertMany([
      { shopDomain: 'a.myshopify.com', enabled: true, keyId: 'rzp_live_x', keySecretEnc: 'e1' },
      { shopDomain: 'b.myshopify.com', enabled: false, keySecretEnc: 'e2' },
      { shopDomain: 'c.myshopify.com', enabled: false },
    ]);
    expect(await pc.clearRazorpayKeys()).toBe(2);
    const left = await PartialCod.collection.find({ $or: [{ keyId: { $exists: true } }, { keySecretEnc: { $exists: true } }] }).toArray();
    expect(left).toHaveLength(0);
  });
});

describe('POST /cod-order with "Pay advance"', () => {
  it('makes a Shopify checkout for the advance from the Shopify price; no COD order yet', async () => {
    await starter();
    await settings();
    const r = await order({ payAdvance: true, productPrice: 1 }); // the browser's price is ignored
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, checkoutUrl: INVOICE, advance: 99, total: 1000, due: 901 });

    const input = call('CcfAdvanceDraft').vars.input;
    expect(input.lineItems).toEqual([{
      title: cso.ADVANCE_TITLE,
      originalUnitPriceWithCurrency: { amount: '99.00', currencyCode: 'INR' },
      quantity: 1, requiresShipping: true, taxable: false,
    }]);
    expect(input.shippingLine).toEqual({ title: 'Free shipping', priceWithCurrency: { amount: '0.00', currencyCode: 'INR' } });
    expect(input.tags).toEqual(['COD', 'CartnCodForm', 'Partial COD']);
    expect(input.appliedDiscount).toBeUndefined();
    expect(input.deposit).toBeUndefined();
    expect(input.shippingAddress).toMatchObject({ zip: '380015', provinceCode: 'GJ', countryCode: 'IN', phone: '+919825031847' });
    expect(input.note).toContain('Part payment');
    // Phase AR9c: no customer linked, or the checkout refuses any contact but that customer's.
    expect(input).not.toHaveProperty('phone');
    expect(input).not.toHaveProperty('email');
    expect(input).not.toHaveProperty('customerId');
    expect(input).not.toHaveProperty('purchasingEntity');

    const row = await AdvanceCheckout.findOne({}).lean();
    expect(input.customAttributes).toEqual([{ key: '_ccf_advance', value: String(row._id) }]);
    expect(row).toMatchObject({ mode: 'edit', advance: 99, total: 1000, draftOrderId: 'gid://shopify/DraftOrder/77', usedAt: null });
    expect(row.order).toMatchObject({ productPrice: 1000, quantity: 1, variantId: VID, productId: PID, total: 1000 });
    expect(await CodOrder.countDocuments()).toBe(0);
    expect(sendNewCodOrderEmail).not.toHaveBeenCalled();
  });

  it('phase AR9c: an email on the form links no customer either; the COD order still gets it', async () => {
    await starter();
    await settings();
    const r = await order({ payAdvance: true, email: 'asha@example.com' });
    expect(r.status).toBe(200);
    const input = call('CcfAdvanceDraft').vars.input;
    expect(input).not.toHaveProperty('email');
    expect(input).not.toHaveProperty('phone');
    const row = await AdvanceCheckout.findOne({}).lean();
    expect(row).toMatchObject({ phone: '9825031847', email: 'asha@example.com' });
    expect(row.order).toMatchObject({ phone: '9825031847', email: 'asha@example.com' });
  });

  it('phase W3c: the WhatsApp tick on an advance order records consent before the checkout link is sent', async () => {
    const WhatsAppAccount = require('../models/WhatsAppAccount');
    const { upsertProfile } = require('../services/profileService');
    await starter();
    await settings();
    await WhatsAppAccount.create({ shopDomain: SHOP, status: 'connected' });
    try {
      upsertProfile.mockClear();
      const r = await order({ payAdvance: true, whatsappConsent: true });
      expect(r.status).toBe(200);
      expect(r.body.checkoutUrl).toBe(INVOICE);
      expect(upsertProfile).toHaveBeenCalledTimes(1);
      expect(upsertProfile.mock.calls[0][2]).toMatchObject({
        'channels.whatsapp.phone': '+919825031847',
        'channels.whatsapp.source': 'cod',
      });
      expect(upsertProfile.mock.calls[0][2]['channels.whatsapp.consentedAt']).toBeInstanceOf(Date);
    } finally {
      await WhatsAppAccount.deleteMany({});
    }
  });

  it('a Shopify Plus store gets the product with a Shopify deposit', async () => {
    plus = true;
    await starter();
    await settings();
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(200);
    const input = call('CcfAdvanceDraft').vars.input;
    expect(input.lineItems).toEqual([{ variantId: `gid://shopify/ProductVariant/${VID}`, quantity: 1 }]);
    expect(input.deposit).toEqual({ percentage: 9.9 });
    expect(input).not.toHaveProperty('phone'); // phase AR9c: no customer on the deposit checkout either
    expect((await AdvanceCheckout.findOne({}).lean()).mode).toBe('deposit');
    const store = await Store.findOne({ shopDomain: SHOP }).lean();
    expect(store.shopifyPlus).toBe(true);
    expect(store.shopifyPlusCheckedAt).toBeTruthy();
  });

  it('Plus but Shopify refuses the deposit -> the advance line', async () => {
    plus = true;
    draftReply = (input) => (input.deposit
      ? { draftOrder: null, userErrors: [{ field: ['deposit'], message: 'Deposits are not available' }] }
      : { draftOrder: { id: 'gid://shopify/DraftOrder/78', invoiceUrl: INVOICE }, userErrors: [] });
    await starter();
    await settings();
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(200);
    expect(opsCalled().filter((o) => o === 'CcfAdvanceDraft')).toHaveLength(2);
    expect((await AdvanceCheckout.findOne({}).lean()).mode).toBe('edit');
  });

  it('the plan answer is kept for a day', async () => {
    await starter({ shopifyPlus: false, shopifyPlusCheckedAt: new Date() });
    await settings();
    await order({ payAdvance: true });
    expect(opsCalled()).not.toContain('CcfShopPlan');
  });

  it('Shopify refuses the draft -> a plain error, nothing kept', async () => {
    draftReply = () => ({ draftOrder: null, userErrors: [{ field: ['shippingLine'], message: 'is invalid' }] });
    await starter();
    await settings();
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(502);
    expect(r.body).toMatchObject({ success: false, code: 'ADVANCE_UNAVAILABLE' });
    expect(await AdvanceCheckout.countDocuments()).toBe(0);
    expect(await CodOrder.countDocuments()).toBe(0);
  });

  it('Partial COD off -> "Pay advance" is refused', async () => {
    await starter();
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('ADVANCE_UNAVAILABLE');
    expect(opsCalled()).not.toContain('CcfAdvanceDraft');
  });

  it('an order that must pay the advance cannot skip it', async () => {
    await starter();
    await settings({ mustAbove: 500 });
    const r = await order();
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('ADVANCE_REQUIRED');
    expect(await CodOrder.countDocuments()).toBe(0);
  });

  it('Pay all on delivery: the order is saved as before, no advance', async () => {
    await starter();
    await settings();
    const r = await order();
    expect(r.status).toBe(201);
    const saved = await CodOrder.findOne({}).lean();
    expect(saved.advance.amount).toBe(0);
    expect(saved.shopify).toMatchObject({ status: 'pending', mode: '' });
  });
});

describe('orders/create for an advance checkout', () => {
  async function checkout(mode = 'edit') {
    await starter();
    await settings();
    await order({ payAdvance: true });
    if (mode !== 'edit') await AdvanceCheckout.updateOne({}, { $set: { mode } });
    return AdvanceCheckout.findOne({}).lean();
  }
  const shopifyOrder = (row, over = {}) => ({
    id: 9001, admin_graphql_api_id: ORDER_GID, name: '#1005', total_price: '99.00', total_outstanding: '0.00',
    financial_status: 'paid', note_attributes: [{ name: '_ccf_advance', value: String(row._id) }], ...over,
  });

  it('a paid advance becomes the COD order; the WhatsApp confirmation waits for the edit', async () => {
    const row = await checkout();
    await Store.updateOne({ shopDomain: SHOP }, { $set: { ownerEmail: 'owner@example.com' } });
    const r = await adv.handleAdvanceOrder(SHOP, shopifyOrder(row));
    expect(r).toEqual({ held: true });
    const saved = await CodOrder.findOne({}).lean();
    expect(saved).toMatchObject({
      name: 'Asha Patel', total: 1000, quantity: 1, productPrice: 1000, status: 'pending',
      advance: { amount: 99 },
      shopify: { status: 'pending', mode: 'edit', orderId: ORDER_GID, orderNumber: '9001', orderName: '#1005' },
    });
    const used = await AdvanceCheckout.findById(row._id).lean();
    expect(used).toMatchObject({ order: null, phone: '', email: '', codOrderId: saved._id });
    await new Promise((res) => setTimeout(res, 50));
    expect(sendNewCodOrderEmail).toHaveBeenCalledWith(
      expect.objectContaining({ advance: expect.objectContaining({ amount: 99 }) }), 'owner@example.com', { currency: 'INR' }
    );
  });

  it('Shopify sending the webhook again makes no second order', async () => {
    const row = await checkout();
    await adv.handleAdvanceOrder(SHOP, shopifyOrder(row));
    expect(await adv.handleAdvanceOrder(SHOP, shopifyOrder(row))).toEqual({ held: true });
    expect(await CodOrder.countDocuments()).toBe(1);
  });

  it('Cash on Delivery chosen at checkout -> no advance paid', async () => {
    const row = await checkout();
    await adv.handleAdvanceOrder(SHOP, shopifyOrder(row, { financial_status: 'pending', total_outstanding: '99.00' }));
    expect((await CodOrder.findOne({}).lean()).advance.amount).toBe(0);
  });

  it('a Plus deposit order is done at once and confirmed as usual', async () => {
    const row = await checkout('deposit');
    const r = await adv.handleAdvanceOrder(SHOP, shopifyOrder(row, { total_price: '1000.00', total_outstanding: '901.00', financial_status: 'partially_paid' }));
    expect(r).toEqual({ held: false });
    expect((await CodOrder.findOne({}).lean())).toMatchObject({ advance: { amount: 99 }, shopify: { status: 'created', mode: 'deposit', total: 1000 } });
  });

  it('another shop or no attribute -> nothing', async () => {
    const row = await checkout();
    expect(await adv.handleAdvanceOrder('other.myshopify.com', shopifyOrder(row))).toEqual({ held: false });
    expect(await adv.handleAdvanceOrder(SHOP, shopifyOrder(row, { note_attributes: [] }))).toEqual({ held: false });
    expect(await CodOrder.countDocuments()).toBe(0);
  });
});

describe('poller: the advance order edit', () => {
  async function editOrder(over = {}) {
    await starter();
    return CodOrder.create({
      shopDomain: SHOP, name: 'Asha Patel', phone: '9825031847', address: 'Street 1', pincode: '380015',
      productName: 'Choli', productPrice: 1000, quantity: 1, productId: PID, variantId: VID, total: 1000,
      advance: { amount: 99 }, status: 'pending',
      shopify: { status: 'pending', mode: 'edit', orderId: ORDER_GID, orderNumber: '9001', orderName: '#1005', nextTryAt: new Date(0) },
      ...over,
    });
  }

  it('swaps the advance line for the product, quietly, then sends the confirmation', async () => {
    await editOrder({ discount: { source: 'code', code: 'SAVE10', percent: 10, amount: 100 }, total: 900 });
    const out = await cso.processCodShopifyOrders();
    expect(out.created).toBe(1);
    expect(opsCalled()).toEqual(['CcfAdvanceOrder', 'CcfEditBegin', 'CcfEditAddVariant', 'CcfEditDiscount', 'CcfEditRemove', 'CcfEditCommit']);
    expect(call('CcfEditAddVariant').vars).toEqual({ id: 'gid://shopify/CalculatedOrder/5', variantId: `gid://shopify/ProductVariant/${VID}`, quantity: 1 });
    expect(call('CcfEditDiscount').vars.discount).toEqual({ fixedValue: { amount: '100.00', currencyCode: 'INR' }, description: 'SAVE10' });
    expect(call('CcfEditRemove').vars.lineItemId).toBe(ADVANCE_LINE.id);
    expect(call('CcfEditCommit').vars.staffNote).toMatch(/advance was paid\. Collect ₹801\.00/);
    const saved = await CodOrder.findOne({}).lean();
    expect(saved.shopify).toMatchObject({ status: 'created', total: 1000, error: '' });
    expect(queueOrderConfirmation).toHaveBeenCalledWith(SHOP, expect.objectContaining({ id: '9001', name: '#1005', total_price: '1000.00', phone: '9825031847' }));
    // Phase 182: the message can show the product and what is left to pay.
    const sent = queueOrderConfirmation.mock.calls[0][1];
    expect(sent.line_items[0].title).toBeTruthy();
    expect(sent.cod_payment).toEqual({ paid: 99, due: 801 });
  });

  it('more than one item: the discount is a percent of the line', async () => {
    const o = await editOrder({ quantity: 3, total: 2700, discount: { source: 'tier', percent: 10, amount: 300 } });
    expect(cso.editDiscount(o.toObject(), 'INR')).toEqual({ percentValue: 10, description: 'Quantity discount' });
  });

  it('advance not paid: the note says to collect it all', () => {
    expect(cso.editStaffNote({ total: 1000, advance: { amount: 0 } }, 'INR')).toMatch(/not paid online.*Collect ₹1,000\.00/);
  });

  it('already edited (a lost reply) -> no second edit', async () => {
    orderState = { ...paidOrderState(), lineItems: { nodes: [
      { title: cso.ADVANCE_TITLE, currentQuantity: 0, variant: null },
      { title: 'Choli', currentQuantity: 1, variant: { id: `gid://shopify/ProductVariant/${VID}` } },
    ] } };
    await editOrder();
    await cso.processCodShopifyOrders();
    expect(opsCalled()).toEqual(['CcfAdvanceOrder']);
    expect((await CodOrder.findOne({}).lean()).shopify.status).toBe('created');
  });

  it('the variant is gone -> a custom item at the form price', async () => {
    addVariantReply = () => ({ calculatedLineItem: null, userErrors: [{ field: ['variantId'], message: 'not found' }] });
    await editOrder();
    await cso.processCodShopifyOrders();
    expect(call('CcfEditAddCustom').vars).toMatchObject({ title: 'Choli', quantity: 1, price: { amount: '1000.00', currencyCode: 'INR' } });
    expect((await CodOrder.findOne({}).lean()).shopify.status).toBe('created');
  });

  it('a cancelled order is left alone', async () => {
    orderState = { ...paidOrderState(), cancelledAt: '2026-12-18T10:00:00Z' };
    await editOrder();
    await cso.processCodShopifyOrders();
    expect(opsCalled()).toEqual(['CcfAdvanceOrder']);
    expect((await CodOrder.findOne({}).lean()).shopify).toMatchObject({ status: 'skipped', error: 'cancelled' });
  });

  it('Shopify refusing the commit -> failed, tried again later', async () => {
    commitReply = () => ({ order: null, userErrors: [{ field: ['id'], message: 'nope' }] });
    await editOrder();
    await cso.processCodShopifyOrders();
    const s = (await CodOrder.findOne({}).lean()).shopify;
    expect(s).toMatchObject({ status: 'failed', error: 'invalid', attempts: 1 });
    expect(s.nextTryAt).toBeTruthy();
    expect(queueOrderConfirmation).not.toHaveBeenCalled();
  });

  it('no write_order_edits permission -> permission', () => {
    expect(cso.classify(new Error('GraphQL error: [{"message":"Access denied for orderEditBegin field. Required access: `write_order_edits`"}]'))).toBe('permission');
  });
});

describe('unpaid advance checkouts', () => {
  it('after a day the draft order is deleted and the row removed; newer and used rows stay', async () => {
    await starter();
    const now = new Date('2026-12-20T10:00:00Z');
    const old = new Date(now.getTime() - 25 * 3600e3);
    await AdvanceCheckout.create([
      { shopDomain: SHOP, advance: 99, total: 1000, draftOrderId: 'gid://shopify/DraftOrder/1', createdAt: old },
      { shopDomain: SHOP, advance: 99, total: 1000, draftOrderId: 'gid://shopify/DraftOrder/2', createdAt: new Date(now.getTime() - 3600e3) },
      { shopDomain: SHOP, advance: 99, total: 1000, draftOrderId: 'gid://shopify/DraftOrder/3', createdAt: old, usedAt: old },
    ]);
    expect(await adv.cleanupAbandoned(now)).toEqual({ deleted: 1, failed: 0 });
    expect(call('CcfAdvanceDraftDelete').vars).toEqual({ input: { id: 'gid://shopify/DraftOrder/1' } });
    expect((await AdvanceCheckout.find({}).lean()).map((r) => r.draftOrderId).sort()).toEqual(['gid://shopify/DraftOrder/2', 'gid://shopify/DraftOrder/3']);
  });

  it('Shopify refuses the delete -> kept and counted', async () => {
    deleteReply = () => ({ deletedId: null, userErrors: [{ field: ['id'], message: 'cannot delete' }] });
    await starter();
    const now = new Date();
    await AdvanceCheckout.create({ shopDomain: SHOP, advance: 99, total: 1000, draftOrderId: 'gid://shopify/DraftOrder/1', createdAt: new Date(now.getTime() - 25 * 3600e3) });
    expect(await adv.cleanupAbandoned(now)).toEqual({ deleted: 0, failed: 1 });
    expect((await AdvanceCheckout.findOne({}).lean()).cleanupTries).toBe(1);
  });

  it('customers/redact removes the shopper\'s unpaid checkouts', async () => {
    await AdvanceCheckout.create([
      { shopDomain: SHOP, advance: 99, total: 1000, phone: '9825031847' },
      { shopDomain: SHOP, advance: 99, total: 1000, email: 'a@example.com' },
      { shopDomain: SHOP, advance: 99, total: 1000, phone: '9000000000' },
    ]);
    expect(await adv.redactCustomer(SHOP, { phone: '9825031847', email: 'a@example.com' })).toBe(2);
  });
});

describe('logs carry no shopper details', () => {
  it('a full advance order, webhook and edit log nothing personal', async () => {
    await starter();
    await settings();
    await order({ payAdvance: true });
    const row = await AdvanceCheckout.findOne({}).lean();
    await adv.handleAdvanceOrder(SHOP, { id: 9001, admin_graphql_api_id: ORDER_GID, name: '#1005', total_price: '99.00', total_outstanding: '0.00', note_attributes: [{ name: '_ccf_advance', value: String(row._id) }] });
    await CodOrder.updateOne({}, { $set: { 'shopify.nextTryAt': new Date(0) } });
    await cso.processCodShopifyOrders();
    const logged = [console.log, console.warn, console.error].flatMap((f) => f.mock.calls.flat()).join('\n');
    expect(logged).not.toMatch(/Asha|9825031847|Street 1/);
  });
});

describe('COD form page', () => {
  async function html() {
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000', productId: PID });
    const r = await fetch(`${base}/apps/cartncodform/cod-form?${q}`);
    return r.text();
  }

  it('carries the advance rules; no Razorpay', async () => {
    await starter();
    await settings({ mustAbove: 2000 });
    const h = await html();
    expect(h).toContain('"partial":{"advanceType":"fixed","value":99,"maxAdvance":0,"mustAbove":2000}');
    expect(h).toContain('id="ccf-pc"');
    expect(h).toContain('orderBody.payAdvance = true');
    expect(h).toContain('result.body.checkoutUrl');
    expect(h).not.toMatch(/razorpay/i);
  });

  it('off -> partial is null', async () => {
    await starter();
    const h = await html();
    expect(h).toContain('"partial":null');
  });

  it('the inline script still parses', async () => {
    await starter();
    await settings();
    const h = await html();
    const m = /<script>([\s\S]*?)<\/script>/.exec(h);
    expect(() => new Function(m[1])).not.toThrow(); // eslint-disable-line no-new-func
  });
});

describe('Phase AR9b — a store currency changed after install is asked from Shopify again', () => {
  const usdAgain = () => fetchShopInfo.mockImplementation(async () => ({ currencyCode: 'USD' }));
  const saved = async () => (await Store.findOne({ shopDomain: SHOP }).lean()).currencyCode;

  it('the COD form shows the store\'s current currency and saves it', async () => {
    await starter({ currencyCode: 'INR' });
    await settings();
    usdAgain();
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20', productId: PID });
    const h = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    expect(h).toContain('"currency":"USD"');
    expect(fetchShopInfo).toHaveBeenCalledWith(SHOP, 'offline-tok', { timeout: 2500 });
    expect(await saved()).toBe('USD');
  });

  it('the advance checkout is made in the current currency', async () => {
    await starter({ currencyCode: 'INR' });
    await settings();
    usdAgain();
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(200);
    const input = call('CcfAdvanceDraft').vars.input;
    expect(input.lineItems[0].originalUnitPriceWithCurrency).toEqual({ amount: '99.00', currencyCode: 'USD' });
    expect(input.shippingLine.priceWithCurrency.currencyCode).toBe('USD');
    expect(await saved()).toBe('USD');
  });

  it('the advance order edit uses the current currency', async () => {
    await starter({ currencyCode: 'INR' });
    await CodOrder.create({
      shopDomain: SHOP, name: 'Asha Patel', phone: '9825031847', address: 'Street 1', pincode: '380015',
      productName: 'Choli', productPrice: 1000, quantity: 1, productId: PID, variantId: VID, total: 900,
      discount: { source: 'code', code: 'SAVE10', percent: 10, amount: 100 }, advance: { amount: 99 }, status: 'pending',
      shopify: { status: 'pending', mode: 'edit', orderId: ORDER_GID, orderNumber: '9001', orderName: '#1005', nextTryAt: new Date(0) },
    });
    usdAgain();
    expect((await cso.processCodShopifyOrders()).created).toBe(1);
    expect(call('CcfEditDiscount').vars.discount.fixedValue.currencyCode).toBe('USD');
    expect(call('CcfEditCommit').vars.staffNote).toContain('$801.00');
  });

  it('the Partial COD settings page returns the current currency', async () => {
    await starter({ currencyCode: 'INR' });
    usdAgain();
    const r = await req('GET', `/api/partial-cod/${SHOP}`);
    expect(r.body.currency).toBe('USD');
  });

  it('asked at most once every 5 minutes per store', async () => {
    await starter({ currencyCode: 'INR' });
    await settings();
    usdAgain();
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20', productId: PID });
    await fetch(`${base}/apps/cartncodform/cod-form?${q}`);
    await order({ payAdvance: true });
    await req('GET', `/api/partial-cod/${SHOP}`);
    expect(fetchShopInfo).toHaveBeenCalledTimes(1);
  });

  it('an uninstalled store\'s form asks nothing and keeps the saved currency', async () => {
    await starter({ currencyCode: 'INR', subscriptionStatus: 'uninstalled' });
    usdAgain();
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '20', productId: PID });
    const h = await (await fetch(`${base}/apps/cartncodform/cod-form?${q}`)).text();
    expect(h).toContain('"currency":"INR"');
    expect(fetchShopInfo).not.toHaveBeenCalled();
  });

  it('Shopify not answering keeps the saved currency', async () => {
    await starter({ currencyCode: 'INR' });
    await settings();
    fetchShopInfo.mockImplementation(async () => ({ currencyCode: null }));
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(200);
    expect(call('CcfAdvanceDraft').vars.input.lineItems[0].originalUnitPriceWithCurrency.currencyCode).toBe('INR');
  });
});

describe('Phase AR9d — Cash on Delivery hidden on the advance checkout', () => {
  it('"Pay advance" turns the payment customization on with the checkout token, without waiting for it', async () => {
    await starter();
    await settings();
    let release;
    ensureHideCod.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; })); // never answers in time
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(200);
    expect(r.body.checkoutUrl).toBe(INVOICE);
    expect(ensureHideCod).toHaveBeenCalledTimes(1);
    const [store, opts] = ensureHideCod.mock.calls[0];
    expect(store.shopDomain).toBe(SHOP);
    await expect(opts.getToken()).resolves.toBe('offline-tok'); // the token start() already has
    release(null);
  });

  it('a failing check does not stop the checkout', async () => {
    await starter();
    await settings();
    ensureHideCod.mockImplementationOnce(async () => { throw new Error('boom'); });
    const r = await order({ payAdvance: true });
    expect(r.status).toBe(200);
    expect(r.body.checkoutUrl).toBe(INVOICE);
  });

  it('settings: turning Partial COD on (or opening it while on) checks it; off does not', async () => {
    await starter();
    await settings({ enabled: false });
    await req('GET', `/api/partial-cod/${SHOP}`);
    await req('PUT', `/api/partial-cod/${SHOP}`, { ...ON, enabled: false });
    expect(ensureHideCod).not.toHaveBeenCalled();
    await req('PUT', `/api/partial-cod/${SHOP}`, ON);
    expect(ensureHideCod).toHaveBeenCalledTimes(1);
    await req('GET', `/api/partial-cod/${SHOP}`);
    expect(ensureHideCod).toHaveBeenCalledTimes(2);
    expect(ensureHideCod.mock.calls[1][0].shopDomain).toBe(SHOP);
  });

  it('a failing check does not fail the settings save', async () => {
    await starter();
    ensureHideCod.mockImplementationOnce(async () => { throw new Error('boom'); });
    const r = await req('PUT', `/api/partial-cod/${SHOP}`, ON);
    expect(r.status).toBe(200);
  });
});

describe('Phase 112 — "Live on your store"', () => {
  const { markCodFormSeen, EVERY_MS } = require('../utils/codFormSeen');

  it('opening the COD form on the store saves the time; the settings page returns it', async () => {
    await starter();
    expect((await req('GET', `/api/partial-cod/${SHOP}`)).body.codFormSeenAt).toBeNull();
    const q = new URLSearchParams({ shop: SHOP, signature: 'valid', productName: 'Choli', price: '1000', productId: PID });
    await fetch(`${base}/apps/cartncodform/cod-form?${q}`).then((r) => r.text());
    await new Promise((r) => setTimeout(r, 50)); // saved without waiting
    const seen = (await req('GET', `/api/partial-cod/${SHOP}`)).body.codFormSeenAt;
    expect(seen).toBeTruthy();
  });

  it('a bad signature does not count', async () => {
    await starter();
    const q = new URLSearchParams({ shop: SHOP, signature: 'bad', productName: 'Choli', price: '1000' });
    await fetch(`${base}/apps/cartncodform/cod-form?${q}`).then((r) => r.text());
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).codFormSeenAt).toBeNull();
  });

  it('saved at most once an hour', async () => {
    await starter();
    const t0 = new Date('2026-12-16T10:00:00Z');
    expect(await markCodFormSeen(SHOP, t0)).toBe(true);
    expect(await markCodFormSeen(SHOP, new Date(t0.getTime() + 10 * 60 * 1000))).toBe(false);
    expect(await markCodFormSeen(SHOP, new Date(t0.getTime() + EVERY_MS + 1000))).toBe(true);
    expect(await markCodFormSeen('not a shop')).toBe(false);
  });
});

describe('Phase 112c — /cod-seen ping from the COD button block', () => {
  it('signed: saves the time; unsigned: 403 and nothing saved', async () => {
    await starter();
    const bad = await fetch(`${base}/apps/cartncodform/cod-seen?${new URLSearchParams({ shop: SHOP, signature: 'bad' })}`);
    expect(bad.status).toBe(403);
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).codFormSeenAt).toBeNull();
    const ok = await fetch(`${base}/apps/cartncodform/cod-seen?${new URLSearchParams({ shop: SHOP, signature: 'valid' })}`);
    expect(ok.status).toBe(204);
    await new Promise((r) => setTimeout(r, 50));
    expect((await Store.findOne({ shopDomain: SHOP }).lean()).codFormSeenAt).toBeTruthy();
  });
});
