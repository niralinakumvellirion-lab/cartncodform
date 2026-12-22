'use strict';

/**
 * Strict App Proxy check for routes that return shopper data (phase 144). On top of the signature it does the
 * checks Shopify lists in "Authenticate app proxies": a fresh timestamp, each Shopify parameter once, and a
 * signed string that can only be read one way.
 */
const { verifyProxySignature } = require('./shopify');

const MAX_AGE_S = 90;
const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i;
const NAMES = ['logged_in_customer_id', 'path_prefix', 'shop', 'timestamp']; // in sorted order

/** The signed string joins "key=value" with no separator: is there exactly one way to read Shopify's names in it? */
function unambiguous(query) {
  const { signature, ...rest } = query;
  const text = Object.keys(rest).map((k) => `${k}=${Array.isArray(rest[k]) ? rest[k].join(',') : rest[k]}`).sort().join('');
  if (NAMES.some((n) => rest[n] === undefined && text.includes(`${n}=`))) return false;
  const present = NAMES.filter((n) => rest[n] !== undefined);
  const ways = [1, ...present.map(() => 0)];
  for (let at = 0; at < text.length; at += 1) {
    const i = present.findIndex((n) => text.startsWith(`${n}=`, at));
    if (i < 0) continue;
    if (present[i] === 'shop' && !/^[a-z0-9][a-z0-9-]*\.myshopify\.com/i.test(text.slice(at + 5))) continue;
    ways[i + 1] = Math.min(2, ways[i + 1] + ways[i]);
  }
  return ways[present.length] === 1;
}

/** The shop Shopify signed the request for, or '' when any check fails. */
function strictProxyShop(query, now = Date.now()) {
  const q = query || {};
  if (NAMES.concat('signature').some((n) => q[n] !== undefined && typeof q[n] !== 'string')) return '';
  if (!q.signature || !SHOP_RE.test(q.shop || '')) return '';
  if (!/^\d{1,12}$/.test(q.timestamp || '') || Math.abs(now / 1000 - Number(q.timestamp)) > MAX_AGE_S) return '';
  if (!verifyProxySignature(q) || !unambiguous(q)) return '';
  return q.shop.toLowerCase();
}

/** Where this store serves the proxy ("/apps/cartncodform", or the seller's own path). Safe to print in a page. */
function proxyBase(query) {
  const p = String((query && query.path_prefix) || '');
  return /^\/(a|apps|community|tools)\/[\w-]{1,30}$/.test(p) ? p : '/apps/cartncodform';
}

/**
 * The shopper's address. Shopify puts it first in X-Forwarded-For; req.ip is Shopify's own server here
 * ("trust proxy 1" takes the last entry), the same for every shopper. It may be faked, so never the only limit.
 */
function visitorAddress(req) {
  return String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim().slice(0, 64);
}

module.exports = { strictProxyShop, proxyBase, visitorAddress, unambiguous, MAX_AGE_S };
