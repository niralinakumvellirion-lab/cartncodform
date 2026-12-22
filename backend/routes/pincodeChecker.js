'use strict';

/**
 * Phase 130 — Pincode checker, admin.
 *   GET  /api/pincode-checker/:shopDomain/config    { settings, states, limits }
 *   PUT  /api/pincode-checker/:shopDomain/config    save ({ settings }) → { settings }
 *   POST /api/pincode-checker/:shopDomain/preview   { settings, pincode } → what a shopper would see (nothing saved)
 * All: requireAuth + requireStoreOwner, scoped by shopDomain from the verified token.
 */

const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const PincodeCheckerConfig = require('../models/PincodeCheckerConfig');
const P = require('../utils/pincodeChecker');

const router = express.Router();

/** Clean settings, or null after answering 400 / 500. */
function cleanOr400(req, res) {
  try {
    return P.sanitizeSettings(req.body && req.body.settings);
  } catch (err) {
    if (err.isValidation) res.status(400).json({ error: err.message, field: err.field });
    else {
      console.error('[pincode-checker] validation error:', err.message);
      res.status(500).json({ error: 'Could not read the pincode checker settings' });
    }
    return null;
  }
}

router.get('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const settings = await P.loadSettings(req.store.shopDomain);
    return res.json({
      settings,
      states: P.listStates(),
      limits: { maxDays: P.MAX_DAYS, maxAreas: P.MAX_AREAS, cutoffMin: P.CUTOFF_MIN, cutoffMax: P.CUTOFF_MAX },
    });
  } catch (err) {
    console.error('[pincode-checker] GET config error:', err.message);
    return res.status(500).json({ error: 'Could not load the pincode checker settings' });
  }
});

router.put('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  const clean = cleanOr400(req, res);
  if (!clean) return undefined;
  try {
    const shop = req.store.shopDomain;
    const { enabled, ...settings } = clean;
    const doc = await PincodeCheckerConfig.findOneAndUpdate(
      { shopDomain: shop },
      { $set: { enabled, settings, updatedAt: new Date() }, $setOnInsert: { shopDomain: shop } },
      { upsert: true, new: true },
    ).lean();
    return res.json({ settings: P.withDefaults(doc) });
  } catch (err) {
    console.error('[pincode-checker] PUT config error:', err.message);
    return res.status(500).json({ error: 'Could not save the pincode checker settings' });
  }
});

router.post('/:shopDomain/preview', requireAuth, requireStoreOwner, (req, res) => {
  const clean = cleanOr400(req, res);
  if (!clean) return undefined;
  return res.json(P.checkDelivery(clean, req.body.pincode));
});

module.exports = router;
