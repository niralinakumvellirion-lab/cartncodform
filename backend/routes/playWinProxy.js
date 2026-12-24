'use strict';

/**
 * "Play & win" game — storefront side, through the App Proxy:
 *   GET  /apps/cartncodform/game/config                       public settings ({ enabled:false } when off)
 *   POST /apps/cartncodform/game/start   { sessionId }         -> { roundId, duration, playsLeft }
 *   POST /apps/cartncodform/game/finish  { sessionId, roundId, score } -> { score, percent }
 *   POST /apps/cartncodform/game/claim   { sessionId, roundId, email, consent } -> { code, percent, expiresAt }
 * The App Proxy signature is hard-enforced; `shop` comes from the signed query. Emails are never logged.
 */

const express = require('express');
const { verifyProxySignature } = require('../utils/shopify');
const { markWidgetSeen } = require('../utils/widgetSeen');
const { storefrontConfig, startRound, finishRound, claimCode } = require('../utils/playWin');

const router = express.Router();

function guard(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (!verifyProxySignature(req.query)) {
    console.warn('[game-proxy] invalid or missing App Proxy signature - rejecting');
    return res.status(403).json({ ok: false, error: 'Invalid signature' });
  }
  const shop = String(req.query.shop || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) return res.status(400).json({ ok: false, error: 'Bad shop' });
  req.shop = shop;
  return next();
}

const body = (req) => (req.body && typeof req.body === 'object' ? req.body : {});

function send(res, result) {
  return res.status(result.status).json(result.body);
}

router.get('/config', guard, async (req, res) => {
  markWidgetSeen(req.shop, 'game'); // phase 168
  try {
    return res.json({ ok: true, ...(await storefrontConfig(req.shop)) });
  } catch (err) {
    console.error('[game-proxy] config error:', err.message);
    return res.json({ ok: true, enabled: false });
  }
});

router.post('/start', guard, async (req, res) => {
  try {
    return send(res, await startRound({ shop: req.shop, sessionId: body(req).sessionId, level: body(req).level }));
  } catch (err) {
    console.error('[game-proxy] start error:', err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again.' });
  }
});

router.post('/finish', guard, async (req, res) => {
  const b = body(req);
  try {
    return send(res, await finishRound({ shop: req.shop, sessionId: b.sessionId, roundId: b.roundId, score: b.score, pick: b.pick }));
  } catch (err) {
    console.error('[game-proxy] finish error:', err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again.' });
  }
});

router.post('/claim', guard, async (req, res) => {
  const b = body(req);
  try {
    return send(res, await claimCode({
      shop: req.shop, sessionId: b.sessionId, roundId: b.roundId, email: b.email, consent: b.consent,
    }));
  } catch (err) {
    console.error('[game-proxy] claim error:', err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
