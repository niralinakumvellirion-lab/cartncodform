'use strict';

/**
 * Checkout function + offer targets (Phase 85): each offer's discount only covers its products.
 * Settings saved before Phase 85 (no target) still cover every product.
 */

const { run, runDelivery, coversProduct } = require('../../extensions/quantity-tier-discount/src/run');
const { functionConfig, DEFAULT_VOLUME } = require('../utils/offers');

const TIERS = [{ minQty: 2, percent: 10 }, { minQty: 3, percent: 20, freeShipping: true, gift: { variantId: 'gid://shopify/ProductVariant/900' } }];

function line(productId, variantId, quantity, gift = false) {
  return {
    id: `line-${variantId}`,
    quantity,
    cost: { amountPerQuantity: { amount: '100.00' } },
    ...(gift ? { giftAttribute: { value: '1' } } : {}),
    merchandise: {
      __typename: 'ProductVariant',
      id: `gid://shopify/ProductVariant/${variantId}`,
      product: { id: `gid://shopify/Product/${productId}` },
    },
  };
}

function input(config, lines, extra = {}) {
  return { discount: { metafield: { jsonValue: config } }, cart: { lines, ...extra } };
}

const candidates = (r) => {
  const op = (r.operations || []).find((o) => o.productDiscountsAdd);
  return op ? op.productDiscountsAdd.candidates : [];
};
const targetedLines = (r) => candidates(r).flatMap((c) => c.targets.map((t) => t.cartLine.id));

describe('coversProduct', () => {
  test('no target (old settings) → every product', () => {
    expect(coversProduct({ tiers: TIERS }, 'gid://shopify/Product/1')).toBe(true);
  });
  test('picked products only', () => {
    const c = { target: { mode: 'products', products: ['1', '2'] } };
    expect(coversProduct(c, 'gid://shopify/Product/2')).toBe(true);
    expect(coversProduct(c, 'gid://shopify/Product/3')).toBe(false);
  });
  test('all products except the excluded ones', () => {
    const c = { target: { mode: 'all', exclude: ['5'] } };
    expect(coversProduct(c, 'gid://shopify/Product/5')).toBe(false);
    expect(coversProduct(c, 'gid://shopify/Product/6')).toBe(true);
    expect(coversProduct({ target: { mode: 'all' } }, 'gid://shopify/Product/6')).toBe(true);
  });
});

describe('run() with offer targets', () => {
  const cart = [line(1, 11, 2), line(2, 21, 2)];

  test('old settings (no target): both products discounted', () => {
    const r = run(input({ enabled: true, tiers: TIERS }, cart));
    expect(targetedLines(r).sort()).toEqual(['line-11', 'line-21']);
  });

  test('picked-products offer: only its product', () => {
    const r = run(input({ enabled: true, tiers: TIERS, target: { mode: 'products', products: ['1'] } }, cart));
    expect(targetedLines(r)).toEqual(['line-11']);
  });

  test('all-products offer leaves out a product another offer picked', () => {
    const r = run(input({ enabled: true, tiers: TIERS, target: { mode: 'all', exclude: ['1'] } }, cart));
    expect(targetedLines(r)).toEqual(['line-21']);
  });

  test('two offers on one cart: each discount covers its own products, no line twice', () => {
    const all = { _id: 'a', name: 'All', enabled: true, target: { mode: 'all', products: [] }, volume: { ...DEFAULT_VOLUME, tiers: TIERS } };
    const kurtas = { _id: 'k', name: 'Kurtas', enabled: true, target: { mode: 'products', products: [{ id: '1' }] }, volume: { ...DEFAULT_VOLUME, tiers: [{ minQty: 2, percent: 30 }] } };
    const offers = [all, kurtas];
    const rAll = run(input(JSON.parse(functionConfig(all, offers)), cart));
    const rKurtas = run(input(JSON.parse(functionConfig(kurtas, offers)), cart));
    expect(targetedLines(rAll)).toEqual(['line-21']);
    expect(targetedLines(rKurtas)).toEqual(['line-11']);
    expect(candidates(rKurtas)[0].message).toBe('Buy 2+, save 30%');
  });

  test('a product outside the offer does not unlock the gift', () => {
    const gift = line(9, 900, 1, true);
    const r = run(input({ enabled: true, tiers: TIERS, target: { mode: 'products', products: ['1'] } }, [line(2, 21, 3), gift]));
    expect(candidates(r)).toEqual([]);
  });

  test('a covered product unlocks the gift', () => {
    const gift = line(9, 900, 1, true);
    const r = run(input({ enabled: true, tiers: TIERS, target: { mode: 'products', products: ['1'] } }, [line(1, 11, 3), gift]));
    expect(candidates(r).find((c) => c.message === 'Free gift')).toBeDefined();
  });

  test('free shipping only from a covered product', () => {
    const groups = { deliveryGroups: [{ id: 'g1' }] };
    const cfg = { enabled: true, tiers: TIERS, target: { mode: 'products', products: ['1'] } };
    expect(runDelivery(input(cfg, [line(2, 21, 3)], groups)).operations).toEqual([]);
    expect(runDelivery(input(cfg, [line(1, 11, 3)], groups)).operations).toHaveLength(1);
  });
});
