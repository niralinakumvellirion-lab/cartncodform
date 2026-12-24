/**
 * Phase 140 — the seller's On/Off switch for the COD form.
 * Off: the COD button block hides on the store (app-data metafield cartncodform.cod_off, read by
 * blocks/cod-button.liquid), and the COD form page and order route refuse (so links the theme made by
 * hand stop taking orders too).
 */
const Store = require('../models/Store');
const { shopifyGraphQL } = require('./shopifyGraphQL');
const { refreshAccessTokenIfNeeded } = require('./shopify');
const { PLAN_FIELDS, hasNoPlan } = require('./plans');

const NAMESPACE = 'cartncodform';
const KEY = 'cod_off';
const TOKEN_FIELDS = 'shopDomain accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt';

/** The seller switched the form off, or the store has no plan (phase 161). */
async function isCodOff(shop) {
  if (!shop) return false;
  try {
    const s = await Store.findOne({ shopDomain: shop }).select(`codFormOff ${PLAN_FIELDS}`).lean();
    return !!(s && s.codFormOff) || hasNoPlan(s);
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
    .select(`codFormOff ${TOKEN_FIELDS}`);
  if (!store) return null;
  let synced = false;
  try {
    synced = await syncMetafield(store, !on);
  } catch (err) {
    console.error('[codSwitch] metafield sync failed:', err.message);
  }
  return { on: !store.codFormOff, synced };
}

/** Tells the theme again whether the COD button shows: the seller's switch, and off while the store has no plan. */
async function syncCodButton(shop) {
  try {
    const store = await Store.findOne({ shopDomain: shop }).select(`codFormOff ${PLAN_FIELDS} ${TOKEN_FIELDS}`);
    return !!store && await syncMetafield(store, !!store.codFormOff || hasNoPlan(store));
  } catch (err) {
    console.error('[codSwitch] metafield sync failed:', err.message);
    return false;
  }
}

module.exports = { isCodOff, setCodOn, syncCodButton, NAMESPACE, KEY };
