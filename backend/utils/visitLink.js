'use strict';

/**
 * Phase 195 — which customer a link in a message was made for (`ccf_me` in the store's address).
 *
 * Cart emails and hand-sent WhatsApp messages already carry the id of one customer's message (`ccf_job`). A campaign
 * email's id is shared by everyone it went to, and the buttons of a WhatsApp message carry none, so those get this
 * code: the store, one customer or one order, and the message. It is signed, holds no name, phone or address, opens
 * nothing (it is not a tracking code, utils/orderLink), and is of no use after 30 days.
 * services/visitorLinks.js decides what an opened link says about the visitor.
 */
const crypto = require('crypto');

const DAY = 24 * 60 * 60 * 1000;
const MAX_DAYS = 30;
const HANDLE_RE = /^[a-z0-9][a-z0-9-]*$/;
const OID_RE = /^[a-f0-9]{24}$/;
const ORDER_RE = /^\d{1,20}$/;
const CODE_RE = /^([\w-]{4,240})\.([\w-]{22})$/;

function signature(payload) {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) return null;
  return crypto.createHmac('sha256', secret).update(`visit-link|${payload}`).digest().subarray(0, 16).toString('base64url');
}

/** The code for one customer of a campaign ({ profileId, messageId }) or one order ({ orderId }), or null. */
function sign({ shop, profileId, messageId, orderId }, now = Date.now()) {
  const handle = String(shop || '').trim().toLowerCase().replace(/\.myshopify\.com$/, '');
  if (!HANDLE_RE.test(handle)) return null;
  const day = Math.floor(now / DAY);
  let payload = null;
  if (ORDER_RE.test(String(orderId ?? ''))) payload = `${handle}|o|${orderId}||${day}`;
  else if (OID_RE.test(String(profileId ?? '')) && OID_RE.test(String(messageId ?? ''))) payload = `${handle}|p|${profileId}|${messageId}|${day}`;
  const sig = payload && signature(payload);
  return sig ? `${Buffer.from(payload).toString('base64url')}.${sig}` : null;
}

/** { shop, orderId } or { shop, profileId, messageId }, or null: not ours, changed, or too old. */
function verify(code, now = Date.now()) {
  const m = typeof code === 'string' ? CODE_RE.exec(code) : null;
  if (!m) return null;
  const payload = Buffer.from(m[1], 'base64url').toString('utf8');
  const sig = signature(payload);
  if (!sig || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(m[2]))) return null;
  const [handle, kind, id, messageId, day] = payload.split('|');
  const age = Math.floor(now / DAY) - Number(day);
  if (!(age >= -1 && age <= MAX_DAYS)) return null;
  const shop = `${handle}.myshopify.com`;
  return kind === 'o' ? { shop, orderId: id } : { shop, profileId: id, messageId };
}

/** `url` with the code of `who` at its end. Unchanged when there is no code or it isn't a full address. */
function mark(url, who) {
  const code = /^https:\/\//i.test(String(url || '')) ? sign(who) : null;
  if (!code) return url;
  const [page, hash] = String(url).split('#');
  return `${page}${page.includes('?') ? '&' : '?'}ccf_me=${code}${hash === undefined ? '' : `#${hash}`}`;
}

module.exports = { sign, verify, mark, MAX_DAYS, CODE_RE };
