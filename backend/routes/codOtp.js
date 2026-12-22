const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { PLANS, TIER_ORDER, tierOf } = require('../utils/plans');
const { managedPricingUrl } = require('../utils/billing');
const { smsReady } = require('../utils/sms');
const { isAvailable } = require('../utils/whatsappBeta');
const otp = require('../utils/codOtp');

// Phase 113 — phone OTP + saved address settings (COD form). Paid plans; SMS paid by the app.
// Phase W6a/W6c — the code goes on WhatsApp from the seller's number when it's connected (Meta bills the seller).
const router = express.Router();
const TEMPLATE_WAIT_MS = 4000;

// The promise's result, or undefined once `ms` passes (the work carries on).
function within(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
}

function upgradePlanName() {
  return PLANS[TIER_ORDER.find((t) => PLANS[t].otpPerMonth > 0)].name;
}

async function payload(store) {
  const [s, boot, whatsapp] = await Promise.all([
    otp.getSettings(store.shopDomain), otp.formBoot(store.shopDomain), otp.whatsappStatus(store.shopDomain),
  ]);
  const quota = otp.quotaOf(store);
  const way = quota > 0 ? await otp.otpWay(store.shopDomain, s, quota).catch(() => null) : null;
  return {
    // Phase 129: false = this store has no way to send a code, so the admin hides the feature. A store that
    // already turned it on keeps it, so the switch stays reachable.
    available: smsReady() || !!whatsapp.connected || !!s.enabled || isAvailable(store.shopDomain),
    channel: (boot && boot.channel) || null, // what the COD form uses now (null: no code asked)
    way, // W6f: what it would use when switched on, so the screen doesn't change with the switch
    whatsapp,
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

/**
 * GET /api/cod-otp/:shopDomain -> { available, channel, whatsapp: { connected, number, template, reason }, settings, used,
 * quota, allowed, smsReady, planName, upgradePlanName, upgradeUrl }
 */
router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    // W6a: a store that turned OTP on earlier gets its WhatsApp OTP template now. W6c: wait a little so the
    // screen shows Meta's answer; a slow Meta call carries on in the background (never throws).
    await within(otp.ensureOtpTemplate(req.store.shopDomain, { sync: true }), TEMPLATE_WAIT_MS);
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
