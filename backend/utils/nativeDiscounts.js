'use strict';

/**
 * Phase 90 — Shopify's own (built-in) automatic discounts for an offer, used when Shopify refuses our
 * discount function ("Shop must be on a Shopify Plus plan to activate functions from a custom app").
 * Built-in discounts work on every plan. One discount per tier; Shopify gives the shopper the best
 * one that applies (they never stack with each other).
 *
 *   percent → "Amount off products": tier.percent % off, minimum tier.minQty items
 *   amount  → "Amount off products": tier.amount off the items together, minimum tier.minQty items
 *   free    → "Buy X get Y": buy minQty - freeQty, get freeQty of the same products free
 *   bxgy    → "Buy X get Y": buy minQty, get freeQty free from the free-item pool
 *   bundle  → "Amount off products": (unit price × minQty − set price) off, minimum minQty items.
 *             Exact only when all the offer's products share one price (Phase 96b): offerSync checks
 *             that and passes opts.unitPrice. The saving applies once per order.
 *
 * Not covered here (function only): free shipping and free gift perks on a tier.
 */

const { discountTitle } = require('./offers');
const { sanitizeCombinesWith, normalizeDiscountType } = require('./quantityTiers');

const ALL_PRODUCTS_HANDLE = 'shopireachboost-all-products';

function isPlusRequiredError(err) {
  const msg = err && err.message ? err.message : String(err || '');
  return /shopify plus/i.test(msg) && /function/i.test(msg);
}

function productGids(list) {
  return (list || [])
    .map((p) => String((p && p.id) || p || '').replace(/\D/g, ''))
    .filter(Boolean)
    .map((id) => `gid://shopify/Product/${id}`);
}

/** Items the offer applies to. allCollectionId stands in for "all products" where Shopify needs a list. */
function targetItems(offer, { allowAll, allCollectionId }) {
  if (offer.target && offer.target.mode === 'products') {
    return { products: { productsToAdd: productGids(offer.target.products) } };
  }
  if (allowAll) return { all: true };
  if (!allCollectionId) throw new Error('No all-products collection for a Buy X get Y discount');
  return { collections: { add: [allCollectionId] } };
}

function freeItems(offer, opts) {
  const fi = offer.volume && offer.volume.freeItems;
  if (fi && fi.mode === 'products' && (fi.products || []).length) {
    return { products: { productsToAdd: productGids(fi.products) } };
  }
  if (!opts.allCollectionId) throw new Error('No all-products collection for a Buy X get Y discount');
  return { collections: { add: [opts.allCollectionId] } };
}

/** True when this offer needs the hidden all-products collection. */
function needsAllCollection(offer) {
  const type = normalizeDiscountType(offer.volume && offer.volume.discountType);
  if (type === 'percent' || type === 'amount') return false;
  const allTarget = !(offer.target && offer.target.mode === 'products');
  const fi = offer.volume && offer.volume.freeItems;
  const anyPool = type === 'bxgy' && !(fi && fi.mode === 'products' && (fi.products || []).length);
  return allTarget || anyPool;
}

/**
 * [{ kind: 'basic' | 'bxgy', input }] — one built-in automatic discount per tier.
 * opts: { allCollectionId, startsAt }
 */
function nativeDiscountInputs(offer, opts = {}) {
  const v = offer.volume || {};
  const type = normalizeDiscountType(v.discountType);
  const tiers = (Array.isArray(v.tiers) ? v.tiers : []).filter((t) => Number(t.minQty) > 0);
  const startsAt = opts.startsAt || new Date(Date.now() - 60000).toISOString();
  // Tiers of one offer must never stack on each other; order / shipping discounts may.
  const cw = sanitizeCombinesWith(v.combinesWith);
  const combinesWith = { productDiscounts: false, orderDiscounts: !!cw.orderDiscounts, shippingDiscounts: !!cw.shippingDiscounts };
  const base = discountTitle(offer);
  const out = [];

  // Phase 96b: "N for a set price" as "N items, X off" — only when all the offer's products share one price.
  if (type === 'bundle') {
    const unit = Number(opts.unitPrice);
    if (!(unit > 0)) throw new Error('"Buy N for a set price" needs all the offer\'s products to have the same price.');
    for (const t of tiers) {
      const minQty = Number(t.minQty);
      const off = Math.round((unit * minQty - (Number(t.price) || 0)) * 100) / 100;
      if (!(off > 0)) continue;
      out.push({
        kind: 'basic',
        input: {
          title: `${base} · ${minQty} for ${Number(t.price)}`.slice(0, 255),
          startsAt,
          combinesWith,
          minimumRequirement: { quantity: { greaterThanOrEqualToQuantity: String(minQty) } },
          customerGets: {
            value: { discountAmount: { amount: off.toFixed(2), appliesOnEachItem: false } },
            items: targetItems(offer, { ...opts, allowAll: false }),
          },
        },
      });
    }
    return out;
  }
  for (const t of tiers) {
    const minQty = Number(t.minQty);
    const freeQty = Number(t.freeQty) || 0;
    if (type === 'percent' || type === 'amount') {
      const value = type === 'percent'
        ? { percentage: Math.min(100, Math.max(0, Number(t.percent) || 0)) / 100 }
        : { discountAmount: { amount: String(Math.max(0, Number(t.amount) || 0)), appliesOnEachItem: false } };
      if (type === 'percent' && !(Number(t.percent) > 0)) continue;
      if (type === 'amount' && !(Number(t.amount) > 0)) continue;
      out.push({
        kind: 'basic',
        input: {
          title: `${base} · Buy ${minQty}`.slice(0, 255),
          startsAt,
          combinesWith,
          minimumRequirement: { quantity: { greaterThanOrEqualToQuantity: String(minQty) } },
          customerGets: { value, items: targetItems(offer, { ...opts, allowAll: true }) },
        },
      });
      continue;
    }
    if (freeQty < 1) continue;
    // 'free': minQty counts every unit, freeQty of them free. 'bxgy': minQty paid, then freeQty picked free.
    const buyQty = type === 'free' ? minQty - freeQty : minQty;
    if (buyQty < 1) continue;
    const buys = targetItems(offer, { ...opts, allowAll: false });
    const gets = type === 'free' ? buys : freeItems(offer, opts);
    out.push({
      kind: 'bxgy',
      input: {
        title: `${base} · Buy ${buyQty} get ${freeQty}`.slice(0, 255),
        startsAt,
        combinesWith,
        usesPerOrderLimit: '1',
        customerBuys: { value: { quantity: String(buyQty) }, items: buys },
        customerGets: { value: { discountOnQuantity: { quantity: String(freeQty), effect: { percentage: 1 } } }, items: gets },
      },
    });
  }
  return out;
}

/**
 * Phase 96b: the one price every product shares, from their price ranges [{ min, max }] (shop currency).
 * Throws a clear message when the products (or a product's sizes) have different prices.
 */
function sharedUnitPrice(ranges) {
  const list = (ranges || []).filter(Boolean);
  if (!list.length) throw new Error('"Buy N for a set price" needs at least one product.');
  const first = Number(list[0].min);
  for (const r of list) {
    if (Number(r.min) !== first || Number(r.max) !== first) {
      throw new Error('"Buy N for a set price" on this store needs all the offer\'s products (and their sizes) to have the same price.');
    }
  }
  if (!(first > 0)) throw new Error('"Buy N for a set price" needs products with a price.');
  return first;
}

module.exports = { sharedUnitPrice, ALL_PRODUCTS_HANDLE, isPlusRequiredError, nativeDiscountInputs, needsAllCollection, productGids };
