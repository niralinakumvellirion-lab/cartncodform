const express = require('express');
const router = express.Router();
const { requireAuth, requireStoreOwner } =
  require('../middleware/requireOwner');
const AutomationConfig = require('../models/AutomationConfig');
const { loadEvents, saveEvents, cleanRows } = require('../utils/automationEvents');

// GET /api/automation/:shopDomain
router.get('/:shopDomain', requireAuth, requireStoreOwner,
  async (req, res) => {
  try {
    const shop = req.params.shopDomain.trim().toLowerCase();
    let config = await AutomationConfig.findOne({ shopDomain: shop });
    if (!config) {
      // Return defaults without saving
      config = new AutomationConfig({ shopDomain: shop });
    }
    return res.json(config);
  } catch (err) {
    console.error('[automation] GET error:', err.message);
    return res.status(500).json({ error: 'Failed to load config' });
  }
});

// GET /api/automation/:shopDomain/events
// -> { enabled, rows: [{ key, label, desc, on, canSendSoon, when, minutes, channel, waiting }] }
// One row per event (Phase 32). Registered before /:shopDomain PATCH; GET /:shopDomain does not match it.
router.get('/:shopDomain/events', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    return res.json(await loadEvents(req.store.shopDomain));
  } catch (err) {
    console.error('[automation] GET events error:', err.message);
    return res.status(500).json({ error: 'Could not load your automations' });
  }
});

// PUT /api/automation/:shopDomain/events  Body: { enabled?, rows: [{ key, on, when?, minutes? }] }
// Saves both on/off switches (AutomationConfig + SignalConfig) so they agree. -> same as GET.
router.put('/:shopDomain/events', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const body = req.body || {};
    const cleaned = cleanRows(body.rows);
    if (cleaned.error) return res.status(400).json({ error: cleaned.error });
    const enabled = typeof body.enabled === 'boolean' ? body.enabled : undefined;
    return res.json(await saveEvents(req.store.shopDomain, cleaned.rows, enabled));
  } catch (err) {
    console.error('[automation] PUT events error:', err.message);
    return res.status(500).json({ error: 'Could not save your automations' });
  }
});

// PATCH /api/automation/:shopDomain
router.patch('/:shopDomain', requireAuth, requireStoreOwner,
  async (req, res) => {
  try {
    const shop = req.params.shopDomain.trim().toLowerCase();
    const config = await AutomationConfig.findOneAndUpdate(
      { shopDomain: shop },
      { $set: req.body },
      { new: true, upsert: true, runValidators: true }
    );
    return res.json(config);
  } catch (err) {
    console.error('[automation] PATCH error:', err.message);
    return res.status(500).json({ error: 'Failed to save config' });
  }
});

module.exports = router;
