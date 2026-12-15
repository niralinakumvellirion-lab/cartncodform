'use strict';

/**
 * COD form checks: a phone number the seller can call or WhatsApp, and a pincode on India Post's list
 * (utils/pincodes.js), which also gives the city.
 * Used by both COD order routes (routes/proxy.js /cod-order, routes/cod.js /order). The storefront
 * form repeats the same rules in its inline script only to show the message before sending.
 * Pure functions, no logging (the values are shopper PII).
 */
const { parsePhoneNumber } = require('libphonenumber-js');
const { lookupPincode } = require('./pincodes');

const PHONE_ERROR = 'Enter a valid 10-digit mobile number.';
const PINCODE_ERROR = 'Enter your 6-digit pincode.';
const PINCODE_UNKNOWN_ERROR = "We couldn't find this pincode. Please check it.";

const ASCENDING = '01234567890123456789';
const DESCENDING = '98765432109876543210';

/** 9999999999, 1234567890, 9876543210 and the like: typed to get past the form, not real. */
function isJunkDigits(digits) {
  const d = String(digits || '');
  if (!d) return true;
  if (/^(\d)\1+$/.test(d)) return true;
  return ASCENDING.includes(d) || DESCENDING.includes(d);
}

/**
 * -> { ok: true, phone: '+919825031847', national: '9825031847' } | { ok: false, error }
 * Indian numbers (no +, or +91 / 91 / 0 prefix) must be a 10-digit mobile starting 6–9.
 * Numbers from other countries pass when libphonenumber says they are valid.
 */
function checkCodPhone(raw) {
  const str = String(raw == null ? '' : raw).trim();
  if (!str || str.length > 25) return { ok: false, error: PHONE_ERROR };
  let parsed;
  try {
    parsed = parsePhoneNumber(str, 'IN');
  } catch {
    return { ok: false, error: PHONE_ERROR };
  }
  if (!parsed || !parsed.isValid()) return { ok: false, error: PHONE_ERROR };
  const national = String(parsed.nationalNumber || '');
  if (parsed.countryCallingCode === '91' && !/^[6-9]\d{9}$/.test(national)) {
    return { ok: false, error: PHONE_ERROR }; // landline or short number: the courier can't reach it
  }
  if (isJunkDigits(national)) return { ok: false, error: PHONE_ERROR };
  return { ok: true, phone: parsed.number, national };
}

/**
 * -> { ok: true, pincode: '380015', city: 'Ahmedabad', state: 'Gujarat' } | { ok: false, error }.
 * Spaces are ignored ("380 015"). city/state are '' for the few pincodes India Post lists without one.
 */
function checkPincode(raw) {
  const pin = String(raw == null ? '' : raw).replace(/\s+/g, '');
  if (!/^[1-9]\d{5}$/.test(pin)) return { ok: false, error: PINCODE_ERROR };
  const place = lookupPincode(pin);
  if (!place) return { ok: false, error: PINCODE_UNKNOWN_ERROR };
  return { ok: true, pincode: pin, city: place.city, state: place.state };
}

/** Both checks; the first problem wins. -> { ok: true, phone, pincode, city, state } | { ok: false, field, error } */
function checkCodContact({ phone, pincode } = {}) {
  const p = checkCodPhone(phone);
  if (!p.ok) return { ok: false, field: 'phone', error: p.error };
  const pin = checkPincode(pincode);
  if (!pin.ok) return { ok: false, field: 'pincode', error: pin.error };
  return { ok: true, phone: p.phone, pincode: pin.pincode, city: pin.city, state: pin.state };
}

module.exports = {
  checkCodPhone, checkPincode, checkCodContact, isJunkDigits, PHONE_ERROR, PINCODE_ERROR, PINCODE_UNKNOWN_ERROR,
};
