'use strict';

/**
 * Phase 87 — "Buy X, pick Y free" (discountType 'bxgy'): free-item pool rules, the function config,
 * the storefront shape and the checkout Function (only picked _ccf_free lines in the pool are free).
 */

const { sanitizeTiers, tierTotal } = require('../utils/quantityTiers');
const { sanitizeOffer, functionConfig, publicOffer } = require('../utils/offers');
const { run } = require('../../extensions/quantity-tier-discount/src/run');

const TIERS = [{ minQty: 2, freeQty: 1 }, { minQty: 3, freeQty: 2 }];

function line(id, product, qty, price, free) {
  return {
    id: `gid://shopify/CartLine/${id}`,
    quantity: qty,
    cost: { amountPerQuantity: { amount: String(price) } },
    giftAttribute: null,
    freeAttribute: free ? { value: '1' } : null,
    merchandise: { __typename: 'ProductVariant', id: `gid://shopify/ProductVariant/${id}`, product: { id: `gid://shopify/Product/${product}` } },
  };
}

function input(config, lines) {
  return { discount: { metafield: { jsonValue: config } }, cart: { lines } };
}

describe('bxgy rules', () => {
  test('buy 1 is allowed, freeQty ascending, price is the full price', () => {
    expect(sanitizeTiers([{ minQty: 1, freeQty: 1 }], 'bxgy')[0]).toMatchObject({ minQty: 1, freeQty: 1, percent: 0 });
    expect(() => sanitizeTiers([{ minQty: 2, freeQty: 0 }], 'bxgy')).toThrow(/freeQty/);
    expect(() => sanitizeTiers(TIERS.concat([{ minQty: 4, freeQty: 2 }]), 'bxgy')).toThrow(/ascending/);
    expect(tierTotal(100, 3, { minQty: 3, freeQty: 2 }, 'bxgy')).toBe(300);
  });

  test('free-item pool is saved and reaches the function and the storefront', () => {
    const o = sanitizeOffer({
      name: 'B2G1', enabled: true, discountType: 'bxgy', tiers: TIERS,
      freeItems: { mode: 'products', products: [{ id: 'gid://shopify/Product/9', title: 'Socks', handle: 'socks' }] },
    });
    expect(o.volume.freeItems).toEqual({ mode: 'products', products: [{ id: '9', title: 'Socks', image: '', handle: 'socks' }] });
    expect(JSON.parse(functionConfig(o, [o])).freeItems).toEqual({ mode: 'products', products: ['9'] });
    expect(publicOffer(o).freeItems.products[0].handle).toBe('socks');
    expect(() => sanitizeOffer({ freeItems: { mode: 'products', products: [] } })).toThrow(/free product/);
    expect(sanitizeOffer({ freeItems: { mode: 'weird' } }).volume.freeItems).toEqual({ mode: 'any', products: [] });
  });
});

describe('bxgy function', () => {
  const any = { enabled: true, discountType: 'bxgy', tiers: TIERS, target: { mode: 'all', exclude: [] }, freeItems: { mode: 'any' } };

  test('2 paid items make 1 picked item free; 3 make 2 free', () => {
    let out = run(input(any, [line(1, 1, 2, 500), line(2, 2, 3, 200, true)]));
    expect(out.operations[0].productDiscountsAdd.candidates[0].targets).toEqual([{ cartLine: { id: 'gid://shopify/CartLine/2', quantity: 1 } }]);
    out = run(input(any, [line(1, 1, 1, 500), line(3, 3, 2, 300), line(2, 2, 3, 200, true)]));
    expect(out.operations[0].productDiscountsAdd.candidates[0].targets[0].cartLine.quantity).toBe(2);
  });

  test('nothing free below the first step, without a picked line, or outside the pool', () => {
    expect(run(input(any, [line(1, 1, 1, 500), line(2, 2, 1, 200, true)])).operations).toEqual([]);
    expect(run(input(any, [line(1, 1, 3, 500)])).operations).toEqual([]);
    const pool = { ...any, freeItems: { mode: 'products', products: ['7'] } };
    expect(run(input(pool, [line(1, 1, 2, 500), line(2, 2, 1, 200, true)])).operations).toEqual([]);
    expect(run(input(pool, [line(1, 1, 2, 500), line(2, 7, 1, 200, true)])).operations).toHaveLength(1);
  });
});

describe('bxgy progress bar colour', () => {
  test('saved, checked and sent to the storefront', () => {
    const o = sanitizeOffer({ name: 'B', enabled: true, discountType: 'bxgy', tiers: TIERS, progressColor: '#DC2626' });
    expect(o.volume.progressColor).toBe('#DC2626');
    expect(publicOffer(o).progressColor).toBe('#DC2626');
    expect(sanitizeOffer({}).volume.progressColor).toBe('#16A34A');
    expect(() => sanitizeOffer({ progressColor: 'red' })).toThrow(/progressColor/);
  });
});
