'use strict';

/**
 * Price editor (Phase 88): POST /api/price-editor/:shopDomain { productIds, price, compareAtPrice? }
 * sets one price on every variant of the picked products.
 */

const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { sanitizePriceUpdate } = require('../utils/priceEditor');
const { applyPrices } = require('../services/priceEditor');

const router = express.Router();

router.post('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  let update;
  try {
    update = sanitizePriceUpdate(req.body);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  try {
    const shop = String(req.params.shopDomain || '').trim().toLowerCase();
    const out = await applyPrices(shop, update);
    return res.json(out);
  } catch (e) {
    console.error('[price-editor] error:', e.message);
    return res.status(500).json({ error: 'Could not update prices. Please try again.' });
  }
});

module.exports = router;
