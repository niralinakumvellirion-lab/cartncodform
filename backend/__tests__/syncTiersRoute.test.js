'use strict';

/**
 * "Sync again" routes — the reason must reach the admin screen. A failure answers 200
 * { synced: false, syncError }, never a bare 500.
 *   POST /api/discounts/:shop/sync-tiers  (kept for an admin page loaded before Phase 85)
 *   POST /api/offers/:shop/sync           (Phase 85)
 * Both sync all upsell offers; each offer stores its own lastSyncError (see offerSync.test.js).
 */

jest.mock('../models/Store', () => ({ findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/DiscountConfig', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/CodOrder', () => ({}));
jest.mock('../models/Offer', () => ({}));
jest.mock('../utils/email', () => ({ sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));
jest.mock('../middleware/requireOwner', () => ({ requireAuth: jest.fn(), requireStoreOwner: jest.fn() }));
jest.mock('../utils/shopify', () => ({ verifyProxySignature: jest.fn(() => true), API_VERSION: '2026-10' }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn() }));
jest.mock('../services/offerSync', () => ({ syncOffers: jest.fn(), removeOfferDiscount: jest.fn() }));
jest.mock('../services/offers', () => ({ loadOffers: jest.fn(async () => []) }));

const { syncOffers } = require('../services/offerSync');

function handlerOf(router, path) {
  const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods.post);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

function mockRes() {
  const res = { body: null, statusCode: 200 };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const ROUTES = [
  ['POST /api/discounts/:shop/sync-tiers', () => handlerOf(require('../routes/discounts'), '/:shopDomain/sync-tiers')],
  ['POST /api/offers/:shop/sync', () => handlerOf(require('../routes/offers'), '/:shopDomain/sync')],
];

describe.each(ROUTES)('%s', (_name, getHandler) => {
  const run = async (shop = ' Demo.myshopify.com ') => {
    const res = mockRes();
    await getHandler()({ params: { shopDomain: shop } }, res);
    return res;
  };

  test('success -> synced: true', async () => {
    syncOffers.mockResolvedValue({ synced: true, results: [] });
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ synced: true, syncError: null });
    expect(syncOffers).toHaveBeenCalledWith('demo.myshopify.com');
  });

  test('service says not synced -> reason returned', async () => {
    syncOffers.mockResolvedValue({ synced: false, error: 'Store not connected', results: [] });
    const res = await run();
    expect(res.body).toMatchObject({ synced: false, syncError: 'Store not connected' });
  });

  test('service throws -> 200 with the reason (not a bare 500)', async () => {
    syncOffers.mockRejectedValue(new Error('Shopify refused the request: Invalid API key or access token'));
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ synced: false, syncError: 'Shopify refused the request: Invalid API key or access token' });
  });

  test('a very long reason is cut to 300 characters', async () => {
    syncOffers.mockRejectedValue(new Error('x'.repeat(2000)));
    const res = await run();
    expect(res.body.syncError).toHaveLength(300);
  });
});
