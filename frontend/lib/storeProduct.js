'use client';

/**
 * Phase 139: one of the store's own products for the admin previews (picture, name, price), in place of the
 * drawn sample kurta. Loaded once per page from /api/stores/:shop/products (cached 5 min on the backend).
 * null until loaded, and when the store has no active product with a picture: previews keep their sample.
 */

import { useEffect, useState } from 'react';
import { apiGet } from './api';

const cache = new Map(); // shop -> Promise<product|null>

/** Picks the first active product with a picture; https images only. */
export function pickStoreProduct(list) {
  const p = (Array.isArray(list) ? list : []).find((x) => x && x.title && /^https:\/\//.test(x.imageUrl || ''));
  if (!p) return null;
  const price = Number(p.price);
  return {
    title: String(p.title).slice(0, 80),
    image: p.imageUrl,
    handle: p.handle || '',
    price: Number.isFinite(price) ? price : null,
    compareAtPrice: Number.isFinite(Number(p.compareAtPrice)) ? Number(p.compareAtPrice) : null,
    currency: p.currency || 'INR',
  };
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

export function loadStoreProduct(shop) {
  if (!shop) return Promise.resolve(null);
  if (!cache.has(shop)) {
    cache.set(shop, Promise.resolve()
      .then(() => apiGet(`/api/stores/${encodeURIComponent(shop)}/products?limit=25`))
      .then(pickStoreProduct)
      .catch(() => {
        cache.delete(shop); // try again on the next page
        return null;
      }));
  }
  return cache.get(shop);
}

/** React hook: the store's product, or null (keep the sample). */
export function useStoreProduct(shop) {
  const [product, setProduct] = useState(null);
  useEffect(() => {
    let alive = true;
    loadStoreProduct(shop).then((p) => { if (alive) setProduct(p); });
    return () => { alive = false; };
  }, [shop]);
  return product;
}

export function _resetStoreProductCache() {
  cache.clear();
}
