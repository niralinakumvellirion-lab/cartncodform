/**
 * Phase 140 — the seller's On/Off switch for the COD form.
 * Off: the COD button block hides on the store (app-data metafield cartncodform.cod_off, read by
 * blocks/cod-button.liquid), and the COD form page and order route refuse (so links the theme made by
 * hand stop taking orders too).
 */
const Store = require('../models/Store');
const { shopifyGraphQL } = require('./shopifyGraphQL');
const { refreshAccessTokenIfNeeded } = require('./shopify');

const NAMESPACE = 'cartncodform';
const KEY = 'cod_off';

async function isCodOff(shop) {
  if (!shop) return false;
  try {
    const s = await Store.findOne({ shopDomain: shop }).select('codFormOff').lean();
    return !!(s && s.codFormOff);
  } catch (_) {
    return false; // never block orders on a lookup error
  }
}

/** Writes the app-data metafield the theme block reads. Returns true when Shopify took it. */
async function syncMetafield(store, off) {
  const token = await refreshAccessTokenIfNeeded(store);
  if (!token) return false;
  const idData = await shopifyGraphQL(store.shopDomain, token, '{ currentAppInstallation { id } }');
  const ownerId = idData && idData.currentAppInstallation && idData.currentAppInstallation.id;
  if (!ownerId) return false;
  const data = await shopifyGraphQL(store.shopDomain, token,
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message } } }`,
    { m: [{ ownerId, namespace: NAMESPACE, key: KEY, type: 'boolean', value: off ? 'true' : 'false' }] });
  const errs = data && data.metafieldsSet && data.metafieldsSet.userErrors;
  return !!(data && data.metafieldsSet) && !(errs && errs.length);
}

/** Saves the switch, then tells the theme. { on, synced } */
async function setCodOn(shop, on) {
  const store = await Store.findOneAndUpdate({ shopDomain: shop }, { $set: { codFormOff: !on } }, { new: true })
    .select('shopDomain codFormOff accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt');
  if (!store) return null;
  let synced = false;
  try {
    synced = await syncMetafield(store, !on);
  } catch (err) {
    console.error('[codSwitch] metafield sync failed:', err.message);
  }
  return { on: !store.codFormOff, synced };
}

module.exports = { isCodOff, setCodOn, NAMESPACE, KEY };
