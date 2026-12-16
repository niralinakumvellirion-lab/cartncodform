'use strict';

/**
 * Phase 111 — Partial COD. The shopper pays a small advance online with the seller's own Razorpay account
 * and the rest in cash on delivery. The app never holds the money: Razorpay pays the seller directly.
 *
 * Flow: the COD form asks POST /partial-cod/start -> we work out the advance on the server and create a
 * Razorpay order (AdvancePayment row) -> the shopper pays in the Razorpay popup -> POST /cod-order sends the
 * Razorpay ids + signature -> advanceForOrder checks the signature and takes the row once.
 * Never log a key, a secret or a shopper's details.
 */
const crypto = require('crypto');
const Store = require('../models/Store');
const PartialCod = require('../models/PartialCod');
const AdvancePayment = require('../models/AdvancePayment');
const { PLANS, tierOf } = require('./plans');
const { encryptSecret, decryptSecret, hasEncryptionKey } = require('./appCredentials');

const DEFAULTS = Object.freeze({
  enabled: false,
  advanceType: 'fixed',
  value: 99,
  maxAdvance: 0,
  mustAbove: 0,
});
const PERCENT_MAX = 90;
const MONEY_MAX = 100000;
const KEY_ID_RE = /^rzp_(test|live)_[A-Za-z0-9]{6,32}$/;
const SECRET_RE = /^[A-Za-z0-9]{10,64}$/;
const RAZORPAY = 'https://api.razorpay.com/v1';
const UNAVAILABLE = 'Part payment is not available right now. Please choose to pay all on delivery.';

const fail = (status, error, code) => ({ status, body: { ok: false, error, ...(code ? { code } : {}) } });

// ---------------------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------------------

function wholeMoney(v, max) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

/**
 * Validate admin input. The secret is optional on save: blank keeps the saved one.
 * -> { ok: true, settings, keySecret: string|null } | { ok: false, error }
 */
function sanitizeSettings(input, { hasSavedSecret = false } = {}) {
  const b = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  if (typeof b.enabled !== 'boolean') return { ok: false, error: 'Choose whether Partial COD is on or off.' };
  if (!['fixed', 'percent'].includes(b.advanceType)) return { ok: false, error: 'Choose ₹ amount or % of the order.' };

  const value = Number(b.value);
  if (b.advanceType === 'percent') {
    if (!Number.isInteger(value) || value < 1 || value > PERCENT_MAX) {
      return { ok: false, error: `The advance must be a whole number from 1 to ${PERCENT_MAX}%.` };
    }
  } else if (!Number.isInteger(value) || value < 1 || value > MONEY_MAX) {
    return { ok: false, error: 'The advance must be a whole amount of at least ₹1.' };
  }
  const maxAdvance = wholeMoney(b.maxAdvance, MONEY_MAX);
  if (maxAdvance === null) return { ok: false, error: 'The top limit must be ₹0 (no limit) or a whole amount.' };
  const mustAbove = wholeMoney(b.mustAbove, MONEY_MAX * 10);
  if (mustAbove === null) return { ok: false, error: '"Must pay above" must be ₹0 (never) or a whole amount.' };

  const keyId = String(b.keyId == null ? '' : b.keyId).trim();
  const keySecret = String(b.keySecret == null ? '' : b.keySecret).trim();
  if (keyId && !KEY_ID_RE.test(keyId)) return { ok: false, error: 'The Key ID should start with rzp_live_ or rzp_test_.' };
  if (keySecret && !SECRET_RE.test(keySecret)) return { ok: false, error: 'The Key Secret does not look right. Copy it again from Razorpay.' };
  if (b.enabled && !keyId) return { ok: false, error: 'Add your Razorpay Key ID to turn Partial COD on.' };
  if (b.enabled && !keySecret && !hasSavedSecret) return { ok: false, error: 'Add your Razorpay Key Secret to turn Partial COD on.' };

  return {
    ok: true,
    settings: { enabled: b.enabled, advanceType: b.advanceType, value, maxAdvance, mustAbove, keyId },
    keySecret: keySecret || null,
  };
}

/** What the admin sees: never the secret, only whether one is saved. */
function publicSettings(doc) {
  const out = { ...DEFAULTS, keyId: '', hasSecret: false, mode: '' };
  if (!doc) return out;
  for (const k of Object.keys(DEFAULTS)) if (doc[k] !== undefined && doc[k] !== null) out[k] = doc[k];
  out.keyId = doc.keyId || '';
  out.hasSecret = !!doc.keySecretEnc;
  const m = /^rzp_(test|live)_/.exec(out.keyId);
  out.mode = m ? m[1] : '';
  return out;
}

async function getSettings(shopDomain) {
  return publicSettings(await PartialCod.findOne({ shopDomain }).lean());
}

async function saveSettings(shopDomain, settings, keySecret) {
  const set = { ...settings, updatedAt: new Date() };
  if (keySecret) set.keySecretEnc = encryptSecret(keySecret);
  await PartialCod.updateOne({ shopDomain }, { $set: set }, { upsert: true });
  return getSettings(shopDomain);
}

/** Same plans as the prepaid offer: Starter and above (utils/plans.js). */
function partialAllowed(store) {
  return PLANS[tierOf(store)].prepaidOffer === true;
}

/** Razorpay here takes rupees only. Stores with no currency saved yet count as INR. */
function inrStore(store) {
  return !store.currencyCode || store.currencyCode === 'INR';
}

// ---------------------------------------------------------------------------------------------------------
// Amount
// ---------------------------------------------------------------------------------------------------------

/**
 * Advance for an order total, in whole rupees (rounded down). 0 = no part payment for this order: the advance
 * would be under ₹1 or would cover the whole order.
 */
function computeAdvance(settings, total) {
  const t = Number(total);
  if (!settings || !Number.isFinite(t) || t <= 0) return 0;
  let a = settings.advanceType === 'percent' ? (t * Number(settings.value)) / 100 : Number(settings.value);
  if (settings.advanceType === 'percent' && Number(settings.maxAdvance) > 0) a = Math.min(a, Number(settings.maxAdvance));
  a = Math.floor(a + 1e-6);
  return a >= 1 && a < t ? a : 0;
}

/** True when this order must pay the advance (no "all on delivery" choice). */
function advanceRequired(settings, total) {
  const must = Number(settings && settings.mustAbove) || 0;
  return must > 0 && Number(total) >= must && computeAdvance(settings, total) > 0;
}

// ---------------------------------------------------------------------------------------------------------
// Razorpay
// ---------------------------------------------------------------------------------------------------------

async function razorpay(keyId, secret, method, path, body) {
  const auth = Buffer.from(`${keyId}:${secret}`).toString('base64');
  const r = await fetch(`${RAZORPAY}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const json = await r.json().catch(() => ({}));
  return { status: r.status, json };
}

/** -> 'ok' | 'bad' (Razorpay refused the keys) | 'down' (could not ask). */
async function checkKeys(keyId, secret) {
  try {
    const r = await razorpay(keyId, secret, 'GET', '/orders?count=1');
    if (r.status === 200) return 'ok';
    if (r.status === 401) return 'bad';
    return 'down';
  } catch (_) {
    return 'down';
  }
}

function verifySignature(rzpOrderId, paymentId, signature, secret) {
  const expected = crypto.createHmac('sha256', secret).update(`${rzpOrderId}|${paymentId}`).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Settings + the decrypted secret, when Partial COD can run for this store; else null. */
async function liveConfig(shopDomain) {
  const store = await Store.findOne({ shopDomain }).lean();
  if (!store || store.subscriptionStatus === 'uninstalled' || store.suspended) return null;
  if (!partialAllowed(store) || !inrStore(store)) return null;
  const doc = await PartialCod.findOne({ shopDomain }).lean();
  if (!doc || !doc.enabled || !doc.keyId || !doc.keySecretEnc) return null;
  const secret = decryptSecret(doc.keySecretEnc);
  if (!secret) return null;
  return { settings: publicSettings(doc), keyId: doc.keyId, secret };
}

// ---------------------------------------------------------------------------------------------------------
// COD form
// ---------------------------------------------------------------------------------------------------------

/** What the COD form needs, or null when Partial COD is off for this store. No keys. */
async function formBoot(shopDomain) {
  try {
    const cfg = await liveConfig(shopDomain);
    if (!cfg) return null;
    const s = cfg.settings;
    return { advanceType: s.advanceType, value: s.value, maxAdvance: s.maxAdvance, mustAbove: s.mustAbove };
  } catch (_) {
    return null;
  }
}

// Rate limits (in memory, per server): one visitor cannot make Razorpay orders in a loop.
const VISITOR_LIMIT = 8;
const VISITOR_WINDOW_MS = 10 * 60 * 1000;
const SHOP_LIMIT = 200;
const SHOP_WINDOW_MS = 60 * 60 * 1000;
const hits = new Map();
function allow(key, limit, windowMs, now) {
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) { hits.set(key, recent); return false; }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
function rateCheck(shopDomain, visitor, now = Date.now()) {
  if (hits.size > 5000) hits.clear();
  if (!allow(`v|${shopDomain}|${visitor || 'unknown'}`, VISITOR_LIMIT, VISITOR_WINDOW_MS, now)) return false;
  return allow(`s|${shopDomain}`, SHOP_LIMIT, SHOP_WINDOW_MS, now);
}
function _resetRateLimits() { hits.clear(); }

/**
 * Make the Razorpay order for this visitor's advance. The total is worked out here from the Shopify price,
 * the quantity tier and the shopper's code — never from the browser.
 * -> { status, body: { ok, keyId, rzpOrderId, amount, total, due } | { ok: false, error } }
 */
async function createAdvanceOrder({ shop, productId, variantId, quantity, discountCode, visitor }) {
  const shopDomain = String(shop || '').trim().toLowerCase();
  const pid = String(productId || '').trim();
  const vid = variantId == null || variantId === '' ? '' : String(variantId).trim();
  const qty = Number(quantity);
  if (!/^[a-z0-9-]+\.myshopify\.com$/.test(shopDomain)) return fail(400, 'Missing shop');
  if (!/^\d{1,20}$/.test(pid)) return fail(400, 'Missing product');
  if (vid && !/^\d{1,20}$/.test(vid)) return fail(400, 'Invalid product option');
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) return fail(400, 'Invalid quantity');

  const cfg = await liveConfig(shopDomain);
  if (!cfg) return fail(403, UNAVAILABLE);
  if (!rateCheck(shopDomain, visitor)) return fail(429, 'Too many tries. Please wait a few minutes.');

  const store = await Store.findOne({ shopDomain });
  const { refreshAccessTokenIfNeeded } = require('./shopify');
  const { resolveProduct } = require('./prepaidOffer');
  let product;
  try {
    const token = await refreshAccessTokenIfNeeded(store);
    if (!token) throw new Error('no usable access token');
    product = await resolveProduct(shopDomain, token, pid, vid);
  } catch (err) {
    console.error('[partial-cod] product lookup failed:', err.message);
    return fail(502, UNAVAILABLE);
  }
  if (!product || !(product.price > 0)) return fail(400, UNAVAILABLE);

  const { codOrderMoney } = require('../services/codPricing');
  const { best } = await codOrderMoney({ shop: shopDomain, price: product.price, quantity: qty, productId: pid, discountCode });
  const amount = computeAdvance(cfg.settings, best.total);
  if (!amount) return fail(400, 'Part payment is not needed for this order.');

  let rzp;
  try {
    rzp = await razorpay(cfg.keyId, cfg.secret, 'POST', '/orders', {
      amount: Math.round(amount * 100), // paise
      currency: 'INR',
      receipt: `ccf_${crypto.randomBytes(6).toString('hex')}`,
      notes: { purpose: 'COD advance', shop: shopDomain },
    });
  } catch (err) {
    console.error('[partial-cod] razorpay order failed:', err.message);
    return fail(502, UNAVAILABLE);
  }
  const id = rzp && rzp.json && rzp.json.id;
  if (rzp.status !== 200 || typeof id !== 'string' || !/^order_[A-Za-z0-9]{6,40}$/.test(id)) {
    console.error(`[partial-cod] razorpay order refused for ${shopDomain}: HTTP ${rzp.status}`);
    return fail(502, UNAVAILABLE);
  }
  await AdvancePayment.create({ shopDomain, rzpOrderId: id, amount, orderTotal: best.total, productId: pid, quantity: qty });
  const due = Math.round((best.total - amount) * 100) / 100;
  return { status: 200, body: { ok: true, keyId: cfg.keyId, rzpOrderId: id, amount, total: best.total, due } };
}

const NO_ADVANCE = Object.freeze({ amount: 0, rzpOrderId: '', paymentId: '' });

/**
 * POST /cod-order: the advance on this order.
 * -> { ok: true, advance: { amount, rzpOrderId, paymentId } } | { ok: false, status, code, error }
 */
async function advanceForOrder({ shop, total, body }) {
  const b = body || {};
  const rzpOrderId = String(b.razorpayOrderId || '').trim();
  if (!rzpOrderId) {
    // No advance paid: fine unless this order must pay one.
    let cfg = null;
    try { cfg = await liveConfig(shop); } catch (_) { cfg = null; }
    if (cfg && advanceRequired(cfg.settings, total)) {
      return { ok: false, status: 400, code: 'ADVANCE_REQUIRED', error: 'Please pay the small advance online to place this order.' };
    }
    return { ok: true, advance: { ...NO_ADVANCE } };
  }

  const paymentId = String(b.razorpayPaymentId || '').trim();
  const signature = String(b.razorpaySignature || '').trim();
  const refused = { ok: false, status: 400, code: 'ADVANCE_INVALID', error: 'We could not confirm your payment. Please contact the store.' };
  if (!/^order_[A-Za-z0-9]{6,40}$/.test(rzpOrderId) || !/^pay_[A-Za-z0-9]{6,40}$/.test(paymentId)) return refused;

  const doc = await PartialCod.findOne({ shopDomain: shop }).lean();
  const secret = doc && doc.keySecretEnc ? decryptSecret(doc.keySecretEnc) : null;
  if (!secret || !verifySignature(rzpOrderId, paymentId, signature, secret)) return refused;

  // Single use: one payment backs one COD order.
  const row = await AdvancePayment.findOneAndUpdate(
    { shopDomain: shop, rzpOrderId, usedAt: null },
    { $set: { usedAt: new Date(), paymentId } },
    { new: true },
  ).lean();
  if (!row) return refused;
  return { ok: true, advance: { amount: Math.min(row.amount, Number(total) || row.amount), rzpOrderId, paymentId } };
}

module.exports = {
  DEFAULTS,
  sanitizeSettings,
  publicSettings,
  getSettings,
  saveSettings,
  partialAllowed,
  hasEncryptionKey,
  computeAdvance,
  advanceRequired,
  checkKeys,
  verifySignature,
  formBoot,
  createAdvanceOrder,
  advanceForOrder,
  rateCheck,
  _resetRateLimits,
};
