'use strict';

/**
 * Phase 158 — which of our theme blocks are really on the store, so a setup step gets its tick by itself.
 * Each block asks for its settings only when it is on the page (signed App Proxy), so that request is the proof.
 * Saves a date per block (Store.widgetsSeenAt), at most once an hour per shop and block. Never throws.
 */
const Store = require('../models/Store');

const EVERY_MS = 60 * 60 * 1000;
const WIDGETS = ['size', 'restock', 'priceDrop', 'reviews', 'reelsHome', 'reelsProduct', 'game'];

async function markWidgetSeen(shopDomain, widget, now = new Date()) {
  const shop = String(shopDomain || '').trim().toLowerCase();
  if (!WIDGETS.includes(widget) || !/^[a-z0-9-]+\.myshopify\.com$/.test(shop)) return false;
  const path = `widgetsSeenAt.${widget}`;
  try {
    const r = await Store.updateOne(
      { shopDomain: shop, $or: [{ [path]: null }, { [path]: { $lt: new Date(now.getTime() - EVERY_MS) } }] },
      { $set: { [path]: now } },
    );
    return r.modifiedCount === 1;
  } catch (err) {
    console.error('[widget-seen] save failed:', err.message);
    return false;
  }
}

/** The date the block was last seen on the store, or null. `store` = req.store. */
function widgetSeenAt(store, widget) {
  return (store && store.widgetsSeenAt && store.widgetsSeenAt[widget]) || null;
}

module.exports = { markWidgetSeen, widgetSeenAt, WIDGETS, EVERY_MS };
