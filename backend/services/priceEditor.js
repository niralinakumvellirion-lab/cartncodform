'use strict';

/**
 * Price editor (Phase 88) — sets one price on every variant of the picked products in Shopify.
 * One productVariantsBulkUpdate per product. Needs the write_products access scope.
 */

const Store = require('../models/Store');
const { API_VERSION, refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { variantInputs, MAX_ALL_PRODUCTS } = require('../utils/priceEditor');

async function getToken(shopDomain) {
  const store = await Store.findOne({ shopDomain })
    .select('shopDomain accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt')
    .lean();
  if (!store || !store.accessToken) throw new Error('Store not connected');
  const token = await refreshAccessTokenIfNeeded(store);
  // The admin mints a fresh online token on open (/api/auth/refresh-token); it carries newly
  // approved scopes while the saved offline token may not. Kept as a second try.
  const fresh = store.onlineAccessToken && store.onlineTokenExpiresAt && new Date(store.onlineTokenExpiresAt) > new Date()
    ? store.onlineAccessToken : null;
  return { token, fallback: fresh && fresh !== token ? fresh : null };
}

async function gql(shopDomain, token, query, variables) {
  const res = await fetch(`https://${shopDomain}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables: variables || {} }),
  });
  const json = await res.json();
  if (json && json.errors && !json.data) {
    const msg = Array.isArray(json.errors) ? json.errors.map((e) => e && e.message).join('; ') : String(json.errors);
    throw new Error(msg);
  }
  return json;
}

const VARIANTS_Q = `query($id: ID!) { product(id: $id) { id title variants(first: 100) { nodes { id } } } }`;
// Variants, not products: products(first:100){variants(first:100)} costs ~10,000 points and Shopify
// refuses anything over 1000 per request. 250 variants with their product cost ~500.
const LIST_Q = `query($after: String) { productVariants(first: 250, after: $after) {
  nodes { id product { id title } }
  pageInfo { hasNextPage endCursor }
} }`;
const MAX_VARIANT_PAGES = 40;

function errorText(json, fallback) {
  const e = json && json.errors;
  if (!e) return fallback;
  return Array.isArray(e) ? e.map((x) => x && x.message).filter(Boolean).join('; ') || fallback : String(e);
}

/** Every product in the store (up to MAX_ALL_PRODUCTS) with its variant ids, grouped from the variant list. */
async function allProducts(shopDomain, token) {
  const byId = new Map();
  let after = null;
  for (let pageNo = 0; pageNo < MAX_VARIANT_PAGES; pageNo += 1) {
    const r = await gql(shopDomain, token, LIST_Q, { after });
    const page = r.data && r.data.productVariants;
    if (!page) throw new Error(errorText(r, 'Could not read products'));
    for (const v of page.nodes) {
      if (!v.product) continue;
      let p = byId.get(v.product.id);
      if (!p) {
        if (byId.size >= MAX_ALL_PRODUCTS) continue;
        p = { id: v.product.id, title: v.product.title, variants: { nodes: [] } };
        byId.set(p.id, p);
      }
      p.variants.nodes.push({ id: v.id });
    }
    if (!page.pageInfo.hasNextPage) break;
    after = page.pageInfo.endCursor;
  }
  return [...byId.values()];
}

const UPDATE_M = `mutation($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
  productVariantsBulkUpdate(productId: $productId, variants: $variants) {
    productVariants { id price }
    userErrors { field message }
  }
}`;

const PERMISSION_MSG = 'The app needs permission to edit products. Approve the new permission and try again.';

function isScopeError(msg) {
  return /access|scope|denied|write_products/i.test(msg || '');
}

function scopeMessage(msg) {
  return isScopeError(msg) ? PERMISSION_MSG : msg;
}

/** Token lacks write_products: flag the store and stop at once (no point trying every product). */
async function permissionNeeded(shopDomain, results) {
  await Store.updateOne({ shopDomain }, { $set: { needsReauth: true } }).catch(() => {});
  const ok = results.filter((r) => !r.error);
  return {
    needsPermission: true,
    updatedProducts: ok.length,
    updatedVariants: ok.reduce((n, r) => n + r.variants, 0),
    results: ok,
  };
}

/** One product: every variant gets the price. { scope:true } when the token lacks write_products. */
async function updateProduct(shopDomain, token, gid, pid, known, update) {
  try {
    let product = known;
    if (!product) {
      const q = await gql(shopDomain, token, VARIANTS_Q, { id: gid });
      product = q.data && q.data.product;
    }
    if (!product) return { productId: pid, title: '', variants: 0, error: 'Product not found' };
    const ids = product.variants.nodes.map((n) => n.id);
    const m = await gql(shopDomain, token, UPDATE_M, { productId: gid, variants: variantInputs(ids, update) });
    const payload = m.data && m.data.productVariantsBulkUpdate;
    const err = (payload && payload.userErrors && payload.userErrors[0] && payload.userErrors[0].message) ||
      (!payload && m.errors && m.errors[0] && m.errors[0].message) || '';
    if (err && isScopeError(err)) return { scope: true };
    return { productId: pid, title: product.title, variants: err ? 0 : ids.length, error: err };
  } catch (e) {
    const msg = String(e.message || 'Update failed').slice(0, 200);
    if (isScopeError(msg)) return { scope: true };
    return { productId: pid, title: '', variants: 0, error: msg };
  }
}

/**
 * update = sanitizePriceUpdate(...). Returns { updatedProducts, updatedVariants, results:[{ productId, title, variants, error }] }.
 */
async function applyPrices(shopDomain, update) {
  const tokens = await getToken(shopDomain);
  let token = tokens.token;
  // First missing-permission error: switch to the fresh token once and retry, else ask for approval.
  const useFallback = () => {
    if (!tokens.fallback || token === tokens.fallback) return false;
    token = tokens.fallback;
    return true;
  };
  const results = [];
  let listed = null;
  if (update.allProducts) {
    try {
      try {
        listed = await allProducts(shopDomain, token);
      } catch (e) {
        if (!isScopeError(e.message) || !useFallback()) throw e;
        listed = await allProducts(shopDomain, token);
      }
    } catch (e) {
      const msg = String(e.message || 'Could not read products');
      if (isScopeError(msg)) return permissionNeeded(shopDomain, results);
      return { updatedProducts: 0, updatedVariants: 0, results: [{ productId: '', title: 'All products', variants: 0, error: msg }] };
    }
  }
  const work = listed ? listed.map((p) => ({ pid: String(p.id).replace(/\D/g, ''), product: p })) : update.productIds.map((pid) => ({ pid, product: null }));
  for (const { pid, product: known } of work) {
    const gid = `gid://shopify/Product/${pid}`;
    let r = await updateProduct(shopDomain, token, gid, pid, known, update);
    if (r.scope && useFallback()) r = await updateProduct(shopDomain, token, gid, pid, known, update);
    if (r.scope) return permissionNeeded(shopDomain, results);
    results.push(r);
  }
  const ok = results.filter((r) => !r.error);
  return {
    updatedProducts: ok.length,
    updatedVariants: ok.reduce((n, r) => n + r.variants, 0),
    results,
  };
}

module.exports = { applyPrices, isScopeError, scopeMessage, PERMISSION_MSG };
