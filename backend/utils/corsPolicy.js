'use strict';

/**
 * CORS rules (Phase 91b).
 *
 * Admin / API pages: only our own sites, Shopify admin and *.myshopify.com, with credentials.
 * Storefront calls: shops on their own domain (e.g. https://aoulnek.com) must work too, so the few
 * public storefront endpoints accept any origin, without credentials. These endpoints never trust
 * the browser: app proxy routes check Shopify's signature, the others only take anonymous events.
 *
 * An origin that is not allowed gets no CORS headers (the browser blocks the read). It is never an
 * error: an error here used to turn every call from a custom-domain shop into a 500.
 */

const STOREFRONT_PATHS = [
  /^\/apps\/cartncodform(\/|$)/,
  /^\/api\/events\/?$/,
  /^\/api\/push\/cart-activity\/?$/,
  /^\/api\/attribution\/click\/?$/,
];

function isStorefrontPath(path) {
  const p = String(path || '').split('?')[0];
  return STOREFRONT_PATHS.some((re) => re.test(p));
}

/** cors() options for one request: { origin: true | false, credentials }. */
function corsOptionsFor(origin, path, allowedOrigins) {
  if (!origin) return { origin: true, credentials: true };
  if ((allowedOrigins || []).includes(origin)) return { origin: true, credentials: true };
  if (/^https:\/\/[a-z0-9-]+\.myshopify\.com$/.test(origin)) return { origin: true, credentials: true };
  if (/^https:\/\/[a-z0-9.-]+$/i.test(origin) && isStorefrontPath(path)) return { origin: true, credentials: false };
  return { origin: false };
}

module.exports = { corsOptionsFor, isStorefrontPath };
