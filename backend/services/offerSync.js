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
 */

const Store = require('../models/Store');
const Offer = require('../models/Offer');
const { API_VERSION, refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { hasFreeShipping, sanitizeCombinesWith } = require('../utils/quantityTiers');
const { functionConfig, discountTitle } = require('../utils/offers');
const { loadOffers } = require('./offers');

async function getToken(shopDomain) {
  const store = await Store.findOne({ shopDomain })
    .select('shopDomain accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt')
    .lean();
  if (!store || !store.accessToken) throw new Error('Store not connected');
  return refreshAccessTokenIfNeeded(store);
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

/** Sync one offer. Returns { synced, discountId?, error? }; never throws. */
async function syncOne(shopDomain, token, offer, offers, getFnId) {
  try {
    if (!offer.enabled) {
      if (offer.discountId) await deactivateDiscount(shopDomain, token, offer.discountId);
      return { synced: true, discountId: offer.discountId || '' };
    }
    const input = discountInput(offer, await getFnId(), functionConfig(offer, offers));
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
    return { synced: true, discountId };
  } catch (err) {
    return { synced: false, error: String(err.message || 'Sync failed').slice(0, 300) };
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
  try {
    token = await getToken(shopDomain);
  } catch (err) {
    const error = String(err.message || 'Store not connected');
    await Offer.updateMany({ shopDomain }, { $set: { lastSyncError: error } }).catch(() => {});
    return { synced: false, error, results: offers.map((o) => ({ offerId: String(o._id), synced: false, error })) };
  }

  let fnIdPromise = null;
  const getFnId = () => { fnIdPromise = fnIdPromise || getFunctionId(shopDomain, token); return fnIdPromise; };

  const results = [];
  for (const offer of offers) {
    const r = await syncOne(shopDomain, token, offer, offers, getFnId);
    const set = r.synced
      ? { discountId: r.discountId || '', lastSyncAt: new Date(), lastSyncError: '' }
      : { lastSyncError: r.error };
    await Offer.updateOne({ _id: offer._id }, { $set: set }).catch(() => {});
    results.push({ offerId: String(offer._id), synced: r.synced, ...(r.error ? { error: r.error } : {}) });
  }
  const failed = results.find((r) => !r.synced);
  return { synced: !failed, results, ...(failed ? { error: failed.error } : {}) };
}

/** Delete a removed offer's Shopify discount. Throws on a real failure (missing discount is fine). */
async function removeOfferDiscount(shopDomain, discountId) {
  if (!discountId) return;
  const token = await getToken(shopDomain);
  await deleteDiscount(shopDomain, token, discountId);
}

module.exports = { syncOffers, removeOfferDiscount };
