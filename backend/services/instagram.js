'use strict';

/**
 * Instagram API with Unified Login (phase 132; phase 127 used the old Instagram Login, which new Meta apps
 * cannot have). The seller connects their own Instagram professional (Business or Creator) account; we list
 * their reels and import the ones they pick into Shopify Files.
 * Needs INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET (the Meta app's ID and secret) and INSTAGRAM_CONFIG_ID (its
 * Facebook Login for Business configuration), with the redirect URI below saved in that app.
 * Never log a token, a code or a callback address.
 */

const InstagramAccount = require('../models/InstagramAccount');
const { instagramAuthUrl, sharedAccounts, signState } = require('../utils/reelSources');
const { validationError } = require('../utils/reels');

const GRAPH = 'https://graph.facebook.com';
const MEDIA_FIELDS = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp';
const TIMEOUT_MS = 15000;

function apiVersion() {
  const v = String(process.env.INSTAGRAM_GRAPH_VERSION || '').trim();
  return /^v\d+\.\d+$/.test(v) ? v : 'v27.0';
}

function config() {
  const appId = String(process.env.INSTAGRAM_APP_ID || '').trim();
  const appSecret = String(process.env.INSTAGRAM_APP_SECRET || '').trim();
  const configId = String(process.env.INSTAGRAM_CONFIG_ID || '').trim();
  const base = (process.env.BACKEND_URL || 'https://api.shopireachboost.com').replace(/\/+$/, '');
  return {
    appId, appSecret, configId, redirectUri: `${base}/api/instagram/callback`, configured: !!(appId && appSecret && configId),
  };
}

function stateSecret() {
  return process.env.SHOPIFY_API_SECRET || '';
}

function connectUrl(shop) {
  const c = config();
  if (!c.configured) return null;
  return instagramAuthUrl({
    appId: c.appId, configId: c.configId, redirectUri: c.redirectUri, state: signState(shop, stateSecret()),
  });
}

/** Meta's error text, safe to log: links, long codes and long numbers are hidden. */
function safeText(value) {
  return String(value || '')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/\d{7,}/g, '[number]')
    .replace(/[\w|%-]{25,}/g, '[hidden]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/**
 * GET graph.facebook.com. Throws an Error with `code` (Meta's), `expired` (190: the token was revoked, ran out,
 * or the account moved to another business portfolio) and `lostAccess` (10, 200-299: permission taken away).
 */
async function graphGet(path, params, token) {
  const q = new URLSearchParams(params);
  const res = await fetch(`${GRAPH}/${apiVersion()}/${path}?${q.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = (json.error && typeof json.error === 'object') ? json.error : {};
    const code = Number(e.code) || 0;
    const label = code ? `${code}${e.error_subcode ? `/${e.error_subcode}` : ''}` : `HTTP ${res.status}`;
    const err = new Error(`Meta error ${label}: ${safeText(e.message) || 'request failed'}`);
    err.status = res.status;
    err.code = code;
    err.expired = code === 190;
    err.lostAccess = code === 10 || (code >= 200 && code <= 299);
    throw err;
  }
  return json;
}

/** code -> system user token -> the Instagram accounts the seller shared. Throws `noAccount` when there are none. */
async function exchangeCode(code) {
  const c = config();
  // redirect_uri must be the one the login started with (Meta: Manually Build a Login Flow).
  const t = await graphGet('oauth/access_token', {
    client_id: c.appId, client_secret: c.appSecret, redirect_uri: c.redirectUri, code,
  });
  if (!t.access_token) throw new Error('Meta sent no access token');
  // /me is the system user here, never the Instagram account.
  const list = await graphGet('me/assigned_instagram_accounts', { fields: 'id,username', limit: '50' }, t.access_token);
  const accounts = sharedAccounts(list.data);
  if (!accounts.length) {
    const err = new Error('No Instagram account was shared');
    err.noAccount = true;
    throw err;
  }
  const seconds = Number(t.expires_in);
  return {
    accessToken: t.access_token,
    // No expires_in: the token lasts until the seller removes the app (set in the configuration).
    expiresAt: seconds > 0 ? new Date(Date.now() + seconds * 1000) : null,
    igUserId: accounts[0].id,
    username: accounts[0].username,
    accounts,
  };
}

async function saveAccount(shop, data) {
  await InstagramAccount.findOneAndUpdate(
    { shopDomain: shop },
    { $set: {
      igUserId: data.igUserId, username: data.username, accounts: data.accounts,
      accessToken: data.accessToken, expiresAt: data.expiresAt,
    } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

function isExpired(acc) {
  return !!(acc.expiresAt && new Date(acc.expiresAt).getTime() < Date.now());
}

function accountsOf(acc) {
  return acc.accounts && acc.accounts.length
    ? acc.accounts.map((a) => ({ id: a.id, username: a.username }))
    : [{ id: acc.igUserId, username: acc.username }];
}

/** The saved connection with a usable token. Throws `notConnected`. */
async function accountFor(shop) {
  const acc = await InstagramAccount.findOne({ shopDomain: shop });
  if (!acc || !acc.accessToken || isExpired(acc)) {
    const err = new Error('Connect your Instagram account first.');
    err.notConnected = true;
    throw err;
  }
  return acc;
}

async function status(shop) {
  const c = config();
  const acc = await InstagramAccount.findOne({ shopDomain: shop }).select('igUserId username accounts expiresAt').lean();
  const expired = !!acc && isExpired(acc);
  return {
    configured: c.configured,
    connected: !!acc && !expired,
    expired,
    username: acc ? acc.username : '',
    accounts: acc && !expired ? accountsOf(acc) : [],
  };
}

async function disconnect(shop) {
  await InstagramAccount.deleteOne({ shopDomain: shop });
}

/** One page (up to 24) of a shared account's media: the first account, or the one asked for. */
async function listMedia(shop, { after, account } = {}) {
  const acc = await accountFor(shop);
  const accounts = accountsOf(acc);
  const picked = account ? accounts.find((a) => a.id === String(account)) : accounts[0];
  if (!picked) throw validationError('Pick one of your Instagram accounts.', 'account');
  const params = { fields: MEDIA_FIELDS, limit: '24' };
  if (after && /^[A-Za-z0-9_=-]{1,400}$/.test(after)) params.after = after;
  const data = await graphGet(`${picked.id}/media`, params, acc.accessToken);
  return {
    items: Array.isArray(data.data) ? data.data : [],
    // `next` holds the token, so only the cursor leaves this file. No `next` means this is the last page.
    after: (data.paging && data.paging.next && data.paging.cursors && data.paging.cursors.after) || null,
  };
}

/** One media item, read with the store's own token (Meta refuses media the seller did not share). */
async function getMedia(shop, mediaId) {
  if (!/^\d{1,30}$/.test(String(mediaId))) throw new Error('Bad media id');
  const acc = await accountFor(shop);
  return graphGet(String(mediaId), { fields: MEDIA_FIELDS }, acc.accessToken);
}

module.exports = {
  config, connectUrl, exchangeCode, saveAccount, status, disconnect, listMedia, getMedia, stateSecret, safeText,
};
