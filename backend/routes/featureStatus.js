const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { getFeatureStatus } = require('../utils/featureStatus');

// Phase 123 — the Features page's On/Off labels.
const router = express.Router();

/** GET /api/feature-status/:shopDomain -> { status: { cod: true, otp: false, ... } } */
router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    return res.json({ status: await getFeatureStatus(req.store.shopDomain) });
  } catch (err) {
    console.error('[feature-status] load error:', err.message);
    return res.status(500).json({ error: 'Could not load feature status' });
  }
});

module.exports = router;
