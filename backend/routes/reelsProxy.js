'use strict';

/**
 * Shoppable reels — storefront side, through the App Proxy (phase 126).
 *   GET  /apps/cartncodform/reels?page=home|product&productId=123   settings + ready, switched-on reels
 *   POST /apps/cartncodform/reels/event   { reelId, type: view|tap|cart }   bumps one counter
 * The App Proxy signature is enforced; `shop` comes from the signed query. No shopper data is stored.
 */

const express = require('express');
const { markWidgetSeen } = require('../utils/widgetSeen');
const mongoose = require('mongoose');
const Reel = require('../models/Reel');
const ReelConfig = require('../models/ReelConfig');
const { verifyProxySignature } = require('../utils/shopify');
const reelFiles = require('../services/reelFiles');
const { configWithDefaults, counterFor, publicReel, productIdOf, PAGES } = require('../utils/reels');

const router = express.Router();
const MAX_REELS = 30;

function makeLimiter(windowMs, max) {
  const hits = new Map();
  const allow = function allow(key) {
    const now = Date.now();
    if (hits.size > 5000) {
      for (const [k, list] of hits) if (!list.length || now - list[list.length - 1] > windowMs) hits.delete(k);
    }
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) { hits.set(key, list); return false; }
    list.push(now);
    hits.set(key, list);
    return true;
  };
  allow.reset = () => hits.clear();
  return allow;
}
const eventLimiter = makeLimiter(60 * 1000, 60);

function guard(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (!verifyProxySignature(req.query)) {
    return res.status(403).json({ ok: false, error: 'Invalid signature' });
  }
  const shop = String(req.query.shop || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    return res.status(400).json({ ok: false, error: 'Bad shop' });
  }
  req.shop = shop;
  return next();
}

router.get('/', guard, async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  try {
    const shop = req.shop;
    const page = PAGES.includes(req.query.page) ? req.query.page : 'home';
    markWidgetSeen(shop, page === 'product' ? 'reelsProduct' : 'reelsHome'); // phase 158
    const config = configWithDefaults(await ReelConfig.findOne({ shopDomain: shop }).lean());
    if (!config.enabled) return res.json({ ok: true, config, reels: [] });
    const reels = await Reel.find({ shopDomain: shop, enabled: true, status: 'ready', pages: page })
      .sort({ position: 1, createdAt: 1 }).limit(MAX_REELS).lean();
    if (!reels.length) return res.json({ ok: true, config, reels: [] });

    let products = new Map();
    try {
      products = await reelFiles.productsForReels(shop, reels.flatMap((r) => r.productIds || []));
    } catch (err) {
      console.warn('[reels-proxy] product lookup failed:', err && err.message);
    }
    let list = reels.map((r) => publicReel(r, products));
    // On a product page, reels showing that product come first.
    const pid = productIdOf(req.query.productId);
    if (page === 'product' && pid) {
      const mine = list.filter((r) => r.products.some((p) => p.id === pid));
      list = mine.concat(list.filter((r) => !mine.includes(r)));
    }
    return res.json({ ok: true, config, reels: list });
  } catch (err) {
    console.error('[reels-proxy] GET error:', err && err.message);
    return res.status(500).json({ ok: false, error: 'Could not load reels' });
  }
});

router.post('/event', guard, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let b = req.body || {};
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  const field = counterFor(b.type);
  const reelId = String(b.reelId || '');
  if (!field || !mongoose.isValidObjectId(reelId)) return res.status(400).json({ ok: false });
  const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  if (!eventLimiter(`${req.shop}|${ip}`)) return res.status(429).json({ ok: false });
  try {
    await Reel.updateOne({ _id: reelId, shopDomain: req.shop }, { $inc: { [field]: 1 } });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[reels-proxy] event error:', err && err.message);
    return res.status(500).json({ ok: false });
  }
});

module.exports = router;
module.exports._eventLimiter = eventLimiter;
