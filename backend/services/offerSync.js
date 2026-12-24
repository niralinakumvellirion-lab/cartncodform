'use strict';

/**
 * offerSync — keeps one automatic Shopify discount per offer (Phase 85; replaces tierSync).
 *
 * Every offer that is ON has a discount run by the "Quantity Tier Discount" function, with the offer's
 * settings in the discount metafield cartncodform/function-configuration (utils/offers.functionConfig).
 * An offer that is OFF has its discount deactivated. A deleted offer has its discount deleted.
 *
 * All offers are synced together because the "all products" offer leaves out the products that other
 * offers picked: changing one offer can change another offer's settings.
 *
 * A sync failure never fails the save: each offer stores lastSyncError and the admin shows it.
 *
 * Phase 90: Shopify runs a custom (early-access) app's discount function only on Shopify Plus. When it
 * refuses ("Shop must be on a Shopify Plus plan..."), the shop switches to Shopify's built-in automatic
 * discounts (utils/nativeDiscounts.js), one per tier, which work on every plan. Store.offerDiscountMode
 * remembers it; each sync deletes the offer's old built-in discounts and creates fresh ones.
 */

const Store = require('../models/Store');
const Offer = require('../models/Offer');
const { API_VERSION, refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { hasFreeShipping, sanitizeCombinesWith } = require('../utils/quantityTiers');
const { functionConfig, discountTitle } = require('../utils/offers');
const { loadOffers } = require('./offers');
const { RULE_FIELDS, offerNeedsDetails } = require('../utils/tiersNeedDetails');
const { ALL_PRODUCTS_HANDLE, isPlusRequiredError, nativeDiscountInputs, needsAllCollection, sharedUnitPrice, productGids } = require('../utils/nativeDiscounts');

// Raise it when the "offer waits for the popup" rule changes: every store's discounts are then synced once.
const TIERS_RULE_VERSION = 2;
const STORE_FIELDS = 'shopDomain accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt offerDiscountMode allProductsCollectionId ' + RULE_FIELDS;

async function getStoreAndToken(shopDomain) {
  const store = await Store.findOne({ shopDomain }).select(STORE_FIELDS).lean();
  if (!store || !store.accessToken) throw new Error('Store not connected');
  return { store, token: await refreshAccessTokenIfNeeded(store) };
}

async function getToken(shopDomain) {
  return (await getStoreAndToken(shopDomain)).token;
}

async function gql(shopDomain, token, query, variables) {
  const res = await fetch(`https://${shopDomain}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables: variables || {} }),
  });
  const json = await res.json();
  // A refusal for the whole request (bad token, missing access, throttling) carries no data.
  if (json && json.errors && !json.data) {
    const detail = typeof json.errors === 'string'
      ? json.errors
      : (Array.isArray(json.errors) ? json.errors.map((e) => e && e.message).filter(Boolean).join('; ') : 'unknown error');
    throw new Error(`Shopify refused the request: ${detail}`);
  }
  return json;
}

// Shopify says this when the discount we saved was removed on its side (e.g. deleted in Shopify admin).
function isMissingDiscountError(err) {
  return /does not exist|not found|could not find|couldn't find/i.test(err && err.message ? err.message : '');
}

function userErrorOf(payload) {
  const errs = payload && payload.userErrors;
  return errs && errs.length ? errs[0].message : '';
}

async function getFunctionId(shopDomain, token) {
  const data = await gql(shopDomain, token, `
    query { shopifyFunctions(first: 25) { nodes { id apiType title } } }
  `);
  const nodes = (data && data.data && data.data.shopifyFunctions && data.data.shopifyFunctions.nodes) || [];
  const fn = nodes.find((n) => n.title === 'Quantity Tier Discount');
  if (!fn) throw new Error('Quantity Tier Discount function not deployed — run: shopify app deploy');
  return fn.id;
}

function discountInput(offer, functionId, configJson) {
  const tiers = offer.volume && offer.volume.tiers;
  return {
    title: discountTitle(offer),
    functionId,
    // Free shipping on any tier → the SHIPPING class too, so Shopify runs the delivery target.
    discountClasses: hasFreeShipping(tiers) ? ['PRODUCT', 'SHIPPING'] : ['PRODUCT'],
    combinesWith: sanitizeCombinesWith(offer.volume && offer.volume.combinesWith),
    metafields: [{ namespace: 'cartncodform', key: 'function-configuration', type: 'json', value: configJson }],
  };
}

async function createDiscount(shopDomain, token, input) {
  const data = await gql(shopDomain, token, `
    mutation Create($discount: DiscountAutomaticAppInput!) {
      discountAutomaticAppCreate(automaticAppDiscount: $discount) {
        automaticAppDiscount { discountId }
        userErrors { field message }
      }
    }
  `, { discount: { ...input, startsAt: new Date(Date.now() - 60000).toISOString() } });
  const payload = data && data.data && data.data.discountAutomaticAppCreate;
  const err = userErrorOf(payload);
  if (err) throw new Error(err);
  const gid = payload && payload.automaticAppDiscount && payload.automaticAppDiscount.discountId;
  if (!gid) throw new Error('discountAutomaticAppCreate returned no id');
  return gid;
}

async function updateDiscount(shopDomain, token, discountId, input) {
  // endsAt: null — an offer turned off and on again was deactivated (end date set); clear it so it runs.
  const data = await gql(shopDomain, token, `
    mutation Update($id: ID!, $discount: DiscountAutomaticAppInput!) {
      discountAutomaticAppUpdate(id: $id, automaticAppDiscount: $discount) {
        automaticAppDiscount { discountId }
        userErrors { field message }
      }
    }
  `, { id: discountId, discount: { ...input, endsAt: null } });
  const err = userErrorOf(data && data.data && data.data.discountAutomaticAppUpdate);
  if (err) throw new Error(err);
}

async function deactivateDiscount(shopDomain, token, discountId) {
  const data = await gql(shopDomain, token, `
    mutation Deactivate($id: ID!) {
      discountAutomaticDeactivate(id: $id) {
        automaticDiscountNode { id }
        userErrors { field message }
      }
    }
  `, { id: discountId });
  const err = userErrorOf(data && data.data && data.data.discountAutomaticDeactivate);
  if (err && !isMissingDiscountError({ message: err })) console.warn('[offerSync] deactivate userErrors (non-fatal):', err);
}

async function deleteDiscount(shopDomain, token, discountId) {
  const data = await gql(shopDomain, token, `
    mutation Delete($id: ID!) {
      discountAutomaticDelete(id: $id) {
        deletedAutomaticDiscountId
        userErrors { field message }
      }
    }
  `, { id: discountId });
  const err = userErrorOf(data && data.data && data.data.discountAutomaticDelete);
  if (err && !isMissingDiscountError({ message: err })) throw new Error(err);
}

// ── Built-in discounts (Phase 90) ────────────────────────────────────────────

/** A hidden smart collection holding every product: Buy X get Y needs a list, "all products" is not allowed. */
async function findOrCreateAllCollection(shopDomain, token) {
  const found = await gql(shopDomain, token, `
    query($h: String!) { collectionByIdentifier(identifier: { handle: $h }) { id } }
  `, { h: ALL_PRODUCTS_HANDLE });
  const existing = found && found.data && found.data.collectionByIdentifier;
  if (existing && existing.id) return existing.id;
  const data = await gql(shopDomain, token, `
    mutation($input: CollectionInput!) {
      collectionCreate(input: $input) { collection { id } userErrors { field message } }
    }
  `, { input: {
    title: 'ShopiReachBoost - all products',
    handle: ALL_PRODUCTS_HANDLE,
    ruleSet: { appliedDisjunctively: false, rules: [{ column: 'TITLE', relation: 'NOT_CONTAINS', condition: 'zz-srb-never-zz' }] },
  } });
  const payload = data && data.data && data.data.collectionCreate;
  const err = userErrorOf(payload);
  if (err) throw new Error(`Could not create the all-products collection: ${err}`);
  const id = payload && payload.collection && payload.collection.id;
  if (!id) throw new Error('collectionCreate returned no id');
  return id;
}

async function createNativeDiscount(shopDomain, token, kind, input) {
  const name = kind === 'bxgy' ? 'discountAutomaticBxgyCreate' : 'discountAutomaticBasicCreate';
  const arg = kind === 'bxgy' ? 'automaticBxgyDiscount' : 'automaticBasicDiscount';
  const type = kind === 'bxgy' ? 'DiscountAutomaticBxgyInput' : 'DiscountAutomaticBasicInput';
  const data = await gql(shopDomain, token, `
    mutation($d: ${type}!) {
      ${name}(${arg}: $d) { automaticDiscountNode { id } userErrors { field message } }
    }
  `, { d: input });
  const payload = data && data.data && data.data[name];
  const err = userErrorOf(payload);
  if (err) throw new Error(err);
  const id = payload && payload.automaticDiscountNode && payload.automaticDiscountNode.id;
  if (!id) throw new Error(`${name} returned no id`);
  return id;
}

/**
 * Phase 96b: the one price all products of a set-price offer share, read from Shopify (price ranges).
 * Picked products: those. All products (Phase 99c): every active product, page by page.
 */
const MAX_PRICE_PAGES = 20; // 5,000 products
async function bundleUnitPrice(shopDomain, token, offer) {
  const ranges = [];
  const add = (n) => n && n.priceRangeV2 && ranges.push({
    min: Number(n.priceRangeV2.minVariantPrice.amount),
    max: Number(n.priceRangeV2.maxVariantPrice.amount),
  });
  if (offer.target && offer.target.mode === 'products') {
    const json = await gql(shopDomain, token,
      'query($ids:[ID!]!){nodes(ids:$ids){... on Product{id priceRangeV2{minVariantPrice{amount} maxVariantPrice{amount}}}}}',
      { ids: productGids(offer.target.products) });
    ((json && json.data && json.data.nodes) || []).forEach(add);
  } else {
    let after = null;
    for (let page = 0; page < MAX_PRICE_PAGES; page++) {
      const json = await gql(shopDomain, token,
        'query($after:String){products(first:250,after:$after,query:"status:active"){pageInfo{hasNextPage endCursor} nodes{id priceRangeV2{minVariantPrice{amount} maxVariantPrice{amount}}}}}',
        { after });
      const conn = json && json.data && json.data.products;
      if (!conn) throw new Error('Could not read the product prices from Shopify');
      (conn.nodes || []).forEach(add);
      if (!(conn.pageInfo && conn.pageInfo.hasNextPage)) break;
      after = conn.pageInfo.endCursor;
    }
  }
  return sharedUnitPrice(ranges);
}

/** Replace the offer's built-in discounts. Returns { synced, discountId: '', nativeIds, error? }; never throws. */
async function syncNative(shopDomain, token, offer, getCollectionId) {
  const nativeIds = [];
  try {
    for (const id of offer.nativeDiscountIds || []) await deleteDiscount(shopDomain, token, id);
    if (offer.discountId) await deleteDiscount(shopDomain, token, offer.discountId);
    if (!offer.enabled) return { synced: true, discountId: '', nativeIds };
    const allCollectionId = needsAllCollection(offer) ? await getCollectionId() : '';
    const isBundle = !!(offer.volume && offer.volume.discountType === 'bundle');
    const unitPrice = isBundle ? await bundleUnitPrice(shopDomain, token, offer) : undefined;
    const inputs = nativeDiscountInputs(offer, { allCollectionId, unitPrice });
    if (!inputs.length) throw new Error('No tier can be made into a Shopify discount');
    for (const { kind, input } of inputs) nativeIds.push(await createNativeDiscount(shopDomain, token, kind, input));
    return { synced: true, discountId: '', nativeIds };
  } catch (err) {
    return { synced: false, discountId: '', nativeIds, error: String(err.message || 'Sync failed').slice(0, 300) };
  }
}

/** Sync one offer. Returns { synced, discountId?, error? }; never throws. */
async function syncOne(shopDomain, token, offer, offers, getFnId, opts) {
  try {
    if (!offer.enabled) {
      if (offer.discountId) await deactivateDiscount(shopDomain, token, offer.discountId);
      return { synced: true, discountId: offer.discountId || '' };
    }
    const input = discountInput(offer, await getFnId(), functionConfig(offer, offers, opts));
    let discountId = offer.discountId || '';
    if (discountId) {
      try {
        await updateDiscount(shopDomain, token, discountId, input);
      } catch (err) {
        if (!isMissingDiscountError(err)) throw err;
        console.warn('[offerSync] saved discount no longer exists on Shopify - creating a new one');
        discountId = await createDiscount(shopDomain, token, input);
      }
    } else {
      discountId = await createDiscount(shopDomain, token, input);
    }
    // Back on our function (e.g. the shop moved to Plus): drop the built-in copies so nothing doubles up.
    for (const id of offer.nativeDiscountIds || []) await deleteDiscount(shopDomain, token, id);
    return { synced: true, discountId, ...((offer.nativeDiscountIds || []).length ? { nativeIds: [] } : {}) };
  } catch (err) {
    return { synced: false, error: String(err.message || 'Sync failed').slice(0, 300), plusRequired: isPlusRequiredError(err) };
  }
}

/**
 * syncOffers(shopDomain) → { synced: bool, results: [{ offerId, synced, error? }], error? }
 * synced is true only when every offer synced. Each offer's discountId / lastSyncAt / lastSyncError is saved.
 */
async function syncOffers(shopDomain) {
  const offers = await loadOffers(shopDomain);
  if (offers.length === 0) return { synced: true, results: [] };

  let token;
  let store;
  try {
    ({ store, token } = await getStoreAndToken(shopDomain));
  } catch (err) {
    const error = String(err.message || 'Store not connected');
    await Offer.updateMany({ shopDomain }, { $set: { lastSyncError: error } }).catch(() => {});
    return { synced: false, error, results: offers.map((o) => ({ offerId: String(o._id), synced: false, error })) };
  }

  let fnIdPromise = null;
  const getFnId = () => { fnIdPromise = fnIdPromise || getFunctionId(shopDomain, token); return fnIdPromise; };

  let native = store.offerDiscountMode === 'native';
  let collectionPromise = null;
  const getCollectionId = () => {
    collectionPromise = collectionPromise || (store.allProductsCollectionId
      ? Promise.resolve(store.allProductsCollectionId)
      : findOrCreateAllCollection(shopDomain, token).then(async (id) => {
        await Store.updateOne({ shopDomain }, { $set: { allProductsCollectionId: id } }).catch(() => {});
        return id;
      }));
    return collectionPromise;
  };

  const results = [];
  for (const offer of offers) {
    let r = native ? null : await syncOne(shopDomain, token, offer, offers, getFnId, { needsDetails: offerNeedsDetails(offer, store) });
    if (r && !r.synced && r.plusRequired) {
      native = true;
      console.warn('[offerSync] discount function needs Shopify Plus - using Shopify built-in discounts');
      await Store.updateOne({ shopDomain }, { $set: { offerDiscountMode: 'native' } }).catch(() => {});
    }
    if (native) r = await syncNative(shopDomain, token, offer, getCollectionId);
    const set = r.synced
      ? { discountId: r.discountId || '', lastSyncAt: new Date(), lastSyncError: '' }
      : { lastSyncError: r.error };
    if (r.nativeIds) set.nativeDiscountIds = r.nativeIds;
    await Offer.updateOne({ _id: offer._id }, { $set: set }).catch(() => {});
    results.push({ offerId: String(offer._id), synced: r.synced, ...(r.error ? { error: r.error } : {}) });
  }
  const failed = results.find((r) => !r.synced);
  return { synced: !failed, results, ...(failed ? { error: failed.error } : {}) };
}

/** Delete a removed offer's Shopify discounts. Throws on a real failure (missing discount is fine). */
async function removeOfferDiscount(shopDomain, discountId, nativeIds) {
  const ids = [discountId, ...(nativeIds || [])].filter(Boolean);
  if (!ids.length) return;
  const token = await getToken(shopDomain);
  for (const id of ids) await deleteDiscount(shopDomain, token, id);
}

// Once per store and rule version, push the "offer waits for the popup" rule to the checkout discounts.
async function resyncTiersNeedDetailsOnce(syncFn = syncOffers) {
  const stores = await Store.find({ tiersRuleVersion: { $ne: TIERS_RULE_VERSION } }).select('shopDomain').lean();
  for (const s of stores) {
    try {
      const offers = await Offer.countDocuments({ shopDomain: s.shopDomain });
      if (offers > 0) {
        const r = await syncFn(s.shopDomain);
        if (!r.synced) continue; // try again on the next start
      }
      await Store.updateOne({ shopDomain: s.shopDomain }, { $set: { tiersRuleSyncedAt: new Date(), tiersRuleVersion: TIERS_RULE_VERSION } });
    } catch (e) {
      console.error('[offerSync] tier rule resync failed:', e.message);
    }
  }
}

module.exports = { syncOffers, removeOfferDiscount, resyncTiersNeedDetailsOnce };
