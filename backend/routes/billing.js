const express = require('express');
const {
  requireAuth,
  requireStoreOwnerAnyPlan,
} = require('../middleware/requireOwner');
const Store = require('../models/Store');
const SubscriptionEvent = require('../models/SubscriptionEvent');
const { managedPricingUrl, TRIAL_DAYS } = require('../utils/billing');
const { refreshPlan, planCheckIsStale } = require('../utils/subscriptionSync');
const { tierOf, needsPlanChoice, offeredPlan } = require('../utils/plans');
const { usageReport } = require('../utils/planUsage');
const { PLAN_REQUIRED_BODY } = require('../utils/planAccess');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { refreshStoreCurrency } = require('../utils/storeCurrency');

const ADMIN_CURRENCY_TIMEOUT_MS = 5000;

const router = express.Router();

function sessionTokenOf(req) {
  return (req.get('Authorization') || '').slice(7);
}

/** Days of free trial to show. Shopify gives one trial per store, so 0 once the store has had a paid plan. */
async function trialDaysFor(store) {
  if (store.plan === 'pro') return 0;
  const had = await SubscriptionEvent.exists({
    shopDomain: store.shopDomain, eventType: { $in: ['activated', 'baseline'] }, planTier: { $ne: 'free' },
  });
  return had ? 0 : TRIAL_DAYS;
}

/**
 * Shopify App Pricing sends no plan-change webhooks, so confirm the plan with Shopify: always when the
 * admin asks (Plans page, incl. the return from Shopify's plan page), otherwise when the last check is
 * older than 6 hours. Never throws; on failure the saved plan is kept.
 */
async function syncPlan(req, force) {
  const store = req.store;
  if (store.isInternal === true || store.betaTier) return;
  // A store without a paid plan is asked about every time: it may have just subscribed on Shopify's plan
  // page and come back. Paid stores are re-confirmed every few hours (and daily by the poller).
  if (!force && store.plan === 'pro' && !planCheckIsStale(store)) return;
  try {
    const token = await refreshAccessTokenIfNeeded(store, { sessionToken: sessionTokenOf(req) });
    if (token) await refreshPlan(store, token);
  } catch (err) {
    console.warn('[billing] plan check skipped:', err.message);
  }
}

/**
 * GET /api/billing/:shopDomain/status
 * -> { hasAccess, plan, tier, trialDays }
 */
router.get('/:shopDomain/status', requireAuth, requireStoreOwnerAnyPlan, async (req, res) => {
  // First admin visit after the token change: convert a legacy non-expiring
  // offline token to an expiring one while we hold a live session token.
  if (!req.store.refreshToken && !req.store.accessTokenExpiresAt) {
    try {
      await refreshAccessTokenIfNeeded(req.store, { sessionToken: sessionTokenOf(req) });
    } catch (err) {
      console.warn('[billing] token conversion skipped:', err.message);
    }
  }
  await syncPlan(req, false);
  return res.json({
    hasAccess: !needsPlanChoice(req.store),
    plan: req.store.plan || 'free',
    tier: tierOf(req.store),
    trialDays: TRIAL_DAYS,
  });
});

/**
 * GET /api/billing/:shopDomain/usage[?refresh=1]
 * -> { tier, plan, usage: { codOrders|subscribers|messages|emails: { used, limit } }, reached, resetsAt, offer, upgradeUrl }
 * offer: the plan the app sells. limit null = unlimited. refresh=1 re-reads the active subscription from Shopify first.
 */
router.get('/:shopDomain/usage', requireAuth, requireStoreOwnerAnyPlan, async (req, res) => {
  try {
    await syncPlan(req, req.query.refresh === '1');
    const report = await usageReport(req.store);
    // The store currency for money in the admin. Phase AR9b: asked again every 5 minutes, so a store that changed
    // its currency after install (or was installed before it was saved) shows the right one.
    const currency = await refreshStoreCurrency(req.store,
      () => refreshAccessTokenIfNeeded(req.store, { sessionToken: sessionTokenOf(req) }), { timeout: ADMIN_CURRENCY_TIMEOUT_MS }).catch(() => null);
    return res.json({
      ...report,
      currency,
      // An early access store pays us directly: Shopify's plan page is not for it.
      offer: report.earlyAccess ? null : offeredPlan(),
      upgradeUrl: report.earlyAccess ? null : managedPricingUrl(req.store.shopDomain),
      planCheckedAt: req.store.planCheckedAt || null,
      needsPlanChoice: needsPlanChoice(req.store),
      trialDays: report.earlyAccess ? 0 : await trialDaysFor(req.store),
    });
  } catch (err) {
    console.error('[billing] usage error:', err.message);
    return res.status(500).json({ error: 'Could not load your plan usage' });
  }
});

/**
 * POST /api/billing/:shopDomain/choose-free
 * There is no Free plan any more (phase 161): refused for every store installed since, and once a subscription
 * ended. A store from before that is on Free already; the answer stays for admin pages opened before the change.
 */
router.post('/:shopDomain/choose-free', requireAuth, requireStoreOwnerAnyPlan, async (req, res) => {
  if (req.store.noFreePlan === true) return res.status(402).json(PLAN_REQUIRED_BODY);
  try {
    const now = new Date();
    await Store.updateOne({ shopDomain: req.store.shopDomain }, { planChosenAt: now });
    req.store.planChosenAt = now;
    return res.json({ ok: true, needsPlanChoice: needsPlanChoice(req.store) });
  } catch (err) {
    console.error('[billing] choose-free error:', err.message);
    return res.status(500).json({ error: 'Could not save your plan choice' });
  }
});

module.exports = router;
