/**
 * The store currency for money shown in the admin (COD revenue, customer spend, sales…).
 *
 * New installs save it from fetchShopInfo. Stores installed before Store.currencyCode existed get it filled in
 * once, the next time the admin loads its plan usage. A failed lookup is not retried for an hour, so a store
 * Shopify cannot answer for never slows the admin down. Unknown → null (the admin then shows INR, the app's
 * default market).
 */
const Store = require('../models/Store');
const { fetchShopInfo } = require('./shopify');

const CODE = /^[A-Z]{3}$/;
const RETRY_MS = 60 * 60 * 1000;
const lastTry = new Map(); // shop → time of the last failed lookup

/**
 * @param {object} store  the Store document (req.store)
 * @param {() => Promise<string>} getToken  returns a usable Admin API token
 * @returns {Promise<string|null>}
 */
async function ensureStoreCurrency(store, getToken) {
  if (!store) return null;
  if (CODE.test(store.currencyCode || '')) return store.currencyCode;
  const shop = store.shopDomain;
  const tried = lastTry.get(shop);
  if (tried && Date.now() - tried < RETRY_MS) return null;
  try {
    const token = await getToken();
    const info = await fetchShopInfo(shop, token);
    if (CODE.test(info.currencyCode || '')) {
      await Store.updateOne({ shopDomain: shop }, { $set: { currencyCode: info.currencyCode } });
      store.currencyCode = info.currencyCode;
      lastTry.delete(shop);
      return info.currencyCode;
    }
  } catch (err) {
    console.warn(`[currency] lookup failed for ${shop}: ${err.message}`);
  }
  lastTry.set(shop, Date.now());
  return null;
}

/**
 * Phase 111b — ask Shopify again even when a currency is saved: the seller may have changed the store currency
 * after installing. At most once every 5 minutes per shop. Phase AR9b: used by the admin, the COD form and the
 * Shopify order paths, so a changed currency is picked up wherever money is shown or charged.
 * @param {object} store  a Store document or lean object with shopDomain and currencyCode
 * @param {() => Promise<string|null>} getToken  returns a usable Admin API token (only called when it is time)
 * @param {{ timeout?: number }} [opts]  timeout in ms for the Shopify call
 * @returns {Promise<string|null>} the currency now saved
 */
const RECHECK_MS = 5 * 60 * 1000;
const lastRecheck = new Map(); // shop → time of the last re-check
async function refreshStoreCurrency(store, getToken, opts = {}) {
  if (!store) return null;
  const shop = store.shopDomain;
  const saved = CODE.test(store.currencyCode || '') ? store.currencyCode : null;
  const last = lastRecheck.get(shop);
  if (last && Date.now() - last < RECHECK_MS) return saved;
  lastRecheck.set(shop, Date.now());
  try {
    const token = await getToken();
    if (!token) return saved;
    const info = await fetchShopInfo(shop, token, opts);
    if (CODE.test(info.currencyCode || '') && info.currencyCode !== saved) {
      await Store.updateOne({ shopDomain: shop }, { $set: { currencyCode: info.currencyCode } });
      store.currencyCode = info.currencyCode;
      return info.currencyCode;
    }
  } catch (err) {
    console.warn(`[currency] re-check failed for ${shop}: ${err.message}`);
  }
  return saved;
}

module.exports = { ensureStoreCurrency, refreshStoreCurrency, _lastTry: lastTry, _lastRecheck: lastRecheck };
