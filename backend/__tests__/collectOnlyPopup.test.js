/**
 * Phase 108r — "Unlock offer" popups only collect details; the tier discount
 * can be limited to shoppers who gave them (cart attribute _ccf_details=1).
 */
jest.mock('../models/Store', () => ({ findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../services/offers', () => ({ loadOffers: jest.fn(async () => []) }));
jest.mock('../models/DiscountConfig', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn() }));
jest.mock('../models/CodOrder', () => ({}));
jest.mock('../utils/email', () => ({ sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));
jest.mock('../middleware/requireOwner', () => ({ requireAuth: jest.fn(), requireStoreOwner: jest.fn() }));
jest.mock('../utils/shopify', () => ({ verifyProxySignature: jest.fn(() => true), API_VERSION: '2026-10' }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn().mockResolvedValue(null) }));

const Store = require('../models/Store');
const { upsertProfile } = require('../services/profileService');
const { generateDiscount } = require('../routes/discounts');
const { functionConfig } = require('../utils/offers');
const { run, runDelivery } = require('../../extensions/quantity-tier-discount/src/run');

const SHOP = 'demo.myshopify.com';
beforeEach(() => jest.clearAllMocks());

describe('collect action', () => {
  test('saves email + contact + WhatsApp, makes no code, never calls Shopify', async () => {
    global.fetch = jest.fn();
    const r = await generateDiscount(SHOP, { action: 'collect', email: 'Asha@Example.com', phone: '9876543210', source: 'popup',
      whatsappPhone: '9876543210', whatsappConsent: true, sessionId: 's1' }, {});
    expect(r).toEqual({ success: true, collected: true, code: null });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(Store.findOne).not.toHaveBeenCalled();
    const [shop, ids, set] = upsertProfile.mock.calls[0];
    expect(shop).toBe(SHOP);
    expect(ids.email).toBe('asha@example.com');
    expect(set['channels.email.address']).toBe('asha@example.com');
    expect(set['unlock.phone']).toMatch(/^\+91/);
    expect(set['channels.whatsapp.phone']).toMatch(/^\+91/);
    expect(set).not.toHaveProperty('unlock.code');
  });
  test('nothing valid → nothing saved', async () => {
    const r = await generateDiscount(SHOP, { action: 'collect', email: 'nope' }, {});
    expect(r.error).toBe('Nothing to save');
    expect(upsertProfile).not.toHaveBeenCalled();
  });
});

describe('tier discount needs the popup details', () => {
  const offer = { enabled: true, volume: { discountType: 'percentage', tiers: [{ minQty: 2, percent: 10 }] } };
  test('function config carries needsDetails only when asked', () => {
    expect(JSON.parse(functionConfig(offer, [offer], { needsDetails: true })).needsDetails).toBe(true);
    expect(JSON.parse(functionConfig(offer, [offer]))).not.toHaveProperty('needsDetails');
  });
  const line = { id: 'l1', quantity: 3, cost: { amountPerQuantity: { amount: '100.00' } },
    merchandise: { __typename: 'ProductVariant', id: 'gid://shopify/ProductVariant/1', product: { id: 'gid://shopify/Product/9' } } };
  const input = (attr) => ({
    discount: { metafield: { jsonValue: { enabled: true, needsDetails: true, tiers: [{ minQty: 2, percent: 10 }] } } },
    cart: { lines: [line], deliveryGroups: [{ id: 'g1' }], ...(attr ? { detailsAttr: { value: attr } } : {}) },
  });
  test('no details on the cart → no discount', () => {
    expect(run(input(null)).operations).toEqual([]);
    expect(runDelivery(input(null)).operations).toEqual([]);
  });
  test('cart marked _ccf_details=1 → tier discount applies', () => {
    expect(run(input('1')).operations.length).toBe(1);
  });
});
