'use strict';

/** Phase 89 — offer colours follow the shop's theme by default; the tier box can replace the theme's buttons. */

jest.mock('../services/offers', () => ({ loadOffers: jest.fn(async () => []) }));
jest.mock('../models/DiscountConfig', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn() }));
jest.mock('../models/Profile', () => ({ find: jest.fn(), findOne: jest.fn(), deleteMany: jest.fn() }));
jest.mock('../models/CodOrder', () => ({ findOne: jest.fn(), create: jest.fn(), countDocuments: jest.fn(), deleteMany: jest.fn() }));
jest.mock('../models/Store', () => ({ findOne: jest.fn(), updateOne: jest.fn(async () => ({})) }));
jest.mock('../utils/email', () => ({ sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));
jest.mock('../middleware/requireOwner', () => ({ requireAuth: jest.fn(), requireStoreOwner: jest.fn() }));
jest.mock('../utils/shopify', () => ({ verifyProxySignature: jest.fn(() => true), API_VERSION: '2026-10' }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn().mockResolvedValue(null) }));

const Store = require('../models/Store');
const { verifyProxySignature } = require('../utils/shopify');
const { sanitizeOffer, publicOffer, colorModeOf, toApi } = require('../utils/offers');
const proxyRouter = require('../routes/proxy');

function handlerFor(router, path, method) {
  const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
  const stack = layer.route.stack;
  return stack[stack.length - 1].handle;
}
function mockRes() {
  const res = { body: null, statusCode: 200 };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.setHeader = jest.fn();
  return res;
}

const TIERS = [{ minQty: 2, percent: 10 }, { minQty: 3, percent: 15 }];

describe('colour mode', () => {
  test('new offers follow the theme and use their own button', () => {
    const o = sanitizeOffer({ name: 'A', tiers: TIERS }, null);
    expect(o.volume).toMatchObject({ colorMode: 'theme', ownButton: true });
  });

  test('the seller can pick custom colours and keep the theme buttons', () => {
    const o = sanitizeOffer({ name: 'A', tiers: TIERS, colorMode: 'custom', ownButton: false }, null);
    expect(o.volume).toMatchObject({ colorMode: 'custom', ownButton: false });
    expect(() => sanitizeOffer({ name: 'A', tiers: TIERS, colorMode: 'pink' }, null)).toThrow(/colorMode/);
    expect(() => sanitizeOffer({ name: 'A', tiers: TIERS, ownButton: 'yes' }, null)).toThrow(/ownButton/);
  });

  test('older offers: default colours follow the theme, changed colours stay custom', () => {
    expect(colorModeOf({ accentColor: '#4F46E5', progressColor: '#16A34A' })).toBe('theme');
    expect(colorModeOf({ accentColor: '#4F46E5', progressColor: '#9BBBA7' })).toBe('theme');
    expect(colorModeOf({ accentColor: '#DC2626' })).toBe('custom');
    expect(toApi({ _id: 'x', name: 'A', volume: { accentColor: '#DC2626', tiers: TIERS } }).colorMode).toBe('custom');
  });

  test('the storefront gets the mode and the button setting', () => {
    const pub = publicOffer({ _id: 'x', enabled: true, volume: { tiers: TIERS, colorMode: 'theme', ownButton: false } });
    expect(pub).toMatchObject({ colorMode: 'theme', ownButton: false });
  });
});

describe('POST /theme-color', () => {
  const handle = handlerFor(proxyRouter, '/theme-color', 'post');

  test('stores a valid colour for the shop', async () => {
    const res = mockRes();
    await handle({ query: { shop: 'a-shop.myshopify.com' }, body: { color: '#8b7346' } }, res);
    expect(res.body).toEqual({ ok: true });
    expect(Store.updateOne).toHaveBeenCalledWith(
      { shopDomain: 'a-shop.myshopify.com', themeColor: { $ne: '#8B7346' } },
      { $set: { themeColor: '#8B7346' } },
    );
  });

  test('rejects bad colours and bad signatures', async () => {
    Store.updateOne.mockClear();
    const res = mockRes();
    await handle({ query: { shop: 'a-shop.myshopify.com' }, body: { color: 'red;}' } }, res);
    expect(res.statusCode).toBe(400);
    verifyProxySignature.mockReturnValueOnce(false);
    const res2 = mockRes();
    await handle({ query: { shop: 'a-shop.myshopify.com' }, body: { color: '#000000' } }, res2);
    expect(res2.statusCode).toBe(403);
    expect(Store.updateOne).not.toHaveBeenCalled();
  });
});

describe('cart progress bar template (Phase 89b)', () => {
  const BX = [{ minQty: 2, freeQty: 1 }, { minQty: 3, freeQty: 2 }];
  test('defaults to circles, accepts boxed and bar, rejects others', () => {
    expect(sanitizeOffer({ name: 'A', discountType: 'bxgy', tiers: BX }, null).volume.progressStyle).toBe('circles');
    expect(sanitizeOffer({ name: 'A', discountType: 'bxgy', tiers: BX, progressStyle: 'boxed' }, null).volume.progressStyle).toBe('boxed');
    expect(() => sanitizeOffer({ name: 'A', discountType: 'bxgy', tiers: BX, progressStyle: 'zigzag' }, null)).toThrow(/progressStyle/);
  });
  test('the storefront gets the template', () => {
    const pub = publicOffer({ _id: 'x', enabled: true, volume: { discountType: 'bxgy', tiers: BX, progressStyle: 'bar' } });
    expect(pub.progressStyle).toBe('bar');
  });

  test('"same product free" offers get the cart bar template too (phase 91); % offers do not', () => {
    const free = publicOffer({ _id: 'x', enabled: true, volume: { discountType: 'free', tiers: [{ minQty: 3, freeQty: 1 }], progressStyle: 'boxed' } });
    expect(free.progressStyle).toBe('boxed');
    expect(free.freeItems).toBeUndefined();
    const pct = publicOffer({ _id: 'y', enabled: true, volume: { discountType: 'percent', tiers: [{ minQty: 2, percent: 10 }] } });
    expect(pct.progressStyle).toBeUndefined();
  });
  test('"same product free" offers tell the cart which products count (phase 92b)', () => {
    const picked = publicOffer({ _id: 'x', enabled: true, target: { mode: 'products', products: [{ id: '11' }, { id: '22' }] }, volume: { discountType: 'free', tiers: [{ minQty: 3, freeQty: 1 }] } });
    expect(picked.targetMode).toBe('products');
    expect(picked.targetIds).toEqual(['11', '22']);
    const all = publicOffer({ _id: 'y', enabled: true, target: { mode: 'all', products: [] }, volume: { discountType: 'free', tiers: [{ minQty: 3, freeQty: 1 }] } });
    expect(all.targetMode).toBe('all');
    const bx = publicOffer({ _id: 'z', enabled: true, target: { mode: 'all', products: [] }, volume: { discountType: 'bxgy', tiers: [{ minQty: 2, freeQty: 1 }] } });
    expect(bx.targetMode).toBe('all');
  });
  test('cart offers say which products count: picked ones, or all but other offers picks (phase 92e)', () => {
    const shoes = { _id: 'a', enabled: true, target: { mode: 'all', products: [] }, volume: { discountType: 'bxgy', tiers: [{ minQty: 2, freeQty: 1 }] } };
    const kada = { _id: 'b', enabled: true, target: { mode: 'products', products: [{ id: '77' }] }, volume: { discountType: 'amount', tiers: [{ minQty: 2, amount: 5 }] } };
    const off = { _id: 'c', enabled: false, target: { mode: 'products', products: [{ id: '88' }] }, volume: { discountType: 'amount', tiers: [{ minQty: 2, amount: 5 }] } };
    const pub = publicOffer(shoes, [shoes, kada, off]);
    expect(pub.targetMode).toBe('all');
    expect(pub.excludeIds).toEqual(['77']);
    expect(publicOffer(shoes).excludeIds).toEqual([]);
    const picked = publicOffer({ ...shoes, target: { mode: 'products', products: [{ id: '5' }] } }, [kada]);
    expect(picked.targetIds).toEqual(['5']);
  });
});
