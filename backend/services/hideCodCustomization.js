'use strict';

/**
 * Phase AR9d — turns on the app's payment customization "Hide COD for part payments"
 * (extensions/hide-cod-advance) on a store. Without it the Partial COD advance checkout also offers Cash on
 * Delivery, and a shopper who picks it pays no advance.
 *
 * ensureHideCod(store): asks Shopify at most once a day per store (saved on the Store). Finds the app's
 * customization or creates it, enabled. One the seller turned off in Settings > Payments stays off. After a
 * failure (write_payment_customizations not approved yet, the function not deployed yet, Shopify down) it tries
 * again after 10 minutes. Never throws; callers do not wait for it.
 *
 * Needs write_payment_customizations.
 */
const Store = require('../models/Store');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');

// Must match extensions/hide-cod-advance/shopify.extension.toml (handle and name).
const FUNCTION_HANDLE = 'hide-cod-advance';
const FUNCTION_TITLE = 'Hide COD for part payments';
// The seller sees this in Settings > Payments > Payment customizations.
const TITLE = 'Hide Cash on Delivery for part payments';
const CHECK_TTL_MS = 24 * 3600e3;
const RETRY_MS = 10 * 60e3;
const TIMEOUT_MS = 8000;

const LIST = `query CcfPaymentCustomizations {
  paymentCustomizations(first: 25) { nodes { id enabled shopifyFunction { title } } }
}`;
const CREATE = `mutation CcfHideCodCreate($input: PaymentCustomizationInput!) {
  paymentCustomizationCreate(paymentCustomization: $input) { paymentCustomization { id } userErrors { code message } }
}`;

// shop -> last try (ms), so a failing store is asked again only after RETRY_MS.
const _lastTry = new Map();

/** -> the customization id, or null (not made yet, or Shopify said no). */
async function ensureHideCod(store, { now = new Date(), getToken = null } = {}) {
  const shop = store && store.shopDomain;
  if (!shop) return null;
  const t = now.getTime();
  const checked = store.hideCodCheckedAt ? new Date(store.hideCodCheckedAt).getTime() : 0;
  if (checked && t - checked < CHECK_TTL_MS) return store.hideCodCustomizationId || null;
  if (t - (_lastTry.get(shop) || 0) < RETRY_MS) return null;
  _lastTry.set(shop, t);
  try {
    const token = getToken ? await getToken() : await refreshAccessTokenIfNeeded(store);
    if (!token) return null;
    const gql = (q, v) => shopifyGraphQL(shop, token, q, v, { timeout: TIMEOUT_MS });
    const list = await gql(LIST, {});
    const nodes = (list && list.paymentCustomizations && list.paymentCustomizations.nodes) || [];
    const found = nodes.find((n) => n && n.shopifyFunction && n.shopifyFunction.title === FUNCTION_TITLE);
    let id = found ? found.id : null;
    if (!found) {
      const res = ((await gql(CREATE, { input: { functionHandle: FUNCTION_HANDLE, title: TITLE, enabled: true } })) || {})
        .paymentCustomizationCreate || {};
      const errs = res.userErrors || [];
      if (errs.length || !res.paymentCustomization) {
        console.error(`[hide-cod] ${shop}: Shopify refused (${(errs[0] && errs[0].code) || 'no customization'})`);
        return null;
      }
      id = res.paymentCustomization.id;
      console.log(`[hide-cod] ${shop}: turned on`);
    }
    await Store.updateOne({ shopDomain: shop }, { $set: { hideCodCustomizationId: id, hideCodCheckedAt: now } });
    store.hideCodCustomizationId = id;
    store.hideCodCheckedAt = now;
    return id;
  } catch (err) {
    console.error(`[hide-cod] ${shop}: check failed (${require('./codShopifyOrder').classify(err)})`);
    return null;
  }
}

module.exports = { ensureHideCod, FUNCTION_HANDLE, FUNCTION_TITLE, TITLE, _lastTry };
