'use strict';

const Store = require('../models/Store');
const { getActiveSubscription } = require('./billing');
const { recordSubscriptionEvent } = require('./subscriptionEvents');
const { tierFromSubscription, tierOf } = require('./plans');
const { shopifyGraphQL } = require('./shopifyGraphQL');
const { isPartnerApiConfigured, getPartnerActiveSubscription } = require('./partnerApi');

// Admin pages re-confirm the plan with Shopify when the last check is older than this.
const PLAN_STALE_MS = 6 * 60 * 60 * 1000;
// The poller re-confirms plans this often (catches cancellations, and a store that subscribed again).
const PLAN_RECHECK_MS = 24 * 60 * 60 * 1000;

function planCheckIsStale(store, maxAgeMs = PLAN_STALE_MS, now = Date.now()) {
  if (!store || !store.planCheckedAt) return true;
  return now - new Date(store.planCheckedAt).getTime() > maxAgeMs;
}

/** The monthly USD price of a subscription from the Admin API, or null when it can't be told. */
function subscriptionPriceUsd(sub) {
  for (const item of (sub && sub.lineItems) || []) {
    const price = item && item.plan && item.plan.pricingDetails && item.plan.pricingDetails.price;
    if (price && price.currencyCode === 'USD' && Number.isFinite(Number(price.amount))) return Number(price.amount);
  }
  return null;
}

/** The plan an ACTIVE Admin API subscription is for: by its name, else by its price. */
function tierOfSubscription(sub) {
  return tierFromSubscription({ names: [sub.name], price: subscriptionPriceUsd(sub) });
}

/** Shows or hides the COD button on the store after its plan ended or came back. Never waited for, never throws. */
function syncCodButton(shopDomain) {
  require('./codSwitch').syncCodButton(shopDomain).catch(() => {});
}

/** The shop's GraphQL id, read once from the Admin API and kept on the Store. */
async function ensureShopGid(store, accessToken) {
  if (store.shopGid) return store.shopGid;
  const data = await shopifyGraphQL(store.shopDomain, accessToken, '{ shop { id } }');
  const gid = data && data.shop && data.shop.id;
  if (!/^gid:\/\/shopify\/Shop\/\d+$/.test(String(gid || ''))) throw new Error('Shopify returned no shop id');
  await Store.updateOne({ shopDomain: store.shopDomain }, { shopGid: gid });
  store.shopGid = gid;
  return gid;
}

/**
 * What Shopify says the shop is subscribed to.
 * 1. The Admin API (currentAppInstallation.activeSubscriptions): the app's own installation. The plan the
 *    merchant just approved shows here at once (Shopify's subscription webhook carries this same
 *    subscription id), test charges on development stores included. An ACTIVE subscription here wins.
 * 2. Only when the Admin API finds none: the Partner API. In App Review it answered "no subscription"
 *    seconds after the merchant subscribed, which moved a paying store back to Free - so its "none" alone
 *    never ends a paid plan.
 * A paid plan ends (authoritative "none") only when the Admin API answered with no subscription AND the
 * Partner API agrees; without the Partner API, "none" is not trusted (authoritative: false).
 * answered: the Admin API did answer. That is enough for a store that never had a paid plan.
 * Throws when neither can be asked (the caller keeps the plan as it is).
 */
async function readActivePlan(store, accessToken) {
  let adminSub = null;
  let adminError = null;
  try {
    adminSub = await getActiveSubscription(store.shopDomain, accessToken);
  } catch (err) {
    adminError = err;
  }
  if (adminSub) {
    return {
      active: true, tier: tierOfSubscription(adminSub), status: adminSub.status, id: adminSub.id,
      test: !!adminSub.test, source: 'managed_pricing', authoritative: true,
    };
  }
  if (!isPartnerApiConfigured()) {
    if (adminError) throw adminError;
    return { active: false, source: 'managed_pricing', authoritative: false, answered: true };
  }
  const gid = await ensureShopGid(store, accessToken);
  const sub = await getPartnerActiveSubscription(gid);
  return sub
    ? { active: true, tier: sub.tier, status: 'ACTIVE', source: 'partner_api', authoritative: true }
    : { active: false, source: 'partner_api', authoritative: !adminError, answered: !adminError };
}

/**
 * Confirm the store's plan with Shopify and save it. A paid plan sets plan 'pro' + its tier. A confirmed "none"
 * ends a paid plan: the store has no plan (noPlanSince) until it starts one again (phase 161). A store from before
 * phase 161 on Shopify's $0 Free plan stays on Free.
 * Records an event whenever the plan changes. Updates `store` in place.
 * -> { tier, changed, source }. Throws when Shopify cannot be asked (the store is left as it was).
 */
async function refreshPlan(store, accessToken) {
  if (store.isInternal === true) return { tier: tierOf(store), changed: false, source: 'internal' };
  // Beta store: plan is set by our team (utils/betaAccess.js), not by Shopify billing.
  if (store.betaTier) return { tier: store.betaTier, changed: false, source: 'beta' };
  const found = await readActivePlan(store, accessToken);
  const now = new Date();
  const paidTier = found.active && found.tier !== 'free' ? found.tier : null;
  const wasPaid = store.plan === 'pro';
  const wasOff = !!store.noPlanSince;
  const update = { planCheckedAt: now };
  let changed = false;

  if (paidTier) {
    if (wasOff) update.noPlanSince = null;
    if (!wasPaid || store.planTier !== paidTier) {
      changed = true;
      // The Partner API gives no id: the old one goes, or its "cancelled" webhook would end this new plan.
      Object.assign(update, {
        plan: 'pro', planTier: paidTier, subscriptionId: found.id || null, subscriptionStatus: found.status, planUpdatedAt: now, planChosenAt: now,
      });
      if (found.id) update.isTest = found.test;
      await recordSubscriptionEvent({
        shopDomain: store.shopDomain,
        eventType: 'activated',
        fromPlan: store.plan ?? null,
        toPlan: 'pro',
        shopifyStatus: found.status,
        planTier: paidTier,
        source: found.source,
        isTest: found.id ? found.test : !!store.isTest,
      });
    }
  } else if (wasPaid && found.authoritative) {
    changed = true;
    Object.assign(update, { plan: 'free', planTier: null, subscriptionStatus: 'CANCELLED', planUpdatedAt: now });
    if (!found.active || store.noFreePlan) Object.assign(update, { noFreePlan: true, noPlanSince: now });
    await recordSubscriptionEvent({
      shopDomain: store.shopDomain,
      eventType: 'ended',
      fromPlan: 'pro',
      toPlan: 'free',
      shopifyStatus: 'CANCELLED',
      source: found.source,
      isTest: !!store.isTest,
    });
  } else if (store.noFreePlan && !wasPaid && !wasOff && (found.active || found.answered)) {
    update.noPlanSince = now; // a new store that has not started the plan
  }

  await Store.updateOne({ shopDomain: store.shopDomain }, update);
  Object.assign(store, update);
  if (wasOff !== !!store.noPlanSince && (wasOff || wasPaid || store.restoreNeeded)) syncCodButton(store.shopDomain);
  if (changed) console.log(`[billing] ${store.shopDomain} plan is now ${tierOf(store)} (${found.source})`);
  return { tier: tierOf(store), changed, source: found.source };
}

/**
 * Install and billing callbacks: ask Shopify whether the shop has an ACTIVE subscription (a free trial counts)
 * and, if so, save it. The $0 Free plan is not a paid plan. Returns the plan tier, or false without one.
 */
async function syncActiveSubscription(store, accessToken, source) {
  const sub = await getActiveSubscription(store.shopDomain, accessToken);
  const planTier = sub ? tierOfSubscription(sub) : null;
  if (!sub || planTier === 'free') return false;
  await Store.findOneAndUpdate(
    { shopDomain: store.shopDomain },
    {
      plan: 'pro',
      planTier,
      noPlanSince: null,
      subscriptionId: sub.id,
      subscriptionStatus: sub.status,
      planUpdatedAt: new Date(),
      isTest: !!sub.test,
    }
  );
  await recordSubscriptionEvent({
    shopDomain: store.shopDomain,
    eventType: 'activated',
    fromPlan: store.plan ?? null,
    toPlan: 'pro',
    shopifyStatus: sub.status,
    planTier,
    source,
    isTest: !!sub.test,
  });
  if (store.noPlanSince) syncCodButton(store.shopDomain);
  return planTier;
}

/**
 * Poller: re-confirm plans whose last check is over a day old, because Shopify no longer reports changes by
 * webhook. Paid stores: a cancellation (needs the Partner API, the Admin API alone cannot end a plan). Stores
 * without a plan (phase 161): one that started it again without opening the app. At most `limit` stores per tick;
 * a store that fails is retried a day later.
 */
async function recheckPaidPlans({ limit = 10, now = new Date() } = {}) {
  const { refreshAccessTokenIfNeeded } = require('./shopify');
  const due = await Store.find({
    ...(isPartnerApiConfigured() ? { $and: [{ $or: [{ plan: 'pro' }, { noFreePlan: true }] }] } : { plan: { $ne: 'pro' }, noFreePlan: true }),
    isInternal: { $ne: true },
    betaTier: null,
    subscriptionStatus: { $ne: 'uninstalled' },
    $or: [{ planCheckedAt: null }, { planCheckedAt: { $lt: new Date(now.getTime() - PLAN_RECHECK_MS) } }],
  }).limit(limit);
  let changed = 0;
  let failed = 0;
  for (const store of due) {
    try {
      const token = await refreshAccessTokenIfNeeded(store);
      if (!token) throw new Error('no usable access token');
      const r = await refreshPlan(store, token);
      if (r.changed) changed++;
    } catch (err) {
      failed++;
      console.warn(`[billing] daily plan check failed for ${store.shopDomain}:`, err.message);
      await Store.updateOne({ shopDomain: store.shopDomain }, { planCheckedAt: now }).catch(() => {});
    }
  }
  return { checked: due.length, changed, failed };
}

module.exports = { ensureShopGid, syncActiveSubscription, syncCodButton, refreshPlan, recheckPaidPlans, planCheckIsStale, PLAN_STALE_MS, PLAN_RECHECK_MS };
