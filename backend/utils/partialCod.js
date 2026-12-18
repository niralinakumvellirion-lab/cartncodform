'use strict';

/**
 * Partial COD. The shopper pays a small advance online and the rest in cash on delivery.
 *
 * Phase AR9 (App Store rule 1.1.2): the advance is paid at Shopify checkout, never through another payment
 * provider. The COD form posts the order with payAdvance -> services/advanceCheckout.js makes a Shopify
 * draft order and sends the shopper to its checkout -> orders/create saves the COD order.
 * The Razorpay keys saved before AR9 are deleted (clearRazorpayKeys). Never log a shopper's details.
 */
const Store = require('../models/Store');
const PartialCod = require('../models/PartialCod');
const { PLANS, tierOf } = require('./plans');

const DEFAULTS = Object.freeze({
  enabled: false,
  advanceType: 'fixed',
  value: 99,
  maxAdvance: 0,
  mustAbove: 0,
});
const PERCENT_MAX = 90;
const MONEY_MAX = 100000;

// ---------------------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------------------

function wholeMoney(v, max) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

/** Validate admin input. -> { ok: true, settings } | { ok: false, error } */
function sanitizeSettings(input) {
  const b = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  if (typeof b.enabled !== 'boolean') return { ok: false, error: 'Choose whether Partial COD is on or off.' };
  if (!['fixed', 'percent'].includes(b.advanceType)) return { ok: false, error: 'Choose a fixed amount or % of the order.' };

  const value = Number(b.value);
  if (b.advanceType === 'percent') {
    if (!Number.isInteger(value) || value < 1 || value > PERCENT_MAX) {
      return { ok: false, error: `The advance must be a whole number from 1 to ${PERCENT_MAX}%.` };
    }
  } else if (!Number.isInteger(value) || value < 1 || value > MONEY_MAX) {
    return { ok: false, error: 'The advance must be a whole amount of at least 1.' };
  }
  const maxAdvance = wholeMoney(b.maxAdvance, MONEY_MAX);
  if (maxAdvance === null) return { ok: false, error: 'The top limit must be 0 (no limit) or a whole amount.' };
  const mustAbove = wholeMoney(b.mustAbove, MONEY_MAX * 10);
  if (mustAbove === null) return { ok: false, error: '"Must pay above" must be 0 (never) or a whole amount.' };

  return { ok: true, settings: { enabled: b.enabled, advanceType: b.advanceType, value, maxAdvance, mustAbove } };
}

/** What the admin and the COD form see. */
function publicSettings(doc) {
  const out = { ...DEFAULTS };
  if (!doc) return out;
  for (const k of Object.keys(DEFAULTS)) if (doc[k] !== undefined && doc[k] !== null) out[k] = doc[k];
  return out;
}

async function getSettings(shopDomain) {
  return publicSettings(await PartialCod.findOne({ shopDomain }).lean());
}

async function saveSettings(shopDomain, settings) {
  await PartialCod.updateOne({ shopDomain }, { $set: { ...settings, updatedAt: new Date() } }, { upsert: true });
  await PartialCod.collection.updateOne({ shopDomain }, { $unset: { keyId: '', keySecretEnc: '' } });
  return getSettings(shopDomain);
}

/**
 * Phase AR9: the Razorpay Key ID and encrypted secret saved before AR9 are no longer used, so they are
 * deleted (raw collection: the model no longer has these fields). -> number of settings cleared
 */
async function clearRazorpayKeys() {
  const res = await PartialCod.collection.updateMany(
    { $or: [{ keyId: { $exists: true } }, { keySecretEnc: { $exists: true } }] },
    { $unset: { keyId: '', keySecretEnc: '' } }
  );
  return res.modifiedCount || 0;
}

/** Same plans as the prepaid offer: Starter and above (utils/plans.js). */
function partialAllowed(store) {
  return PLANS[tierOf(store)].prepaidOffer === true;
}

// ---------------------------------------------------------------------------------------------------------
// Amount
// ---------------------------------------------------------------------------------------------------------

/**
 * Advance for an order total, in whole money units (rounded down). 0 = no part payment for this order: the
 * advance would be under 1 or would cover the whole order.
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
// COD form
// ---------------------------------------------------------------------------------------------------------

/** The settings when Partial COD runs for this store (on, plan allows it, store installed); else null. */
async function liveConfig(shopDomain) {
  const store = await Store.findOne({ shopDomain }).lean();
  if (!store || store.subscriptionStatus === 'uninstalled' || store.suspended) return null;
  if (!partialAllowed(store)) return null;
  const doc = await PartialCod.findOne({ shopDomain }).lean();
  if (!doc || !doc.enabled) return null;
  return { settings: publicSettings(doc) };
}

/** What the COD form needs, or null when Partial COD is off for this store. */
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

// Rate limits (in memory, per server): one visitor cannot make draft orders in a loop.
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

module.exports = {
  DEFAULTS,
  sanitizeSettings,
  publicSettings,
  getSettings,
  saveSettings,
  clearRazorpayKeys,
  partialAllowed,
  computeAdvance,
  advanceRequired,
  liveConfig,
  formBoot,
  rateCheck,
  _resetRateLimits,
};
