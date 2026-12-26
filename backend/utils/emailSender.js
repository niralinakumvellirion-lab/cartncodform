// backend/utils/emailSender.js
// Who an email comes from (phase 154). Emails to shoppers carry the store's name, because the shopper
// knows the store and has never heard of us. The address stays ours: it is the verified one. Alerts to
// the store owner keep the plain FROM.

const mongoose = require('mongoose');

const FROM = process.env.FROM_EMAIL || 'notifications@shopireachboost.com';

const MAX_NAME = 60;
const EMAIL_LIMIT = 'email_limit';

/** The bare address in "Name <address>" or "address". */
function addressOf(from) {
  const m = /<([^<>]+)>/.exec(String(from || ''));
  return (m ? m[1] : String(from || '')).trim();
}

/** A store name that is safe inside an email header: one line, no quotes, no angle brackets, no @. */
function cleanName(value) {
  const name = String(value == null ? '' : value)
    .replace(/\.myshopify\.com\s*$/i, '')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}<>"\\@]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(name).slice(0, MAX_NAME).join('').trim(); // by character, so an emoji is never cut in half
}

/** The store's name for a shopper to read: its saved name, else its shop handle, else ''. Never throws. */
async function storeDisplayName(shopDomain, shopName) {
  const given = cleanName(shopName);
  if (given) return given;
  if (!shopDomain) return '';
  try {
    if (mongoose.connection.readyState === 1) {
      const store = await require('../models/Store').findOne({ shopDomain }).select('shopName').lean();
      const saved = cleanName(store && store.shopName);
      if (saved) return saved;
    }
  } catch (err) {
    console.warn('[email] store name lookup skipped:', err.message);
  }
  return cleanName(shopDomain);
}

/** What an email shows of the store: { name, logoUrl, currency }. Phase 184. Never throws. */
async function storeLook(shopDomain) {
  let store = null;
  try {
    if (shopDomain && mongoose.connection.readyState === 1) {
      store = await require('../models/Store').findOne({ shopDomain }).select('shopName logoUrl currencyCode').lean();
    }
  } catch (err) {
    console.warn('[email] store lookup skipped:', err.message);
  }
  return {
    name: cleanName(store && store.shopName) || cleanName(shopDomain),
    logoUrl: (store && store.logoUrl) || null,
    currency: (store && store.currencyCode) || null,
  };
}

/** "Store name <our address>". Without a name: FROM as it is. */
function fromFor(name, from = FROM) {
  const clean = cleanName(name);
  if (!clean) return from;
  // Letters of any language, digits, spaces and these signs need no quotes; a comma or a dot does.
  const shown = /^[\p{L}\p{M}\p{N} &'_-]+$/u.test(clean) ? clean : `"${clean}"`;
  return `${shown} <${addressOf(from)}>`;
}

/**
 * Send one email to a shopper, from the store. Same answer as resend.emails.send. If the email service
 * refuses the sender because of the name, the email goes out once more from plain FROM: an unusual store
 * name must never cost the store a message. Nothing was sent the first time, so this can't send twice.
 * With shopDomain (an email the seller sends by hand) the store's monthly email limit is checked first: over it, the
 * answer is { error: { name: 'email_limit' } } and nothing goes out. Campaigns and automatic emails check it before
 * they start, because an automatic email is already counted when it gets here (phase 160).
 */
async function sendFromStore(resend, message, storeName, shopDomain) {
  if (shopDomain) {
    const { emailsLeft, emailLimitText } = require('./planUsage');
    if (await emailsLeft(shopDomain) <= 0) return { data: null, error: { name: EMAIL_LIMIT, message: emailLimitText() } };
  }
  const from = fromFor(storeName);
  const result = await resend.emails.send({ ...message, from });
  if (result && result.error && from !== FROM && /\bfrom\b[`'"]?\s+field|invalid_from/i.test(`${result.error.name} ${result.error.message}`)) {
    console.warn('[email] sender name refused, sending with the default sender');
    return resend.emails.send({ ...message, from: FROM });
  }
  return result;
}

module.exports = { FROM, EMAIL_LIMIT, addressOf, cleanName, storeDisplayName, storeLook, fromFor, sendFromStore };
