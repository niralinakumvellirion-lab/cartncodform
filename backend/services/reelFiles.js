'use strict';

/**
 * Shoppable reels (phase 126): talks to Shopify for the store's own Files.
 *   createUploadTarget  stagedUploadsCreate (the browser uploads the video straight to Shopify)
 *   createVideoFile     fileCreate from the staged upload (Shopify refuses any other video address)
 *   importVideo         copies a video from an outside link: temp file -> staged upload -> fileCreate
 *   videoStatus         processing / ready / failed, with the video and poster URLs once ready
 *   deleteFile          fileDelete
 *   productsForReels    public product data for the storefront (title, price, variants, image)
 * Needs the write_files access scope. A store whose token predates it gets { needsPermission: true }.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const Store = require('../models/Store');
const { MAX_BYTES } = require('../utils/reels');
const { downloadVideo, copyError, asCopyError } = require('../utils/safeDownload');
const { API_VERSION, refreshAccessTokenIfNeeded } = require('../utils/shopify');

const API_TIMEOUT_MS = 15000;
const COPY_TIMEOUT_MS = 80 * 1000; // download + upload of one video; the admin waits 120 s
const MAX_COPIES = 3; // at once, so at most 300 MB of temp files on the small server
const FILE_NAMES = { 'video/mp4': 'reel.mp4', 'video/quicktime': 'reel.mov', 'video/webm': 'reel.webm' };

class PermissionError extends Error {
  constructor() {
    super('The app needs permission to save videos to your Shopify Files. Approve the new permission and try again.');
    this.needsPermission = true;
  }
}

function isScopeError(msg) {
  return /access denied|required access|write_files|read_files|scope/i.test(msg || '');
}

async function getToken(shopDomain) {
  const store = await Store.findOne({ shopDomain })
    .select('shopDomain accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt')
    .lean();
  if (!store || !store.accessToken) throw new Error('Store not connected');
  const token = await refreshAccessTokenIfNeeded(store);
  // A fresh online token carries newly approved scopes while the saved offline token may not.
  const fresh = store.onlineAccessToken && store.onlineTokenExpiresAt && new Date(store.onlineTokenExpiresAt) > new Date()
    ? store.onlineAccessToken : null;
  return { token, fallback: fresh && fresh !== token ? fresh : null };
}

async function post(shopDomain, token, query, variables) {
  const res = await fetch(`https://${shopDomain}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables: variables || {} }),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });
  const json = await res.json().catch(() => ({}));
  const errs = json && json.errors;
  if (errs && (!json.data || Object.values(json.data).every((v) => v == null))) {
    const msg = Array.isArray(errs) ? errs.map((e) => e && e.message).join('; ') : String(errs);
    const err = new Error(msg || `Shopify error ${res.status}`);
    err.scope = isScopeError(msg) || res.status === 403;
    throw err;
  }
  if (!res.ok && !json.data) {
    const err = new Error(`Shopify error ${res.status}`);
    err.scope = res.status === 403;
    throw err;
  }
  return json.data;
}

/** Runs a query with the offline token, then the fresh online token on a scope error. */
async function gql(shopDomain, query, variables) {
  const { token, fallback } = await getToken(shopDomain);
  try {
    return await post(shopDomain, token, query, variables);
  } catch (err) {
    if (err.scope && fallback) {
      try { return await post(shopDomain, fallback, query, variables); } catch (e2) { if (!e2.scope) throw e2; }
    }
    if (err.scope) {
      await Store.updateOne({ shopDomain }, { $set: { needsReauth: true } }).catch(() => {});
      throw new PermissionError();
    }
    throw err;
  }
}

function userErrorsOf(payload) {
  const list = (payload && payload.userErrors) || [];
  if (!list.length) return null;
  const msg = list.map((e) => e && e.message).filter(Boolean).join('; ');
  if (isScopeError(msg)) return new PermissionError();
  return new Error(msg || 'Shopify rejected the video');
}

const STAGED_Q = `mutation($input: [StagedUploadInput!]!) {
  stagedUploadsCreate(input: $input) {
    stagedTargets { url resourceUrl parameters { name value } }
    userErrors { field message }
  }
}`;

async function createUploadTarget(shopDomain, { filename, mimeType, fileSize }) {
  const data = await gql(shopDomain, STAGED_Q, {
    input: [{ resource: 'VIDEO', filename, mimeType, fileSize: String(fileSize), httpMethod: 'POST' }],
  });
  const payload = data && data.stagedUploadsCreate;
  const uerr = userErrorsOf(payload);
  if (uerr) throw uerr;
  const t = payload && payload.stagedTargets && payload.stagedTargets[0];
  if (!t || !t.url || !t.resourceUrl) throw new Error('Shopify did not return an upload address');
  return { url: t.url, resourceUrl: t.resourceUrl, parameters: t.parameters || [] };
}

const FILE_CREATE_Q = `mutation($files: [FileCreateInput!]!) {
  fileCreate(files: $files) {
    files { id fileStatus }
    userErrors { field message }
  }
}`;

async function createVideoFile(shopDomain, resourceUrl, alt) {
  const data = await gql(shopDomain, FILE_CREATE_Q, {
    files: [{ originalSource: resourceUrl, contentType: 'VIDEO', alt: String(alt || 'Shoppable reel').slice(0, 120) }],
  });
  const payload = data && data.fileCreate;
  const uerr = userErrorsOf(payload);
  if (uerr) throw uerr;
  const f = payload && payload.files && payload.files[0];
  if (!f || !f.id) throw new Error('Shopify did not save the video');
  return { fileId: f.id };
}

/** Sends the file to the staged address: Shopify's own fields first, the file last. Read from disk in pieces. */
async function uploadToTarget(target, file, { mimeType, signal }) {
  const form = new FormData();
  for (const p of target.parameters) form.append(p.name, p.value);
  form.append('file', await fs.openAsBlob(file, { type: mimeType }), FILE_NAMES[mimeType]);
  const res = await fetch(target.url, { method: 'POST', body: form, redirect: 'error', signal })
    .catch((err) => { throw signal.aborted ? asCopyError(err, signal) : copyError('upload', (err.cause && err.cause.code) || 'error'); });
  if (res.body) await res.body.cancel().catch(() => {});
  if (!res.ok) throw copyError('upload', `HTTP ${res.status}`);
}

let copies = 0;

/**
 * Copies a video from an outside link into Shopify Files. fileCreate only takes a staged upload address for
 * videos, never the link itself (phase 134). The temp file is always deleted.
 */
async function importVideo(shopDomain, link, alt) {
  if (copies >= MAX_COPIES) throw copyError('busy');
  copies += 1;
  const signal = AbortSignal.timeout(COPY_TIMEOUT_MS);
  let dir = '';
  try {
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ccf-reel-'));
    const file = path.join(dir, 'video');
    const { size, mimeType } = await downloadVideo(link, file, { maxBytes: MAX_BYTES, signal });
    const target = await createUploadTarget(shopDomain, { filename: FILE_NAMES[mimeType], mimeType, fileSize: size });
    await uploadToTarget(target, file, { mimeType, signal });
    return await createVideoFile(shopDomain, target.resourceUrl, alt);
  } finally {
    copies -= 1;
    if (dir) await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const STATUS_Q = `query($id: ID!) {
  node(id: $id) {
    ... on Video {
      id fileStatus duration
      preview { image { url } }
      sources { url mimeType height width }
    }
  }
}`;

/** Picks the best mp4 for phones: the tallest source up to 1280 px, else any mp4, else the first. */
function pickSource(sources) {
  const list = (sources || []).filter((s) => s && s.url);
  const mp4 = list.filter((s) => /mp4/i.test(s.mimeType || ''));
  const pool = mp4.length ? mp4 : list;
  const fit = pool.filter((s) => !s.height || s.height <= 1280).sort((a, b) => (b.height || 0) - (a.height || 0));
  return (fit[0] || pool[0] || null);
}

async function videoStatus(shopDomain, fileId) {
  const data = await gql(shopDomain, STATUS_Q, { id: fileId });
  const node = data && data.node;
  if (!node) return { status: 'failed' };
  if (node.fileStatus === 'FAILED') return { status: 'failed' };
  const src = pickSource(node.sources);
  if (node.fileStatus !== 'READY' || !src) return { status: 'processing' };
  return {
    status: 'ready',
    videoUrl: src.url,
    posterUrl: (node.preview && node.preview.image && node.preview.image.url) || '',
    durationSec: node.duration ? Math.round(Number(node.duration) / 1000) : null,
  };
}

const DELETE_Q = `mutation($ids: [ID!]!) { fileDelete(fileIds: $ids) { deletedFileIds userErrors { message } } }`;

async function deleteFile(shopDomain, fileId) {
  const data = await gql(shopDomain, DELETE_Q, { ids: [fileId] });
  const uerr = userErrorsOf(data && data.fileDelete);
  if (uerr) throw uerr;
  return true;
}

const PRODUCTS_Q = `query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Product {
      id title handle status
      featuredImage { url }
      variants(first: 50) { nodes { id title availableForSale price compareAtPrice } }
    }
  }
}`;

// Product data for the storefront, cached per shop + id list for a minute.
const productCache = new Map();
const PRODUCT_TTL_MS = 60 * 1000;

function publicProduct(p) {
  const variants = ((p.variants && p.variants.nodes) || []).map((v) => ({
    id: String(v.id).split('/').pop(),
    title: v.title,
    available: v.availableForSale === true,
    price: v.price,
    compareAtPrice: v.compareAtPrice || null,
  }));
  return {
    id: String(p.id).split('/').pop(),
    title: p.title,
    handle: p.handle,
    image: (p.featuredImage && p.featuredImage.url) || '',
    variants,
  };
}

/** Map of numeric id -> public product for active products only. */
async function productsForReels(shopDomain, productIds) {
  const ids = [...new Set(productIds.map(String))].slice(0, 250);
  const out = new Map();
  if (!ids.length) return out;
  const key = `${shopDomain}|${ids.slice().sort().join(',')}`;
  const hit = productCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  const data = await gql(shopDomain, PRODUCTS_Q, { ids: ids.map((id) => `gid://shopify/Product/${id}`) });
  for (const p of (data && data.nodes) || []) {
    if (p && p.id && p.status === 'ACTIVE') out.set(String(p.id).split('/').pop(), publicProduct(p));
  }
  if (productCache.size > 500) productCache.clear();
  productCache.set(key, { data: out, expiresAt: Date.now() + PRODUCT_TTL_MS });
  return out;
}

module.exports = {
  createUploadTarget, createVideoFile, importVideo, videoStatus, deleteFile, productsForReels,
  PermissionError, pickSource, publicProduct, _productCache: productCache,
};
