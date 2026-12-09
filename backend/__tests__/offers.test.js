'use strict';

/**
 * Upsell offers (Phase 85): rules (utils/offers.js), the one-time move from DiscountConfig.quantityTiers
 * (services/offers.js) and the admin API (routes/offers.js).
 */

jest.mock('../models/Offer', () => ({
  find: jest.fn(), create: jest.fn(), findById: jest.fn(), findOne: jest.fn(),
  updateOne: jest.fn(), deleteOne: jest.fn(),
}));
jest.mock('../models/DiscountConfig', () => ({ findOneAndUpdate: jest.fn() }));
jest.mock('../middleware/requireOwner', () => ({ requireAuth: jest.fn(), requireStoreOwner: jest.fn() }));
jest.mock('../services/offerSync', () => ({ syncOffers: jest.fn(), removeOfferDiscount: jest.fn() }));

const Offer = require('../models/Offer');
const DiscountConfig = require('../models/DiscountConfig');
const { syncOffers, removeOfferDiscount } = require('../services/offerSync');
const U = require('../utils/offers');
const { loadOffers, migrateIfNeeded } = require('../services/offers');

const SHOP = 'demo.myshopify.com';
const ID = '64b7f0c2a1b2c3d4e5f60718';

function offer(over = {}) {
  return {
    _id: over._id || ID,
    name: 'All',
    enabled: true,
    target: { mode: 'all', products: [] },
    volume: { ...U.DEFAULT_VOLUME },
    ...over,
  };
}
const picked = (name, ids, over = {}) => offer({
  _id: `id-${name}`, name, target: { mode: 'products', products: ids.map((id) => ({ id, title: `P${id}`, image: '' })) }, ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

// ── utils/offers ────────────────────────────────────────────────────────────

describe('productNumericId', () => {
  test('numbers and product gids; anything else empty', () => {
    expect(U.productNumericId('123')).toBe('123');
    expect(U.productNumericId(456)).toBe('456');
    expect(U.productNumericId('gid://shopify/Product/789')).toBe('789');
    expect(U.productNumericId('gid://shopify/ProductVariant/789')).toBe('');
    expect(U.productNumericId('abc')).toBe('');
    expect(U.productNumericId(null)).toBe('');
  });
});

describe('sanitizeTarget', () => {
  test('all products', () => {
    expect(U.sanitizeTarget({ mode: 'all', products: [{ id: '1' }] })).toEqual({ mode: 'all', products: [] });
  });
  test('picked products: ids cleaned, duplicates dropped, title capped, non-https image dropped', () => {
    const t = U.sanitizeTarget({ mode: 'products', products: [
      { id: 'gid://shopify/Product/5', title: 'x'.repeat(100), image: 'https://cdn.shopify.com/a.jpg' },
      { id: '5', title: 'dup' },
      { id: 6, image: 'http://insecure/a.jpg' },
    ] });
    expect(t.products).toEqual([
      { id: '5', title: 'x'.repeat(80), image: 'https://cdn.shopify.com/a.jpg' },
      { id: '6', title: '', image: '' },
    ]);
  });
  test('errors', () => {
    expect(() => U.sanitizeTarget(null)).toThrow(/object/);
    expect(() => U.sanitizeTarget({ mode: 'collections' })).toThrow(/mode/);
    expect(() => U.sanitizeTarget({ mode: 'products', products: [] })).toThrow(/at least one/);
    expect(() => U.sanitizeTarget({ mode: 'products', products: [{ id: 'nope' }] })).toThrow(/product id/);
    const many = Array.from({ length: U.MAX_PRODUCTS + 1 }, (_, i) => ({ id: String(i + 1) }));
    expect(() => U.sanitizeTarget({ mode: 'products', products: many })).toThrow(/at most 50/);
  });
});

describe('sanitizeOffer', () => {
  test('new offer: defaults, off, all products', () => {
    const o = U.sanitizeOffer({}, null);
    expect(o.name).toBe('Buy more, save more');
    expect(o.enabled).toBe(false);
    expect(o.target).toEqual({ mode: 'all', products: [] });
    expect(o.volume.tiers).toEqual(U.DEFAULT_TIERS);
  });

  test('update keeps what was not sent', () => {
    const base = offer({ name: 'Kurtas', volume: { ...U.DEFAULT_VOLUME, heading: 'Old', layout: 'rows' } });
    const o = U.sanitizeOffer({ enabled: false }, base);
    expect(o.name).toBe('Kurtas');
    expect(o.enabled).toBe(false);
    expect(o.volume.heading).toBe('Old');
    expect(o.volume.layout).toBe('rows');
  });

  test('fields may come flat or under volume', () => {
    expect(U.sanitizeOffer({ heading: 'Flat' }, null).volume.heading).toBe('Flat');
    expect(U.sanitizeOffer({ volume: { heading: 'Nested' } }, null).volume.heading).toBe('Nested');
  });

  test('changing the type needs the tiers; same type alone is fine', () => {
    expect(() => U.sanitizeOffer({ discountType: 'amount' }, null)).toThrow(/together with tiers/);
    expect(U.sanitizeOffer({ discountType: 'percent' }, null).volume.discountType).toBe('percent');
    const o = U.sanitizeOffer({ discountType: 'amount', tiers: [{ minQty: 2, amount: 100 }] }, null);
    expect(o.volume.tiers).toEqual([{ minQty: 2, percent: 0, amount: 100, badge: '', subtitle: '' }]);
  });

  test('errors', () => {
    expect(() => U.sanitizeOffer({ name: '  ' }, null)).toThrow(/name/);
    expect(() => U.sanitizeOffer({ enabled: 'yes' }, null)).toThrow(/enabled/);
    expect(() => U.sanitizeOffer({ heading: '' }, null)).toThrow(/heading/);
    expect(() => U.sanitizeOffer({ layout: 'grid' }, null)).toThrow(/layout/);
    expect(() => U.sanitizeOffer({ tiers: [{ minQty: 1, percent: 10 }] }, null)).toThrow(/^tiers: /);
  });
});

describe('findConflict', () => {
  test('fine: one all-products offer plus picked offers on different products', () => {
    expect(U.findConflict([offer(), picked('A', ['1', '2']), picked('B', ['3'])])).toBe('');
  });
  test('two ON all-products offers', () => {
    expect(U.findConflict([offer({ _id: 'a', name: 'One' }), offer({ _id: 'b', name: 'Two' })])).toMatch(/Only one offer can be on for all products/);
  });
  test('an OFF all-products offer does not count', () => {
    expect(U.findConflict([offer({ _id: 'a', name: 'One' }), offer({ _id: 'b', name: 'Two', enabled: false })])).toBe('');
  });
  test('a product in two ON offers', () => {
    expect(U.findConflict([picked('A', ['1']), picked('B', ['1'])])).toMatch(/"P1" is already in the offer "A"/);
  });
  test('the same product in an OFF offer is fine', () => {
    expect(U.findConflict([picked('A', ['1']), picked('B', ['1'], { enabled: false })])).toBe('');
  });
  test('names must be unique (they are Shopify discount titles)', () => {
    expect(U.findConflict([picked('Same', ['1']), picked('same ', ['2'])])).toMatch(/Two offers are called/);
  });
  test('at most MAX_OFFERS', () => {
    const many = Array.from({ length: U.MAX_OFFERS + 1 }, (_, i) => picked(`O${i}`, [String(i + 1)], { enabled: false }));
    expect(U.findConflict(many)).toMatch(/at most 10 offers/);
  });
});

describe('offerForProduct', () => {
  const all = offer({ name: 'All' });
  const kurtas = picked('Kurtas', ['11']);
  test('picked offer beats the all-products offer', () => {
    expect(U.offerForProduct([all, kurtas], '11')).toBe(kurtas);
    expect(U.offerForProduct([all, kurtas], 'gid://shopify/Product/11')).toBe(kurtas);
  });
  test('other products get the all-products offer; no product id too', () => {
    expect(U.offerForProduct([all, kurtas], '99')).toBe(all);
    expect(U.offerForProduct([all, kurtas], undefined)).toBe(all);
  });
  test('OFF offers and offers without tiers are skipped', () => {
    expect(U.offerForProduct([offer({ enabled: false }), picked('K', ['11'], { enabled: false })], '11')).toBeNull();
    expect(U.offerForProduct([offer({ volume: { tiers: [] } })], '1')).toBeNull();
    expect(U.offerForProduct(null, '1')).toBeNull();
  });
});

describe('functionConfig', () => {
  test('all-products offer leaves out products of other ON offers only', () => {
    const all = offer();
    const json = U.functionConfig(all, [all, picked('A', ['1', '2']), picked('B', ['2', '3']), picked('C', ['4'], { enabled: false })]);
    expect(JSON.parse(json).target).toEqual({ mode: 'all', exclude: ['1', '2', '3'] });
  });
  test('picked offer lists its products', () => {
    const p = picked('A', ['1', '2']);
    expect(JSON.parse(U.functionConfig(p, [p])).target).toEqual({ mode: 'products', products: ['1', '2'] });
  });
  test('too big for the function → readable error', () => {
    const all = offer();
    const others = Array.from({ length: 12 }, (_, i) =>
      picked(`O${i}`, Array.from({ length: 50 }, (__, j) => String(10000000000000 + i * 100 + j))));
    expect(() => U.functionConfig(all, [all, ...others])).toThrow(/too many products/);
  });
});

describe('publicOffer / toApi / discountTitle', () => {
  test('publicOffer: the widget shape, numeric gift id', () => {
    const o = offer({ volume: { ...U.DEFAULT_VOLUME, tiers: [{ minQty: 2, percent: 10, gift: { variantId: 'gid://shopify/ProductVariant/77', title: 'Wax' } }] } });
    const p = U.publicOffer(o);
    expect(p).toMatchObject({ enabled: true, offerId: ID, heading: 'Buy more, save more', layout: 'cards', discountType: 'percent' });
    expect(p.tiers[0].gift).toEqual({ variantId: '77', title: 'Wax', image: '' });
  });
  test('publicOffer: no offer → off, with display defaults', () => {
    expect(U.publicOffer(null)).toMatchObject({ enabled: false, tiers: [], layout: 'cards', showTotal: true });
  });
  test('toApi: volume fields flat', () => {
    const a = U.toApi(offer({ lastSyncError: 'x' }));
    expect(a).toMatchObject({ id: ID, name: 'All', enabled: true, heading: 'Buy more, save more', lastSyncError: 'x' });
    expect(a.target).toEqual({ mode: 'all', products: [] });
  });
  test('discountTitle with and without the dev prefix', () => {
    const was = process.env.TIER_DISCOUNT_TITLE;
    delete process.env.TIER_DISCOUNT_TITLE;
    expect(U.discountTitle({ name: 'Kurtas' })).toBe('Kurtas');
    process.env.TIER_DISCOUNT_TITLE = '  DEV  ';
    expect(U.discountTitle({ name: 'Kurtas' })).toBe('DEV – Kurtas');
    if (was === undefined) delete process.env.TIER_DISCOUNT_TITLE; else process.env.TIER_DISCOUNT_TITLE = was;
  });
});

// ── services/offers: the one-time move ──────────────────────────────────────

describe('migration from DiscountConfig.quantityTiers', () => {
  const findReturning = (...lists) => {
    for (const list of lists) Offer.find.mockReturnValueOnce({ sort: () => ({ lean: () => Promise.resolve(list) }) });
  };
  const claimReturning = (doc) => DiscountConfig.findOneAndUpdate.mockReturnValue({ lean: () => Promise.resolve(doc) });

  test('fromQuantityTiers keeps settings and the Shopify discount', () => {
    const o = U.fromQuantityTiers({
      enabled: true, heading: 'Bundle', layout: 'rows', discountType: 'amount',
      tiers: [{ minQty: 2, percent: 0, amount: 100 }], discountId: 'gid://x/1', combinesWith: { orderDiscounts: true },
    });
    expect(o).toMatchObject({ name: 'Buy more, save more', enabled: true, discountId: 'gid://x/1', target: { mode: 'all', products: [] } });
    expect(o.volume).toMatchObject({ heading: 'Bundle', layout: 'rows', discountType: 'amount', tiers: [{ minQty: 2, percent: 0, amount: 100 }] });
    expect(o.volume.combinesWith).toEqual({ productDiscounts: false, orderDiscounts: true, shippingDiscounts: false });
  });

  test('old tiers that were on → Offer #1 is created once, then read', async () => {
    findReturning([], [{ _id: 'new' }]);
    claimReturning({ shopDomain: SHOP, quantityTiers: { enabled: true, tiers: [{ minQty: 2, percent: 10 }], discountId: 'gid://x/1' } });
    Offer.create.mockResolvedValue({});
    const offers = await loadOffers(SHOP);
    expect(offers).toEqual([{ _id: 'new' }]);
    expect(DiscountConfig.findOneAndUpdate).toHaveBeenCalledWith(
      { shopDomain: SHOP, offersMigratedAt: null }, { $set: { offersMigratedAt: expect.any(Date) } }, { new: false });
    expect(Offer.create).toHaveBeenCalledWith(expect.objectContaining({ shopDomain: SHOP, discountId: 'gid://x/1', enabled: true }));
  });

  test('already moved (or a parallel request moved it) → nothing created', async () => {
    claimReturning(null);
    expect(await migrateIfNeeded(SHOP)).toBe(false);
    expect(Offer.create).not.toHaveBeenCalled();
  });

  test('old tiers never turned on and no discount → nothing created', async () => {
    claimReturning({ quantityTiers: { enabled: false, discountId: '' } });
    expect(await migrateIfNeeded(SHOP)).toBe(false);
    expect(Offer.create).not.toHaveBeenCalled();
  });

  test('caller already has the config and nothing is left to move → no migration query', async () => {
    findReturning([]);
    await loadOffers(SHOP, { offersMigratedAt: new Date() });
    await loadOffers(SHOP, { quantityTiers: { enabled: false } }).catch(() => {});
    expect(DiscountConfig.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('a failing move never breaks reading', async () => {
    findReturning([]);
    DiscountConfig.findOneAndUpdate.mockReturnValue({ lean: () => Promise.reject(new Error('db down')) });
    expect(await loadOffers(SHOP)).toEqual([]);
  });

  test('blank shop → no query', async () => {
    expect(await loadOffers('  ')).toEqual([]);
    expect(Offer.find).not.toHaveBeenCalled();
  });
});

// ── routes/offers ───────────────────────────────────────────────────────────

describe('offers API', () => {
  const router = require('../routes/offers');
  const handler = (path, method) => {
    const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
    return layer.route.stack[layer.route.stack.length - 1].handle;
  };
  const mockRes = () => {
    const res = { body: null, statusCode: 200 };
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.body = b; return res; };
    return res;
  };
  const call = async (path, method, req) => {
    const res = mockRes();
    await handler(path, method)({ params: { shopDomain: ' Demo.myshopify.com ', ...(req.params || {}) }, body: req.body || {} }, res);
    return res;
  };
  const existing = (list) => Offer.find.mockReturnValue({ sort: () => ({ lean: () => Promise.resolve(list) }) });

  beforeEach(() => {
    DiscountConfig.findOneAndUpdate.mockReturnValue({ lean: () => Promise.resolve(null) });
    syncOffers.mockResolvedValue({ synced: true, results: [] });
  });

  test('GET lists offers with limits', async () => {
    existing([offer()]);
    const res = await call('/:shopDomain', 'get', {});
    expect(res.body.offers).toHaveLength(1);
    expect(res.body.offers[0].id).toBe(ID);
    expect(res.body.limits).toEqual({ maxOffers: 10, maxProducts: 50 });
  });

  test('POST creates, syncs and returns the saved offer with its sync result', async () => {
    existing([]);
    Offer.create.mockResolvedValue({ _id: ID });
    syncOffers.mockResolvedValue({ synced: false, error: 'x', results: [{ offerId: ID, synced: false, error: 'Title must be unique' }] });
    Offer.findById.mockReturnValue({ lean: () => Promise.resolve(offer({ name: 'New' })) });
    const res = await call('/:shopDomain', 'post', { body: { name: 'New', enabled: true } });
    expect(res.statusCode).toBe(201);
    expect(Offer.create).toHaveBeenCalledWith(expect.objectContaining({ shopDomain: SHOP, type: 'volume', name: 'New', enabled: true }));
    expect(syncOffers).toHaveBeenCalledWith(SHOP);
    expect(res.body).toMatchObject({ synced: false, syncError: 'Title must be unique', offer: { name: 'New' } });
  });

  test('POST: invalid body → 400; conflict → 400; nothing saved', async () => {
    existing([offer({ name: 'All' })]);
    expect((await call('/:shopDomain', 'post', { body: { layout: 'grid' } })).statusCode).toBe(400);
    const res = await call('/:shopDomain', 'post', { body: { name: 'Second all', enabled: true } });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/Only one offer can be on for all products, and "All" is already on/);
    expect(Offer.create).not.toHaveBeenCalled();
  });

  test('POST: a sync that throws still answers with the save', async () => {
    existing([]);
    Offer.create.mockResolvedValue({ _id: ID });
    syncOffers.mockRejectedValue(new Error('boom'));
    Offer.findById.mockReturnValue({ lean: () => Promise.resolve(offer()) });
    const res = await call('/:shopDomain', 'post', { body: {} });
    expect(res.statusCode).toBe(201);
    expect(res.body).toMatchObject({ synced: false, syncError: 'boom' });
  });

  test('PATCH: unknown or bad id → 404', async () => {
    existing([offer()]);
    expect((await call('/:shopDomain/:id', 'patch', { params: { id: 'nope' } })).statusCode).toBe(404);
    expect((await call('/:shopDomain/:id', 'patch', { params: { id: '64b7f0c2a1b2c3d4e5f6ffff' } })).statusCode).toBe(404);
  });

  test('PATCH: turning a picked offer on that clashes → 400', async () => {
    existing([picked('A', ['1'], { _id: ID, enabled: false }), picked('B', ['1'])]);
    const res = await call('/:shopDomain/:id', 'patch', { params: { id: ID }, body: { enabled: true } });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/already in the offer "B"/);
    expect(Offer.updateOne).not.toHaveBeenCalled();
  });

  test('PATCH: saves the full new state scoped to the shop, then syncs', async () => {
    existing([offer()]);
    Offer.updateOne.mockResolvedValue({});
    Offer.findById.mockReturnValue({ lean: () => Promise.resolve(offer({ enabled: false })) });
    const res = await call('/:shopDomain/:id', 'patch', { params: { id: ID }, body: { enabled: false } });
    expect(res.statusCode).toBe(200);
    expect(Offer.updateOne).toHaveBeenCalledWith({ _id: ID, shopDomain: SHOP }, { $set: expect.objectContaining({ enabled: false, name: 'All' }) });
    expect(res.body.offer.enabled).toBe(false);
  });

  test('DELETE: Shopify discount removed first, then the offer, then a re-sync', async () => {
    Offer.findOne.mockReturnValue({ lean: () => Promise.resolve(offer({ discountId: 'gid://x/1' })) });
    Offer.deleteOne.mockResolvedValue({});
    const res = await call('/:shopDomain/:id', 'delete', { params: { id: ID } });
    expect(Offer.findOne).toHaveBeenCalledWith({ _id: ID, shopDomain: SHOP });
    expect(removeOfferDiscount).toHaveBeenCalledWith(SHOP, 'gid://x/1', undefined);
    expect(Offer.deleteOne).toHaveBeenCalledWith({ _id: ID, shopDomain: SHOP });
    expect(syncOffers).toHaveBeenCalledWith(SHOP);
    expect(res.body).toMatchObject({ deleted: true });
  });

  test('DELETE: Shopify refuses → 502 and the offer is kept', async () => {
    Offer.findOne.mockReturnValue({ lean: () => Promise.resolve(offer({ discountId: 'gid://x/1' })) });
    removeOfferDiscount.mockRejectedValue(new Error('Access denied'));
    const res = await call('/:shopDomain/:id', 'delete', { params: { id: ID } });
    expect(res.statusCode).toBe(502);
    expect(res.body.error).toMatch(/Access denied/);
    expect(Offer.deleteOne).not.toHaveBeenCalled();
  });

  test('DELETE: another shop\'s offer → 404', async () => {
    Offer.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
    expect((await call('/:shopDomain/:id', 'delete', { params: { id: ID } })).statusCode).toBe(404);
  });

  test('every route is behind requireAuth + requireStoreOwner', () => {
    const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
    for (const layer of router.stack.filter((l) => l.route)) {
      const fns = layer.route.stack.map((s) => s.handle);
      expect(fns[0]).toBe(requireAuth);
      expect(fns[1]).toBe(requireStoreOwner);
    }
  });
});
