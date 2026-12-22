'use strict';

/**
 * India Post pincode list (data/pincodes.json, built by scripts/buildPincodeData.js from
 * data.gov.in's All India Pincode Directory). Loaded once, on first use.
 * No logging: a pincode is part of a shopper's address.
 */
let data = null;

function load() {
  if (!data) data = require('../data/pincodes.json');
  return data;
}

/**
 * '380015' -> { city: 'Ahmedabad', state: 'Gujarat' }
 * A pincode India Post lists without a district -> { city: '', state: '' } (still real).
 * Not on the list -> null.
 */
function lookupPincode(pin) {
  const p = String(pin == null ? '' : pin).replace(/\s+/g, '');
  if (!/^[1-9]\d{5}$/.test(p)) return null;
  const d = load();
  if (!Object.prototype.hasOwnProperty.call(d.pins, p)) return null;
  const place = d.places[d.pins[p]];
  return place ? { city: place[0], state: place[1] } : { city: '', state: '' };
}

/** Every state and union territory on the list, A to Z. */
function listStates() {
  return [...new Set(load().places.map((p) => p[1]))].filter(Boolean).sort();
}

module.exports = { lookupPincode, listStates };
