'use strict';

/**
 * Phase 96 — "Buy N for a set price" offers ('bundle'): rules, checkout function, COD price, storefront
 * config and the built-in-discount fallback.
 */

const { run, bundleGroups: fnGroups } = require('../../extensions/quantity-tier-discount/src/run');
const QT = require('../utils/quantityTiers');
const { publicOffer } = require('../utils/offers');
const { nativeDiscountInputs, sharedUnitPrice } = require('../utils/nativeDiscounts');

const TIERS = [{ minQty: 2, price: 999 }, { minQty: 3, price: 1399 }];

function line(productId, quantity, amount, extra = {}) {
  return {
    id: `line-${productId}-${amount}`,
    quantity,
    cost: { amountPerQuantity: { amount: String(amount) } },
    ...extra,
    merchandise: {
      __typename: 'ProductVariant',
      id: `gid://shopify/ProductVariant/${productId}0`,
      product: { id: `gid://shopify/Product/${productId}` },
    },
  };
}
const cfg = (over = {}) => ({ enabled: true, discountType: 'bundle', tiers: TIERS, ...over });
const input = (config, lines, rate) => ({
  discount: { metafield: { jsonValue: config } },
  ...(rate ? { presentmentCurrencyRate: rate } : {}),
  cart: { lines, cost: { subtotalAmount: { currencyCode: 'INR' } } },
});
const cands = (r) => {
  const op = (r.operations || []).find((o) => o.productDiscountsAdd);
  return op ? op.productDiscountsAdd.candidates : [];
};

describe('sanitizeTiers bundle', () => {
  test('keeps price, needs it to go up', () => {
    expect(QT.sanitizeTiers(TIERS, 'bundle')).toEqual([
      { minQty: 2, percent: 0, price: 999, badge: '', subtitle: '' },
      { minQty: 3, percent: 0, price: 1399, badge: '', subtitle: '' },
    ]);
    expect(() => QT.sanitizeTiers([{ minQty: 2, price: 999 }, { minQty: 3, price: 900 }], 'bundle')).toThrow(/go up/);
    expect(() => QT.sanitizeTiers([{ minQty: 2, price: 0 }], 'bundle')).toThrow(/price/);
    expect(() => QT.sanitizeTiers([{ minQty: 1, price: 99 }], 'bundle')).toThrow(/minQty/);
  });
});

describe('bundleGroups (backend and function agree)', () => {
  test.each([[1, [], 1], [2, [2], 0], [3, [3], 0], [4, [3], 1], [5, [3, 2], 0], [6, [3, 3], 0]])(
    '%i items', (n, sizes, left) => {
      const b = QT.bundleGroups(TIERS, n);
      expect(b.groups.map((t) => t.minQty)).toEqual(sizes);
      expect(b.left).toBe(left);
      expect(fnGroups(TIERS, n).map((t) => t.minQty)).toEqual(sizes);
    });
});

describe('tierTotal bundle (COD form, widget)', () => {
  test('set price, leftovers at full price, never more than full', () => {
    expect(QT.tierTotal(600, 2, TIERS[0], 'bundle', TIERS)).toBe(999);
    expect(QT.tierTotal(600, 4, TIERS[1], 'bundle', TIERS)).toBe(1999);
    expect(QT.tierTotal(600, 5, TIERS[1], 'bundle', TIERS)).toBe(2398);
    expect(QT.tierTotal(400, 2, TIERS[0], 'bundle', TIERS)).toBe(800);
    expect(QT.tierSaving(600, 3, TIERS[1], 'bundle', TIERS)).toBe(401);
  });
});

describe('checkout function bundle', () => {
  test('two different products make one bundle at the set price', () => {
    const r = run(input(cfg(), [line(1, 1, 600), line(2, 1, 700)]));
    const c = cands(r);
    expect(c).toHaveLength(1);
    expect(c[0].value.fixedAmount).toEqual({ amount: '301.00', appliesToEachItem: false });
    expect(c[0].message).toBe('Buy 2 for ₹999');
    expect(c[0].targets.map((t) => t.cartLine.quantity)).toEqual([1, 1]);
  });

  test('one item: no discount; 5 items: 3-bundle + 2-bundle, dearest items first', () => {
    expect(cands(run(input(cfg(), [line(1, 1, 600)])))).toHaveLength(0);
    const c = cands(run(input(cfg(), [line(1, 3, 600), line(2, 2, 500)])));
    // 3 × 600 = 1800 → 1399 (401 off); 2 × 500 = 1000 → 999 (1 off)
    expect(c[0].value.fixedAmount.amount).toBe('402.00');
    expect(c[0].message).toBe('Buy 3 for ₹1399');
  });

  test('leftover items are not targeted', () => {
    const c = cands(run(input(cfg(), [line(1, 4, 600)])));
    expect(c[0].targets).toEqual([{ cartLine: { id: 'line-1-600', quantity: 3 } }]);
    expect(c[0].value.fixedAmount.amount).toBe('401.00');
  });

  test('cheap items never cost more; other products and free/gift lines do not count', () => {
    expect(cands(run(input(cfg(), [line(1, 2, 300)])))).toHaveLength(0);
    const target = { mode: 'products', products: ['1'] };
    const c = cands(run(input(cfg({ target }), [line(1, 1, 600), line(2, 1, 700), line(1, 1, 600, { freeAttribute: { value: '1' } })])));
    expect(c).toHaveLength(0);
  });

  test('set price follows the cart currency', () => {
    const c = cands(run(input(cfg(), [line(1, 2, 12)], 0.012)));
    // 999 × 0.012 = 11.99 → 24 − 11.99
    expect(c[0].value.fixedAmount.amount).toBe('12.01');
  });
});

describe('storefront config and built-in fallback', () => {
  const offer = {
    _id: 'o1', enabled: true, target: { mode: 'all' },
    volume: { discountType: 'bundle', tiers: [{ minQty: 2, percent: 0, price: 999 }], heading: 'Mix & match' },
  };
  test('public offer carries the price, coverage and progress bar', () => {
    const p = publicOffer(offer, [offer]);
    expect(p.discountType).toBe('bundle');
    expect(p.tiers[0].price).toBe(999);
    expect(p.targetMode).toBe('all');
    expect(p.progressStyle).toBe('circles');
  });
  test('built-in discounts need the shared price', () => {
    expect(() => nativeDiscountInputs(offer, { allCollectionId: 'x' })).toThrow(/same price/);
  });

  // Phase 96b: stores without our function (custom app, no Plus) get "N items, X off" when prices match.
  test('built-in copy: 2 for 999 at 600 each = 201 off, minimum 2 items, picked products', () => {
    const picked = { ...offer, target: { mode: 'products', products: [{ id: '7' }, { id: '8' }] } };
    const out = nativeDiscountInputs(picked, { unitPrice: 600 });
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('basic');
    expect(out[0].input.minimumRequirement).toEqual({ quantity: { greaterThanOrEqualToQuantity: '2' } });
    expect(out[0].input.customerGets.value).toEqual({ discountAmount: { amount: '201.00', appliesOnEachItem: false } });
    expect(out[0].input.customerGets.items.products.productsToAdd).toEqual(['gid://shopify/Product/7', 'gid://shopify/Product/8']);
  });

  test('a set price at or above full price makes no discount', () => {
    expect(nativeDiscountInputs(offer, { unitPrice: 400 })).toEqual([]);
  });

  test('sharedUnitPrice: one price, or a clear error', () => {
    expect(sharedUnitPrice([{ min: 600, max: 600 }, { min: 600, max: 600 }])).toBe(600);
    expect(() => sharedUnitPrice([{ min: 600, max: 600 }, { min: 800, max: 800 }])).toThrow(/same price/);
    expect(() => sharedUnitPrice([{ min: 600, max: 700 }])).toThrow(/sizes/);
    expect(() => sharedUnitPrice([])).toThrow(/at least one/);
  });
});
