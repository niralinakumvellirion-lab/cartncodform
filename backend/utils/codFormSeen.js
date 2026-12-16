'use strict';

/**
 * Phase 112 — "Live on your store": the COD form was opened on the storefront (signed App Proxy request).
 * Saved at most once an hour per shop, so a busy store does not write on every page view. Never throws.
 */
const Store = require('../models/Store');

const EVERY_MS = 60 * 60 * 1000;

async function markCodFormSeen(shopDomain, now = new Date()) {
  const shop = String(shopDomain || '').trim().toLowerCase();
  if (!/^[a-z0-9-]+\.myshopify\.com$/.test(shop)) return false;
  try {
    const r = await Store.updateOne(
      { shopDomain: shop, $or: [{ codFormSeenAt: null }, { codFormSeenAt: { $lt: new Date(now.getTime() - EVERY_MS) } }] },
      { $set: { codFormSeenAt: now } },
    );
    return r.modifiedCount === 1;
  } catch (err) {
    console.error('[cod-seen] save failed:', err.message);
    return false;
  }
}

module.exports = { markCodFormSeen, EVERY_MS };
