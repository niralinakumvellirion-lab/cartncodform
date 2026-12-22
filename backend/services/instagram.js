'use strict';

/**
 * Instagram API with Instagram Login (phase 127). The seller connects their own Instagram professional
 * (Business or Creator) account; we list their reels and import the ones they pick into Shopify Files.
 * Needs INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET (Meta app > Instagram > API setup with Instagram login)
 * and the redirect URI below registered in that app. Never log a token or a code.
 */

const InstagramAccount = require('../models/InstagramAccount');
const { instagramAuthUrl, signState } = require('../utils/reelSources');

const GRAPH = 'https://graph.instagram.com';
const API_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || 'v22.0';
const MEDIA_FIELDS = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp';
const REFRESH_BEFORE_MS = 7 * 24 * 60 * 60 * 1000; // refresh a long-lived token in its last week

function config() {
  const appId = process.env.INSTAGRAM_APP_ID || '';
  const appSecret = process.env.INSTAGRAM_APP_SECRET || '';
  const base = (process.env.BACKEND_URL || 'https://api.shopireachboost.com').replace(/\/+$/, '');
  return { appId, appSecret, redirectUri: `${base}/api/instagram/callback`, configured: !!(appId && appSecret) };
}

function stateSecret() {
  return process.env.SHOPIFY_API_SECRET || '';
}

function connectUrl(shop) {
  const c = config();
  if (!c.configured) return null;
  return instagramAuthUrl({ appId: c.appId, redirectUri: c.redirectUri, state: signState(shop, stateSecret()) });
}

async function readJson(res) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error || json.error_message) {
    const msg = (json.error && (json.error.message || json.error)) || json.error_message || `Instagram error ${res.status}`;
    const err = new Error(typeof msg === 'string' ? msg : 'Instagram error');
    err.status = res.status;
    err.expired = res.status === 190 || (json.error && json.error.code === 190);
    throw err;
  }
  return json;
}

/** code -> short-lived token -> long-lived token (60 days) -> profile. */
async function exchangeCode(code) {
  const c = config();
  const form = new URLSearchParams({
    client_id: c.appId, client_secret: c.appSecret, grant_type: 'authorization_code', redirect_uri: c.redirectUri, code,
  });
  const short = await readJson(await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form }));
  const longQ = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: c.appSecret, access_token: short.access_token });
  const long = await readJson(await fetch(`${GRAPH}/access_token?${longQ.toString()}`));
  const meQ = new URLSearchParams({ fields: 'user_id,username', access_token: long.access_token });
  const me = await readJson(await fetch(`${GRAPH}/${API_VERSION}/me?${meQ.toString()}`));
  return {
    accessToken: long.access_token,
    expiresAt: long.expires_in ? new Date(Date.now() + Number(long.expires_in) * 1000) : null,
    igUserId: String(me.user_id || me.id || short.user_id || ''),
    username: String(me.username || ''),
  };
}

async function saveAccount(shop, data) {
  await InstagramAccount.findOneAndUpdate(
    { shopDomain: shop },
    { $set: { igUserId: data.igUserId, username: data.username, accessToken: data.accessToken, expiresAt: data.expiresAt } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

/** The account with a usable token (refreshed when close to expiry), or null. */
async function accountFor(shop) {
  const acc = await InstagramAccount.findOne({ shopDomain: shop });
  if (!acc || !acc.accessToken) return null;
  if (acc.expiresAt && acc.expiresAt.getTime() < Date.now()) return null;
  if (acc.expiresAt && acc.expiresAt.getTime() - Date.now() < REFRESH_BEFORE_MS) {
    try {
      const q = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: acc.accessToken });
      const r = await readJson(await fetch(`${GRAPH}/refresh_access_token?${q.toString()}`));
      acc.accessToken = r.access_token;
      acc.expiresAt = r.expires_in ? new Date(Date.now() + Number(r.expires_in) * 1000) : acc.expiresAt;
      await acc.save();
    } catch (err) {
      console.warn('[instagram] token refresh failed:', err && err.message);
    }
  }
  return acc;
}

async function status(shop) {
  const c = config();
  const acc = await InstagramAccount.findOne({ shopDomain: shop }).select('username expiresAt').lean();
  const expired = !!(acc && acc.expiresAt && new Date(acc.expiresAt).getTime() < Date.now());
  return { configured: c.configured, connected: !!acc && !expired, expired, username: acc ? acc.username : '' };
}

async function disconnect(shop) {
  await InstagramAccount.deleteOne({ shopDomain: shop });
}

/** One page (up to 24) of the account's media. */
async function listMedia(shop, after) {
  const acc = await accountFor(shop);
  if (!acc) {
    const err = new Error('Connect your Instagram account first.');
    err.notConnected = true;
    throw err;
  }
  const q = new URLSearchParams({ fields: MEDIA_FIELDS, limit: '24', access_token: acc.accessToken });
  if (after && /^[A-Za-z0-9_=-]{1,400}$/.test(after)) q.set('after', after);
  const data = await readJson(await fetch(`${GRAPH}/${API_VERSION}/me/media?${q.toString()}`));
  return {
    items: Array.isArray(data.data) ? data.data : [],
    after: (data.paging && data.paging.next && data.paging.cursors && data.paging.cursors.after) || null,
  };
}

/** One media item of the connected account (checked to belong to it by fetching with its token). */
async function getMedia(shop, mediaId) {
  const acc = await accountFor(shop);
  if (!acc) {
    const err = new Error('Connect your Instagram account first.');
    err.notConnected = true;
    throw err;
  }
  if (!/^\d{1,30}$/.test(String(mediaId))) throw new Error('Bad media id');
  const q = new URLSearchParams({ fields: MEDIA_FIELDS, access_token: acc.accessToken });
  return readJson(await fetch(`${GRAPH}/${API_VERSION}/${mediaId}?${q.toString()}`));
}

module.exports = { config, connectUrl, exchangeCode, saveAccount, status, disconnect, listMedia, getMedia, stateSecret };
