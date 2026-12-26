/**
 * Phase 104 — "Continue with Google" in the storefront sign-up popup.
 *
 * The shopper's browser opens a small window on our own domain:
 *   GET /auth/google/start?shop=&origin=&nonce=&sid=  -> Google's consent screen
 *   GET /auth/google/callback?code=&state=       -> name + email back to the store page
 * One redirect URI on our domain serves every seller's store (custom domains
 * included), so no per-store Google setup. The profile is saved here, on the
 * server, so the seller gets the name and email even if the page closes.
 *
 * Phase 195: `sid` is the visitor's id, so the visit is theirs from the sign-in on, also when they close the popup
 * before its last step. (Google's One Tap box can't be used: it needs every store's own address registered, and
 * proven ours, in our Google client.)
 *
 * Needs SHOPPER_GOOGLE_CLIENT_ID and SHOPPER_GOOGLE_CLIENT_SECRET (own names:
 * GOOGLE_CLIENT_ID is the platform staff login's client); without them the popup
 * never shows the button (popup-config googleSignIn:false) and these routes
 * answer 503. Never logs the email, name or tokens.
 */
const express = require('express');
const crypto = require('crypto');
const Store = require('../models/Store');

const router = express.Router();

const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const NONCE_RE = /^[A-Za-z0-9_-]{8,64}$/;
const SID_RE = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const STATE_MAX_AGE_MS = 10 * 60 * 1000;

// Phase 104b: the shopper sign-in has its own Google client, apart from the
// platform staff login (which owns GOOGLE_CLIENT_ID).
function clientId() { return process.env.SHOPPER_GOOGLE_CLIENT_ID || ''; }
function clientSecret() { return process.env.SHOPPER_GOOGLE_CLIENT_SECRET || ''; }
function googleConfigured() {
  return !!(clientId() && clientSecret());
}

// Phase 104c: Google comes back to the host the shopper's window used
// (api.shopireachboost.com from the storefront), so the redirect URI matches
// the one in the Google client even when BACKEND_URL names another host.
// Always https; a host that doesn't look like one falls back to BACKEND_URL.
const HOST_RE = /^[a-z0-9.-]+(:\d+)?$/i;
function backendUrl(req) {
  const host = String((req.headers && req.headers.host) || '').trim();
  if (HOST_RE.test(host) && !/^(localhost|127\.)/.test(host)) return `https://${host}`;
  return (process.env.BACKEND_URL || `${req.protocol}://${host}`).replace(/\/$/, '');
}

function stateSecret() {
  return process.env.GOOGLE_STATE_SECRET || clientSecret() || process.env.SHOPIFY_API_SECRET || '';
}

// https origin only (no path), as the storefront's window.location.origin.
function cleanOrigin(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:') return null;
    return u.origin;
  } catch (e) {
    return null;
  }
}

function signState(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', stateSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function readState(state, now = Date.now()) {
  const parts = String(state || '').split('.');
  if (parts.length !== 2 || !stateSecret()) return null;
  const want = crypto.createHmac('sha256', stateSecret()).update(parts[0]).digest('base64url');
  const a = Buffer.from(want);
  const b = Buffer.from(parts[1]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!p || !SHOP_RE.test(p.shop || '') || !cleanOrigin(p.origin) || !NONCE_RE.test(p.nonce || '')) return null;
  if (!(Number(p.ts) > 0) || now - Number(p.ts) > STATE_MAX_AGE_MS) return null;
  return p;
}

// Small page that hands the result to the store page and closes itself.
// JSON is escaped so nothing in it can break out of the <script>.
function resultPage(res, origin, data) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const target = JSON.stringify(origin || '*').replace(/</g, '\\u003c');
  res.set('Cache-Control', 'no-store');
  res.type('html').send(
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Signing in</title>' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="font-family:system-ui,sans-serif;text-align:center;padding:40px;color:#374151">' +
    '<p>You can close this window.</p><script>(function(){var d=' + json + ';' +
    'try{if(window.opener){window.opener.postMessage(d,' + target + ');}}catch(e){}' +
    'setTimeout(function(){window.close();},150);})();</script></body></html>'
  );
}

router.get('/start', async (req, res) => {
  if (!googleConfigured()) return res.status(503).send('Google sign-in is not set up.');
  const shop = String(req.query.shop || '').trim().toLowerCase();
  const origin = cleanOrigin(req.query.origin);
  const nonce = String(req.query.nonce || '');
  if (!SHOP_RE.test(shop) || !origin || !NONCE_RE.test(nonce)) return res.status(400).send('Bad request');
  try {
    const store = await Store.findOne({ shopDomain: shop }).select('shopDomain').lean();
    if (!store) return res.status(404).send('Store not found');
  } catch (e) {
    return res.status(500).send('Please try again.');
  }
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: `${backendUrl(req)}/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state: signState({ shop, origin, nonce, ts: Date.now(), ...(SID_RE.test(String(req.query.sid || '')) ? { sid: String(req.query.sid) } : {}) }),
  });
  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/callback', async (req, res) => {
  const st = readState(req.query.state);
  if (!st) return res.status(400).send('This sign-in link has expired. Please try again.');
  const fail = (reason) => resultPage(res, st.origin, { type: 'ccf-google', nonce: st.nonce, ok: false, reason });
  if (!googleConfigured()) return fail('not_configured');
  if (req.query.error || !req.query.code) return fail('cancelled');
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(req.query.code),
        client_id: clientId(),
        client_secret: clientSecret(),
        redirect_uri: `${backendUrl(req)}/auth/google/callback`,
        grant_type: 'authorization_code',
      }).toString(),
    });
    const tokens = await tokenRes.json();
    if (!tokens || !tokens.id_token) return fail('google_error');
    // Google checks the ID token's signature and expiry here.
    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`);
    const info = await infoRes.json();
    if (!info || info.aud !== clientId()) return fail('google_error');
    if (!info.email || String(info.email_verified) !== 'true') return fail('email_not_verified');
    const email = String(info.email).trim().toLowerCase().slice(0, 254);
    const name = String(info.name || [info.given_name, info.family_name].filter(Boolean).join(' ') || '')
      .trim().slice(0, 120);

    try {
      const { upsertProfile } = require('../services/profileService');
      await upsertProfile(
        st.shop,
        { email, phone: null, sessionId: st.sid || null, cartToken: null },
        {
          'channels.email.address': email,
          'channels.email.source': 'google',
          'channels.email.capturedAt': new Date(),
          ...(name ? { name } : {}),
          lastSeenAt: new Date(),
        }
      );
    } catch (err) {
      console.error('[google-signin] profile save failed for', st.shop, err.message);
    }
    return resultPage(res, st.origin, { type: 'ccf-google', nonce: st.nonce, ok: true, email, name });
  } catch (err) {
    console.error('[google-signin] callback failed for', st.shop, err.message);
    return fail('google_error');
  }
});

module.exports = router;
module.exports.googleConfigured = googleConfigured;
module.exports._test = { signState, readState, cleanOrigin };
