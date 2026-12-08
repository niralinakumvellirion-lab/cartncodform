'use strict';

/** Phase 88 — Price editor: rules, and the Shopify calls (one bulk update per product, all variants). */

const mockUpdateOne = jest.fn(() => Promise.resolve());
jest.mock('../models/Store', () => ({
  updateOne: (...a) => mockUpdateOne(...a),
  findOne: () => ({ select: () => ({ lean: async () => ({ shopDomain: 's.myshopify.com', accessToken: 't' }) }) }),
}));
jest.mock('../utils/shopify', () => ({ API_VERSION: '2025-01', refreshAccessTokenIfNeeded: async () => 't' }));

const { sanitizePriceUpdate, variantInputs } = require('../utils/priceEditor');
const { applyPrices } = require('../services/priceEditor');

describe('sanitizePriceUpdate', () => {
  test('one price for all picked products; compare-at optional', () => {
    expect(sanitizePriceUpdate({ productIds: ['gid://shopify/Product/1', '2', '2'], price: '499' }))
      .toEqual({ allProducts: false, productIds: ['1', '2'], price: '499.00', compareAtPrice: undefined });
    expect(sanitizePriceUpdate({ productIds: ['1'], price: 499.5, compareAtPrice: '999' }).compareAtPrice).toBe('999.00');
    expect(sanitizePriceUpdate({ productIds: ['1'], price: 499, compareAtPrice: '0' }).compareAtPrice).toBeNull();
  });

  test('rejects bad input', () => {
    expect(() => sanitizePriceUpdate({ productIds: [], price: 1 })).toThrow(/Pick at least one/);
    expect(() => sanitizePriceUpdate({ productIds: ['x'], price: 1 })).toThrow(/product id/);
    expect(() => sanitizePriceUpdate({ productIds: ['1'], price: '' })).toThrow(/Price/);
    expect(() => sanitizePriceUpdate({ productIds: ['1'], price: 0 })).toThrow(/more than 0/);
    expect(() => sanitizePriceUpdate({ productIds: ['1'], price: 500, compareAtPrice: 400 })).toThrow(/more than the price/);
  });

  test('variant inputs keep compare-at when not given', () => {
    expect(variantInputs(['a'], { price: '10.00' })).toEqual([{ id: 'a', price: '10.00' }]);
    expect(variantInputs(['a'], { price: '10.00', compareAtPrice: null })).toEqual([{ id: 'a', price: '10.00', compareAtPrice: null }]);
  });
});

describe('applyPrices', () => {
  afterEach(() => { delete global.fetch; });

  test('updates every variant of each product and reports errors per product', async () => {
    const calls = [];
    global.fetch = jest.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body);
      if (/product\(id/.test(body.query)) {
        if (body.variables.id.endsWith('/9')) return { json: async () => ({ data: { product: null } }) };
        return { json: async () => ({ data: { product: { id: body.variables.id, title: 'Shoe', variants: { nodes: [{ id: 'v1' }, { id: 'v2' }] } } } }) };
      }
      return { json: async () => ({ data: { productVariantsBulkUpdate: { productVariants: [], userErrors: [] } } }) };
    });
    const out = await applyPrices('s.myshopify.com', { productIds: ['1', '9'], price: '499.00' });
    expect(out.updatedProducts).toBe(1);
    expect(out.updatedVariants).toBe(2);
    expect(out.results[1].error).toBe('Product not found');
    const m = calls.find((c) => /productVariantsBulkUpdate/.test(c.query));
    expect(m.variables).toEqual({ productId: 'gid://shopify/Product/1', variants: [{ id: 'v1', price: '499.00' }, { id: 'v2', price: '499.00' }] });
  });

  test('a missing permission stops at once, flags the store and asks for approval once', async () => {
    mockUpdateOne.mockClear();
    let updates = 0;
    global.fetch = jest.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (/product\(id/.test(body.query)) {
        return { json: async () => ({ data: { product: { id: body.variables.id, title: 'Tee', variants: { nodes: [{ id: 'v1' }] } } } }) };
      }
      updates += 1;
      return { json: async () => ({ errors: [{ message: 'Access denied for productVariantsBulkUpdate field. Required access: `write_products`' }] }) };
    });
    const out = await applyPrices('s.myshopify.com', { productIds: ['1', '2', '3'], price: '1.00' });
    expect(out.needsPermission).toBe(true);
    expect(out.results).toEqual([]);
    expect(updates).toBe(1);
    expect(mockUpdateOne).toHaveBeenCalledWith({ shopDomain: 's.myshopify.com' }, { $set: { needsReauth: true } });
  });
});

describe('all products', () => {
  afterEach(() => { delete global.fetch; });

  test('allProducts needs no ids and pages through the store', async () => {
    expect(sanitizePriceUpdate({ allProducts: true, price: 10 })).toMatchObject({ allProducts: true, productIds: [] });
    const updated = [];
    global.fetch = jest.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (/products\(first/.test(body.query)) {
        const first = !body.variables.after;
        return { json: async () => ({ data: { products: {
          nodes: [{ id: first ? 'gid://shopify/Product/1' : 'gid://shopify/Product/2', title: 'P', variants: { nodes: [{ id: 'v' }] } }],
          pageInfo: { hasNextPage: first, endCursor: 'c1' },
        } } }) };
      }
      updated.push(body.variables.productId);
      return { json: async () => ({ data: { productVariantsBulkUpdate: { productVariants: [], userErrors: [] } } }) };
    });
    const out = await applyPrices('s.myshopify.com', { allProducts: true, productIds: [], price: '10.00' });
    expect(updated).toEqual(['gid://shopify/Product/1', 'gid://shopify/Product/2']);
    expect(out.updatedProducts).toBe(2);
  });
});
