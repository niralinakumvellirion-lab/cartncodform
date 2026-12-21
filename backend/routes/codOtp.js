const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { PLANS, TIER_ORDER, tierOf } = require('../utils/plans');
const { managedPricingUrl } = require('../utils/billing');
const { smsReady } = require('../utils/sms');
const otp = require('../utils/codOtp');

// Phase 113 — phone OTP + saved address settings (COD form). Paid plans; SMS paid by the app.
const router = express.Router();

function upgradePlanName() {
  return PLANS[TIER_ORDER.find((t) => PLANS[t].otpPerMonth > 0)].name;
}

async function payload(store) {
  const s = await otp.getSettings(store.shopDomain);
  const quota = otp.quotaOf(store);
  return {
    settings: { enabled: s.enabled, mode: s.mode, above: s.above },
    used: s.used,
    quota,
    allowed: quota > 0,
    smsReady: smsReady(),
    planName: PLANS[tierOf(store)].name,
    upgradePlanName: upgradePlanName(),
    upgradeUrl: managedPricingUrl(store.shopDomain),
  };
}

/** GET /api/cod-otp/:shopDomain -> { settings, used, quota, allowed, smsReady, planName, upgradePlanName, upgradeUrl } */
router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    // W6a: a store that turned OTP on earlier gets its WhatsApp OTP template now (in the background).
    otp.ensureOtpTemplate(req.store.shopDomain, { sync: true });
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[cod-otp] settings load error:', err.message);
    return res.status(500).json({ error: 'Could not load the OTP settings' });
  }
});

/** PUT /api/cod-otp/:shopDomain  body: { enabled, mode: 'all'|'above', above } */
router.put('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const checked = otp.sanitizeSettings(req.body || {});
    if (!checked.ok) return res.status(400).json({ error: checked.error });
    if (checked.settings.enabled && !otp.quotaOf(req.store)) {
      return res.status(402).json({ error: `Phone OTP is included in the ${upgradePlanName()} plan and above.`, code: 'PLAN_FEATURE' });
    }
    await otp.saveSettings(req.store.shopDomain, checked.settings);
    // W6a: OTP on + WhatsApp connected -> the OTP template goes to Meta for review now.
    if (checked.settings.enabled) await otp.ensureOtpTemplate(req.store.shopDomain);
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[cod-otp] settings save error:', err.message);
    return res.status(500).json({ error: 'Could not save the OTP settings' });
  }
});

module.exports = router;
