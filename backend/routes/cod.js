const express = require('express');
const CodOrder = require('../models/CodOrder');
const { requireAuth } = require('../middleware/requireOwner');

const router = express.Router();

// Phase AR10: POST /api/cod/order (the old hosted /cod-form/[shop] page) is gone. It took orders for any shop
// with no signature and never made a Shopify order. COD orders come only from the signed App Proxy form
// (routes/proxy.js, /apps/cartncodform/cod-order).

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
