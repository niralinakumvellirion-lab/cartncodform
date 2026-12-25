'use strict';

/**
 * The app sells ONE plan, All-in-one (phase 161): every app, nothing locked. Its price must match the plan in the
 * Partner Dashboard (Shopify managed pricing). Free, Starter, Growth and Pro are kept only for stores that were on
 * them before; they are never offered. 'none' = a store without a plan: every limit is closed.
 *
 * A limit of null means unlimited. codOrders, messages and emails are per calendar month (UTC); subscribers is a
 * running total of push sign-ups. prepaidOffer = the "Pay online and save" offer on the COD form.
 */
const ALL_IN_ONE = 'all-in-one';
const NO_PLAN = 'none';
// Email is the one cost that grows with a store, so it is the one limit of All-in-one and early access.
const EMAILS_PER_MONTH = 10000;
// Phase 178: code SMS on the COD form, paid by us (about ₹0.25 each). Used up -> the form uses the store's WhatsApp.
const SMS_PER_MONTH = 500;

const PLANS = Object.freeze({
  [ALL_IN_ONE]: Object.freeze({
    id: ALL_IN_ONE, name: 'All-in-one', price: 21.5,
    limits: Object.freeze({ codOrders: null, subscribers: null, messages: null, emails: EMAILS_PER_MONTH }),
    aiCopy: true, prepaidOffer: true, prioritySupport: true,
    otpPerMonth: SMS_PER_MONTH,
  }),
  [NO_PLAN]: Object.freeze({
    id: NO_PLAN, name: 'No plan', price: 0,
    limits: Object.freeze({ codOrders: 0, subscribers: 0, messages: 0, emails: 0 }),
    aiCopy: false, prepaidOffer: false, prioritySupport: false,
    otpPerMonth: 0,
  }),
  free: Object.freeze({
    id: 'free', name: 'Free', price: 0,
    limits: Object.freeze({ codOrders: 50, subscribers: 500, messages: 500 }),
    aiCopy: false, prepaidOffer: false, prioritySupport: false,
    otpPerMonth: 0, // Phase 113: phone OTP SMS on the COD form, paid by the app
  }),
  starter: Object.freeze({
    id: 'starter', name: 'Starter', price: 9.99,
    limits: Object.freeze({ codOrders: 500, subscribers: 5000, messages: 5000 }),
    aiCopy: false, prepaidOffer: true, prioritySupport: false,
    otpPerMonth: 300,
  }),
  growth: Object.freeze({
    id: 'growth', name: 'Growth', price: 24.99,
    limits: Object.freeze({ codOrders: null, subscribers: 25000, messages: 25000 }),
    aiCopy: true, prepaidOffer: true, prioritySupport: false,
    otpPerMonth: SMS_PER_MONTH,
  }),
  pro: Object.freeze({
    id: 'pro', name: 'Pro', price: 49,
    limits: Object.freeze({ codOrders: null, subscribers: null, messages: null }),
    aiCopy: true, prepaidOffer: true, prioritySupport: true,
    otpPerMonth: SMS_PER_MONTH,
  }),
});

// Early access (beta) stores: one price, every app, paid outside Shopify (utils/betaAccess.js). They get their
// betaTier's plan, plus the monthly limit on emails to shoppers (phase 160).
const EARLY_ACCESS = Object.freeze({ name: 'Early access', emailsPerMonth: EMAILS_PER_MONTH });

// Every Store field tierOf(), limitOf() and hasNoPlan() read. A query that names its fields must include all of
// them: without betaTier an early access store looks like Free, and its COD form stopped after 50 orders (phase 160).
const PLAN_FIELDS = 'plan planTier isInternal betaTier noFreePlan noPlanSince';

// Plans a Shopify subscription can be for.
const TIER_ORDER = Object.freeze(['free', 'starter', 'growth', 'pro', ALL_IN_ONE]);
const LIMIT_KEYS = Object.freeze(['codOrders', 'subscribers', 'messages']);

/** Tier named by a Shopify plan name or handle ("All-in-one", "all-in-one", "ShopiReachBoost Growth"), or null. */
function keywordTier(name) {
  const n = String(name || '').toLowerCase();
  if (/(^|[^a-z])all[\s_-]*in[\s_-]*one([^a-z]|$)/.test(n)) return ALL_IN_ONE;
  if (/\bgrowth\b/.test(n)) return 'growth';
  if (/\bstarter\b/.test(n)) return 'starter';
  if (/\bpro\b/.test(n)) return 'pro';
  if (/\bfree\b/.test(n)) return 'free';
  return null;
}

/**
 * Tier for a Shopify App Pricing subscription: from the plan handle / name / description first, then from the
 * monthly USD price when the names say nothing ($0 = Free, an exact plan price = that plan). Anything else
 * (the original $10 plan) keeps full access: 'pro'.
 */
function tierFromSubscription({ names = [], price = null } = {}) {
  for (const name of names) {
    const t = keywordTier(name);
    if (t) return t;
  }
  const p = Number(price);
  if (price !== null && price !== undefined && price !== '' && Number.isFinite(p)) {
    const match = TIER_ORDER.find((id) => Math.abs(PLANS[id].price - p) < 0.005);
    if (match) return match;
  }
  return 'pro';
}

/**
 * True when Shopify confirmed that the store has no plan (Store.noPlanSince): its storefront parts and its sending
 * stop. Only stores that can't have the old Free plan ever get there: installed after phase 161, or paid before.
 */
function hasNoPlan(store) {
  return !!store && !!store.noPlanSince && store.plan !== 'pro' && store.isInternal !== true && !store.betaTier;
}

/** The same as hasNoPlan(), as a Mongo filter. */
const NO_PLAN_FILTER = Object.freeze({
  noPlanSince: { $ne: null }, plan: { $ne: 'pro' }, isInternal: { $ne: true }, betaTier: null,
});

/** Tier a store is on now. Internal stores = All-in-one; an old store without a subscription = Free. */
function tierOf(store) {
  if (!store) return 'free';
  if (store.isInternal === true) return ALL_IN_ONE;
  // Beta store: plan set by our team (trial / offline payment), never by Shopify billing.
  if (store.betaTier && PLANS[store.betaTier]) return store.betaTier;
  if (hasNoPlan(store)) return NO_PLAN;
  if (store.plan !== 'pro') return 'free';
  return TIER_ORDER.includes(store.planTier) ? store.planTier : 'pro';
}

/**
 * True when the merchant must start the plan before using the app: a store installed after phase 161, or whose
 * subscription ended (Store.noFreePlan), without a paid plan. Stores from before that keep Free and are never asked.
 */
function needsPlanChoice(store) {
  if (!store || store.isInternal === true || store.betaTier) return false;
  return store.noFreePlan === true && store.plan !== 'pro';
}

function isEarlyAccess(store) {
  return !!store && store.isInternal !== true && !!PLANS[store.betaTier];
}

/** The plan's name for the owner's own pages. */
function planNameOf(store) {
  if (store && store.isInternal === true) return 'Internal';
  if (isEarlyAccess(store)) return EARLY_ACCESS.name;
  return PLANS[needsPlanChoice(store) ? NO_PLAN : tierOf(store)].name;
}

/** The store's limit for codOrders, subscribers, messages or emails. null = unlimited. */
function limitOf(store, key) {
  if (key === 'emails' && isEarlyAccess(store)) return EARLY_ACCESS.emailsPerMonth;
  const limit = PLANS[tierOf(store)].limits[key];
  return limit === undefined ? null : limit;
}

function planOf(store) {
  return PLANS[tierOf(store)];
}

/** The plan the app sells, for the admin screens. */
function offeredPlan() {
  const { otpPerMonth, limits, ...p } = PLANS[ALL_IN_ONE];
  return { ...p, limits: { ...limits } };
}

/** Start of the current usage month (1st, 00:00 UTC) and the next reset. */
function monthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
function nextMonthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

module.exports = {
  PLANS, TIER_ORDER, ALL_IN_ONE, LIMIT_KEYS, EARLY_ACCESS, PLAN_FIELDS, NO_PLAN_FILTER,
  tierFromSubscription, tierOf, isEarlyAccess, limitOf, hasNoPlan, needsPlanChoice, planOf, planNameOf, offeredPlan,
  monthStart, nextMonthStart,
};
