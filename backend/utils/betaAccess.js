'use strict';

// Early-access (beta) stores: free trial, then paid outside Shopify (UPI, Razorpay, bank) and marked
// paid by the owner in /platform. While the trial or a paid period runs, the store gets
// Store.betaTier (utils/plans.tierOf). When neither runs, the store is paused with the existing
// suspension (services/storeSuspension.js) using reason LOCK_REASON, which every send path and the
// admin API already honour. A payment lifts only that reason, never a manual suspension.

const BetaApp = require('../models/BetaApp');
const Store = require('../models/Store');
const { suspendStore, unsuspendStore } = require('../services/storeSuspension');

const LOCK_REASON = 'beta_payment_due';
const SYSTEM_ACTOR = 'system:beta-billing';
const DAY_MS = 24 * 60 * 60 * 1000;

function isInstalled(store) {
  return !!(store && store.installedAt && store.subscriptionStatus !== 'uninstalled');
}

/** Add whole calendar months (31 Jan + 1 → 28/29 Feb). */
function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

function trialEndOf(app) {
  if (!app || !app.trialStartedAt) return null;
  return new Date(new Date(app.trialStartedAt).getTime() + (Number(app.trialDays) || 0) * DAY_MS);
}

/**
 * Pure state of a beta store.
 * status: 'off' (app turned off) | 'waiting' (not installed) | 'trial' | 'active' (paid) | 'payment_due'.
 * allowed: the store may use the app now.
 */
function betaState(app, store, now = new Date()) {
  const trialEndsAt = trialEndOf(app);
  const paidUntil = app && app.paidUntil ? new Date(app.paidUntil) : null;
  const base = { trialEndsAt, paidUntil };
  if (!app || app.active === false) return { ...base, status: 'off', allowed: false };
  if (!isInstalled(store) && !app.trialStartedAt) return { ...base, status: 'waiting', allowed: false };
  if (paidUntil && paidUntil > now) return { ...base, status: 'active', allowed: true };
  // Not started yet but installed: the trial starts now (syncBetaStore saves it).
  if (!trialEndsAt || trialEndsAt > now) return { ...base, status: 'trial', allowed: true };
  return { ...base, status: 'payment_due', allowed: false };
}

/** Start of the next paid period: after the current paid period or trial, never in the past. */
function nextPeriodStart(app, now = new Date()) {
  const candidates = [now.getTime()];
  if (app.paidUntil) candidates.push(new Date(app.paidUntil).getTime());
  const trialEnd = trialEndOf(app);
  if (trialEnd) candidates.push(trialEnd.getTime());
  return new Date(Math.max(...candidates));
}

/**
 * Bring one beta store in line with its state: start the trial on first install, set betaTier,
 * pause when payment is due, lift our own pause when it is allowed again. Never throws.
 * @returns {Promise<{status: string, changed: string[]}|null>}
 */
async function syncBetaStore(app, now = new Date()) {
  try {
    if (!app || !app.shopDomain) return null;
    const store = await Store.findOne(
      { shopDomain: app.shopDomain },
      'shopDomain installedAt subscriptionStatus suspended suspendedReason betaTier'
    ).lean();
    const changed = [];

    if (!app.trialStartedAt && isInstalled(store)) {
      const started = store.installedAt && new Date(store.installedAt) < now ? new Date(store.installedAt) : now;
      await BetaApp.updateOne({ _id: app._id, trialStartedAt: null }, { $set: { trialStartedAt: started } });
      app = { ...app, trialStartedAt: started };
      changed.push('trial_started');
    }

    const state = betaState(app, store, now);
    if (!store || state.status === 'waiting' || state.status === 'off') {
      return { status: state.status, changed };
    }

    const tier = app.planTier || 'pro';
    if (store.betaTier !== tier) {
      await Store.updateOne({ shopDomain: app.shopDomain }, { $set: { betaTier: tier } });
      changed.push('tier');
    }

    if (state.allowed && store.suspended && store.suspendedReason === LOCK_REASON) {
      await unsuspendStore(app.shopDomain, { staffEmail: SYSTEM_ACTOR });
      changed.push('unlocked');
    } else if (!state.allowed && !store.suspended) {
      await suspendStore(app.shopDomain, {
        reason: LOCK_REASON,
        note: state.paidUntil ? 'Paid period ended' : 'Free trial ended',
        staffEmail: SYSTEM_ACTOR,
      });
      changed.push('locked');
    }
    if (changed.includes('locked') || changed.includes('unlocked')) {
      console.log(`[beta] ${app.code} ${changed.includes('locked') ? 'locked (payment due)' : 'unlocked'}`);
    }
    return { status: state.status, changed };
  } catch (err) {
    console.error('[beta] sync failed:', err.message);
    return null;
  }
}

/** Sync every active beta store. Used by the poller. */
async function syncAllBetaStores(now = new Date()) {
  const apps = await BetaApp.find({ active: true }, '-secretEnc -payments').lean();
  for (const app of apps) {
    // eslint-disable-next-line no-await-in-loop
    await syncBetaStore(app, now);
  }
  return apps.length;
}

/** Sync the beta store for this shop, if it has one (install / reinstall). */
async function syncBetaStoreForShop(shopDomain, now = new Date()) {
  const app = await BetaApp.findOne({ shopDomain, active: true }, '-secretEnc -payments').lean();
  return app ? syncBetaStore(app, now) : null;
}

module.exports = {
  LOCK_REASON,
  addMonths,
  trialEndOf,
  betaState,
  nextPeriodStart,
  syncBetaStore,
  syncAllBetaStores,
  syncBetaStoreForShop,
};
