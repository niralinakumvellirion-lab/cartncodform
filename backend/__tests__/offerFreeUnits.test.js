'use strict';

/**
 * Phase 86 — "Buy X, get Y free" (discountType 'free'): validation, the shared price rule, the
 * prepaid subtotal, the storefront shape and the checkout Function (cheapest units free).
 */

const { sanitizeTiers, tierTotal, tierSaving, publicTiers, normalizeDiscountType } = require('../utils/quantityTiers');
const { sanitizeOffer, functionConfig } = require('../utils/offers');
const { subtotalFor } = require('../utils/prepaidOffer');
const { run, freeUnits } = require('../../extensions/quantity-tier-discount/src/run');

const FREE_TIERS = [
  { minQty: 2, percent: 0, freeQty: 1, badge: '' },          // Buy 1 get 1
  { minQty: 5, percent: 0, freeQty: 3, badge: 'Best value' }, // Buy 2 get 3
];

describe('sanitizeTiers with discountType free', () => {
  test('keeps freeQty, stores percent 0', () => {
    expect(sanitizeTiers([{ minQty: 2, freeQty: 1 }, { minQty: 5, freeQty: '3', badge: 'Hot' }], 'free')).toEqual([
      { minQty: 2, percent: 0, freeQty: 1, badge: '', subtitle: '' },
      { minQty: 5, percent: 0, freeQty: 3, badge: 'Hot', subtitle: '' },
    ]);
    expect(normalizeDiscountType('free')).toBe('free');
  });

  test('freeQty must be 1..minQty-1 and whole', () => {
    expect(() => sanitizeTiers([{ minQty: 2, freeQty: 0 }], 'free')).toThrow(/freeQty must be a whole number from 1 to 1/);
    expect(() => sanitizeTiers([{ minQty: 2, freeQty: 2 }], 'free')).toThrow(/freeQty/);
    expect(() => sanitizeTiers([{ minQty: 3, freeQty: 1.5 }], 'free')).toThrow(/freeQty/);
    expect(() => sanitizeTiers([{ minQty: 2 }], 'free')).toThrow(/freeQty/);
  });

  test('freeQty must go up step by step', () => {
    expect(() => sanitizeTiers([{ minQty: 2, freeQty: 1 }, { minQty: 3, freeQty: 1 }], 'free'))
      .toThrow(/freeQty must be strictly ascending/);
  });
});

describe('price rule', () => {
  test('free units cost nothing; more than the step does not add free units', () => {
    expect(tierTotal(500, 2, FREE_TIERS[0], 'free')).toBe(500);
    expect(tierSaving(500, 2, FREE_TIERS[0], 'free')).toBe(500);
    expect(tierTotal(500, 3, FREE_TIERS[0], 'free')).toBe(1000);
    expect(tierTotal(499.5, 5, FREE_TIERS[1], 'free')).toBe(999);
  });

  test('prepaid subtotal uses the same rule', () => {
    const qt = { enabled: true, discountType: 'free', tiers: FREE_TIERS };
    expect(subtotalFor(500, 5, qt)).toBe(1000);
  });
});

describe('offer + storefront shape', () => {
  test('sanitizeOffer accepts a free offer and the function config carries it', () => {
    const offer = sanitizeOffer({ name: 'BOGO', enabled: true, discountType: 'free', tiers: FREE_TIERS });
    expect(offer.volume.discountType).toBe('free');
    expect(offer.volume.tiers[1].freeQty).toBe(3);
    const cfg = JSON.parse(functionConfig(offer, [offer]));
    expect(cfg.discountType).toBe('free');
    expect(cfg.tiers[0].freeQty).toBe(1);
  });

  test('publicTiers sends freeQty to the widget only when set', () => {
    expect(publicTiers(FREE_TIERS)[0].freeQty).toBe(1);
    expect(publicTiers([{ minQty: 2, percent: 10 }])[0]).not.toHaveProperty('freeQty');
  });
});

// ── checkout Function ────────────────────────────────────────────────────────

function line(id, qty, price, extra = {}) {
  return {
    id: `gid://shopify/CartLine/${id}`, quantity: qty, cost: { amountPerQuantity: { amount: price } },
    merchandise: { __typename: 'ProductVariant', id: `v${id}`, product: { id: extra.product || 'gid://shopify/Product/1' } },
    ...(extra.gift ? { giftAttribute: { value: '1' } } : {}),
  };
}

function cart(lines, config = {}) {
  return {
    discount: { metafield: { jsonValue: { enabled: true, discountType: 'free', tiers: FREE_TIERS, ...config } } },
    cart: { cost: { subtotalAmount: { currencyCode: 'INR' } }, lines },
  };
}

function candidates(result) {
  const op = (result.operations || []).find((o) => o.productDiscountsAdd);
  return op ? op.productDiscountsAdd.candidates : [];
}

describe('Function: free units', () => {
  test('1 item → nothing', () => {
    expect(candidates(run(cart([line(1, 1, '500.00')])))).toEqual([]);
  });

  test('2 items → 1 unit 100% off with a Buy 1 get 1 message', () => {
    const [c] = candidates(run(cart([line(1, 2, '500.00')])));
    expect(c.targets).toEqual([{ cartLine: { id: 'gid://shopify/CartLine/1', quantity: 1 } }]);
    expect(c.value).toEqual({ percentage: { value: '100' } });
    expect(c.message).toBe('Buy 1, get 1 free');
  });

  test('5 items over two variants → the 3 cheapest units are free', () => {
    const [c] = candidates(run(cart([line(1, 3, '700.00'), line(2, 2, '500.00')])));
    expect(c.targets).toEqual([
      { cartLine: { id: 'gid://shopify/CartLine/2', quantity: 2 } },
      { cartLine: { id: 'gid://shopify/CartLine/1', quantity: 1 } },
    ]);
    expect(c.message).toBe('Buy 2, get 3 free');
  });

  test('gift lines and products outside the offer do not count', () => {
    const lines = [
      line(1, 1, '500.00'),
      line(2, 1, '0.00', { gift: true }),
      line(3, 1, '500.00', { product: 'gid://shopify/Product/9' }),
    ];
    expect(candidates(run(cart(lines, { target: { mode: 'products', products: ['1', '9'] } })))).toEqual([]);
    expect(candidates(run(cart([line(1, 2, '500.00')], { target: { mode: 'products', products: ['9'] } })))).toEqual([]);
  });

  test('freeUnits never gives more than the cart has', () => {
    expect(freeUnits([line(1, 1, '1.00')], 3)).toEqual([{ id: 'gid://shopify/CartLine/1', quantity: 1 }]);
    expect(freeUnits([line(1, 2, '1.00')], 0)).toEqual([]);
  });
});
