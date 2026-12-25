'use strict';

/**
 * Phase 179 — code SMS above the plan's 500 a month: the price, who pays which way, the packs and the owner's UPI ID.
 * - Early access stores (Shopify can't bill a custom app) buy a pack by UPI; the owner confirms it in /platform and the
 *   SMS are added (they don't expire).
 * - Shopify stores on All-in-one turn on "keep sending" with their own monthly limit; each extra SMS goes on the
 *   Shopify bill (services/smsBilling.js). Shopify has no cap of its own, so the limit here is the only one.
 * - Any other store has no extra SMS.
 */
const QRCode = require('qrcode');
const PlatformSetting = require('../models/PlatformSetting');
const { ALL_IN_ONE, isEarlyAccess, tierOf } = require('./plans');

const PAISE = 60; // ₹0.60 an SMS (the user's price, 25 Dec 2026); the plan's Shopify price is $0.0065
const PRICE = PAISE / 100;
const PACKS = Object.freeze([500, 1000, 2000]);
const OVER_MIN = 60; // rupees a month (100 SMS)
const OVER_MAX = 6000; // rupees a month (10,000 SMS)
const UPI_KEY = 'upiId';
const UPI_RE = /^[a-zA-Z0-9._-]{2,100}@[a-zA-Z][a-zA-Z0-9]{1,60}$/;

const amountOf = (sms) => Math.round((sms * PAISE) / 100);
/** Extra SMS that fit in a limit of `rupees`. */
const smsFor = (rupees) => Math.floor(((Number(rupees) || 0) * 100) / PAISE);

/** How this store pays for extra SMS: 'upi' | 'shopify' | null. */
function extraWay(store) {
  if (!store || store.isInternal === true) return null;
  if (isEarlyAccess(store)) return 'upi';
  return store.plan === 'pro' && tierOf(store) === ALL_IN_ONE ? 'shopify' : null;
}

/** "Keep sending" from the form -> { ok, settings } | { ok: false, error }. */
function sanitizeOver(input = {}) {
  const overLimit = Number(input.overLimit);
  if (input.overOn !== true) return { ok: true, settings: { overOn: false } };
  if (!Number.isInteger(overLimit) || overLimit < OVER_MIN || overLimit > OVER_MAX) {
    return { ok: false, error: `Enter a monthly limit from ₹${OVER_MIN} to ₹${OVER_MAX.toLocaleString('en-IN')}, in whole rupees.` };
  }
  return { ok: true, settings: { overOn: true, overLimit } };
}

async function getUpiId() {
  const row = await PlatformSetting.findOne({ key: UPI_KEY }).lean();
  return (row && row.value) || '';
}

/** -> true when saved; '' clears it (then nothing is sold by UPI). */
async function setUpiId(raw) {
  const value = String(raw || '').trim();
  if (value && !UPI_RE.test(value)) return false;
  await PlatformSetting.updateOne({ key: UPI_KEY }, { $set: { value, updatedAt: new Date() } }, { upsert: true });
  return true;
}

/** The link UPI apps open, amount and note filled in. The ID is checked, so it needs no encoding. */
function upiLink({ upiId, amount, note }) {
  return `upi://pay?pa=${upiId}&pn=ShopiReachBoost&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
}

/** The packs with their UPI link and QR (SVG data URI, made here). */
async function packsFor(upiId, note) {
  if (!upiId) return [];
  return Promise.all(PACKS.map(async (sms) => {
    const amount = amountOf(sms);
    const link = upiLink({ upiId, amount, note });
    const svg = await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#18181b', light: '#ffffff' } });
    return { sms, amount, link, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` };
  }));
}

module.exports = {
  PRICE, PACKS, OVER_MIN, OVER_MAX, amountOf, smsFor, extraWay, sanitizeOver, getUpiId, setUpiId, upiLink, packsFor,
};
