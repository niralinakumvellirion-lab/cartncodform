'use strict';

/**
 * Phase 130 — Pincode checker: a shopper types a pincode on the product page and sees the city, an
 * ESTIMATED delivery date and whether Cash on Delivery is available there.
 *
 * Settings: `everywhere` is the rule for all of India; `areas` are exceptions, each a list of states
 * and / or pincodes with its own days, COD and deliver. A pincode beats its state, its state beats
 * `everywhere`. The COD form uses the same rules (codRefusal), so the two never disagree.
 *
 * No logging of pincodes: they are part of a shopper's address.
 */
const mongoose = require('mongoose');
const PincodeCheckerConfig = require('../models/PincodeCheckerConfig');
const { lookupPincode, listStates } = require('./pincodes');
const { checkPincode } = require('./codChecks');

const MAX_DAYS = 30;
const MAX_AREAS = 50;
const MAX_PLACES = 20000; // India has 19,586 pincodes
const CUTOFF_MIN = 8;
const CUTOFF_MAX = 22;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const NO_COD_TEXT = 'Cash on Delivery isn’t available at this pincode. Please pay online.';
const notDelivered = (pin) => `We don’t deliver to ${pin} yet.`;

function defaults() {
  return {
    enabled: false,
    everywhere: { days: 5, cod: true, deliver: true },
    areas: [],
    daysOff: [0], // 0 = Sunday
    cutoffHour: 14, // orders before this hour (India time) are sent the same day
  };
}

function bad(field, message) {
  const err = new Error(message);
  err.isValidation = true;
  err.field = field;
  return err;
}

function cleanRule(raw, field) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const days = Number(r.days);
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) throw bad(field, `Days to deliver must be 1 to ${MAX_DAYS}.`);
  return { days, cod: r.cod !== false, deliver: r.deliver !== false };
}

/**
 * Checks what the admin sent. Throws { isValidation, field, message } on the first problem.
 * dropUnknown (reading saved settings): a place no longer on India Post's list is left out, not an error.
 */
function sanitizeSettings(input, { dropUnknown = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('settings', 'Settings are missing.');
  const d = defaults();
  const everywhere = cleanRule(input.everywhere === undefined ? d.everywhere : input.everywhere, 'everywhere');

  const rawAreas = input.areas === undefined ? [] : input.areas;
  if (!Array.isArray(rawAreas)) throw bad('areas', 'Delivery areas are not valid.');
  if (rawAreas.length > MAX_AREAS) throw bad('areas', `You can add up to ${MAX_AREAS} delivery areas.`);
  const states = new Set(listStates());
  const seen = new Set();
  const unknown = [];
  let areas = rawAreas.map((a) => {
    const rule = cleanRule(a, 'areas');
    const list = a && Array.isArray(a.places) ? a.places : [];
    const places = [];
    list.forEach((p) => {
      const place = String(p == null ? '' : p).trim();
      if (!place) return;
      if (!states.has(place) && !lookupPincode(place)) { unknown.push(place.slice(0, 40)); return; }
      if (seen.has(place)) {
        if (!places.includes(place)) throw bad('areas', `${place} is in two delivery areas.`);
        return;
      }
      seen.add(place);
      places.push(place);
    });
    return { places, ...rule };
  });
  if (dropUnknown) areas = areas.filter((a) => a.places.length);
  else if (unknown.length) {
    const more = unknown.length > 5 ? ` and ${unknown.length - 5} more` : '';
    throw bad('areas', `Not found: ${unknown.slice(0, 5).join(', ')}${more}.`);
  }
  if (areas.some((a) => !a.places.length)) throw bad('areas', 'Add a state or pincode to each delivery area.');
  if (seen.size > MAX_PLACES) throw bad('areas', 'That is too many pincodes. Add the state instead.');

  const rawOff = input.daysOff === undefined ? d.daysOff : input.daysOff;
  if (!Array.isArray(rawOff) || rawOff.some((x) => !Number.isInteger(x) || x < 0 || x > 6)) throw bad('daysOff', 'Days off are not valid.');
  const daysOff = [...new Set(rawOff)].sort((x, y) => x - y);
  if (daysOff.length > 6) throw bad('daysOff', 'Keep at least one working day.');

  const cutoffHour = input.cutoffHour === undefined ? d.cutoffHour : input.cutoffHour;
  if (!Number.isInteger(cutoffHour) || cutoffHour < CUTOFF_MIN || cutoffHour > CUTOFF_MAX) throw bad('cutoffHour', 'Choose a dispatch time from the list.');

  return { enabled: input.enabled === true, everywhere, areas, daysOff, cutoffHour };
}

/** The saved document as full settings; missing or broken parts fall back to the defaults. */
function withDefaults(doc) {
  const d = defaults();
  if (!doc) return d;
  const s = doc.settings || {};
  try {
    return { ...sanitizeSettings({ ...d, ...s }, { dropUnknown: true }), enabled: doc.enabled === true };
  } catch {
    return { ...d, enabled: false }; // never promise a date from settings we can't read
  }
}

/** The rule for a pincode: the pincode itself, else its state, else everywhere. */
function ruleFor(settings, pincode, state) {
  const areas = settings.areas || [];
  return areas.find((a) => a.places.includes(pincode))
    || (state && areas.find((a) => a.places.includes(state)))
    || settings.everywhere;
}

/**
 * The estimated delivery day. An order after the cut-off, or on a day off, leaves on the next working
 * day; then `days` working days are counted. India time, whatever the server's clock is set to.
 * -> { iso: '2026-12-24', text: 'Thu, 24 Dec' }
 */
function estimateDate(settings, days, now = new Date()) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS); // read with getUTC*: India's wall clock
  const off = (t) => settings.daysOff.includes(new Date(t).getUTCDay());
  let t = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  if (ist.getUTCHours() >= settings.cutoffHour) t += DAY_MS;
  while (off(t)) t += DAY_MS;
  for (let n = 0; n < days;) {
    t += DAY_MS;
    if (!off(t)) n += 1;
  }
  const d = new Date(t);
  return {
    iso: d.toISOString().slice(0, 10),
    text: `${DAY_NAMES[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`,
  };
}

/**
 * What the shopper sees for a pincode.
 *  { found: false, error }                                         not a pincode, or not on the list
 *  { found: true, pincode, city, state, deliver: false, message }  not delivered to
 *  { found: true, pincode, city, state, deliver: true, date, dateText, cod }
 * cod: true / false, or null when the store has no COD form on it (nothing is said about COD then).
 */
function checkDelivery(settings, rawPincode, { codLive = true, now = new Date() } = {}) {
  const pin = checkPincode(rawPincode);
  if (!pin.ok) return { found: false, error: pin.error };
  const base = { found: true, pincode: pin.pincode, city: pin.city, state: pin.state };
  const rule = ruleFor(settings, pin.pincode, pin.state);
  if (!rule.deliver) return { ...base, deliver: false, message: notDelivered(pin.pincode) };
  const date = estimateDate(settings, rule.days, now);
  return { ...base, deliver: true, date: date.iso, dateText: date.text, cod: codLive ? rule.cod : null };
}

async function loadSettings(shopDomain) {
  return withDefaults(await PincodeCheckerConfig.findOne({ shopDomain }).lean());
}

/**
 * The COD form: does the checker refuse cash on delivery at this pincode?
 * null = go ahead. { code: 'NOT_DELIVERED' | 'PAY_ONLINE', error } = refuse.
 * Off, or the settings can't be read -> null: this never stops (or holds up) an order by mistake.
 */
async function codRefusal(shopDomain, { pincode, state } = {}) {
  try {
    if (mongoose.connection.readyState !== 1) return null; // database down: don't wait for it
    const settings = await loadSettings(shopDomain);
    if (!settings.enabled) return null;
    const rule = ruleFor(settings, pincode, state);
    if (!rule.deliver) return { code: 'NOT_DELIVERED', error: notDelivered(pincode) };
    if (!rule.cod) return { code: 'PAY_ONLINE', error: NO_COD_TEXT };
    return null;
  } catch (err) {
    console.error('[pincode-checker] COD check skipped:', err.message);
    return null;
  }
}

module.exports = {
  defaults, sanitizeSettings, withDefaults, ruleFor, estimateDate, checkDelivery, loadSettings, codRefusal,
  listStates, NO_COD_TEXT, MAX_DAYS, MAX_AREAS, MAX_PLACES, CUTOFF_MIN, CUTOFF_MAX,
};
