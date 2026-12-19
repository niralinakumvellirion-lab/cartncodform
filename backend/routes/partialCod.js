const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { PLANS, TIER_ORDER, tierOf } = require('../utils/plans');
const { managedPricingUrl } = require('../utils/billing');
const pc = require('../utils/partialCod');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { refreshStoreCurrency } = require('../utils/storeCurrency');
const { ensureHideCod } = require('../services/hideCodCustomization');

// Partial COD settings (phase 111). Starter plan and above. Phase AR9: the advance is paid at Shopify
// checkout, so there are no payment keys and any store currency works.
const router = express.Router();

function upgradePlanName() {
  const id = TIER_ORDER.find((t) => PLANS[t].prepaidOffer);
  return PLANS[id].name;
}

async function payload(store) {
  return {
    settings: await pc.getSettings(store.shopDomain),
    allowed: pc.partialAllowed(store),
    currency: store.currencyCode || 'INR',
    planName: PLANS[tierOf(store)].name,
    upgradePlanName: upgradePlanName(),
    upgradeUrl: managedPricingUrl(store.shopDomain),
    // Phase 112: last time the COD form opened on the store (null = not live yet).
    codFormSeenAt: store.codFormSeenAt || null,
  };
}

/** GET /api/partial-cod/:shopDomain -> { settings, allowed, currency, planName, upgradePlanName, upgradeUrl, codFormSeenAt } */
router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    // Phase AR9b: the store may have changed its currency since install (at most one Shopify call per 5 minutes).
    await refreshStoreCurrency(req.store, () => refreshAccessTokenIfNeeded(req.store), { timeout: 5000 });
    const body = await payload(req.store);
    // Phase AR9d: Partial COD on -> Cash on Delivery hidden on the advance checkout (not waited for).
    if (body.settings && body.settings.enabled) ensureHideCod(req.store).catch(() => {});
    return res.json(body);
  } catch (err) {
    console.error('[partial-cod] settings load error:', err.message);
    return res.status(500).json({ error: 'Could not load Partial COD' });
  }
});

/** PUT /api/partial-cod/:shopDomain  body: the full form. */
router.put('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const checked = pc.sanitizeSettings(req.body);
    if (!checked.ok) return res.status(400).json({ error: checked.error });
    if (checked.settings.enabled && !pc.partialAllowed(req.store)) {
      return res.status(402).json({ error: `Partial COD is included in the ${upgradePlanName()} plan and above.`, code: 'PLAN_FEATURE' });
    }
    await pc.saveSettings(req.store.shopDomain, checked.settings);
    if (checked.settings.enabled) ensureHideCod(req.store).catch(() => {}); // Phase AR9d, not waited for
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[partial-cod] settings save error:', err.message);
    return res.status(500).json({ error: 'Could not save Partial COD' });
  }
});

module.exports = router;
