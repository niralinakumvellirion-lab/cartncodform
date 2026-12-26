const express = require('express');
const router = express.Router();
const { requireAuth, requireStoreOwner } =
  require('../middleware/requireOwner');
const AutomationConfig = require('../models/AutomationConfig');
const { loadEvents, saveEvents, cleanRows } = require('../utils/automationEvents');
const automationPage = require('../services/automationPage');
const offersPage = require('../services/offersPage');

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

// Phase 184, the Automation page (services/automationPage.js).
// GET   /:shopDomain/page?month=now|last      everything it shows
// PATCH /:shopDomain/page                     { enabled?, perDay?, quiet?, orderUpdates? } -> { enabled, limits }
// GET   /:shopDomain/messages/:id             one message, its words written now if the AI hasn't yet
// PATCH /:shopDomain/messages/:id             { ways?, timing?, words? } -> { message }
const answer = (fn, what) => async (req, res) => {
  try {
    const { status = 200, ...body } = (await fn(req)) || { status: 404, error: 'This message does not exist.' };
    return res.status(status).json(body);
  } catch (err) {
    console.error(`[automation] ${req.method} ${what} error:`, err.message);
    return res.status(500).json({ error: req.method === 'GET' ? 'Could not load your messages' : 'Could not save. Please try again.' });
  }
};
router.get('/:shopDomain/page', requireAuth, requireStoreOwner, answer((req) => automationPage.page(req.store, { month: req.query.month }), 'page'));
router.patch('/:shopDomain/page', requireAuth, requireStoreOwner, answer((req) => automationPage.savePage(req.store, req.body), 'page'));
router.get('/:shopDomain/messages/:id', requireAuth, requireStoreOwner, answer(async (req) => {
  const message = await automationPage.words(req.store, req.params.id);
  return message && { message };
}, 'message'));
router.patch('/:shopDomain/messages/:id', requireAuth, requireStoreOwner, answer((req) => automationPage.saveMessage(req.store, req.params.id, req.body), 'message'));

// Phase 186, offers after an order (services/offersPage.js).
// GET   /:shopDomain/offers?month=now|last    { offers, ideas, days, currency }
// POST  /:shopDomain/offers                   a new offer -> { offer }
// POST  /:shopDomain/offers/test              { offer, step }: that email to the store's own address
// PATCH /:shopDomain/offers/:id               { enabled } or the whole offer -> { offer }
router.get('/:shopDomain/offers', requireAuth, requireStoreOwner, answer((req) => offersPage.list(req.store, { month: req.query.month }), 'offers'));
router.post('/:shopDomain/offers/test', requireAuth, requireStoreOwner, answer((req) => offersPage.test(req.store, req.body), 'offer test'));
router.post('/:shopDomain/offers', requireAuth, requireStoreOwner, answer((req) => offersPage.save(req.store, null, req.body), 'offers'));
router.patch('/:shopDomain/offers/:id', requireAuth, requireStoreOwner, answer((req) => offersPage.save(req.store, req.params.id, req.body), 'offer'));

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
