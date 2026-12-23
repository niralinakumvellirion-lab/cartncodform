const express = require('express');
const {
  requireAuth,
  requireStoreOwnerAnyPlan,
} = require('../middleware/requireOwner');
const Store = require('../models/Store');
const { managedPricingUrl, TRIAL_DAYS } = require('../utils/billing');
const { refreshPlan, planCheckIsStale } = require('../utils/subscriptionSync');
const { PLANS, TIER_ORDER, tierOf, needsPlanChoice } = require('../utils/plans');
const { usageReport } = require('../utils/planUsage');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { refreshStoreCurrency } = require('../utils/storeCurrency');

const ADMIN_CURRENCY_TIMEOUT_MS = 5000;

const router = express.Router();

function sessionTokenOf(req) {
  return (req.get('Authorization') || '').slice(7);
}

// Plan cards for the admin, in display order.
function planCards() {
  return TIER_ORDER.map((id) => {
    const p = PLANS[id];
    return { id, name: p.name, price: p.price, limits: { ...p.limits }, aiCopy: p.aiCopy, prepaidOffer: p.prepaidOffer, prioritySupport: p.prioritySupport };
  });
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
 * Every installed store has access (no subscription = Free plan).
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
    hasAccess: true,
    plan: req.store.plan || 'free',
    tier: tierOf(req.store),
    trialDays: TRIAL_DAYS,
  });
});

/**
 * GET /api/billing/:shopDomain/usage[?refresh=1]
 * -> { tier, plan, usage: { codOrders|subscribers|messages: { used, limit } }, reached, resetsAt, plans, upgradeUrl }
 * limit null = unlimited. refresh=1 re-reads the active subscription from Shopify first.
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
      plans: report.earlyAccess ? [] : planCards(),
      upgradeUrl: report.earlyAccess ? null : managedPricingUrl(req.store.shopDomain),
      planCheckedAt: req.store.planCheckedAt || null,
      needsPlanChoice: needsPlanChoice(req.store),
      trialDays: TRIAL_DAYS,
    });
  } catch (err) {
    console.error('[billing] usage error:', err.message);
    return res.status(500).json({ error: 'Could not load your plan usage' });
  }
});

/**
 * POST /api/billing/:shopDomain/choose-free
 * The merchant chose the Free plan on the "Choose your plan" screen. -> { ok, needsPlanChoice }
 */
router.post('/:shopDomain/choose-free', requireAuth, requireStoreOwnerAnyPlan, async (req, res) => {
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
