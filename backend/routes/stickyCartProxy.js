'use strict';

/**
 * Phase 95 — Sticky add to cart, storefront side through the App Proxy:
 *   GET /apps/cartncodform/sticky-cart/config  → { ok, enabled, settings }
 * The App Proxy signature is enforced; `shop` comes from the signed query. Nothing about the shopper
 * is read or stored.
 */

const express = require('express');
const StickyCartConfig = require('../models/StickyCartConfig');
const { verifyProxySignature } = require('../utils/shopify');
const { withDefaults } = require('../utils/stickyCart');

const router = express.Router();

router.get('/config', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (!verifyProxySignature(req.query)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(403).json({ ok: false, error: 'Invalid signature' });
  }
  const shop = String(req.query.shop || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ ok: false, error: 'Bad shop' });
  }
  try {
    const doc = await StickyCartConfig.findOne({ shopDomain: shop }).lean();
    const settings = withDefaults(doc);
    // Short cache: a saved change shows within a minute, and busy product pages don't hit the database.
    res.setHeader('Cache-Control', 'public, max-age=60');
    if (!settings.enabled) return res.json({ ok: true, enabled: false });
    const { enabled, ...rest } = settings;
    return res.json({ ok: true, enabled: true, settings: rest });
  } catch (err) {
    console.error('[sticky-cart-proxy] config error:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ ok: false });
  }
});

module.exports = router;
