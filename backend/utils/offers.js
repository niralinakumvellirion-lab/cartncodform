'use strict';

/**
 * Upsell offers (Phase 85) — pure rules, no database or Shopify calls.
 * The tier maths itself stays in utils/quantityTiers.js.
 */

const {
  sanitizeTiers, sanitizeAccentColor, DEFAULT_ACCENT, LAYOUTS, sanitizeTierDisplay,
  DISCOUNT_TYPES, sanitizeCombinesWith, publicTierDisplay, publicTiers, normalizeDiscountType,
} = require('./quantityTiers');

const MAX_OFFERS = 10;
const MAX_PRODUCTS = 50;
const NAME_MAX = 60;
// The function reads its settings from a discount metafield; keep it well under Shopify's input limits.
const MAX_CONFIG_BYTES = 9500;

const DEFAULT_TIERS = [
  { minQty: 2, percent: 10, badge: '', subtitle: '' },
  { minQty: 3, percent: 15, badge: 'Most popular', subtitle: '' },
  { minQty: 4, percent: 25, badge: 'Best value', subtitle: '' },
];

const DEFAULT_VOLUME = {
  heading: 'Buy more, save more',
  accentColor: DEFAULT_ACCENT,
  layout: 'cards',
  discountType: 'percent',
  topLabel: '',
  footerNote: '',
  showCompareAt: true,
  showTotal: true,
  showSingle: false,
  variantPicker: false,
  combinesWith: { productDiscounts: false, orderDiscounts: false, shippingDiscounts: false },
  tiers: DEFAULT_TIERS,
  freeItems: { mode: 'any', products: [] },
  progressColor: '#1A1A1A',
  colorMode: 'theme',
  ownButton: true,
  progressStyle: 'circles',
  savingsBanner: { enabled: true, text: 'You saved {amount}', style: 'solid', bgColor: '#16A34A', textColor: '#FFFFFF', popper: true },
};

const VOLUME_KEYS = Object.keys(DEFAULT_VOLUME);

/**
 * 'theme' or 'custom'. Offers saved before Phase 89 have no colorMode: they follow the theme unless the
 * seller had changed the accent colour away from the old default (the cart bar colour is days old, so it
 * does not count).
 */
const PROGRESS_STYLES = ['circles', 'boxed', 'bar'];

// Phase 99: the "You saved ₹N" banner under the cart progress bar. {amount} is replaced in the cart.
const BANNER_STYLES = ['solid', 'gradient', 'pill'];
const HEX6 = /^#[0-9A-Fa-f]{6}$/;
function savingsBannerOf(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const text = String(r.text == null ? '' : r.text).trim().slice(0, 60);
  return {
    enabled: r.enabled !== false,
    text: text || 'You saved {amount}',
    style: BANNER_STYLES.includes(r.style) ? r.style : 'solid',
    bgColor: HEX6.test(String(r.bgColor || '')) ? r.bgColor : '#16A34A',
    textColor: HEX6.test(String(r.textColor || '')) ? r.textColor : '#FFFFFF',
    popper: r.popper !== false,
  };
}
/** Strict version for saving: bad values are refused (→ 400), not replaced. */
function sanitizeSavingsBanner(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('savingsBanner must be an object');
  const text = String(raw.text == null ? '' : raw.text).trim();
  if (!text) throw new Error('savingsBanner.text must not be empty');
  if (text.length > 60) throw new Error('savingsBanner.text must be 60 characters or fewer');
  if (raw.style !== undefined && !BANNER_STYLES.includes(raw.style)) throw new Error('savingsBanner.style must be "solid", "gradient" or "pill"');
  for (const k of ['bgColor', 'textColor']) {
    if (raw[k] !== undefined && !HEX6.test(String(raw[k]))) throw new Error(`savingsBanner.${k} must be a #RRGGBB colour`);
  }
  return savingsBannerOf({ ...raw, text });
}

function colorModeOf(v) {
  if (v && (v.colorMode === 'theme' || v.colorMode === 'custom')) return v.colorMode;
  const accent = String((v && v.accentColor) || DEFAULT_ACCENT).toUpperCase();
  return accent === DEFAULT_ACCENT.toUpperCase() ? 'theme' : 'custom';
}

/** "123" or "gid://shopify/Product/123" → "123"; anything else → ''. */
function productNumericId(raw) {
  const s = String(raw == null ? '' : raw).trim();
  const m = /^(?:gid:\/\/shopify\/Product\/)?(\d{1,20})$/.exec(s);
  return m ? m[1] : '';
}

function sanitizeTarget(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('target must be an object');
  const mode = raw.mode === 'products' ? 'products' : raw.mode === 'all' ? 'all' : null;
  if (!mode) throw new Error('target.mode must be "all" or "products"');
  if (mode === 'all') return { mode, products: [] };
  if (!Array.isArray(raw.products)) throw new Error('target.products must be an array');
  const seen = new Set();
  const products = [];
  for (const p of raw.products) {
    const id = productNumericId(p && p.id);
    if (!id) throw new Error('target.products: every product needs a Shopify product id');
    if (seen.has(id)) continue;
    seen.add(id);
    const img = String((p && p.image) || '').trim();
    products.push({
      id,
      title: String((p && p.title) || '').trim().slice(0, 80),
      image: /^https:\/\/[^\s"'<>]{1,490}$/.test(img) ? img : '',
    });
  }
  if (products.length < 1) throw new Error('Pick at least one product');
  if (products.length > MAX_PRODUCTS) throw new Error(`An offer can have at most ${MAX_PRODUCTS} products`);
  return { mode, products };
}

/** Phase 87: the free-item pool of a 'bxgy' offer. mode 'any' = any product, 'products' = only these. */
function sanitizeFreeItems(raw) {
  if (!raw || typeof raw !== 'object') return { mode: 'any', products: [] };
  if (raw.mode !== 'products') return { mode: 'any', products: [] };
  if (!Array.isArray(raw.products)) throw new Error('freeItems.products must be an array');
  const seen = new Set();
  const products = [];
  for (const p of raw.products) {
    const id = productNumericId(p && p.id);
    if (!id) throw new Error('freeItems.products: every product needs a Shopify product id');
    if (seen.has(id)) continue;
    seen.add(id);
    const img = String((p && p.image) || '').trim();
    const handle = String((p && p.handle) || '').trim();
    products.push({
      id,
      title: String((p && p.title) || '').trim().slice(0, 80),
      image: /^https:\/\/[^\s"'<>]{1,490}$/.test(img) ? img : '',
      handle: /^[a-z0-9][a-z0-9-]{0,254}$/i.test(handle) ? handle : '',
    });
  }
  if (products.length < 1) throw new Error('Pick at least one free product');
  if (products.length > MAX_PRODUCTS) throw new Error(`You can pick at most ${MAX_PRODUCTS} free products`);
  return { mode: 'products', products };
}

/**
 * Validates an offer create/update body against `base` (the saved offer, or defaults when creating).
 * Volume fields may come flat (as the editor sends them) or under `volume`.
 * Returns the full new state { name, enabled, target, volume }. Throws Error with a readable message.
 */
function sanitizeOffer(raw, base) {
  if (!raw || typeof raw !== 'object') throw new Error('body must be an object');
  const b = base || {};
  const bv = { ...DEFAULT_VOLUME, ...(b.volume || {}) };
  const src = raw.volume && typeof raw.volume === 'object' ? raw.volume : raw;

  let name = b.name || DEFAULT_VOLUME.heading;
  if (raw.name !== undefined) {
    name = String(raw.name == null ? '' : raw.name).trim().slice(0, NAME_MAX);
    if (!name) throw new Error('Give the offer a name');
  }

  let enabled = b.enabled === true;
  if (raw.enabled !== undefined) {
    if (typeof raw.enabled !== 'boolean') throw new Error('enabled must be true or false');
    enabled = raw.enabled;
  }

  const target = raw.target !== undefined ? sanitizeTarget(raw.target) : (b.target || { mode: 'all', products: [] });

  const volume = {
    heading: bv.heading,
    accentColor: bv.accentColor,
    layout: bv.layout,
    discountType: normalizeDiscountType(bv.discountType),
    topLabel: bv.topLabel,
    footerNote: bv.footerNote,
    showCompareAt: bv.showCompareAt !== false,
    showTotal: bv.showTotal !== false,
    showSingle: bv.showSingle === true,
    variantPicker: bv.variantPicker === true,
    combinesWith: sanitizeCombinesWith(bv.combinesWith),
    tiers: Array.isArray(bv.tiers) ? bv.tiers : DEFAULT_TIERS,
    progressColor: /^#[0-9A-Fa-f]{6}$/.test(String(bv.progressColor || '')) ? bv.progressColor : '#1A1A1A',
    colorMode: colorModeOf(bv),
    ownButton: bv.ownButton !== false,
    progressStyle: PROGRESS_STYLES.includes(bv.progressStyle) ? bv.progressStyle : 'circles',
    savingsBanner: savingsBannerOf(bv.savingsBanner),
    freeItems: bv.freeItems && bv.freeItems.mode === 'products'
      ? { mode: 'products', products: bv.freeItems.products || [] }
      : { mode: 'any', products: [] },
  };

  if (src.heading !== undefined) {
    const h = String(src.heading == null ? '' : src.heading).trim().slice(0, 60);
    if (!h) throw new Error('heading must not be empty');
    volume.heading = h;
  }
  if (src.accentColor !== undefined) volume.accentColor = sanitizeAccentColor(src.accentColor);
  if (src.layout !== undefined) {
    if (!LAYOUTS.includes(src.layout)) throw new Error('layout must be "cards", "list" or "rows"');
    volume.layout = src.layout;
  }
  Object.assign(volume, sanitizeTierDisplay(src));
  if (src.combinesWith !== undefined) volume.combinesWith = sanitizeCombinesWith(src.combinesWith);
  if (src.freeItems !== undefined) volume.freeItems = sanitizeFreeItems(src.freeItems);
  if (src.progressColor !== undefined) {
    if (!/^#[0-9A-Fa-f]{6}$/.test(String(src.progressColor || ''))) throw new Error('progressColor must be a #RRGGBB colour');
    volume.progressColor = src.progressColor;
  }
  if (src.progressStyle !== undefined) {
    if (!PROGRESS_STYLES.includes(src.progressStyle)) throw new Error('progressStyle must be "circles", "boxed" or "bar"');
    volume.progressStyle = src.progressStyle;
  }
  if (src.savingsBanner !== undefined) volume.savingsBanner = sanitizeSavingsBanner(src.savingsBanner);
  if (src.colorMode !== undefined) {
    if (!['theme', 'custom'].includes(src.colorMode)) throw new Error('colorMode must be "theme" or "custom"');
    volume.colorMode = src.colorMode;
  }
  // An older offer keeps having no choice stored until the seller makes one (utils/tiersNeedDetails.js).
  const needsDetails = src.needsDetails !== undefined ? src.needsDetails : (base ? bv.needsDetails : false);
  if (needsDetails !== undefined && needsDetails !== null) {
    if (typeof needsDetails !== 'boolean') throw new Error('needsDetails must be true or false');
    volume.needsDetails = needsDetails;
  }
  if (src.ownButton !== undefined) {
    if (typeof src.ownButton !== 'boolean') throw new Error('ownButton must be true or false');
    volume.ownButton = src.ownButton;
  }

  // The discount type and the tier values belong together, so a type change must come with its tiers.
  if (src.discountType !== undefined) {
    if (!DISCOUNT_TYPES.includes(src.discountType)) throw new Error('discountType must be "percent", "amount", "free", "bxgy" or "bundle"');
    if (src.tiers === undefined && src.discountType !== volume.discountType)
      throw new Error('discountType must be sent together with tiers');
    volume.discountType = src.discountType;
  }
  if (src.tiers !== undefined) {
    try {
      volume.tiers = sanitizeTiers(src.tiers, volume.discountType);
    } catch (e) {
      throw new Error(`tiers: ${e.message}`);
    }
  }

  return { name, enabled, target, volume };
}

/**
 * Rules across all of a shop's offers (the list AFTER the change). Returns an error message or ''.
 *  - at most MAX_OFFERS offers, names unique (they are Shopify discount titles)
 *  - one ON "all products" offer
 *  - a product is in at most one ON offer
 */
function findConflict(offers, changedId) {
  // The message names the OTHER offer, not the one being saved.
  const isChanged = (o) => changedId !== undefined && String(o._id) === String(changedId);
  const list = Array.isArray(offers) ? offers : [];
  if (list.length > MAX_OFFERS) return `You can have at most ${MAX_OFFERS} offers. Delete one first.`;

  const names = new Map();
  for (const o of list) {
    const key = String(o.name || '').trim().toLowerCase();
    if (names.has(key)) return `Two offers are called "${o.name}". Give each offer its own name.`;
    names.set(key, true);
  }

  const on = list.filter((o) => o.enabled);
  const allOffers = on.filter((o) => !o.target || o.target.mode !== 'products');
  if (allOffers.length > 1) {
    const other = allOffers.find((o) => !isChanged(o)) || allOffers[0];
    return `Only one offer can be on for all products, and "${other.name}" is already on. Turn it off first.`;
  }

  const owner = new Map();
  for (const o of on) {
    if (!o.target || o.target.mode !== 'products') continue;
    for (const p of o.target.products || []) {
      const prev = owner.get(p.id);
      if (prev && prev !== o) {
        const what = p.title ? `"${p.title}"` : 'A product';
        const other = isChanged(prev) ? o : prev;
        return `${what} is already in the offer "${other.name}". A product can be in one offer that is on.`;
      }
      owner.set(p.id, o);
    }
  }
  return '';
}

function hasTiers(offer) {
  return !!(offer && offer.volume && Array.isArray(offer.volume.tiers) && offer.volume.tiers.length > 0);
}

/**
 * The offer that applies to a product: an ON offer that picked it, else the ON "all products" offer, else null.
 */
function offerForProduct(offers, productId) {
  const id = productNumericId(productId);
  const on = (Array.isArray(offers) ? offers : []).filter((o) => o && o.enabled && hasTiers(o));
  if (id) {
    const picked = on.find((o) => o.target && o.target.mode === 'products' &&
      (o.target.products || []).some((p) => p.id === id));
    if (picked) return picked;
  }
  return on.find((o) => !o.target || o.target.mode !== 'products') || null;
}

/**
 * Settings the checkout function reads for one offer (JSON string).
 *   target { mode:'products', products:[ids] } — only these products
 *   target { mode:'all', exclude:[ids] }       — every product except those picked by other ON offers
 * Throws when it would be too big for the function.
 */
function functionConfig(offer, offers, opts) {
  const v = offer.volume || {};
  let target;
  if (offer.target && offer.target.mode === 'products') {
    target = { mode: 'products', products: (offer.target.products || []).map((p) => p.id) };
  } else {
    const exclude = [];
    for (const o of offers || []) {
      if (o === offer || !o.enabled || !o.target || o.target.mode !== 'products') continue;
      if (offer._id && o._id && String(o._id) === String(offer._id)) continue;
      for (const p of o.target.products || []) if (!exclude.includes(p.id)) exclude.push(p.id);
    }
    target = { mode: 'all', exclude };
  }
  const json = JSON.stringify({
    enabled: !!offer.enabled,
    discountType: normalizeDiscountType(v.discountType),
    tiers: Array.isArray(v.tiers) ? v.tiers : [],
    target,
    ...(normalizeDiscountType(v.discountType) === 'bxgy' ? { freeItems: functionFreeItems(v.freeItems) } : {}),
    // Phase 108r: only carts marked _ccf_details=1 (popup filled) get it.
    ...(opts && opts.needsDetails ? { needsDetails: true } : {}),
  });
  if (Buffer.byteLength(json, 'utf8') > MAX_CONFIG_BYTES)
    throw new Error('This offer has too many products and tiers for Shopify. Pick fewer products.');
  return json;
}

function functionFreeItems(fi) {
  if (fi && fi.mode === 'products') return { mode: 'products', products: (fi.products || []).map((p) => p.id) };
  return { mode: 'any' };
}

/** Title of the offer's discount in Shopify > Discounts. The dev app adds a prefix (shared test store). */
function discountTitle(offer) {
  const prefix = (process.env.TIER_DISCOUNT_TITLE || '').trim().slice(0, 30);
  const name = String(offer.name || 'Buy more, save more').slice(0, NAME_MAX);
  return prefix ? `${prefix} – ${name}`.slice(0, 255) : name;
}

const NO_OFFER = Object.freeze({
  enabled: false, tiers: [], heading: 'Buy more, save more', accentColor: DEFAULT_ACCENT,
});

/** Storefront-safe offer, in the shape the tier widget and the COD form already read. */
/**
 * Phase 92e: which products count toward a cart offer, so the cart can say "Doesn't count toward this offer".
 * Same rule as the checkout function: picked products only, or every product except those other ON offers picked.
 */
function offerCoverage(offer, offers) {
  if (offer.target && offer.target.mode === 'products') {
    return { targetMode: 'products', targetIds: (offer.target.products || []).map((p) => String(p.id)), excludeIds: [] };
  }
  const excludeIds = [];
  for (const o of offers || []) {
    if (o === offer || !o.enabled || !o.target || o.target.mode !== 'products') continue;
    if (offer._id && o._id && String(o._id) === String(offer._id)) continue;
    for (const p of o.target.products || []) if (!excludeIds.includes(String(p.id))) excludeIds.push(String(p.id));
  }
  return { targetMode: 'all', targetIds: [], excludeIds };
}

// Offers with the cart progress bar: Buy X get Y free (both kinds) and Buy N for a set price (Phase 96).
const CART_OFFER_TYPES = ['bxgy', 'free', 'bundle'];

function publicOffer(offer, offers) {
  if (!offer || !offer.enabled || !hasTiers(offer)) return { ...NO_OFFER, ...publicTierDisplay({}) };
  const v = offer.volume;
  return {
    enabled: true,
    offerId: String(offer._id || ''),
    heading: String(v.heading || 'Buy more, save more').slice(0, 60),
    accentColor: /^#[0-9A-Fa-f]{6}$/.test(String(v.accentColor || '')) ? v.accentColor : DEFAULT_ACCENT,
    ...publicTierDisplay(v),
    colorMode: colorModeOf(v),
    ownButton: v.ownButton !== false,
    tiers: publicTiers(v.tiers),
    ...(normalizeDiscountType(v.discountType) === 'bxgy' ? { freeItems: publicFreeItems(v.freeItems) } : {}),
    // Phase 92b/92e: cart offers send which products count (the cart lists them and labels the others).
    ...(CART_OFFER_TYPES.includes(normalizeDiscountType(v.discountType)) ? offerCoverage(offer, offers) : {}),
    ...(CART_OFFER_TYPES.includes(normalizeDiscountType(v.discountType)) ? {
      progressColor: /^#[0-9A-Fa-f]{6}$/.test(String(v.progressColor || '')) ? v.progressColor : '#1A1A1A',
      progressStyle: PROGRESS_STYLES.includes(v.progressStyle) ? v.progressStyle : 'circles',
      savingsBanner: savingsBannerOf(v.savingsBanner),
    } : {}),
  };
}

function publicFreeItems(fi) {
  if (!fi || fi.mode !== 'products') return { mode: 'any', products: [] };
  return {
    mode: 'products',
    products: (fi.products || []).map((p) => ({
      id: String(p.id), title: String(p.title || ''), image: String(p.image || ''), handle: String(p.handle || ''),
    })),
  };
}

/** Offer as the admin reads it: volume fields flat, like the editor's state. */
function toApi(offer) {
  const v = { ...DEFAULT_VOLUME, ...((offer && offer.volume) || {}) };
  return {
    id: String(offer._id),
    name: offer.name,
    type: offer.type || 'volume',
    enabled: !!offer.enabled,
    target: {
      mode: offer.target && offer.target.mode === 'products' ? 'products' : 'all',
      products: (offer.target && offer.target.products) || [],
    },
    ...VOLUME_KEYS.reduce((acc, k) => { acc[k] = v[k]; return acc; }, {}),
    savingsBanner: savingsBannerOf(v.savingsBanner),
    colorMode: colorModeOf((offer && offer.volume) || {}),
    needsDetails: typeof v.needsDetails === 'boolean' ? v.needsDetails : null, // null = older than the choice
    discountId: offer.discountId || '',
    lastSyncAt: offer.lastSyncAt || null,
    lastSyncError: offer.lastSyncError || '',
    createdAt: offer.createdAt || null,
  };
}

/** Offer #1 built from the old one-per-shop DiscountConfig.quantityTiers (migration). */
function fromQuantityTiers(qt) {
  const q = qt || {};
  const volume = {};
  for (const k of VOLUME_KEYS) if (q[k] !== undefined) volume[k] = q[k];
  return {
    name: 'Buy more, save more',
    type: 'volume',
    enabled: !!q.enabled,
    target: { mode: 'all', products: [] },
    volume: { ...DEFAULT_VOLUME, ...volume, combinesWith: sanitizeCombinesWith(q.combinesWith) },
    discountId: q.discountId || '',
    lastSyncAt: q.lastSyncAt || null,
    lastSyncError: q.lastSyncError || '',
  };
}

module.exports = {
  colorModeOf,
  MAX_OFFERS, MAX_PRODUCTS, MAX_CONFIG_BYTES, DEFAULT_VOLUME, DEFAULT_TIERS,
  productNumericId, sanitizeTarget, sanitizeFreeItems, sanitizeOffer, findConflict, offerForProduct,
  functionConfig, discountTitle, publicOffer, toApi, fromQuantityTiers, NO_OFFER,
  savingsBannerOf, sanitizeSavingsBanner,
};
