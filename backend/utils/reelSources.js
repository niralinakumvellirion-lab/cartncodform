'use strict';

/**
 * Reel sources (phase 127): a pasted link (Instagram reel or a direct video file) and Connect Instagram
 * (Instagram API with Unified Login since phase 132).
 * Pure helpers: no database or network.
 */

const crypto = require('crypto');
const { validationError } = require('./reels');

const IG_HOSTS = ['instagram.com', 'www.instagram.com', 'm.instagram.com'];
const SHORTCODE_RE = /^[A-Za-z0-9_-]{5,40}$/;
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)$/i;
const STATE_TTL_MS = 15 * 60 * 1000;

function parseUrl(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s || s.length > 2000) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u;
  } catch {
    return null;
  }
}

/** Instagram reel/post link -> { shortcode, permalink, embedUrl }, or null. */
function parseInstagramReel(raw) {
  const u = parseUrl(raw);
  if (!u || !IG_HOSTS.includes(u.hostname.toLowerCase())) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  // /reel/CODE, /reels/CODE, /p/CODE, /tv/CODE, also /username/reel/CODE
  const i = parts.findIndex((p) => ['reel', 'reels', 'p', 'tv'].includes(p.toLowerCase()));
  if (i === -1 || !parts[i + 1] || !SHORTCODE_RE.test(parts[i + 1])) return null;
  const code = parts[i + 1];
  return {
    shortcode: code,
    permalink: `https://www.instagram.com/reel/${code}/`,
    embedUrl: `https://www.instagram.com/reel/${code}/embed/`,
  };
}

/** True for an Instagram profile link (instagram.com/name) — not a reel. */
function isInstagramProfile(raw) {
  const u = parseUrl(raw);
  if (!u || !IG_HOSTS.includes(u.hostname.toLowerCase())) return false;
  const parts = u.pathname.split('/').filter(Boolean);
  return parts.length === 1 && /^[A-Za-z0-9._]{1,30}$/.test(parts[0]);
}

/**
 * A direct video file link Shopify can download, or null. Dropbox share links are switched to the raw
 * file; Google Drive "file/d/<id>" links to the download link.
 */
function directVideoUrl(raw) {
  const u = parseUrl(raw);
  if (!u || u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  if (/(^|\.)dropbox\.com$/.test(host)) {
    u.searchParams.delete('dl');
    u.searchParams.set('raw', '1');
    return u.toString();
  }
  if (host === 'drive.google.com') {
    const m = u.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/) || [null, u.searchParams.get('id')];
    if (m[1] && /^[A-Za-z0-9_-]{10,}$/.test(m[1])) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
    return null;
  }
  if (VIDEO_EXT_RE.test(u.pathname)) return u.toString();
  return null;
}

/** What a pasted link is: { kind: 'instagram', ... } | { kind: 'video', url }. Throws a plain-words error. */
function classifyLink(raw) {
  const ig = parseInstagramReel(raw);
  if (ig) return { kind: 'instagram', ...ig };
  if (isInstagramProfile(raw)) {
    throw validationError('That is an Instagram account link. Use Connect Instagram to pick reels from an account, or paste one reel link.', 'url');
  }
  const url = directVideoUrl(raw);
  if (url) return { kind: 'video', url };
  throw validationError('Paste an Instagram reel link, or a direct link to a video file (.mp4).', 'url');
}

// ── Connect Instagram ─────────────────────────────────────────────────────

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** Signed, short-lived state carrying the shop through the Instagram login. */
function signState(shop, secret, now = Date.now()) {
  const body = b64url(JSON.stringify({ s: shop, e: now + STATE_TTL_MS, n: crypto.randomBytes(8).toString('hex') }));
  const sig = b64url(crypto.createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

/** The shop from a valid state, or null. */
function verifyState(state, secret, now = Date.now()) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig || !secret) return null;
  const want = b64url(crypto.createHmac('sha256', secret).update(body).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    if (!data || typeof data.s !== 'string' || !(data.e > now)) return null;
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(data.s)) return null;
    return data.s;
  } catch {
    return null;
  }
}

/**
 * Meta's Unified Login window. The permissions live in the configuration (configId), not here.
 * Meta passes `state` back unchanged. prompt=login always offers both Instagram and Facebook.
 * Same parameters as the link Meta generates for the configuration.
 */
function instagramAuthUrl({ appId, configId, redirectUri, state }) {
  const q = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    redirect_uri: redirectUri,
    response_type: 'code',
    override_default_response_type: 'true',
    display: 'popup',
    prompt: 'login',
    state,
  });
  return `https://www.facebook.com/dialog/oauth?${q.toString()}`;
}

/** /me/assigned_instagram_accounts rows -> [{ id, username }]. */
function sharedAccounts(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && /^\d{1,30}$/.test(String(r.id)))
    .map((r) => ({ id: String(r.id), username: String(r.username || '') }));
}

/** Instagram media item -> what the admin picker shows. Only videos/reels. */
function pickerItem(m, importedIds) {
  if (!m || m.media_type !== 'VIDEO') return null;
  return {
    id: String(m.id),
    caption: String(m.caption || '').slice(0, 200),
    thumbnail: m.thumbnail_url || '',
    permalink: m.permalink || '',
    timestamp: m.timestamp || null,
    imported: importedIds.has(String(m.id)),
  };
}

module.exports = {
  parseInstagramReel, isInstagramProfile, directVideoUrl, classifyLink,
  signState, verifyState, instagramAuthUrl, sharedAccounts, pickerItem, STATE_TTL_MS,
};
