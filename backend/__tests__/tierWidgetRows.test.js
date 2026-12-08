'use strict';

/**
 * Phase 1 tier widget: rows layout + display extras.
 * - utils: subtitle, sanitizeTierDisplay, publicTierDisplay, normalizeLayout
 * - POST /api/offers/:shop accepts 'rows' and the new fields (Phase 85: was PATCH /api/discounts config)
 * - GET /discount-config (proxy) sends them to the storefront
 */

jest.mock('../models/Store', () => ({ findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/DiscountConfig', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/CodOrder', () => ({}));
jest.mock('../utils/email', () => ({ sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));
jest.mock('../middleware/requireOwner', () => ({ requireAuth: jest.fn(), requireStoreOwner: jest.fn() }));
jest.mock('../utils/shopify', () => ({ verifyProxySignature: jest.fn(() => true), API_VERSION: '2026-10' }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn().mockResolvedValue(null) }));
jest.mock('../services/offerSync', () => ({ syncOffers: jest.fn().mockResolvedValue({ synced: true, results: [] }), removeOfferDiscount: jest.fn() }));
jest.mock('../services/offers', () => ({ loadOffers: jest.fn(async () => []) }));
jest.mock('../models/Offer', () => ({ create: jest.fn(async (d) => ({ _id: 'o1', ...d })), findById: jest.fn(() => ({ lean: async () => null })) }));

const {
  sanitizeTiers, sanitizeTierDisplay, publicTierDisplay, publicTiers, normalizeLayout,
} = require('../utils/quantityTiers');
const DiscountConfig = require('../models/DiscountConfig');
const discountsRouter = require('../routes/discounts');
const offersRouter = require('../routes/offers');
const Offer = require('../models/Offer');
const { loadOffers } = require('../services/offers');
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

const SHOP = 'demo.myshopify.com';

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  DiscountConfig.findOneAndUpdate.mockReturnValue({ lean: () => Promise.resolve({ quantityTiers: {} }) });
  DiscountConfig.updateOne.mockResolvedValue({});
});
afterEach(() => jest.restoreAllMocks());

// ── utils ────────────────────────────────────────────────────────────────────

describe('tier subtitle', () => {
  test('kept, trimmed and capped at 40 chars', () => {
    const out = sanitizeTiers([
      { minQty: 2, percent: 10, badge: '', subtitle: '  Save a little  ' },
      { minQty: 3, percent: 20, badge: '', subtitle: 'x'.repeat(60) },
    ]);
    expect(out[0].subtitle).toBe('Save a little');
    expect(out[1].subtitle).toHaveLength(40);
  });

  test('missing subtitle -> empty string', () => {
    expect(sanitizeTiers([{ minQty: 2, percent: 10 }])[0].subtitle).toBe('');
  });
});

describe('sanitizeTierDisplay', () => {
  test('picks only known keys, trims text to 40, keeps booleans', () => {
    const out = sanitizeTierDisplay({
      topLabel: '  Limited time offer  ',
      footerNote: 'y'.repeat(50),
      showCompareAt: false,
      showTotal: true,
      showSingle: true,
      heading: 'ignored here',
      evil: 'nope',
    });
    expect(out).toEqual({
      topLabel: 'Limited time offer',
      footerNote: 'y'.repeat(40),
      showCompareAt: false,
      showTotal: true,
      showSingle: true,
    });
  });

  test('non-boolean flags and non-string text are ignored', () => {
    expect(sanitizeTierDisplay({ showTotal: 'yes', showSingle: 1, topLabel: 5 })).toEqual({});
  });

  test('bad input -> empty object', () => {
    expect(sanitizeTierDisplay(null)).toEqual({});
    expect(sanitizeTierDisplay('x')).toEqual({});
  });
});

describe('publicTierDisplay / normalizeLayout / publicTiers', () => {
  test('defaults for an old doc without the new fields', () => {
    expect(publicTierDisplay({ layout: 'list' })).toEqual({
      layout: 'list', discountType: 'percent', topLabel: '', footerNote: '', showCompareAt: true, showTotal: true, showSingle: false, variantPicker: false,
    });
  });

  test('unknown layout falls back to cards; rows is allowed', () => {
    expect(normalizeLayout('grid')).toBe('cards');
    expect(normalizeLayout('rows')).toBe('rows');
  });

  test('publicTiers copies only public tier fields', () => {
    expect(publicTiers([{ minQty: 2, percent: 10, badge: 'Hot', subtitle: 'Nice', secret: 1 }]))
      .toEqual([{ minQty: 2, percent: 10, badge: 'Hot', subtitle: 'Nice' }]);
    expect(publicTiers(undefined)).toEqual([]);
  });
});

// ── Saving an offer (POST /api/offers/:shop) ────────────────────────────────

const patch = handlerFor(discountsRouter, '/:shopDomain/config', 'patch');

test('PATCH /api/discounts config no longer takes quantityTiers (moved to offers)', async () => {
  const res = mockRes();
  await patch({ params: { shopDomain: SHOP }, body: { quantityTiers: { enabled: true } } }, res);
  expect(res.statusCode).toBe(400);
  expect(res.body.error).toMatch(/Upsell offers/);
  expect(DiscountConfig.findOneAndUpdate).not.toHaveBeenCalled();
});

// Saves a new offer with these volume fields through POST /api/offers/:shop; returns the saved volume.
async function runPatch(fields) {
  const res = mockRes();
  await handlerFor(offersRouter, '/:shopDomain', 'post')({ params: { shopDomain: SHOP }, body: { name: 'Test', ...fields } }, res);
  const calls = Offer.create.mock.calls;
  return { res, vol: calls.length ? calls[0][0].volume : {} };
}

describe('offer save: rows fields', () => {
  test('rows layout and display fields are saved', async () => {
    const { res, vol } = await runPatch({
      layout: 'rows', topLabel: ' Bundle and save ', footerNote: 'Free delivery',
      showCompareAt: false, showTotal: true, showSingle: true,
    });
    expect(res.statusCode).toBe(201);
    expect(vol.layout).toBe('rows');
    expect(vol.topLabel).toBe('Bundle and save');
    expect(vol.footerNote).toBe('Free delivery');
    expect(vol.showCompareAt).toBe(false);
    expect(vol.showTotal).toBe(true);
    expect(vol.showSingle).toBe(true);
  });

  test('unknown layout -> 400', async () => {
    const { res } = await runPatch({ layout: 'grid' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/rows/);
  });

  test('tier subtitles are saved through sanitizeTiers', async () => {
    const { vol } = await runPatch({ tiers: [{ minQty: 2, percent: 10, badge: '', subtitle: 'Try it' }] });
    expect(vol.tiers).toEqual([{ minQty: 2, percent: 10, badge: '', subtitle: 'Try it' }]);
  });

  test('display fields absent -> defaults kept', async () => {
    const { vol } = await runPatch({ heading: 'Hello' });
    expect(vol.heading).toBe('Hello');
    expect(vol).toMatchObject({ topLabel: '', footerNote: '', showCompareAt: true, showTotal: true, showSingle: false });
  });
});

// ── GET /discount-config (proxy) ─────────────────────────────────────────────

describe('GET /discount-config sends rows fields', () => {
  const get = handlerFor(proxyRouter, '/discount-config', 'get');

  test('rows config reaches the storefront', async () => {
    DiscountConfig.findOne.mockReturnValue({ lean: () => Promise.resolve({ offersMigratedAt: new Date() }) });
    loadOffers.mockResolvedValueOnce([{
      _id: 'o1', name: 'Rows', enabled: true, target: { mode: 'all', products: [] },
      volume: {
        heading: 'Buy more', accentColor: '#111827', layout: 'rows',
        topLabel: 'Limited time offer', footerNote: '', showCompareAt: true, showTotal: false, showSingle: true,
        tiers: [{ minQty: 2, percent: 10, badge: 'Most popular', subtitle: 'Good deal' }],
      },
    }]);
    const res = mockRes();
    await get({ query: { shop: SHOP } }, res);
    const qt = res.body.quantityTiers;
    expect(qt.layout).toBe('rows');
    expect(qt.topLabel).toBe('Limited time offer');
    expect(qt.showTotal).toBe(false);
    expect(qt.showSingle).toBe(true);
    expect(qt.tiers[0]).toEqual({ minQty: 2, percent: 10, badge: 'Most popular', subtitle: 'Good deal' });
  });
});

// ── Phase 2a: discountType ──────────────────────────────────────────────────

describe('offer save: discountType', () => {
  test('amount tiers are validated and saved with the type', async () => {
    const { res, vol } = await runPatch({
      discountType: 'amount',
      tiers: [{ minQty: 2, amount: 200, badge: '' }, { minQty: 3, amount: 400, badge: 'Hot' }],
    });
    expect(res.statusCode).toBe(201);
    expect(vol.discountType).toBe('amount');
    expect(vol.tiers).toEqual([
      { minQty: 2, percent: 0, amount: 200, badge: '', subtitle: '' },
      { minQty: 3, percent: 0, amount: 400, badge: 'Hot', subtitle: '' },
    ]);
  });

  test('tiers sent without a type are percent tiers', async () => {
    const { vol } = await runPatch({ tiers: [{ minQty: 2, percent: 10, badge: '' }] });
    expect(vol.discountType).toBe('percent');
  });

  test('type without tiers -> 400', async () => {
    const { res } = await runPatch({ discountType: 'amount' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/together with tiers/);
  });

  test('unknown type -> 400', async () => {
    const { res } = await runPatch({ discountType: 'bogo', tiers: [{ minQty: 2, percent: 10 }] });
    expect(res.statusCode).toBe(400);
  });

  test('bad amount -> 400 with the reason', async () => {
    const { res } = await runPatch({ discountType: 'amount', tiers: [{ minQty: 2, amount: 0 }] });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/amount must be between/);
  });
});

describe('variantPicker setting (Phase 2c)', () => {
  test('offer save keeps it; storefront gets it (default off)', async () => {
    const { vol } = await runPatch({ variantPicker: true });
    expect(vol.variantPicker).toBe(true);
    expect(publicTierDisplay({ variantPicker: true }).variantPicker).toBe(true);
    expect(publicTierDisplay({}).variantPicker).toBe(false);
  });
  test('non-boolean is ignored', async () => {
    const { vol } = await runPatch({ variantPicker: 'yes' });
    expect(vol.variantPicker).toBe(false);
  });
});

describe('combinesWith (Combinations)', () => {
  const { sanitizeCombinesWith } = require('../utils/quantityTiers');

  test('sanitize: only real true counts; missing = false', () => {
    expect(sanitizeCombinesWith({ productDiscounts: true, orderDiscounts: 'yes', extra: true }))
      .toEqual({ productDiscounts: true, orderDiscounts: false, shippingDiscounts: false });
    expect(sanitizeCombinesWith()).toEqual({ productDiscounts: false, orderDiscounts: false, shippingDiscounts: false });
  });

  test('saving the offer keeps it and triggers a Shopify sync', async () => {
    const { syncOffers } = require('../services/offerSync');
    const { vol } = await runPatch({ combinesWith: { orderDiscounts: true } });
    expect(vol.combinesWith).toEqual({ productDiscounts: false, orderDiscounts: true, shippingDiscounts: false });
    expect(syncOffers).toHaveBeenCalledWith(SHOP);
  });
});
