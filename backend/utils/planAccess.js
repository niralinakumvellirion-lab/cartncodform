const { hasNoPlan } = require('./plans');

// Whether the app may work for this store. Not when it is uninstalled, or when Shopify confirmed that it has no
// plan (phase 161; the store object needs utils/plans.PLAN_FIELDS). Internal stores always may.
function hasActivePlan(store) {
  if (!store) return false;
  if (store.isInternal === true) return true;
  return store.subscriptionStatus !== 'uninstalled' && !hasNoPlan(store);
}

// 402: the admin shows the plan screen (frontend components/PlanGate.js).
const PLAN_REQUIRED_BODY = Object.freeze({
  error: 'Start the All-in-one plan to use the app.',
  code: 'PLAN_REQUIRED',
});

module.exports = { hasActivePlan, PLAN_REQUIRED_BODY };
