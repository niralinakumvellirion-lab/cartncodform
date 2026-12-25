'use strict';

/**
 * Phase 182 — the buttons under the WhatsApp order message ("Track order", "View product").
 *
 * Meta keeps a button's address in the template and lets a message fill in only its end, so every store's buttons
 * start with our own address and end with a code. The code says which store, order and product, and is signed: a
 * made-up or changed code opens nothing. routes/messageLinks.js sends the shopper on to the seller's store.
 * It holds no name, phone or address.
 */
const crypto = require('crypto');

// Written into templates Meta has approved in sellers' accounts: this address has to keep working for good.
const PUBLIC_URL = 'https://api.shopireachboost.com';
const LINK_BASE = `${PUBLIC_URL}/go`;

const HANDLE_RE = /^[a-z0-9][a-z0-9-]*$/;
const ID_RE = /^\d{1,20}$/;
const CODE_RE = /^([\w-]{4,200})\.([\w-]{22})$/;

function signature(payload) {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) return null;
  return crypto.createHmac('sha256', secret).update(`order-link|${payload}`).digest().subarray(0, 16).toString('base64url');
}

/** The code for one order, or null. Without an order ("Send test") the buttons open the store's own pages. */
function sign({ shop, orderId, productId }) {
  const handle = String(shop || '').trim().toLowerCase().replace(/\.myshopify\.com$/, '');
  if (!HANDLE_RE.test(handle)) return null;
  const id = (v) => (v != null && ID_RE.test(String(v)) ? String(v) : '');
  const payload = `${handle}|${id(orderId)}|${id(productId)}`;
  const sig = signature(payload);
  return sig ? `${Buffer.from(payload).toString('base64url')}.${sig}` : null;
}

/** { shop, orderId, productId } (ids may be null), or null when we did not make this code. */
function verify(code) {
  const m = typeof code === 'string' ? CODE_RE.exec(code) : null;
  if (!m) return null;
  const payload = Buffer.from(m[1], 'base64url').toString('utf8');
  const sig = signature(payload);
  if (!sig || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(m[2]))) return null;
  const [handle, orderId, productId] = payload.split('|');
  if (!HANDLE_RE.test(handle)) return null;
  return { shop: `${handle}.myshopify.com`, orderId: orderId || null, productId: productId || null };
}

module.exports = { PUBLIC_URL, LINK_BASE, sign, verify };
