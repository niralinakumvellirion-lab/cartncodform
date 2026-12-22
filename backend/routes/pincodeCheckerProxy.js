'use strict';

/**
 * Phase 130 — Pincode checker, storefront side through the App Proxy:
 *   GET  /apps/cartncodform/pincode-checker/config  → { ok, enabled }
 *   POST /apps/cartncodform/pincode-checker/check   { pincode, sample? } → utils/pincodeChecker.checkDelivery
 * The App Proxy signature is enforced; `shop` comes from the signed query. The pincode is sent by POST so it
 * stays out of URLs and access logs, and it is never logged or saved.
 */

const express = require('express');
const Store = require('../models/Store');
const { verifyProxySignature } = require('../utils/shopify');
const { loadSettings, checkDelivery } = require('../utils/pincodeChecker');
const { isAtLimit } = require('../utils/planUsage');

const router = express.Router();

/** The signed shop, or '' after answering 403 / 400. */
function signedShop(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!verifyProxySignature(req.query)) {
    res.status(403).json({ ok: false, error: 'Invalid signature' });
    return '';
  }
  const shop = String(req.query.shop || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    res.status(400).json({ ok: false, error: 'Bad shop' });
    return '';
  }
  return shop;
}

router.get('/config', async (req, res) => {
  const shop = signedShop(req, res);
  if (!shop) return undefined;
  try {
    const { enabled } = await loadSettings(shop);
    // Short cache: a saved change shows within a minute, and busy product pages don't hit the database.
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.json({ ok: true, enabled });
  } catch (err) {
    console.error('[pincode-checker-proxy] config error:', err.message);
    return res.status(500).json({ ok: false });
  }
});

router.post('/check', async (req, res) => {
  const shop = signedShop(req, res);
  if (!shop) return undefined;
  try {
    const body = req.body || {};
    const settings = await loadSettings(shop);
    // sample: the theme editor shows the real box before the seller has turned it on.
    if (!settings.enabled && body.sample !== true) return res.status(404).json({ ok: false, enabled: false });
    const store = await Store.findOne({ shopDomain: shop }).select('codFormSeenAt').lean();
    const codLive = !!(store && store.codFormSeenAt);
    const result = checkDelivery(settings, body.pincode, { codLive });
    // The COD form is closed for the month (plan limit): don't say COD is available.
    if (result.cod && await isAtLimit(shop, 'codOrders')) result.cod = false;
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('[pincode-checker-proxy] check error:', err.message);
    return res.status(500).json({ ok: false });
  }
});

module.exports = router;
