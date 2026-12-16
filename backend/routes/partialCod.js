const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { PLANS, TIER_ORDER, tierOf } = require('../utils/plans');
const { managedPricingUrl } = require('../utils/billing');
const pc = require('../utils/partialCod');
const PartialCod = require('../models/PartialCod');

// Phase 111 — Partial COD settings (Razorpay advance on the COD form). Starter plan and above.
const router = express.Router();

function upgradePlanName() {
  const id = TIER_ORDER.find((t) => PLANS[t].prepaidOffer);
  return PLANS[id].name;
}

async function payload(store) {
  return {
    settings: await pc.getSettings(store.shopDomain),
    allowed: pc.partialAllowed(store),
    inr: !store.currencyCode || store.currencyCode === 'INR',
    planName: PLANS[tierOf(store)].name,
    upgradePlanName: upgradePlanName(),
    upgradeUrl: managedPricingUrl(store.shopDomain),
    // Phase 112: last time the COD form opened on the store (null = not live yet).
    codFormSeenAt: store.codFormSeenAt || null,
  };
}

/** GET /api/partial-cod/:shopDomain -> { settings, allowed, inr, planName, upgradePlanName, upgradeUrl } */
router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    // Phase 111b: a store saved as non-rupee may have switched its Shopify currency to INR since install.
    if (req.store.currencyCode && req.store.currencyCode !== 'INR') {
      const { refreshStoreCurrency } = require('../utils/storeCurrency');
      const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
      await refreshStoreCurrency(req.store, () => refreshAccessTokenIfNeeded(req.store));
    }
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[partial-cod] settings load error:', err.message);
    return res.status(500).json({ error: 'Could not load Partial COD' });
  }
});

/**
 * PUT /api/partial-cod/:shopDomain  body: the full form; keySecret blank = keep the saved one.
 * New keys are tried with Razorpay before they are saved.
 */
router.put('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const saved = await PartialCod.findOne({ shopDomain: shop }).lean();
    const checked = pc.sanitizeSettings(req.body, { hasSavedSecret: !!(saved && saved.keySecretEnc) });
    if (!checked.ok) return res.status(400).json({ error: checked.error });
    const s = checked.settings;
    if (s.enabled && !pc.partialAllowed(req.store)) {
      return res.status(402).json({ error: `Partial COD is included in the ${upgradePlanName()} plan and above.`, code: 'PLAN_FEATURE' });
    }
    if (s.enabled && req.store.currencyCode && req.store.currencyCode !== 'INR') {
      const { refreshStoreCurrency } = require('../utils/storeCurrency');
      const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
      await refreshStoreCurrency(req.store, () => refreshAccessTokenIfNeeded(req.store));
    }
    if (s.enabled && req.store.currencyCode && req.store.currencyCode !== 'INR') {
      return res.status(400).json({ error: 'Partial COD works only for stores that sell in Indian rupees (₹).' });
    }
    if (checked.keySecret && !pc.hasEncryptionKey()) {
      console.error('[partial-cod] APP_CREDENTIALS_KEY missing — cannot store a Razorpay secret');
      return res.status(500).json({ error: 'Could not save the keys right now. Please try again later.' });
    }

    // Keys changed (or first time): ask Razorpay if they work.
    const keysChanged = checked.keySecret || (saved && saved.keyId !== s.keyId);
    if (s.keyId && keysChanged) {
      let secret = checked.keySecret;
      if (!secret && saved && saved.keySecretEnc) secret = require('../utils/appCredentials').decryptSecret(saved.keySecretEnc);
      if (!secret) return res.status(400).json({ error: 'Add your Razorpay Key Secret too.' });
      const r = await pc.checkKeys(s.keyId, secret);
      if (r === 'bad') return res.status(400).json({ error: 'Razorpay did not accept these keys. Copy the Key ID and Key Secret again.' });
      if (r !== 'ok') return res.status(502).json({ error: 'Could not reach Razorpay to check your keys. Please try again.' });
    }

    await pc.saveSettings(shop, s, checked.keySecret);
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[partial-cod] settings save error:', err.message);
    return res.status(500).json({ error: 'Could not save Partial COD' });
  }
});

module.exports = router;
