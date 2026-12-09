'use strict';

/**
 * Phase 95 — Sticky add to cart: the seller's settings and their checks.
 * A bar with the product, price and an Add to cart button that stays on screen on product pages
 * once the theme's own button scrolls away. Desktop and mobile each have their own layout.
 * Business rules live here; the admin route and the App Proxy route only call these.
 */

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

// Every choice the seller has, with the allowed values. The first value is the default.
const CHOICES = {
  devices: ['both', 'mobile', 'desktop'],
  showWhen: ['scroll', 'always'],
  desktopPosition: ['bottom', 'top'],
  mobileLayout: ['bar', 'button'],
  action: ['cart', 'checkout'],
  buttonStyle: ['solid', 'gradient', 'glow', 'raised', 'outline'],
  buttonShape: ['pill', 'rounded', 'square'],
  barTheme: ['light', 'dark', 'glass', 'tint'],
  colorMode: ['theme', 'custom'],
  attention: ['none', 'pulse', 'shake', 'bounce', 'heartbeat'],
  shineSpeed: ['normal', 'slow', 'fast'],
  appear: ['slide', 'fade'],
  savingsFormat: ['percent', 'amount'],
};

const FLAGS = {
  showImage: true,
  showTitle: true,
  showPrice: true,
  showComparePrice: true,
  showSavings: true,
  showVariant: true,   // desktop: size / colour drop-down
  showQuantity: true,  // desktop: − 1 + box
  showIcon: true,      // cart icon on the button
  shine: true,         // light sweep across the button
};

const TEXTS = {
  buttonText: { def: 'Add to cart', max: 30, required: true },
  soldOutText: { def: 'Sold out', max: 30, required: true },
  subtext: { def: '', max: 60, required: false }, // small line under the price, e.g. "Free delivery · COD available"
};

const NUMBERS = {
  attentionEvery: { def: 6, min: 3, max: 20 }, // seconds between attention moves
};

const COLORS = {
  buttonColor: '#111111',
  buttonTextColor: '#FFFFFF',
  gradientTo: '',   // '' = a lighter shade of the button colour
};

function defaults() {
  const out = { enabled: false };
  Object.keys(CHOICES).forEach((k) => { out[k] = CHOICES[k][0]; });
  Object.assign(out, FLAGS);
  Object.keys(TEXTS).forEach((k) => { out[k] = TEXTS[k].def; });
  Object.keys(NUMBERS).forEach((k) => { out[k] = NUMBERS[k].def; });
  Object.assign(out, COLORS);
  return out;
}

function validationError(message, field) {
  const e = new Error(message);
  e.isValidation = true;
  e.field = field;
  return e;
}

// Plain text only: no tags, no control characters.
function cleanText(v) {
  return String(v == null ? '' : v).replace(/[<>]/g, '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Seller input → a full, safe settings object. Throws { isValidation, field } on a bad value. */
function sanitizeSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw validationError('Settings are missing', 'settings');
  const out = defaults();
  out.enabled = input.enabled === true;
  Object.keys(CHOICES).forEach((k) => {
    if (input[k] === undefined) return;
    if (!CHOICES[k].includes(input[k])) throw validationError(`"${k}" has a value that is not allowed`, k);
    out[k] = input[k];
  });
  Object.keys(FLAGS).forEach((k) => { if (input[k] !== undefined) out[k] = input[k] === true; });
  Object.keys(TEXTS).forEach((k) => {
    if (input[k] === undefined) return;
    const t = cleanText(input[k]);
    if (t.length > TEXTS[k].max) throw validationError(`Keep it to ${TEXTS[k].max} characters or fewer`, k);
    if (TEXTS[k].required && !t) throw validationError('This text can’t be empty', k);
    out[k] = t;
  });
  Object.keys(NUMBERS).forEach((k) => {
    if (input[k] === undefined) return;
    const n = Number(input[k]);
    if (!Number.isInteger(n) || n < NUMBERS[k].min || n > NUMBERS[k].max) {
      throw validationError(`Use a whole number from ${NUMBERS[k].min} to ${NUMBERS[k].max}`, k);
    }
    out[k] = n;
  });
  Object.keys(COLORS).forEach((k) => {
    if (input[k] === undefined) return;
    const v = String(input[k] || '').trim();
    if (k === 'gradientTo' && v === '') { out[k] = ''; return; }
    if (!HEX_RE.test(v)) throw validationError('Use a colour like #1A73E8', k);
    out[k] = v.toUpperCase();
  });
  return out;
}

/** Saved document (or nothing) → full settings, filling anything missing with defaults. */
function withDefaults(doc) {
  const saved = (doc && doc.settings) || {};
  const out = defaults();
  try {
    return sanitizeSettings({ ...out, ...saved, enabled: !!(doc && doc.enabled) });
  } catch (e) {
    // An old or hand-edited value that no longer passes: fall back to defaults for safety.
    return { ...out, enabled: !!(doc && doc.enabled) };
  }
}

module.exports = { CHOICES, FLAGS, TEXTS, NUMBERS, COLORS, defaults, sanitizeSettings, withDefaults };
