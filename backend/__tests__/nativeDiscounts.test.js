'use strict';

/** Phase 90 — Shopify built-in discounts used when the shop can't run our function (non-Plus, custom app). */

jest.mock('../models/Store', () => ({ findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/Offer', () => ({ updateOne: jest.fn(), updateMany: jest.fn() }));
jest.mock('../services/offers', () => ({ loadOffers: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  API_VERSION: '2026-10',
  refreshAccessTokenIfNeeded: jest.fn(async (s) => s.accessToken),
}));

const Store = require('../models/Store');
const Offer = require('../models/Offer');
const { loadOffers } = require('../services/offers');
const { syncOffers, removeOfferDiscount } = require('../services/offerSync');
const { nativeDiscountInputs, isPlusRequiredError, needsAllCollection } = require('../utils/nativeDiscounts');

const SHOP = 'demo.myshopify.com';
const COLL = 'gid://shopify/Collection/77';
const PLUS = 'Shop must be on a Shopify Plus plan to activate functions from a custom app.';

function offer(over = {}) {
  return {
    _id: 'o1', name: 'Buy more', enabled: true,
    target: { mode: 'all', products: [] },
    volume: { discountType: 'percent', tiers: [{ minQty: 2, percent: 10 }, { minQty: 3, percent: 20 }], combinesWith: {} },
    discountId: '', nativeDiscountIds: [],
    ...over,
  };
}

let bodies;
function shopify(fn) {
  bodies = [];
  global.fetch = jest.fn((url, opts) => {
    const b = JSON.parse(opts.body);
    bodies.push(b);
    return Promise.resolve({ json: () => Promise.resolve(fn(b)) });
  });
}
const call = (re) => bodies.filter((b) => re.test(b.query));
let nextId;
function reply(b) {
  if (/shopifyFunctions/.test(b.query)) return { data: { shopifyFunctions: { nodes: [{ id: 'f1', title: 'Quantity Tier Discount' }] } } };
  if (/discountAutomaticAppCreate/.test(b.query)) return { data: { discountAutomaticAppCreate: { automaticAppDiscount: null, userErrors: [{ message: PLUS }] } } };
  if (/collectionByIdentifier/.test(b.query)) return { data: { collectionByIdentifier: null } };
  if (/collectionCreate/.test(b.query)) return { data: { collectionCreate: { collection: { id: COLL }, userErrors: [] } } };
  const m = b.query.match(/(discountAutomatic(?:Basic|Bxgy)Create)/);
  if (m) return { data: { [m[1]]: { automaticDiscountNode: { id: `gid://shopify/DiscountAutomaticNode/${++nextId}` }, userErrors: [] } } };
  if (/discountAutomaticDelete/.test(b.query)) return { data: { discountAutomaticDelete: { deletedAutomaticDiscountId: b.variables.id, userErrors: [] } } };
  return { data: {} };
}

function storeIs(s) {
  Store.findOne.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ accessToken: 'shpat_x', ...s }) }) });
}

beforeEach(() => {
  jest.clearAllMocks();
  nextId = 0;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  storeIs({});
  Store.updateOne.mockResolvedValue({});
  Offer.updateOne.mockResolvedValue({});
  Offer.updateMany.mockResolvedValue({});
});
afterEach(() => { jest.restoreAllMocks(); delete global.fetch; });

describe('nativeDiscountInputs', () => {
  test('percent tiers → one "amount off products" per tier with a minimum quantity, never stacking', () => {
    const out = nativeDiscountInputs(offer());
    expect(out).toHaveLength(2);
    expect(out[1].kind).toBe('basic');
    expect(out[1].input.minimumRequirement).toEqual({ quantity: { greaterThanOrEqualToQuantity: '3' } });
    expect(out[1].input.customerGets).toEqual({ value: { percentage: 0.2 }, items: { all: true } });
    expect(out[1].input.combinesWith.productDiscounts).toBe(false);
  });

  test('flat amount on picked products → amount off the items together', () => {
    const out = nativeDiscountInputs(offer({
      target: { mode: 'products', products: [{ id: '123' }] },
      volume: { discountType: 'amount', tiers: [{ minQty: 2, amount: 100 }] },
    }));
    expect(out[0].input.customerGets).toEqual({
      value: { discountAmount: { amount: '100', appliesOnEachItem: false } },
      items: { products: { productsToAdd: ['gid://shopify/Product/123'] } },
    });
  });

  test('"free" (same product): Buy 3 with 1 free → buy 2 get 1 of the same products', () => {
    const o = offer({ target: { mode: 'products', products: [{ id: '5' }] }, volume: { discountType: 'free', tiers: [{ minQty: 3, freeQty: 1 }] } });
    const [d] = nativeDiscountInputs(o);
    expect(d.kind).toBe('bxgy');
    expect(d.input.customerBuys.value).toEqual({ quantity: '2' });
    expect(d.input.customerGets.items).toEqual(d.input.customerBuys.items);
    expect(d.input.customerGets.value).toEqual({ discountOnQuantity: { quantity: '1', effect: { percentage: 1 } } });
    expect(needsAllCollection(o)).toBe(false);
  });

  test('bxgy on all products, any free item → uses the all-products collection for both sides', () => {
    const o = offer({ volume: { discountType: 'bxgy', tiers: [{ minQty: 2, freeQty: 1 }], freeItems: { mode: 'any' } } });
    expect(needsAllCollection(o)).toBe(true);
    const [d] = nativeDiscountInputs(o, { allCollectionId: COLL });
    expect(d.input.customerBuys).toEqual({ value: { quantity: '2' }, items: { collections: { add: [COLL] } } });
    expect(d.input.customerGets.items).toEqual({ collections: { add: [COLL] } });
  });

  test('Plus error is recognised; other errors are not', () => {
    expect(isPlusRequiredError(new Error(PLUS))).toBe(true);
    expect(isPlusRequiredError(new Error('Title is too long'))).toBe(false);
  });
});

describe('syncOffers fallback', () => {
  // Phase 96b: "2 for 999" on a store without our function → reads the prices, "2 items, 201 off".
  const bundleOffer = () => offer({
    target: { mode: 'products', products: [{ id: '7' }, { id: '8' }] },
    volume: { discountType: 'bundle', tiers: [{ minQty: 2, price: 999 }], combinesWith: {} },
  });
  const priced = (a, b2) => (b) => (/nodes\(ids/.test(b.query)
    ? { data: { nodes: [a, b2].map((p, i) => ({ id: `gid://shopify/Product/${7 + i}`, priceRangeV2: { minVariantPrice: { amount: String(p) }, maxVariantPrice: { amount: String(p) } } })) } }
    : reply(b));

  test('set price, same-price products → built-in "2 items, 201 off"', async () => {
    storeIs({ offerDiscountMode: 'native' });
    loadOffers.mockResolvedValue([bundleOffer()]);
    shopify(priced('600.0', '600.0'));
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(true);
    const made = call(/discountAutomaticBasicCreate/);
    expect(made).toHaveLength(1);
    expect(Object.values(made[0].variables).find((v) => v && v.customerGets).customerGets.value).toEqual({ discountAmount: { amount: '201.00', appliesOnEachItem: false } });
  });

  // Phase 99c: "All products" reads every active product's price, page by page.
  test('set price on all products, all at 999 → 2/3/4 tiers made, on the all-products collection', async () => {
    storeIs({ offerDiscountMode: 'native', allProductsCollectionId: COLL });
    loadOffers.mockResolvedValue([offer({
      target: { mode: 'all', products: [] },
      volume: { discountType: 'bundle', tiers: [{ minQty: 2, price: 1699 }, { minQty: 3, price: 2299 }, { minQty: 4, price: 2699 }], combinesWith: {} },
    })]);
    const node = (i) => ({ id: `gid://shopify/Product/${i}`, priceRangeV2: { minVariantPrice: { amount: '999.0' }, maxVariantPrice: { amount: '999.0' } } });
    shopify((b) => {
      if (/products\(first/.test(b.query)) {
        return b.variables.after
          ? { data: { products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node(3)] } } }
          : { data: { products: { pageInfo: { hasNextPage: true, endCursor: 'c1' }, nodes: [node(1), node(2)] } } };
      }
      return reply(b);
    });
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(true);
    expect(call(/products\(first/)).toHaveLength(2);
    const made = call(/discountAutomaticBasicCreate/).map((b) => Object.values(b.variables).find((v) => v && v.customerGets));
    expect(made.map((m) => m.customerGets.value.discountAmount.amount)).toEqual(['299.00', '698.00', '1297.00']);
    expect(made[0].customerGets.items).toEqual({ collections: { add: [COLL] } });
  });

  test('set price, different prices → no discount and a clear error for the seller', async () => {
    storeIs({ offerDiscountMode: 'native' });
    loadOffers.mockResolvedValue([bundleOffer()]);
    shopify(priced('600.0', '800.0'));
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(false);
    expect(call(/discountAutomaticBasicCreate/)).toHaveLength(0);
    expect(Offer.updateOne.mock.calls[0][1].$set.lastSyncError).toMatch(/same price/);
  });

  test('function refused for Plus → shop switches to built-in discounts, one per tier, ids saved', async () => {
    loadOffers.mockResolvedValue([offer()]);
    shopify(reply);
    const r = await syncOffers(SHOP);
    expect(r).toEqual({ synced: true, results: [{ offerId: 'o1', synced: true }] });
    expect(Store.updateOne).toHaveBeenCalledWith({ shopDomain: SHOP }, { $set: { offerDiscountMode: 'native' } });
    expect(call(/discountAutomaticBasicCreate/)).toHaveLength(2);
    const set = Offer.updateOne.mock.calls[0][1].$set;
    expect(set.nativeDiscountIds).toEqual(['gid://shopify/DiscountAutomaticNode/1', 'gid://shopify/DiscountAutomaticNode/2']);
    expect(set.lastSyncError).toBe('');
  });

  test('native shop → old built-in discounts deleted, new ones made, function never tried', async () => {
    storeIs({ offerDiscountMode: 'native', allProductsCollectionId: COLL });
    loadOffers.mockResolvedValue([offer({ nativeDiscountIds: ['old1', 'old2'], volume: { discountType: 'bxgy', tiers: [{ minQty: 2, freeQty: 1 }], freeItems: { mode: 'any' } } })]);
    shopify(reply);
    await syncOffers(SHOP);
    expect(call(/discountAutomaticAppCreate|shopifyFunctions/)).toHaveLength(0);
    expect(call(/discountAutomaticDelete/).map((b) => b.variables.id)).toEqual(['old1', 'old2']);
    expect(call(/collection/)).toHaveLength(0); // saved collection reused
    expect(call(/discountAutomaticBxgyCreate/)).toHaveLength(1);
  });

  test('native shop without a saved collection → creates the hidden all-products collection once', async () => {
    storeIs({ offerDiscountMode: 'native' });
    loadOffers.mockResolvedValue([offer({ volume: { discountType: 'bxgy', tiers: [{ minQty: 2, freeQty: 1 }, { minQty: 3, freeQty: 2 }], freeItems: { mode: 'any' } } })]);
    shopify(reply);
    await syncOffers(SHOP);
    expect(call(/collectionCreate/)).toHaveLength(1);
    expect(Store.updateOne).toHaveBeenCalledWith({ shopDomain: SHOP }, { $set: { allProductsCollectionId: COLL } });
  });

  test('offer turned OFF on a native shop → its built-in discounts are deleted', async () => {
    storeIs({ offerDiscountMode: 'native' });
    loadOffers.mockResolvedValue([offer({ enabled: false, nativeDiscountIds: ['a'] })]);
    shopify(reply);
    await syncOffers(SHOP);
    expect(call(/discountAutomaticDelete/)).toHaveLength(1);
    expect(Offer.updateOne.mock.calls[0][1].$set.nativeDiscountIds).toEqual([]);
  });

  test('removeOfferDiscount deletes the function discount and every built-in one', async () => {
    shopify(reply);
    await removeOfferDiscount(SHOP, 'fn1', ['n1', 'n2']);
    expect(call(/discountAutomaticDelete/).map((b) => b.variables.id)).toEqual(['fn1', 'n1', 'n2']);
  });
});
