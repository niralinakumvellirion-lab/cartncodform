'use strict';

/**
 * Phase 182 — where the buttons under the WhatsApp order message land (public, utils/orderLink.js):
 *   GET /go/track/:code   the store's tracking page, open on that order
 *   GET /go/item/:code    the product's page, or the store when it is gone
 * Only a code we signed is sent on, and only to that store's own address. Codes are never logged.
 * Phase 195: an order's link also tells the store whose message it was (utils/visitLink.js).
 */
const express = require('express');
const orderLink = require('../utils/orderLink');
const visitLink = require('../utils/visitLink');
const { productHandle } = require('../services/orderTracking');

const router = express.Router();

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const badLink = (res) => res.status(404).type('html').send(
  '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Link not found</title></head>'
  + '<body style="margin:0;padding:80px 24px;text-align:center;font:17px/1.5 -apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;color:#1A1A1A">'
  + '<h1 style="margin:0 0 8px;font-size:24px">This link does not work</h1><p style="margin:0">Open the message again and tap the button there.</p></body></html>',
);

/** The store's page, marked with whose message was opened. */
const send = (res, link, path = '') => res.redirect(302, visitLink.mark(`https://${link.shop}/${path}`, link));

router.get('/track/:code', (req, res) => {
  const link = orderLink.verify(req.params.code);
  if (!link) return badLink(res);
  return send(res, link, `apps/cartncodform/track${link.orderId ? `?k=${req.params.code}` : ''}`);
});

// Phase 186: "Use my offer" under an offer's message.
router.get('/offer/:code', (req, res) => {
  const link = orderLink.verify(req.params.code);
  if (!link) return badLink(res);
  return send(res, link, link.orderId ? `apps/cartncodform/offer?k=${req.params.code}` : '');
});

router.get('/item/:code', async (req, res) => {
  const link = orderLink.verify(req.params.code);
  if (!link) return badLink(res);
  const handle = link.productId ? await productHandle(link.shop, link.productId) : null;
  return send(res, link, handle ? `products/${encodeURIComponent(handle)}` : '');
});

module.exports = router;
