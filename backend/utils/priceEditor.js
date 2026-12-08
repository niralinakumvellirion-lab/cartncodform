'use strict';

/**
 * Price editor (Phase 88) — pure rules. The seller picks products and types one price; every variant of
 * every picked product gets that price. Compare-at price is optional: blank leaves it as it is,
 * "0" removes it.
 */

const MAX_PRODUCTS = 100;
const MAX_PRICE = 100000000;

function productNumericId(raw) {
  const m = /^(?:gid:\/\/shopify\/Product\/)?(\d{1,20})$/.exec(String(raw == null ? '' : raw).trim());
  return m ? m[1] : '';
}

function money(raw, field) {
  const n = Math.round(Number(raw) * 100) / 100;
  if (String(raw).trim() === '' || !Number.isFinite(n) || n < 0 || n > MAX_PRICE)
    throw new Error(`${field} must be a number from 0 to ${MAX_PRICE}`);
  return n;
}

/**
 * Validates { productIds | allProducts: true, price, compareAtPrice? }.
 * Returns { allProducts, productIds:[numeric], price: '499.00', compareAtPrice: '999.00' | null (remove) | undefined (keep) }.
 */
function sanitizePriceUpdate(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('body must be an object');
  const allProducts = raw.allProducts === true;
  if (!allProducts && (!Array.isArray(raw.productIds) || raw.productIds.length === 0)) throw new Error('Pick at least one product');
  const ids = [];
  for (const p of allProducts ? [] : raw.productIds) {
    const id = productNumericId(p);
    if (!id) throw new Error('Every product needs a Shopify product id');
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > MAX_PRODUCTS) throw new Error(`Pick at most ${MAX_PRODUCTS} products at a time`);

  const price = money(raw.price, 'Price');
  if (price <= 0) throw new Error('Price must be more than 0');

  let compareAtPrice;
  if (raw.compareAtPrice !== undefined && raw.compareAtPrice !== null && String(raw.compareAtPrice).trim() !== '') {
    const c = money(raw.compareAtPrice, 'Compare-at price');
    if (c === 0) compareAtPrice = null;
    else if (c <= price) throw new Error('Compare-at price must be more than the price (or 0 to remove it)');
    else compareAtPrice = c.toFixed(2);
  }
  return { allProducts, productIds: ids, price: price.toFixed(2), compareAtPrice };
}

/** Variant inputs for productVariantsBulkUpdate. */
function variantInputs(variantIds, update) {
  return variantIds.map((id) => {
    const v = { id, price: update.price };
    if (update.compareAtPrice !== undefined) v.compareAtPrice = update.compareAtPrice;
    return v;
  });
}

// "All products" stops here so one click cannot run for ever on a huge catalogue.
const MAX_ALL_PRODUCTS = 2000;

module.exports = { sanitizePriceUpdate, variantInputs, MAX_PRODUCTS, MAX_ALL_PRODUCTS };
