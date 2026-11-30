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

module.exports = { ensureStoreCurrency, _lastTry: lastTry };
