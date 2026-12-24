const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { planOf, offeredPlan } = require('../utils/plans');
const { managedPricingUrl } = require('../utils/billing');
const { widgetSeenAt } = require('../utils/widgetSeen');
const { getSettings, saveSettings, sanitizeSettings, gameAllowed, gameStats, gameReport, ITEMS, MAX_SCORE, PERCENT_MAX } = require('../utils/playWin');

const router = express.Router();

async function payload(store) {
  const [settings, stats] = await Promise.all([getSettings(store.shopDomain), gameStats(store.shopDomain)]);
  return {
    settings,
    stats,
    allowed: gameAllowed(store),
    planName: planOf(store).name,
    upgradePlanName: offeredPlan().name,
    upgradeUrl: managedPricingUrl(store.shopDomain),
    limits: { items: ITEMS, maxScore: MAX_SCORE, maxPercent: PERCENT_MAX },
    seenAt: widgetSeenAt(store, 'game'),
  };
}

/** GET /api/play-win/:shopDomain -> { settings, stats, allowed, planName, upgradePlanName, upgradeUrl, limits, seenAt } */
router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[game] settings load error:', err.message);
    return res.status(500).json({ error: 'Could not load the game settings' });
  }
});

/** GET /api/play-win/:shopDomain/report?days=7|14|30 -> { days, byDay, byPrize, totals } (store time zone) */
router.get('/:shopDomain/report', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    return res.json(await gameReport(req.store.shopDomain, { days: req.query.days, timezone: req.store.timezone }));
  } catch (err) {
    console.error('[game] report error:', err.message);
    return res.status(500).json({ error: 'Could not load the results' });
  }
});

/** PUT /api/play-win/:shopDomain  body: the full settings form. Turning it on needs a plan that includes it. */
router.put('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  const checked = sanitizeSettings(req.body);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  if (checked.settings.enabled && !gameAllowed(req.store)) {
    return res.status(402).json({ error: `Play & win is included in the ${offeredPlan().name} plan.`, code: 'PLAN_FEATURE' });
  }
  try {
    await saveSettings(req.store.shopDomain, checked.settings);
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[game] settings save error:', err.message);
    return res.status(500).json({ error: 'Could not save the game settings' });
  }
});

module.exports = router;
