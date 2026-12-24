'use strict';

/**
 * Phase 161 — the storefront of a store without a plan (utils/plans.hasNoPlan). Mounted on /apps/cartncodform
 * before the feature routes: each feature answers exactly as when the seller switched it off, which the theme
 * extension already understands, so every block hides itself.
 *
 * Not here, because they check it themselves: the COD form and its orders (utils/codSwitch.isCodOff), Partial COD,
 * the prepaid offer, phone OTP and the game (the 'none' plan has none of them), push sign-ups (limit 0) and the
 * order tracking page (services/orderTracking.liveStore).
 */
const { verifyProxySignature } = require('../utils/shopify');
const { planOff } = require('../utils/planUsage');
const { publicOffer } = require('../utils/offers');

const settingsOff = (utils) => () => ({ body: { ok: true, settings: { ...require(utils).publicSettings(null), enabled: false } } });
const refused = (error) => () => ({ status: 404, body: { ok: false, error } });
const reviewsRefused = () => ({ status: 403, body: { ok: false, error: 'REVIEWS_OFF', message: 'This store is not taking reviews right now.' } });

const OFF = {
  'GET /popup-config': () => ({ body: { popup: { enabled: false }, themeColor: '', googleSignIn: false, mobilePopup: {} } }),
  'GET /discount-config': () => ({ body: {
    popupEnabled: false,
    pushDiscount: { enabled: false, percentage: 0 },
    emailDiscount: { enabled: false, percentage: 0 },
    phoneDiscount: { enabled: false, percentage: 0 },
    bothDiscount: { enabled: false, percentage: 0 },
    offerHeadline: '',
    whatsappCapture: { enabled: false },
    unlock: { enabled: false, headline: '', stackWithOffers: true },
    birthdayCapture: { popup: { enabled: false }, banner: { enabled: false }, postOrder: { enabled: false }, productPage: { enabled: false } },
    birthdayDiscount: { enabled: false },
    quantityTiers: publicOffer(null),
    popupCopy: {},
  } }),
  'POST /generate-discount': () => ({ body: { code: null, error: 'Discounts are off' } }),
  'POST /birthday': () => ({ status: 403, body: { ok: false, error: 'Birthday capture not enabled' } }),
  'GET /restock/config': settingsOff('../utils/restock'),
  'POST /restock/subscribe': refused('Back in stock alerts are off'),
  'GET /price-drop/config': settingsOff('../utils/priceDrop'),
  'POST /price-drop/subscribe': refused('Price drop alerts are off'),
  'GET /size-finder/config': settingsOff('../utils/sizeFinder'),
  'POST /size-finder/recommend': refused('Size finder is off'),
  'GET /size-finder/tryon': () => ({ body: { ok: true, images: [] } }),
  'GET /sticky-cart/config': () => ({ body: { ok: true, enabled: false } }),
  'GET /pincode-checker/config': () => ({ body: { ok: true, enabled: false } }),
  'POST /pincode-checker/check': () => ({ status: 404, body: { ok: false, enabled: false } }),
  'GET /reels': () => ({ body: { ok: true, config: { ...require('../utils/reels').configWithDefaults(null), enabled: false }, reels: [] } }),
  'GET /reviews': () => ({ body: { ok: false, off: true } }),
  'POST /reviews': reviewsRefused,
  'POST /reviews/photo': reviewsRefused,
};

async function noPlanStorefront(req, res, next) {
  const off = OFF[`${req.method} ${req.path.replace(/\/+$/, '')}`];
  // A request that Shopify did not sign is refused by the route itself.
  if (!off || !verifyProxySignature(req.query)) return next();
  if (!(await planOff(req.query.shop))) return next();
  const { status = 200, body } = off();
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(status).json(body);
}

module.exports = noPlanStorefront;
