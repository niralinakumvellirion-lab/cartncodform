'use strict';

// One backend, many Shopify apps: the main app (env SHOPIFY_API_KEY / SHOPIFY_API_SECRET) plus
// early-access custom-distribution apps (models/BetaApp.js), one per store.
//
// Beta apps are held in memory (loaded at boot and every 60 s) so every signature check stays
// synchronous. Secrets are encrypted at rest with APP_CREDENTIALS_KEY (32 bytes, hex or base64).
// Never log a secret.

const crypto = require('crypto');

const REFRESH_MS = 60 * 1000;

let byClientId = new Map();
let byShop = new Map();
let refreshTimer = null;

function mainApp() {
  const { APP_HANDLE } = require('./appHandle');
  return {
    code: null,
    clientId: process.env.SHOPIFY_API_KEY || '',
    secret: process.env.SHOPIFY_API_SECRET || '',
    handle: APP_HANDLE,
    shopDomain: null,
  };
}

function encryptionKey() {
  const raw = (process.env.APP_CREDENTIALS_KEY || '').trim();
  if (!raw) return null;
  const buf = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  return buf.length === 32 ? buf : null;
}

function encryptSecret(plain) {
  const key = encryptionKey();
  if (!key) throw new Error('APP_CREDENTIALS_KEY is missing or not 32 bytes');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

// Returns the plain secret, or null when it cannot be decrypted (wrong/missing key, bad data).
function decryptSecret(enc) {
  const key = encryptionKey();
  if (!key || typeof enc !== 'string') return null;
  const parts = enc.split('.');
  if (parts.length !== 3) return null;
  try {
    const [iv, tag, data] = parts.map((p) => Buffer.from(p, 'base64'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function normShop(shop) {
  return typeof shop === 'string' ? shop.trim().toLowerCase() : '';
}

/** Replace the in-memory beta apps. Each entry: { code, clientId, secret, shopDomain, appHandle }. */
function setBetaApps(list) {
  const nextById = new Map();
  const nextByShop = new Map();
  const mainId = process.env.SHOPIFY_API_KEY || '';
  for (const a of list || []) {
    if (!a || !a.clientId || !a.secret || !a.shopDomain) continue;
    if (a.clientId === mainId) continue; // the main app is never overridden
    const app = {
      code: a.code || null,
      clientId: a.clientId,
      secret: a.secret,
      handle: a.appHandle || null,
      shopDomain: normShop(a.shopDomain),
    };
    nextById.set(app.clientId, app);
    nextByShop.set(app.shopDomain, app);
  }
  byClientId = nextById;
  byShop = nextByShop;
}

/** Load active beta apps from Mongo into memory. Returns how many loaded. Never throws. */
async function loadBetaApps() {
  try {
    const BetaApp = require('../models/BetaApp');
    const docs = await BetaApp.find({ active: true }).lean();
    if (docs.length && !encryptionKey()) {
      console.warn('[apps] APP_CREDENTIALS_KEY is not set; early-access apps are ignored');
      setBetaApps([]);
      return 0;
    }
    const list = [];
    for (const d of docs) {
      const secret = decryptSecret(d.secretEnc);
      if (!secret) {
        console.warn(`[apps] could not decrypt the secret for ${d.code}; skipped`);
        continue;
      }
      list.push({ ...d, secret });
    }
    setBetaApps(list);
    return list.length;
  } catch (err) {
    console.error('[apps] loading early-access apps failed:', err.message);
    return byClientId.size;
  }
}

function startBetaAppRefresh() {
  if (refreshTimer) return;
  loadBetaApps();
  refreshTimer = setInterval(loadBetaApps, REFRESH_MS);
  if (refreshTimer.unref) refreshTimer.unref();
}

/** The app with this client ID: the main app, a beta app, or null. */
function appForClientId(clientId) {
  if (!clientId) return null;
  const main = mainApp();
  if (main.clientId && clientId === main.clientId) return main;
  return byClientId.get(clientId) || null;
}

/** The beta app installed on this shop, or null. */
function betaAppForShop(shop) {
  return byShop.get(normShop(shop)) || null;
}

/** The app this shop talks to: its beta app if it has one, otherwise the main app. */
function appForShop(shop) {
  return betaAppForShop(shop) || mainApp();
}

/**
 * Secrets a request from this shop may be signed with: its beta app's secret (if any) and the main
 * app's secret (kept so a seller who moves to the public app still verifies). No empty strings.
 */
function secretsForShop(shop) {
  const out = [];
  const beta = betaAppForShop(shop);
  if (beta && beta.secret) out.push(beta.secret);
  const main = mainApp();
  if (main.secret) out.push(main.secret);
  return out;
}

/** True when APP_CREDENTIALS_KEY is set and usable (secrets can be saved). */
function hasEncryptionKey() {
  return !!encryptionKey();
}

module.exports = {
  mainApp,
  hasEncryptionKey,
  encryptSecret,
  decryptSecret,
  setBetaApps,
  loadBetaApps,
  startBetaAppRefresh,
  appForClientId,
  appForShop,
  betaAppForShop,
  secretsForShop,
};
