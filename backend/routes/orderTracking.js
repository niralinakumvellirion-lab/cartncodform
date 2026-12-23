'use strict';

/**
 * Phase 144 — Order tracking, admin.
 *   GET /api/order-tracking/:shopDomain/config          { settings, saved, pageUrl }
 *   PUT /api/order-tracking/:shopDomain/config          save ({ settings }) → { settings, saved, pageUrl }
 *   GET /api/order-tracking/:shopDomain/orders?after=   { orders, next }  shipped orders of the last 60 days
 *   GET /api/order-tracking/:shopDomain/preview         { html }  the shopper's page with a made-up order
 * All: requireAuth + requireStoreOwner, scoped by shopDomain from the verified token.
 */

const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { sanitizeSettings, toShopperView, sampleOrder } = require('../utils/orderTracking');
const { previewDocument } = require('../utils/trackingPage');
const tracking = require('../services/orderTracking');

const router = express.Router();
const pageUrl = (shop) => `https://${shop}/apps/cartncodform/track`;

router.get('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    return res.json({ ...(await tracking.loadSettings(shop)), pageUrl: pageUrl(shop) });
  } catch (err) {
    console.error('[order-tracking] GET config error:', err.message);
    return res.status(500).json({ error: 'Could not load order tracking.' });
  }
});

router.put('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  let clean;
  try {
    clean = sanitizeSettings(req.body && req.body.settings);
  } catch (err) {
    if (err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
    throw err;
  }
  try {
    const shop = req.store.shopDomain;
    return res.json({ settings: await tracking.saveSettings(shop, clean), saved: true, pageUrl: pageUrl(shop) });
  } catch (err) {
    console.error('[order-tracking] PUT config error:', err.message);
    return res.status(500).json({ error: 'Could not save. Please try again.' });
  }
});

router.get('/:shopDomain/orders', requireAuth, requireStoreOwner, async (req, res) => {
  const after = req.query.after === undefined ? '' : req.query.after;
  if (typeof after !== 'string' || !/^[\w+/=-]{0,500}$/.test(after)) return res.status(400).json({ error: 'Could not load more orders.' });
  try {
    return res.json(await tracking.listShipped(req.store, after));
  } catch (err) {
    console.error(`[order-tracking] ${req.store.shopDomain}: list failed (${err.code || 'error'})`);
    return res.status(502).json({ error: 'Could not load orders from Shopify. Please try again.' });
  }
});

router.get('/:shopDomain/preview', requireAuth, requireStoreOwner, (req, res) => res.json({
  html: previewDocument({
    storeName: req.store.shopName || req.store.shopDomain.replace(/\.myshopify\.com$/, ''),
    themeColor: req.store.themeColor || req.store.primaryColor || '',
    order: toShopperView(sampleOrder(), { tz: req.store.timezone }),
  }),
}));

module.exports = router;
