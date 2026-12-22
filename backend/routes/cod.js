const express = require('express');
const CodOrder = require('../models/CodOrder');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { isCodOff, setCodOn } = require('../utils/codSwitch');
const { loadDesign, saveDesign } = require('../utils/codFormDesign');

const router = express.Router();

// Phase AR10: POST /api/cod/order (the old hosted /cod-form/[shop] page) is gone. It took orders for any shop
// with no signature and never made a Shopify order. COD orders come only from the signed App Proxy form
// (routes/proxy.js, /apps/cartncodform/cod-order).

/**
 * Phase 140 — GET/PUT /api/cod/:shopDomain/switch  { on: true|false }
 * The seller's On/Off switch for the COD form on the store.
 */
router.get('/:shopDomain/switch', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = req.params.shopDomain.trim().toLowerCase();
  return res.json({ on: !(await isCodOff(shop)) });
});

router.put('/:shopDomain/switch', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = req.params.shopDomain.trim().toLowerCase();
  if (typeof (req.body && req.body.on) !== 'boolean') {
    return res.status(400).json({ error: 'on must be true or false' });
  }
  try {
    const out = await setCodOn(shop, req.body.on);
    if (!out) return res.status(404).json({ error: 'Store not found' });
    return res.json(out);
  } catch (err) {
    console.error('[cod] switch save failed:', err.message);
    return res.status(500).json({ error: 'Could not save. Please try again.' });
  }
});

/**
 * Phase 141 — GET/PUT /api/cod/:shopDomain/design
 * The COD form's words, colours and extra fields, and the COD button's text and colours.
 */
router.get('/:shopDomain/design', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = req.params.shopDomain.trim().toLowerCase();
  return res.json(await loadDesign(shop));
});

router.put('/:shopDomain/design', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = req.params.shopDomain.trim().toLowerCase();
  if (!req.body || typeof req.body.design !== 'object' || !req.body.design) {
    return res.status(400).json({ error: 'design is required' });
  }
  try {
    const out = await saveDesign(shop, req.body.design);
    return res.json({ ...out, saved: true });
  } catch (err) {
    console.error('[cod] design save failed:', err.message);
    return res.status(500).json({ error: 'Could not save. Please try again.' });
  }
});

/**
 * PATCH /api/cod/order/:id
 * Owner updates the status of a COD order (pending/confirmed/cancelled).
 */
router.patch('/order/:id', requireAuth, async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['pending', 'confirmed', 'cancelled'];

    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `status must be one of ${allowed.join(', ')}` });
    }

    const existingOrder = await CodOrder.findById(req.params.id);
    if (!existingOrder) {
      return res.status(404).json({ error: 'COD order not found' });
    }

    if (req.shopDomain !== existingOrder.shopDomain) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const order = await CodOrder.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );

    console.log(`[cod] Order ${order._id} status -> ${status}`);
    return res.json({ success: true, order });
  } catch (err) {
    console.error('[cod] PATCH /order/:id error:', err.message);
    return res.status(500).json({ error: 'Failed to update COD order' });
  }
});

module.exports = router;
