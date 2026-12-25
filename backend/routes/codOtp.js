const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { planOf, offeredPlan, isEarlyAccess, EARLY_ACCESS } = require('../utils/plans');
const { managedPricingUrl } = require('../utils/billing');
const { smsReady } = require('../utils/sms');
const { isAvailable } = require('../utils/whatsappBeta');
const otp = require('../utils/codOtp');
const { PRICE, extraWay, sanitizeOver, smsFor } = require('../utils/smsExtra');
const { topupInfo, requestTopup } = require('../services/smsTopups');
const { hasMeter } = require('../services/smsBilling');
const { ensureShopGid } = require('../utils/subscriptionSync');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');

// Phase 113 — phone OTP + saved address settings (COD form). Paid plans; SMS paid by the app.
// Phase W6a/W6c — the code goes on WhatsApp from the seller's number when it's connected (Meta bills the seller).
const router = express.Router();
const TEMPLATE_WAIT_MS = 4000;

// The promise's result, or undefined once `ms` passes (the work carries on).
function within(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
}

/**
 * Phase 179: SMS above the plan's, for the admin screen. null = this store can't have any.
 * Early access: { way: 'upi', price, left, packs: [{ sms, amount, link, qr }], upiId, note, pending }
 * Shopify: { way: 'shopify', price, left, on, limit, used, max } (used and max in SMS, this month)
 */
async function extraInfo(store, s) {
  const way = extraWay(store);
  const base = { way, price: PRICE, left: s.extraLeft };
  if (way === 'upi') return { ...base, ...(await topupInfo(store.shopDomain)) };
  if (way === 'shopify') return { ...base, on: s.overOn, limit: s.overLimit, used: s.usedOver, max: smsFor(s.overLimit) };
  return s.extraLeft > 0 ? base : null;
}

async function payload(store) {
  const [s, boot, whatsapp] = await Promise.all([
    otp.getSettings(store.shopDomain), otp.formBoot(store.shopDomain), otp.whatsappStatus(store.shopDomain),
  ]);
  const quota = otp.quotaOf(store);
  const way = quota > 0 ? await otp.otpWay(store.shopDomain, s, store).catch(() => null) : null;
  const extra = quota > 0 ? await extraInfo(store, s) : null;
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
    extra,
    allowed: quota > 0,
    smsReady: smsReady(),
    planName: isEarlyAccess(store) ? EARLY_ACCESS.name : planOf(store).name,
    upgradePlanName: offeredPlan().name,
    upgradeUrl: managedPricingUrl(store.shopDomain),
  };
}

/**
 * GET /api/cod-otp/:shopDomain -> { available, channel, whatsapp: { connected, number, template, reason }, settings, used,
 * quota, extra, allowed, smsReady, planName, upgradePlanName, upgradeUrl }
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

/** Phase 179: the store's Shopify plan has our charge for extra SMS. Asked once, when the seller turns it on. */
async function canBill(store) {
  try {
    const token = store.shopGid ? null : await refreshAccessTokenIfNeeded(store);
    return await hasMeter(await ensureShopGid(store, token));
  } catch (err) {
    console.warn('[cod-otp] extra SMS check with Shopify failed:', err.message);
    return false;
  }
}

/** PUT /api/cod-otp/:shopDomain  body: { enabled, mode: 'all'|'above', above, overOn?, overLimit? } */
router.put('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const checked = otp.sanitizeSettings(req.body || {});
    if (!checked.ok) return res.status(400).json({ error: checked.error });
    if (checked.settings.enabled && !otp.quotaOf(req.store)) {
      return res.status(402).json({ error: `Phone OTP is included in the ${offeredPlan().name} plan.`, code: 'PLAN_FEATURE' });
    }
    // Phase 179: keep sending above the plan's SMS, on the Shopify bill.
    let over = {};
    if (req.body.overOn !== undefined && extraWay(req.store) === 'shopify') {
      const o = sanitizeOver(req.body);
      if (!o.ok) return res.status(400).json({ error: o.error });
      if (o.settings.overOn && !(await otp.getSettings(req.store.shopDomain)).overOn && !(await canBill(req.store))) {
        return res.status(409).json({ error: 'Shopify can\'t bill extra SMS for your store right now. Please try again later.' });
      }
      over = o.settings;
    }
    await otp.saveSettings(req.store.shopDomain, { ...checked.settings, ...over });
    // W6a: OTP on + WhatsApp connected -> the OTP template goes to Meta for review now.
    if (checked.settings.enabled) await otp.ensureOtpTemplate(req.store.shopDomain);
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[cod-otp] settings save error:', err.message);
    return res.status(500).json({ error: 'Could not save the OTP settings' });
  }
});

/** Phase 179: POST /api/cod-otp/:shopDomain/topup  body: { sms }  — an early access seller paid for a pack by UPI. */
router.post('/:shopDomain/topup', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const r = await requestTopup(req.store, Number((req.body || {}).sms));
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    return res.json(await payload(req.store));
  } catch (err) {
    console.error('[cod-otp] top-up error:', err.message);
    return res.status(500).json({ error: 'Could not send this. Please try again.' });
  }
});

module.exports = router;
