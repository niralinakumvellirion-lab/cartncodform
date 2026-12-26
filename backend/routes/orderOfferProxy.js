'use strict';

/**
 * Phase 186 — "Use my offer" (services/orderOffers), through the App Proxy (public):
 *   GET /apps/cartncodform/offer?k=<code>   k = a code of utils/orderLink
 * On the store's own address, so the page can hand the code to the COD form (localStorage) before Shopify's discount
 * link puts it on the cart and opens the store. An offer that is over opens the store, one that hasn't opened yet the
 * order's tracking page. The codes are never logged.
 */

const express = require('express');
const { strictProxyShop } = require('../utils/proxyGuard');
const orderLink = require('../utils/orderLink');
const { CODE_RE } = require('../utils/visitLink');
const { linkFor } = require('../services/orderOffers');

const router = express.Router();

const jsonInScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Our own marks only: which message brought the shopper here, and whose it was (phase 195). */
const marks = (q) => [['ccf_src', /^(push|email)$/], ['ccf_job', /^[a-f0-9]{24}$/], ['ccf_me', CODE_RE]]
  .filter(([k, re]) => re.test(typeof q[k] === 'string' ? q[k] : '')).map(([k]) => `${k}=${q[k]}`).join('&');

const page = ({ claim, to }) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Your offer</title>
<noscript><meta http-equiv="refresh" content="0;url=${esc(to)}"></noscript></head>
<body style="margin:0;padding:80px 24px;text-align:center;font:17px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1A1A1A">
<a href="${esc(to)}" style="color:inherit">Use my offer</a>
<script>${claim ? `try{localStorage.setItem('ccf_order_offer',JSON.stringify(${jsonInScript(claim)}))}catch(e){}` : ''}location.replace(${jsonInScript(to)});</script></body></html>`;

router.get('/', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const shop = strictProxyShop(req.query);
  if (!shop) return res.status(401).json({ ok: false, error: 'signature' });
  try {
    const link = orderLink.verify(req.query.k);
    const out = link && link.shop === shop ? await linkFor(shop, link.orderId, req.query.k, marks(req.query)) : { to: '/' };
    return res.status(200).type('html').send(page(out));
  } catch (err) {
    console.error(`[offers] link error (${err.name || 'error'})`);
    return res.status(200).type('html').send(page({ to: '/' }));
  }
});

module.exports = router;
