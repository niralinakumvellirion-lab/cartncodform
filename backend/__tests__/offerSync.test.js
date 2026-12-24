'use strict';

/**
 * services/offerSync.js (Phase 85) — one automatic Shopify discount per upsell offer.
 * Replaces tierSync.test.js, tierDiscountTitle.test.js and the tierSync parts of tierPerks.test.js.
 */

jest.mock('../models/Store', () => ({ findOne: jest.fn() }));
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

const SHOP = 'demo.myshopify.com';
const FN = { data: { shopifyFunctions: { nodes: [{ id: 'gid://shopify/ShopifyFunction/1', title: 'Quantity Tier Discount' }] } } };
const created = (id) => ({ data: { discountAutomaticAppCreate: { automaticAppDiscount: { discountId: id }, userErrors: [] } } });
const UPDATED = { data: { discountAutomaticAppUpdate: { automaticAppDiscount: { discountId: 'x' }, userErrors: [] } } };

function offer(over = {}) {
  return {
    _id: over._id || 'o1',
    name: 'Buy more, save more',
    enabled: true,
    target: { mode: 'all', products: [] },
    volume: { discountType: 'percent', tiers: [{ minQty: 2, percent: 10 }], combinesWith: {} },
    discountId: '',
    ...over,
  };
}

let bodies;
function shopify(replies) {
  bodies = [];
  const q = [...replies];
  global.fetch = jest.fn((url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return Promise.resolve({ json: () => Promise.resolve(q.length ? q.shift() : { data: {} }) });
  });
}
const call = (re) => bodies.filter((b) => re.test(b.query));
const configOf = (body) => JSON.parse(body.variables.discount.metafields[0].value);

const ORIGINAL_TITLE = process.env.TIER_DISCOUNT_TITLE;

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.TIER_DISCOUNT_TITLE;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  Store.findOne.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ accessToken: 'shpat_x' }) }) });
  Offer.updateOne.mockResolvedValue({});
  Offer.updateMany.mockResolvedValue({});
});
afterEach(() => { jest.restoreAllMocks(); delete global.fetch; });
afterAll(() => {
  if (ORIGINAL_TITLE === undefined) delete process.env.TIER_DISCOUNT_TITLE;
  else process.env.TIER_DISCOUNT_TITLE = ORIGINAL_TITLE;
});

describe('syncOffers', () => {
  test('no offers → nothing to do, no Shopify call', async () => {
    loadOffers.mockResolvedValue([]);
    global.fetch = jest.fn();
    expect(await syncOffers(SHOP)).toEqual({ synced: true, results: [] });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('new ON offer → discount created with its name, settings and target; id saved', async () => {
    loadOffers.mockResolvedValue([offer({ name: 'Kurtas' })]);
    shopify([FN, created('gid://shopify/DiscountAutomaticNode/9')]);
    const r = await syncOffers(SHOP);
    expect(r).toEqual({ synced: true, results: [{ offerId: 'o1', synced: true }] });
    const [create] = call(/discountAutomaticAppCreate/);
    const d = create.variables.discount;
    expect(d.title).toBe('Kurtas');
    expect(d.functionId).toBe('gid://shopify/ShopifyFunction/1');
    expect(d.discountClasses).toEqual(['PRODUCT']);
    expect(d.combinesWith).toEqual({ productDiscounts: false, orderDiscounts: false, shippingDiscounts: false });
    expect(configOf(create)).toEqual({
      enabled: true, discountType: 'percent', tiers: [{ minQty: 2, percent: 10 }], target: { mode: 'all', exclude: [] },
    });
    expect(Offer.updateOne).toHaveBeenCalledWith(
      { _id: 'o1' },
      { $set: expect.objectContaining({ discountId: 'gid://shopify/DiscountAutomaticNode/9', lastSyncError: '' }) }
    );
  });

  test('SHIPPING class only when a tier gives free shipping', async () => {
    loadOffers.mockResolvedValue([offer({ volume: { tiers: [{ minQty: 2, percent: 10, freeShipping: true }] } })]);
    shopify([FN, created('gid://x/1')]);
    await syncOffers(SHOP);
    expect(call(/discountAutomaticAppCreate/)[0].variables.discount.discountClasses).toEqual(['PRODUCT', 'SHIPPING']);
  });

  test('merchant combinations are sent to Shopify', async () => {
    loadOffers.mockResolvedValue([offer({ volume: { tiers: [{ minQty: 2, percent: 10 }], combinesWith: { productDiscounts: true, shippingDiscounts: true } } })]);
    shopify([FN, created('gid://x/1')]);
    await syncOffers(SHOP);
    expect(call(/discountAutomaticAppCreate/)[0].variables.discount.combinesWith)
      .toEqual({ productDiscounts: true, orderDiscounts: false, shippingDiscounts: true });
  });

  test('saved discount → updated, and its end date cleared (an offer turned off then on runs again)', async () => {
    loadOffers.mockResolvedValue([offer({ discountId: 'gid://x/5' })]);
    shopify([FN, UPDATED]);
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(true);
    const [update] = call(/discountAutomaticAppUpdate/);
    expect(update.variables.id).toBe('gid://x/5');
    expect(update.variables.discount.endsAt).toBeNull();
    expect(call(/discountAutomaticAppCreate/)).toHaveLength(0);
  });

  test('saved discount deleted on Shopify → a new one is created', async () => {
    loadOffers.mockResolvedValue([offer({ discountId: 'gid://x/5' })]);
    shopify([FN, { data: { discountAutomaticAppUpdate: { userErrors: [{ message: 'Discount does not exist' }] } } }, created('gid://x/6')]);
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(true);
    expect(Offer.updateOne).toHaveBeenCalledWith({ _id: 'o1' }, { $set: expect.objectContaining({ discountId: 'gid://x/6' }) });
  });

  test('OFF offer with a discount → deactivated, function not looked up', async () => {
    loadOffers.mockResolvedValue([offer({ enabled: false, discountId: 'gid://x/5' })]);
    shopify([{ data: { discountAutomaticDeactivate: { automaticDiscountNode: { id: 'gid://x/5' }, userErrors: [] } } }]);
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(true);
    expect(call(/discountAutomaticDeactivate/)).toHaveLength(1);
    expect(call(/shopifyFunctions/)).toHaveLength(0);
  });

  test('picked-products offer → only its products; all-products offer leaves them out', async () => {
    const picked = offer({ _id: 'o2', name: 'Kurtas', target: { mode: 'products', products: [{ id: '11' }, { id: '12' }] } });
    const off = offer({ _id: 'o3', name: 'Old', enabled: false, target: { mode: 'products', products: [{ id: '13' }] } });
    loadOffers.mockResolvedValue([offer(), picked, off]);
    shopify([FN, created('gid://x/1'), created('gid://x/2')]);
    await syncOffers(SHOP);
    const creates = call(/discountAutomaticAppCreate/);
    expect(configOf(creates[0]).target).toEqual({ mode: 'all', exclude: ['11', '12'] });
    expect(configOf(creates[1]).target).toEqual({ mode: 'products', products: ['11', '12'] });
    // The function is looked up once for all offers
    expect(call(/shopifyFunctions/)).toHaveLength(1);
  });

  test('each offer carries its own "waits for the popup" choice (phase 167)', async () => {
    const lean = (popup) => Store.findOne.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ accessToken: 'shpat_x', popup }) }) });
    const list = () => [
      offer({ volume: { tiers: [{ minQty: 2, percent: 10 }], needsDetails: false } }),
      offer({ _id: 'o2', name: 'Two', target: { mode: 'products', products: [{ id: '11' }] }, volume: { tiers: [{ minQty: 2, percent: 10 }], needsDetails: true } }),
    ];
    const waits = () => call(/discountAutomaticAppCreate/).map((b) => configOf(b).needsDetails === true);

    lean({ enabled: true, styleId: 'offer_clean' });
    loadOffers.mockResolvedValue(list());
    shopify([FN, created('gid://x/1'), created('gid://x/2')]);
    await syncOffers(SHOP);
    expect(waits()).toEqual([false, true]);

    // The plain popup of a new store has nothing to fill in, so nothing waits.
    lean({ enabled: true, styleId: 'classic' });
    loadOffers.mockResolvedValue(list());
    shopify([FN, created('gid://x/1'), created('gid://x/2')]);
    await syncOffers(SHOP);
    expect(waits()).toEqual([false, false]);
  });

  test('one offer fails → its error is saved, the others still sync', async () => {
    loadOffers.mockResolvedValue([offer(), offer({ _id: 'o2', name: 'Two' })]);
    shopify([FN, { data: { discountAutomaticAppCreate: { userErrors: [{ message: 'Title must be unique' }] } } }, created('gid://x/2')]);
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(false);
    expect(r.error).toBe('Title must be unique');
    expect(r.results).toEqual([
      { offerId: 'o1', synced: false, error: 'Title must be unique' },
      { offerId: 'o2', synced: true },
    ]);
    expect(Offer.updateOne).toHaveBeenCalledWith({ _id: 'o1' }, { $set: { lastSyncError: 'Title must be unique' } });
  });

  test('function not deployed → clear reason on the offer', async () => {
    loadOffers.mockResolvedValue([offer()]);
    shopify([{ data: { shopifyFunctions: { nodes: [] } } }]);
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(false);
    expect(r.error).toMatch(/not deployed/);
  });

  test('store not connected → every offer gets the reason', async () => {
    loadOffers.mockResolvedValue([offer()]);
    Store.findOne.mockReturnValue({ select: () => ({ lean: () => Promise.resolve(null) }) });
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(false);
    expect(r.error).toMatch(/not connected/);
    expect(Offer.updateMany).toHaveBeenCalledWith({ shopDomain: SHOP }, { $set: { lastSyncError: 'Store not connected' } });
  });

  test('Shopify refuses the whole request → reason shown', async () => {
    loadOffers.mockResolvedValue([offer()]);
    shopify([{ errors: '[API] Invalid API key or access token' }]);
    const r = await syncOffers(SHOP);
    expect(r.error).toMatch(/Shopify refused the request: \[API\] Invalid API key/);
  });

  test('dev app: title gets the TIER_DISCOUNT_TITLE prefix; function still found by its own title', async () => {
    process.env.TIER_DISCOUNT_TITLE = 'DEV Tiers';
    loadOffers.mockResolvedValue([offer({ name: 'Kurtas' })]);
    shopify([FN, created('gid://x/1')]);
    const r = await syncOffers(SHOP);
    expect(r.synced).toBe(true);
    expect(call(/discountAutomaticAppCreate/)[0].variables.discount.title).toBe('DEV Tiers – Kurtas');
  });
});

describe('removeOfferDiscount', () => {
  test('no discount id → nothing', async () => {
    global.fetch = jest.fn();
    await removeOfferDiscount(SHOP, '');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('deletes the discount; already gone is fine', async () => {
    shopify([{ data: { discountAutomaticDelete: { deletedAutomaticDiscountId: null, userErrors: [{ message: 'Discount does not exist' }] } } }]);
    await expect(removeOfferDiscount(SHOP, 'gid://x/5')).resolves.toBeUndefined();
    expect(call(/discountAutomaticDelete/)[0].variables.id).toBe('gid://x/5');
  });

  test('a real refusal throws', async () => {
    shopify([{ data: { discountAutomaticDelete: { userErrors: [{ message: 'Access denied' }] } } }]);
    await expect(removeOfferDiscount(SHOP, 'gid://x/5')).rejects.toThrow('Access denied');
  });
});
