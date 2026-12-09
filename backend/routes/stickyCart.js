'use strict';

/**
 * Phase 95 — Sticky add to cart, admin settings.
 *   GET /api/sticky-cart/:shopDomain/config   { settings, themeColor }
 *   PUT /api/sticky-cart/:shopDomain/config   save ({ settings }) → { settings, themeColor }
 * Both: requireAuth + requireStoreOwner, scoped by shopDomain from the verified token.
 */

const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const StickyCartConfig = require('../models/StickyCartConfig');
const { sanitizeSettings, withDefaults } = require('../utils/stickyCart');

const router = express.Router();

function themeColorOf(store) {
  const c = store && store.themeColor;
  return /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '';
}

router.get('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const doc = await StickyCartConfig.findOne({ shopDomain: req.store.shopDomain }).lean();
    return res.json({ settings: withDefaults(doc), themeColor: themeColorOf(req.store) });
  } catch (err) {
    console.error('[sticky-cart] GET config error:', err.message);
    return res.status(500).json({ error: 'Could not load the sticky add to cart settings' });
  }
});

router.put('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  let clean;
  try {
    clean = sanitizeSettings(req.body && req.body.settings);
  } catch (err) {
    if (err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
    console.error('[sticky-cart] PUT validation error:', err.message);
    return res.status(500).json({ error: 'Could not save the sticky add to cart settings' });
  }
  try {
    const shop = req.store.shopDomain;
    const { enabled, ...settings } = clean;
    const doc = await StickyCartConfig.findOneAndUpdate(
      { shopDomain: shop },
      { $set: { enabled, settings, updatedAt: new Date() }, $setOnInsert: { shopDomain: shop } },
      { upsert: true, new: true }
    ).lean();
    return res.json({ settings: withDefaults(doc), themeColor: themeColorOf(req.store) });
  } catch (err) {
    console.error('[sticky-cart] PUT config error:', err.message);
    return res.status(500).json({ error: 'Could not save the sticky add to cart settings' });
  }
});

module.exports = router;
