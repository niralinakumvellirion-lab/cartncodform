'use strict';

/**
 * Shoppable reels (phase 126): pure helpers shared by the admin route, the App Proxy route and tests.
 * No database or network here.
 */

const { tierOf } = require('./plans');

const MAX_PRODUCTS = 3;
const MAX_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_SECONDS = 60;
const PAGES = Object.freeze(['home', 'product']);
const LAYOUTS = Object.freeze(['stories', 'carousel']);
const EVENT_TYPES = Object.freeze({ view: 'views', tap: 'productTaps', cart: 'addToCarts' });
const MIME_TYPES = Object.freeze(['video/mp4', 'video/quicktime', 'video/webm']);
// Reels per plan. null = no limit.
const REEL_LIMITS = Object.freeze({ free: 5, starter: 25, growth: 100, pro: null, 'all-in-one': null, none: 0 });
const TITLE_MAX = 60;
const CAPTION_MAX = 120;

function validationError(message, field) {
  const err = new Error(message);
  err.isValidation = true;
  err.field = field;
  return err;
}

/** Reels allowed for this store's plan (null = unlimited). */
function reelLimit(store) {
  const tier = tierOf(store);
  return Object.prototype.hasOwnProperty.call(REEL_LIMITS, tier) ? REEL_LIMITS[tier] : REEL_LIMITS.free;
}

/** True when one more reel fits in the plan. */
function canAddReel(store, currentCount) {
  const limit = reelLimit(store);
  return limit === null || Number(currentCount) < limit;
}

/** Numeric product id from a number, "123" or "gid://shopify/Product/123". '' when not valid. */
function productIdOf(v) {
  const s = String(v == null ? '' : v).trim();
  const m = s.match(/^(?:gid:\/\/shopify\/Product\/)?(\d{1,20})$/);
  return m ? m[1] : '';
}

function cleanProductIds(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const v of list) {
    const id = productIdOf(v);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function cleanPages(list) {
  if (!Array.isArray(list)) return [];
  return PAGES.filter((p) => list.includes(p));
}

function cleanText(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Checks the file the browser wants to upload. Returns { filename, mimeType, fileSize }. */
function checkUpload(body) {
  const b = body || {};
  const mimeType = String(b.mimeType || '').toLowerCase();
  if (!MIME_TYPES.includes(mimeType)) throw validationError('Upload an MP4, MOV or WebM video.', 'file');
  const fileSize = Number(b.fileSize);
  if (!Number.isFinite(fileSize) || fileSize <= 0) throw validationError('The video file is empty.', 'file');
  if (fileSize > MAX_BYTES) throw validationError('The video is over 100 MB. Use a shorter or smaller video.', 'file');
  const duration = b.durationSec == null ? null : Number(b.durationSec);
  if (duration != null && Number.isFinite(duration) && duration > MAX_SECONDS + 0.5) {
    throw validationError('The video is longer than 60 seconds. Trim it and try again.', 'file');
  }
  const filename = cleanText(b.filename, 120).replace(/[^\w.\- ]/g, '_') || 'reel.mp4';
  return { filename, mimeType, fileSize: Math.round(fileSize) };
}

/** Fields a seller may change on a reel. Only the keys sent are returned. */
function sanitizeReelPatch(body) {
  const b = body || {};
  const out = {};
  if (b.productIds !== undefined) {
    const ids = cleanProductIds(b.productIds);
    if (ids.length > MAX_PRODUCTS) throw validationError(`Tag up to ${MAX_PRODUCTS} products.`, 'productIds');
    out.productIds = ids;
  }
  if (b.pages !== undefined) {
    const pages = cleanPages(b.pages);
    if (!pages.length) throw validationError('Choose at least one page.', 'pages');
    out.pages = pages;
  }
  if (b.enabled !== undefined) out.enabled = b.enabled === true;
  if (b.caption !== undefined) out.caption = cleanText(b.caption, CAPTION_MAX);
  return out;
}

const CONFIG_DEFAULTS = Object.freeze({ enabled: true, layout: 'stories', title: 'Watch & shop' });

function sanitizeConfig(body) {
  const b = body || {};
  const out = {};
  if (b.enabled !== undefined) out.enabled = b.enabled === true;
  if (b.layout !== undefined) {
    if (!LAYOUTS.includes(b.layout)) throw validationError('Choose Stories or Carousel.', 'layout');
    out.layout = b.layout;
  }
  if (b.title !== undefined) out.title = cleanText(b.title, TITLE_MAX);
  return out;
}

function configWithDefaults(doc) {
  const d = doc || {};
  return {
    enabled: typeof d.enabled === 'boolean' ? d.enabled : CONFIG_DEFAULTS.enabled,
    layout: LAYOUTS.includes(d.layout) ? d.layout : CONFIG_DEFAULTS.layout,
    title: typeof d.title === 'string' ? d.title : CONFIG_DEFAULTS.title,
  };
}

/** Ids in the new order: only ids the store owns, each once, any missing ones kept at the end. */
function reorderIds(wanted, owned) {
  const ownedSet = new Set(owned.map(String));
  const out = [];
  for (const id of Array.isArray(wanted) ? wanted : []) {
    const s = String(id);
    if (ownedSet.has(s) && !out.includes(s)) out.push(s);
  }
  for (const id of owned.map(String)) if (!out.includes(id)) out.push(id);
  return out;
}

/** Counter field for a storefront event type, or null. */
function counterFor(type) {
  return Object.prototype.hasOwnProperty.call(EVENT_TYPES, type) ? EVENT_TYPES[type] : null;
}

/** What the storefront gets for one reel. products: Map id -> public product (missing ones dropped). */
function publicReel(reel, products) {
  const items = (reel.productIds || []).map((id) => products.get(String(id))).filter(Boolean);
  return {
    id: String(reel._id),
    videoUrl: reel.videoUrl || '',
    // Pasted Instagram reel link (phase 127): played in Instagram's embedded player.
    embedUrl: reel.source === 'embed' ? (reel.embedUrl || '') : '',
    posterUrl: reel.posterUrl || '',
    caption: reel.caption || '',
    products: items,
  };
}

module.exports = {
  MAX_PRODUCTS, MAX_BYTES, MAX_SECONDS, PAGES, LAYOUTS, MIME_TYPES, REEL_LIMITS, CONFIG_DEFAULTS,
  reelLimit, canAddReel, productIdOf, cleanProductIds, checkUpload, sanitizeReelPatch, sanitizeConfig,
  configWithDefaults, reorderIds, counterFor, publicReel, validationError,
};
