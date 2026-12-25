'use strict';

/**
 * Phase 144 — the shopper's tracking page, through the App Proxy (public):
 *   GET  /apps/cartncodform/track          the page (Liquid, so Shopify puts it inside the store's theme)
 *   POST /apps/cartncodform/track/lookup   { order, phone } → services/orderTracking.lookup
 *                                          { key } → lookupByLink (phase 182)
 * ?k=<code> (phase 182, the button in the WhatsApp order message) opens the page on that order, also while the
 * page itself is turned off.
 * The page itself never holds order data. The phone is only taken from a POST body, nothing is cached, and
 * neither the phone nor the order number is logged. Turned off, both refuse.
 */

const express = require('express');
const { strictProxyShop, proxyBase, visitorAddress } = require('../utils/proxyGuard');
const { trackingLiquid, offLiquid } = require('../utils/trackingPage');
const tracking = require('../services/orderTracking');
const orderLink = require('../utils/orderLink');

const router = express.Router();

/** The order id of a code we signed for this shop, or null. */
function linkedOrder(shop, code) {
  const link = orderLink.verify(code);
  return link && link.shop === shop ? link.orderId : null;
}

router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  req.trackShop = strictProxyShop(req.query);
  if (!req.trackShop) return res.status(401).json({ ok: false, error: 'signature' });
  return next();
});

router.get('/', async (req, res) => {
  const liquid = (status, body) => res.status(status).set('Content-Type', 'application/liquid; charset=utf-8').send(body);
  try {
    const key = linkedOrder(req.trackShop, req.query.k) ? req.query.k : '';
    const live = await tracking.liveStore(req.trackShop, { evenIfOff: !!key });
    if (!live) return liquid(404, offLiquid());
    return liquid(200, trackingLiquid({ base: proxyBase(req.query), settings: live.settings, key }));
  } catch (err) {
    console.error('[order-tracking] page error:', err.message);
    return liquid(500, offLiquid());
  }
});

router.post('/lookup', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    const orderId = body.key ? linkedOrder(req.trackShop, body.key) : null;
    const out = orderId
      ? await tracking.lookupByLink(req.trackShop, orderId)
      : await tracking.lookup(req.trackShop, { order: body.order, phone: body.phone }, visitorAddress(req));
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error(`[order-tracking] ${req.trackShop}: lookup error (${err.name || 'error'})`);
    return res.status(503).json({ ok: false, error: 'busy', message: 'Could not check your order right now. Please try again in a minute.' });
  }
});

module.exports = router;
