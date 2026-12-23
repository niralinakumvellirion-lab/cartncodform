'use client';

/**
 * Phase 139: one of the store's own products for the admin previews (picture, name, price), in place of the
 * drawn sample kurta. Loaded once per page from /api/stores/:shop/products (cached 5 min on the backend).
 * null until loaded, and when the store has no active product with a picture: previews keep their sample.
 */

import { useEffect, useState } from 'react';
import { apiGet } from './api';

const cache = new Map(); // shop -> Promise<product[]>
const NONE = [];

/** The active products with a picture (https only), at most `max`. */
export function pickStoreProducts(list, max = 6) {
  return (Array.isArray(list) ? list : [])
    .filter((x) => x && x.title && /^https:\/\//.test(x.imageUrl || ''))
    .slice(0, max)
    .map((p) => ({
      title: String(p.title).slice(0, 80),
      image: p.imageUrl,
      handle: p.handle || '',
      price: p.price != null && Number.isFinite(Number(p.price)) ? Number(p.price) : null,
      compareAtPrice: p.compareAtPrice != null && Number.isFinite(Number(p.compareAtPrice)) ? Number(p.compareAtPrice) : null,
      currency: p.currency || 'INR',
    }));
}

/** The first active product with a picture, or null. */
export function pickStoreProduct(list) {
  return pickStoreProducts(list, 1)[0] || null;
}

/** "₹1,499" in the store's currency; whole numbers drop the decimals. */
export function formatMoney(amount, currency = 'INR') {
  if (amount == null || !Number.isFinite(Number(amount))) return '';
  const n = Number(amount);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency', currency, minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
}

export function loadStoreProducts(shop) {
  if (!shop) return Promise.resolve(NONE);
  if (!cache.has(shop)) {
    cache.set(shop, Promise.resolve()
      .then(() => apiGet(`/api/stores/${encodeURIComponent(shop)}/products?limit=50`))
      .then((list) => pickStoreProducts(list))
      .catch(() => {
        cache.delete(shop); // try again on the next page
        return NONE;
      }));
  }
  return cache.get(shop);
}

export function loadStoreProduct(shop) {
  return loadStoreProducts(shop).then((list) => list[0] || null);
}

/** React hook: up to six of the store's products ([] until loaded, or when there are none). */
export function useStoreProducts(shop) {
  const [products, setProducts] = useState(NONE);
  useEffect(() => {
    let alive = true;
    loadStoreProducts(shop).then((list) => { if (alive) setProducts(list); });
    return () => { alive = false; };
  }, [shop]);
  return products;
}

/** React hook: the store's first product, or null (keep the sample). */
export function useStoreProduct(shop) {
  return useStoreProducts(shop)[0] || null;
}

export function _resetStoreProductCache() {
  cache.clear();
}
