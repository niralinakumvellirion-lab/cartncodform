const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

const CodOrder = require('../models/CodOrder');
const Store = require('../models/Store');
const { RULE_FIELDS, offerNeedsDetails } = require('../utils/tiersNeedDetails');
const DiscountConfig = require('../models/DiscountConfig');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const { sendNewCodOrderEmail } = require('../utils/email');
const { sendPushToStore } = require('../utils/pushNotification');
const { isUsableToken } = require('../utils/webPush');
const { verifyProxySignature, refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { refreshStoreCurrency } = require('../utils/storeCurrency');
const { isAtLimit, newSubscriberBlocked, SUBSCRIBER_LIMIT_BODY } = require('../utils/planUsage');
const { PLAN_FIELDS } = require('../utils/plans');
const { isCodOff } = require('../utils/codSwitch');
const { loadDesign, joinLandmark, missingField } = require('../utils/codFormDesign');
const { getFormOffer, offerAllowed: prepaidAllowed, createPrepaidCheckout, resolveProduct } = require('../utils/prepaidOffer');
const prepaidButton = require('../utils/prepaidButton');
const { codOrderMoney } = require('../services/codPricing');
const { markCodFormSeen } = require('../utils/codFormSeen');
const codOtp = require('../utils/codOtp');
const { formBoot: partialCodBoot, liveConfig: partialLiveConfig, computeAdvance, advanceRequired, rateCheck: advanceRateCheck } = require('../utils/partialCod');
const advanceCheckout = require('../services/advanceCheckout');

const { generateDiscount, defaultConfig, publicUnlock } = require('./discounts');
const { resolvePostOrderColors } = require('../utils/postOrderColors');
const { publicOffer, offerForProduct } = require('../utils/offers');
const { loadOffers } = require('../services/offers');
const { borderOfferWords, pickBorderOffer } = require('../utils/borderOffer');
const { resolveProductBoxColors } = require('../utils/productBoxColors');
const { checkCodContact, checkPincode } = require('../utils/codChecks');
const fakeOrderCheck = require('../utils/fakeOrderCheck');
const { codRefusal } = require('../utils/pincodeChecker');

// Phase AR9b: the COD form waits at most this long for Shopify's answer about the store currency.
const FORM_CURRENCY_TIMEOUT_MS = 2500;

/**
 * Escape a string for safe interpolation into HTML text / attribute context.
 */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// verifyProxySignature now lives in utils/shopify.js (shared with routes/discounts.js).

// Serve Firebase SW via App Proxy
// URL: https://cartncod-form.myshopify.com/apps/cartncodform/sw.js
router.get('/sw.js', (req, res) => {
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /sw.js — allowing for now (soft enforcement)');
    // return res.status(403).send('Invalid signature'); // uncomment once confirmed safe
  }

  const swPath = path.join(__dirname, '../public/cartncodform-sw.js');

  if (!fs.existsSync(swPath)) {
    return res.status(404).send('Service worker not found');
  }

  const swContent = fs.readFileSync(swPath, 'utf8');

  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  console.log('[proxy] Served SW, headers set for root scope');
  res.send(swContent);
});

// Phase 170: the public half of the app's push keys. The storefront needs it to ask the browser for a subscription.
router.get('/push-key', async (_req, res) => {
  try {
    const keys = await require('../utils/webPush').getPushKeys();
    if (!keys) return res.status(503).json({ error: 'Push not configured' });
    return res.json({ key: keys.publicKey });
  } catch (err) {
    console.error('[proxy:push-key] Error:', err.message);
    return res.status(500).json({ error: 'Failed to load the push key' });
  }
});

// Health check
router.get('/health', (req, res) => {
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /health — rejecting');
    return res.status(403).json({ error: 'Invalid signature' });
  }

  res.json({ success: true, service: 'ShopiReachBoost AI Proxy' });
});

// Phase 112c: the COD button block is on a page (storefront or theme editor preview) -> "Live on your store".
// Signed App Proxy only; saves a date, nothing else.
router.get('/cod-seen', (req, res) => {
  if (!verifyProxySignature(req.query)) return res.status(403).json({ error: 'Invalid signature' });
  markCodFormSeen(req.query.shop);
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// popup-customizer: the storefront push prompt fetches its appearance config
// from here (same origin as the store, via the App Proxy).
//   https://{shop}/apps/cartncodform/popup-config?shop={shop}
// Signature is HARD-enforced, same as /cod-form.
// popup-style: styleId/styleFields (and popup.mobileStyleOverride) are
// schema fields on the same popup/mobilePopup subdocs returned below, so
// they're already included wholesale here — no change needed in this route
// itself for the storefront to read them.
// ---------------------------------------------------------------------------
router.get('/popup-config', async (req, res) => {
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /popup-config — rejecting');
    return res.status(403).json({ error: 'Invalid signature' });
  }

  try {
    const shop = String(req.query.shop || '').trim().toLowerCase();
    const store = await Store.findOne({ shopDomain: shop }).select('popup mobilePopup themeColor');

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      popup: (store && store.popup) || {},
      // Phase 107: last button colour seen on the store, for "Match my store".
      themeColor: (store && store.themeColor) || '',
      // Phase 104: the popup shows "Continue with Google" only when it is set up.
      googleSignIn: require('./googleSignIn').googleConfigured(),
      mobilePopup: (store && store.mobilePopup) || {},
    });
  } catch (err) {
    console.error('[proxy] GET /popup-config error:', err.message);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(500).json({ popup: {}, mobilePopup: {} });
  }
});

// ---------------------------------------------------------------------------
// discount-feature: the storefront popup fetches which subscribe actions earn
// a discount (enabled flags + %), plus the offer headline.
//   https://{shop}/apps/cartncodform/discount-config?shop={shop}
// Public — the App Proxy signature is the auth (hard-enforced).
// ---------------------------------------------------------------------------
// Phase 101b — the seller's Popup on/off (Store.popup.enabled). A lookup
// problem keeps the popup on rather than breaking the config response.
async function popupEnabledFor(shop) {
  try {
    const s = await Store.findOne({ shopDomain: shop }).select('popup.enabled').lean();
    return !(s && s.popup && s.popup.enabled === false);
  } catch (e) {
    return true;
  }
}
// Phase 108s: shop currency for the popup border's prices.
async function currencyFor(shop) {
  try {
    const s = await Store.findOne({ shopDomain: shop }).select('currencyCode').lean();
    return (s && s.currencyCode) || 'INR';
  } catch (e) {
    return 'INR';
  }
}
// The store fields that decide whether an offer waits for the popup details.
async function popupRuleStoreFor(shop) {
  try {
    return await Store.findOne({ shopDomain: shop }).select(RULE_FIELDS).lean();
  } catch (e) {
    return null;
  }
}

router.get('/discount-config', async (req, res) => {
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /discount-config — rejecting');
    return res.status(403).json({ error: 'Invalid signature' });
  }

  try {
    const shop = String(req.query.shop || '').trim().toLowerCase();
    // Phase 101b: the Popup switch also hides the birthday banner, which reads only this config.
    const [found, popupEnabled, ruleStore, currency] = await Promise.all([
      DiscountConfig.findOne({ shopDomain: shop }).lean(),
      popupEnabledFor(shop),
      popupRuleStoreFor(shop),
      currencyFor(shop),
    ]);
    const doc = found || defaultConfig(shop);
    // Phase 85: the tier widget sends product_id and gets that product's offer (or the all-products offer).
    // An offers problem must not take the popup settings down with it.
    let productOffer = null;
    let allOffers = [];
    try {
      const offers = await loadOffers(shop, found || { offersMigratedAt: true });
      allOffers = offers || [];
      productOffer = offerForProduct(offers, req.query.product_id);
    } catch (offerErr) {
      console.error('[proxy] discount-config offers error:', offerErr.message);
    }

    const slim = (r) => ({
      enabled: !!(r && r.enabled),
      percentage: (r && r.percentage) || 0,
      offerText: String((r && r.offerText) || '').trim().slice(0, 120),
    });
    // phone / both are retired: never let a stale DB value switch them on.
    const off = (r) => ({ enabled: false, percentage: (r && r.percentage) || 0 });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      pushDiscount: slim(doc.pushDiscount),
      emailDiscount: slim(doc.emailDiscount),
      phoneDiscount: off(doc.phoneDiscount),
      bothDiscount: off(doc.bothDiscount),
      offerHeadline: doc.offerHeadline || 'Get a discount on your first order!',
      whatsappCapture: { enabled: !!(doc.whatsappCapture && doc.whatsappCapture.enabled) },
      unlock: publicUnlock(doc),
      popupEnabled,
      birthdayCapture: {
        popup: { enabled: !!(doc.birthdayCapture && doc.birthdayCapture.popup && doc.birthdayCapture.popup.enabled) },
        banner: (function() {
          var bc = (doc.birthdayCapture && doc.birthdayCapture.banner) || {};
          var rawBg = String(bc.bgColor || '');
          return {
            enabled: !!bc.enabled,
            text: String(bc.text || '').slice(0, 120),
            buttonText: String(bc.buttonText || 'Get my gift').slice(0, 40),
            dismissDays: Math.max(1, Math.min(30, Number(bc.dismissDays || 7))),
            bgColor: /^#[0-9A-Fa-f]{6}$/.test(rawBg) ? rawBg : '#3730A3',
            textColor: ['auto', 'white', 'dark'].includes(bc.textColor) ? bc.textColor : 'auto',
            highlight: bc.highlight !== false,
          };
        }()),
        postOrder: { enabled: !!(doc.birthdayCapture && doc.birthdayCapture.postOrder && doc.birthdayCapture.postOrder.enabled) },
        productPage: (function () {
          const pp = (doc.birthdayCapture && doc.birthdayCapture.productPage) || {};
          const bd = doc.birthdayDiscount || {};
          const pct  = String(Number.isFinite(bd.percentage) ? bd.percentage : 15);
          const days = String(Number.isFinite(bd.leadDays)   ? bd.leadDays   : 3);
          function tok(s, def) {
            const v = String(s || '').replace(/[\x00-\x1F\x7F]/g, '').trim();
            return (v || def).replace(/\{pct\}/g, pct).replace(/\{days\}/g, days);
          }
          const copy = pp.copy || {};
          return {
            enabled: !!pp.enabled,
            pct: Number.isFinite(bd.percentage) ? bd.percentage : 15,
            copy: {
              heading:          tok(copy.heading,          'Get {pct}% off on your birthday'),
              sub:              tok(copy.sub,              'Tell us your birthday and we\'ll email you a gift {days} days before.'),
              emailPlaceholder: tok(copy.emailPlaceholder, 'Your email'),
              consent:          tok(copy.consent,          'Email me my birthday offer'),
              button:           tok(copy.button,           'Save my birthday'),
              skip:             tok(copy.skip,             'No thanks'),
              saved:            tok(copy.saved,            'Thanks! Your gift will arrive before your birthday.'),
              error:            tok(copy.error,            'Please select a month and day.'),
              emailError:       tok(copy.emailError,       'Enter a valid email and tick the box.'),
              unlockTitle:      tok(copy.unlockTitle,      'Unlock {pct}% off your birthday gift'),
              openButton:       tok(copy.openButton,       'Open my gift'),
            },
            colors: resolveProductBoxColors({
              accentColor:    pp.accentColor    || '',
              bgColor:        pp.bgColor        || '',
              buttonTextMode: pp.buttonTextMode || 'auto',
              textMode:       pp.textMode       || 'auto',
            }),
          };
        }()),
      },
      birthdayDiscount: {
        enabled: !!(doc.birthdayDiscount && doc.birthdayDiscount.enabled),
        percentage: (doc.birthdayDiscount && doc.birthdayDiscount.percentage) || 15,
        offerText: String((doc.birthdayDiscount && doc.birthdayDiscount.offerText) || '').trim().slice(0, 120),
        consentText: String((doc.birthdayDiscount && doc.birthdayDiscount.consentText) || "We'll use your birthday only to send you a birthday offer.").slice(0, 200),
      },
      quantityTiers: { ...publicOffer(productOffer, allOffers), ...(offerNeedsDetails(productOffer, ruleStore) ? { needsDetails: true } : {}) },
      // Phase 108s: the seller's offer, as the words that move round the popup border.
      borderOffer: borderOfferWords(pickBorderOffer(productOffer, allOffers), currency),
      popupCopy: (function () {
        const pc = doc.popupCopy || {};
        const KEYS = [
          'emailPlaceholder', 'captureButton', 'subscribedTitle', 'subscribedSub',
          'unlockedTitle', 'unlockedSub', 'bdSub', 'bdButton', 'bdSkip',
          'bdOkTitle', 'bdOkSub',
        ];
        const out = {};
        for (const k of KEYS) out[k] = String(pc[k] || '');
        return out;
      }()),
    });
  } catch (err) {
    console.error('[proxy] GET /discount-config error:', err.message);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(500).json({
      pushDiscount: { enabled: false, percentage: 0 },
      emailDiscount: { enabled: false, percentage: 0 },
      phoneDiscount: { enabled: false, percentage: 0 },
      bothDiscount: { enabled: false, percentage: 0 },
      offerHeadline: 'Get a discount on your first order!',
      whatsappCapture: { enabled: false },
      unlock: { enabled: false, headline: '', stackWithOffers: true },
      birthdayCapture: {
        popup: { enabled: false },
        banner: { enabled: false, text: '', buttonText: 'Get my gift', dismissDays: 7, bgColor: '#3730A3', textColor: 'auto', highlight: true },
        postOrder: { enabled: false },
      },
      birthdayDiscount: { enabled: false, percentage: 15, offerText: '', consentText: "We'll use your birthday only to send you a birthday offer." },
      quantityTiers: publicOffer(null),
      popupCopy: { emailPlaceholder: '', captureButton: '', subscribedTitle: '', subscribedSub: '', unlockedTitle: '', unlockedSub: '', bdSub: '', bdButton: '', bdSkip: '', bdOkTitle: '', bdOkSub: '' },
    });
  }
});

// ---------------------------------------------------------------------------
// discount-feature: the popup's Allow handler POSTs here after a successful
// subscribe to mint a Shopify discount code.
//   https://{shop}/apps/cartncodform/generate-discount?shop={shop}
// Body: { action, email?, phone?, sessionId }
// Public — App Proxy signature hard-enforced.
// ---------------------------------------------------------------------------
router.post('/generate-discount', async (req, res) => {
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /generate-discount — rejecting');
    return res.status(403).json({ code: null, error: 'Invalid signature' });
  }

  // Phone / both discounts are retired — only push, email, and whatsapp pass.
  // Rejected before any config lookup or Shopify call.
  const action = String((req.body && req.body.action) || '').trim();
  if (action !== 'push' && action !== 'email' && action !== 'whatsapp' && action !== 'collect') {
    return res.status(400).json({ error: 'Unsupported discount action' });
  }

  try {
    const shop = String(req.query.shop || req.body.shop || '').trim().toLowerCase();
    const ip = (req.headers && req.headers['x-forwarded-for'])
      ? String(req.headers['x-forwarded-for']).split(',')[0].trim()
      : (req.socket && req.socket.remoteAddress) || '';
    const sessionId = (req.body && req.body.sessionId) ? String(req.body.sessionId).trim() : '';
    const result = await generateDiscount(shop, req.body || {}, { ip, sessionId });
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    // Always echo the shop domain so the storefront can build /discount/<code>
    // redirect URLs client-side (result.shop wins when generateDiscount set it).
    return res.json({ shop, ...result });
  } catch (err) {
    console.error('[proxy] POST /generate-discount error:', err.message);
    return res.status(500).json({ code: null, error: 'Failed to generate discount' });
  }
});

// ---------------------------------------------------------------------------
// Phase 89: the tier box reports the theme's button colour (#RRGGBB) so the admin preview
// can use the shop's own colours. Only a colour is stored; nothing about the shopper.
router.post('/theme-color', async (req, res) => {
  if (!verifyProxySignature(req.query)) return res.status(403).json({ error: 'Invalid signature' });
  const shop = String(req.query.shop || '').trim().toLowerCase();
  const color = String((req.body && req.body.color) || '').trim().toUpperCase();
  if (!/^[a-z0-9-]+\.myshopify\.com$/.test(shop) || !/^#[0-9A-F]{6}$/.test(color)) {
    return res.status(400).json({ error: 'Bad colour' });
  }
  try {
    await Store.updateOne({ shopDomain: shop, themeColor: { $ne: color } }, { $set: { themeColor: color } });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true });
  } catch (err) {
    console.error('[proxy] POST /theme-color error:', err.message);
    return res.status(500).json({ error: 'Could not save' });
  }
});

// ---------------------------------------------------------------------------
// Birthday capture — storefront popup POSTs here after the visitor submits
// their birthday in the optional second step.
//   https://{shop}/apps/cartncodform/birthday?shop={shop}
// Body: { month: 1-12, day: 1-31, sessionId }
// Public — App Proxy signature hard-enforced.
// ---------------------------------------------------------------------------
const _bdayRateMap = {};
const _BDAY_RATE_WINDOW = 60 * 1000;
const _BDAY_RATE_LIMIT = 5;
function _bdayRateCheck(ip, shop, sessionId) {
  const key = (ip || '') + '|' + (shop || '') + '|' + (sessionId || '');
  const now = Date.now();
  if (!_bdayRateMap[key]) _bdayRateMap[key] = [];
  _bdayRateMap[key] = _bdayRateMap[key].filter((t) => now - t < _BDAY_RATE_WINDOW);
  if (_bdayRateMap[key].length >= _BDAY_RATE_LIMIT) return false;
  _bdayRateMap[key].push(now);
  return true;
}

// Days-in-month (Feb 29 allowed for leap-year birthdays).
const _BDAY_MAX_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function _isValidBirthday(month, day) {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1) return false;
  return day <= _BDAY_MAX_DAY[month - 1];
}

const _BDAY_SOURCES = ['popup', 'banner', 'post_order', 'thank_you', 'product_page'];
const _EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.post('/birthday', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /birthday — rejecting');
    return res.status(403).json({ ok: false, error: 'Invalid signature' });
  }
  try {
    const shop = String(req.query.shop || (req.body && req.body.shop) || '').trim().toLowerCase();
    const ip = req.headers && req.headers['x-forwarded-for']
      ? String(req.headers['x-forwarded-for']).split(',')[0].trim()
      : (req.socket && req.socket.remoteAddress) || '';
    const sessionId = req.body && req.body.sessionId ? String(req.body.sessionId).trim() : '';
    const phone     = req.body && req.body.phone     ? String(req.body.phone).trim()     : '';

    if (!_bdayRateCheck(ip, shop, sessionId || phone)) {
      return res.status(429).json({ ok: false, error: 'Too many requests' });
    }

    // Whitelist source; anything unknown maps to 'popup'.
    const rawSource = req.body && req.body.source ? String(req.body.source) : '';
    const source = _BDAY_SOURCES.includes(rawSource) ? rawSource : 'popup';

    const config = await DiscountConfig.findOne({ shopDomain: shop }).lean();
    // Gate: at least one birthday capture method must be enabled.
    const bc = config && config.birthdayCapture;
    const anyEnabled = !!(config &&
      ((bc && bc.popup && bc.popup.enabled) ||
       (bc && bc.banner && bc.banner.enabled) ||
       (bc && bc.postOrder && bc.postOrder.enabled) ||
       (bc && bc.productPage && bc.productPage.enabled)));
    if (!anyEnabled) {
      return res.status(403).json({ ok: false, error: 'Birthday capture not enabled' });
    }

    // product_page source requires a valid email and consent=true.
    let emailForProfile = null;
    if (source === 'product_page') {
      const rawEmail = req.body && req.body.email ? String(req.body.email).trim().toLowerCase() : '';
      if (!rawEmail || rawEmail.length > 254 || !_EMAIL_RE.test(rawEmail)) {
        return res.status(400).json({ ok: false, error: 'INVALID_EMAIL', message: 'A valid email address is required.' });
      }
      if (req.body && req.body.consent !== true) {
        return res.status(400).json({ ok: false, error: 'CONSENT_REQUIRED', message: 'Consent is required.' });
      }
      emailForProfile = rawEmail;
    }

    const month = parseInt(req.body && req.body.month, 10);
    const day = parseInt(req.body && req.body.day, 10);
    if (!_isValidBirthday(month, day)) {
      return res.status(400).json({ ok: false, error: 'Invalid birthday' });
    }

    const { upsertProfile } = require('../services/profileService');
    const profileUpdates = {
      'birthday.month': month,
      'birthday.day': day,
      'birthday.capturedAt': new Date(),
      'birthday.source': source,
      lastSeenAt: new Date(),
    };
    if (emailForProfile) {
      const emailTs = new Date();
      profileUpdates['channels.email.address']    = emailForProfile;
      profileUpdates['channels.email.source']     = 'form';
      profileUpdates['channels.email.capturedAt'] = emailTs;
      profileUpdates['channels.email.consentedAt'] = emailTs;
    }
    const profileIdentifiers = {
      phone: phone || null,
      sessionId: sessionId || null,
      ...(emailForProfile ? { email: emailForProfile } : {}),
    };
    const { scheduleBirthdayIfSoon } = require('../services/birthdayOffer');
    upsertProfile(shop, profileIdentifiers, profileUpdates)
      .then((profile) => scheduleBirthdayIfSoon(shop, profile, config))
      .catch(() => {});

    return res.json({ ok: true });
  } catch (err) {
    console.error('[proxy] POST /birthday error:', err.message);
    return res.status(500).json({ ok: false, error: 'Failed to save birthday' });
  }
});

// ---------------------------------------------------------------------------
// COD order form — served from the merchant's own storefront domain via the
// App Proxy:  https://{shop}/apps/cartncodform/cod-form?productName=..&price=..
// Customer-facing HTML, so the App Proxy signature is HARD-enforced here.
// ---------------------------------------------------------------------------
const COD_UNAVAILABLE_TEXT = 'Cash on Delivery is not available right now. Please use the normal checkout to place your order.';

// Shown instead of the COD form when the store has used its plan's COD orders for the month.
function codUnavailablePage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Cash on Delivery</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f6f7;
    font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#202223;padding:16px;box-sizing:border-box}
  .card{background:#fff;border-radius:12px;padding:28px 24px;max-width:420px;width:100%;text-align:center;
    box-shadow:0 2px 12px rgba(0,0,0,.08)}
  h1{font-size:20px;margin:0 0 10px}
  p{color:#6d7175;line-height:1.6;margin:0 0 20px;font-size:15px}
  a{display:inline-block;background:#202223;color:#fff;text-decoration:none;border-radius:8px;padding:12px 20px;font-weight:600}
</style>
</head>
<body>
<div class="card" data-ccf-cod-unavailable>
  <h1>Cash on Delivery is unavailable</h1>
  <p>${escapeHtml(COD_UNAVAILABLE_TEXT)}</p>
  <a href="/cart" target="_top">Go to cart</a>
</div>
</body>
</html>`;
}

/** Phase W3c: the store has a connected WhatsApp account (so the COD form may ask to message the shopper). */
async function whatsappConnected(shop) {
  try {
    return !!(shop && (await WhatsAppAccount.exists({ shopDomain: shop, status: 'connected' })));
  } catch (_) {
    return false;
  }
}

router.get('/cod-form', async (req, res) => {
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /cod-form — rejecting');
    return res.status(403).send('Invalid signature');
  }

  const shop = String(req.query.shop || '').trim().toLowerCase();
  const productName = String(req.query.productName || '');
  const price = String(req.query.price || '');
  const productId = String(req.query.productId || '');
  const quantityParam = Math.max(1, parseInt(req.query.quantity || '1', 10) || 1);
  // Optional: the exact product option, so "Pay online" can go straight to checkout.
  const variantParam = /^\d{1,20}$/.test(String(req.query.variantId || '')) ? String(req.query.variantId) : '';
  // Phase 77: the chosen option as the shopper sees it ("Size: S"), shown under the product name. Display only.
  const variantLabel = String(req.query.variantLabel || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  // Phase 50: embed=1 → shown inside the popup on the product page (no page background or outer padding).
  const embed = String(req.query.embed || '') === '1';

  const priceNum = Number(price);
  const priceLabel = price && !Number.isNaN(priceNum) ? priceNum.toFixed(2) : '—';

  // Phase 112: the button is live on the store (theme block or a Canvas link). Not awaited.
  markCodFormSeen(shop);

  // Phase 140: the seller switched the COD form off; the plan allows a set number of COD orders a month.
  if ((await isCodOff(shop)) || (await isAtLimit(shop, 'codOrders'))) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(codUnavailablePage());
  }

  // Phase 141: the seller's COD form design (words, colours, extra fields).
  const { design: fd } = await loadDesign(shop);
  const fdField = (k) => fd.fields[k];
  const fdLabel = (k, text, optional) => `${text} ${fdField(k).required ? '<span class="req">*</span>' : `<span class="opt">${optional}</span>`}`;

  // Load discount config — birthday flags + quantity tiers. Single query, both features.
  const PO_DEFAULT_CONSENT = "We'll use your birthday only to send you a birthday offer.";
  const HEX_RE_PO = /^#[0-9a-fA-F]{6}$/;
  const PO_COPY_MAX = { pitch: 120, button: 30, skip: 30, saved: 80, error: 60 };
  function sanitizePoStr(v, max) {
    return String(v || '').replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, max);
  }

  let postOrderEnabled = false;
  let birthdayPct = 15;
  let consentText = PO_DEFAULT_CONSENT;
  let postOrderCopy = { pitch: '', button: '', skip: '', saved: '', error: '' };
  let postOrderAccent = '';
  let postOrderBtnMode = 'auto';
  let postOrderBgColor = '';
  let postOrderTxtMode = 'auto';
  let qtBoot = { enabled: false, tiers: [], heading: 'Buy more, save more', accentColor: '#4F46E5', layout: 'cards' };
  try {
    const cfg = await DiscountConfig.findOne({ shopDomain: shop }).lean();
    if (cfg) {
      const po = cfg.birthdayCapture && cfg.birthdayCapture.postOrder;
      postOrderEnabled = !!(po && po.enabled);
      birthdayPct = (cfg.birthdayDiscount && cfg.birthdayDiscount.percentage) || 15;
      // Trim consentText: whitespace-only falls back to default
      const rawConsent = (cfg.birthdayDiscount && cfg.birthdayDiscount.consentText) || '';
      consentText = String(rawConsent).trim() ? String(rawConsent).trim().slice(0, 200) : PO_DEFAULT_CONSENT;
      if (po && po.copy && typeof po.copy === 'object') {
        for (const k of ['pitch', 'button', 'skip', 'saved', 'error']) {
          postOrderCopy[k] = sanitizePoStr(po.copy[k], PO_COPY_MAX[k]);
        }
      }
      if (po) {
        const rawAccent = String(po.accentColor || '').trim();
        postOrderAccent = HEX_RE_PO.test(rawAccent) ? rawAccent : '';
        const rawBg = String(po.bgColor || '').trim();
        postOrderBgColor = HEX_RE_PO.test(rawBg) ? rawBg : '';
        postOrderBtnMode = ['auto', 'white', 'dark'].includes(po.buttonTextMode) ? po.buttonTextMode : 'auto';
        postOrderTxtMode = ['auto', 'white', 'dark'].includes(po.textMode)       ? po.textMode       : 'auto';
      }
    }
    // Phase 85: the offer of this product (or the all-products offer).
    const offer = offerForProduct(await loadOffers(shop, cfg || { offersMigratedAt: true }), productId);
    if (offer) qtBoot = publicOffer(offer);
  } catch (_) { /* keep defaults */ }

  // The store's currency (ISO code) for every amount on the form; INR when not known yet.
  // Phase AR9b: asked from Shopify again at most every 5 minutes per shop, so a store that changed its currency
  // after install shows the right one (the token fields are only read to make that call).
  let currency = 'INR';
  try {
    const cs = await Store.findOne({ shopDomain: shop })
      .select('shopDomain currencyCode subscriptionStatus accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt')
      .lean();
    let code = cs && cs.currencyCode;
    if (cs && cs.accessToken && cs.subscriptionStatus !== 'uninstalled') {
      code = await refreshStoreCurrency(cs, () => refreshAccessTokenIfNeeded(cs), { timeout: FORM_CURRENCY_TIMEOUT_MS });
    }
    if (/^[A-Z]{3}$/.test(code || '')) currency = code;
  } catch (_) { /* INR */ }

  // "Pay online and save" offer (when the plan has it and the merchant turned it on).
  let prepaidBoot = null;
  let prepaidLook = null; // phase 162: how the seller styled the button (utils/prepaidButton.js)
  try {
    const ppStore = await Store.findOne({ shopDomain: shop }).select(PLAN_FIELDS).lean();
    if (ppStore && prepaidAllowed(ppStore)) {
      const ps = await getFormOffer(shop);
      if (ps.enabled) {
        prepaidLook = ps;
        prepaidBoot = {
          heading: ps.heading, buttonText: ps.buttonText, badgeText: ps.badgeText, showPrice: ps.showPrice, showBadge: ps.showBadge,
          discountType: ps.discountType, value: ps.value, maxDiscount: ps.maxDiscount, minOrder: ps.minOrder,
        };
      }
    }
  } catch (_) { /* no offer */ }

  // Partial COD: the advance rules, or null when off. Phase AR9: the advance is paid at Shopify checkout.
  const partialBoot = await partialCodBoot(shop);
  // Phase 113 — phone OTP ({ mode, above, channel } or null when off). Phase W6a: channel whatsapp | sms.
  const otpBoot = await codOtp.formBoot(shop);
  // Phase W6b: with OTP on, the phone comes first and the rest opens after the code (or Continue without code).
  const otpWa = !!(otpBoot && otpBoot.channel === 'whatsapp');
  // Phase W6e: or the shopper sends the code to the store's WhatsApp (no code to type).
  const otpIn = !!(otpBoot && otpBoot.channel === 'whatsapp_in');
  // Phase W6g: the form builds the wa.me link itself (the store's number and the message), so the first tap opens it.
  if (otpIn) { otpBoot.to = await codOtp.inboundNumber(shop); otpBoot.text = codOtp.IN_TEXT; }
  const otpGetLabel = otpIn ? 'Verify on WhatsApp' : (otpWa ? 'Get code on WhatsApp' : 'Get code by SMS');
  const otpCodeLabel = otpWa ? 'Code from WhatsApp' : 'Code from the SMS';
  const nameField = `      <label for="ccf-name">Full name <span class="req">*</span></label>
      <input type="text" id="ccf-name" name="name" autocomplete="name" placeholder="Your full name" />
`;
  // Phase W3c: the WhatsApp tick shows only when the store sends WhatsApp messages.
  const waAsk = await whatsappConnected(shop);

  // Resolve post-order colours (null = use existing CSS unchanged).
  const poColors = resolvePostOrderColors({
    accentColor:    postOrderAccent,
    bgColor:        postOrderBgColor,
    buttonTextMode: postOrderBtnMode,
    textMode:       postOrderTxtMode,
  });

  // The offer box: hidden until the form's script knows the amount. Just above Place order.
  const prepaidHtml = prepaidButton.html(prepaidLook, null, { hidden: true });

  // Values handed to the inline script — JSON-encoded with "<", U+2028/2029
  // neutralised so the payload can never break out of the <script> element.
  const bootJson = JSON.stringify({
    shop, productName, price, productId, currency,
    variantId: variantParam,
    quantity: quantityParam,
    prepaid: prepaidBoot,
    partial: partialBoot,
    otp: otpBoot,
    whatsappAsk: waAsk,
    postOrderEnabled, birthdayPct, consentText,
    postOrderCopy,
    quantityTiers: qtBoot,
    design: { buttonText: fd.texts.buttonText, thankYouTitle: fd.texts.thankYouTitle, thankYouText: fd.texts.thankYouText, fields: fd.fields },
  }).replace(/</g, '\\u003c').replace(new RegExp('\u2028', 'g'), '\\u2028').replace(new RegExp('\u2029', 'g'), '\\u2029');

  const html = `<!doctype html>
<html lang="en"${embed ? ' class="ccf-embed"' : ''}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Cash on Delivery Order</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    background: #f4f4f5;
    color: #18181b;
    padding: 24px 16px;
  }
  .wrap { max-width: 480px; margin: 0 auto; }
  .card {
    background: #fff;
    border: 1px solid #e4e4e7;
    border-radius: 16px;
    padding: 22px;
  }
  /* Phase 51: a calm, store-like form — header, order summary, delivery details, one dark button. */
  .cod-head { display: flex; align-items: center; gap: 12px; margin: 0 0 18px; }
  .cod-icon { flex: 0 0 auto; width: 42px; height: 42px; border-radius: 12px; background: #f4f4f5; color: #18181b;
    display: flex; align-items: center; justify-content: center; }
  h1 { font-size: 19px; line-height: 1.25; margin: 0; letter-spacing: -.01em; }
  .cod-sub { font-size: 13px; color: #71717a; margin: 2px 0 0; }
  .summary {
    border: 1px solid #e4e4e7;
    border-radius: 12px;
    padding: 14px;
    margin-bottom: 18px;
  }
  .sum-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .summary .p-name { font-weight: 600; font-size: 14.5px; line-height: 1.35; }
  .summary .p-var { font-size: 13px; color: #52525b; margin-top: 2px; line-height: 1.35; }
  .summary .p-price { font-size: 13.5px; color: #3f3f46; margin-top: 4px; line-height: 1.45; }
  .qty { flex: 0 0 auto; display: inline-flex; align-items: center; border: 1px solid #d4d4d8; border-radius: 10px; overflow: hidden; }
  .qty button { width: 36px; height: 36px; min-height: 0; margin: 0; border: 0; border-radius: 0; background: #fff; color: #18181b;
    font-size: 18px; font-weight: 500; line-height: 1; padding: 0; cursor: pointer; }
  .qty button:hover { background: #f4f4f5; }
  .qty button:disabled { color: #d4d4d8; cursor: default; background: #fff; }
  .qty input { width: 40px; height: 36px; min-height: 0; border: 0; border-radius: 0; padding: 0; text-align: center; font-weight: 600;
    -moz-appearance: textfield; appearance: textfield; }
  .qty input::-webkit-outer-spin-button, .qty input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
  .qty input:focus { box-shadow: none; }
  .qty:focus-within { border-color: #18181b; box-shadow: 0 0 0 1px #18181b; }
  .sec { font-size: 13px; font-weight: 700; color: #18181b; margin: 4px 0 2px; }
  label { display: block; font-size: 13px; font-weight: 600; color: #27272a; margin: 12px 0 6px; }
  label .req { color: #dc2626; }
  label .opt { font-weight: 400; color: #a1a1aa; }
  input, textarea {
    width: 100%;
    min-height: 46px;
    border: 1px solid #d4d4d8;
    border-radius: 10px;
    padding: 11px 12px;
    font-size: 15px;
    font-family: inherit;
    color: #18181b;
    background: #fff;
    transition: border-color .15s, box-shadow .15s;
  }
  textarea { min-height: 84px; resize: vertical; }
  input::placeholder, textarea::placeholder { color: #a1a1aa; }
  input:focus, textarea:focus { outline: none; border-color: #18181b; box-shadow: 0 0 0 1px #18181b; }
  input[aria-invalid="true"], textarea[aria-invalid="true"] { border-color: #b91c1c; box-shadow: 0 0 0 1px #b91c1c; }
  .row { display: flex; gap: 12px; }
  .row > div { flex: 1; min-width: 0; }
  .pin-hint { display: none; margin: 6px 0 0; font-size: 12px; color: #52525b; }
  .ccf-wa[hidden] { display: none; }
  .ccf-wa { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 0; font-size: 12.5px; font-weight: 400; color: #52525b; line-height: 1.4; cursor: pointer; }
  .ccf-wa input { width: 16px; height: 16px; min-height: 0; margin: 1px 0 0; padding: 0; flex: 0 0 auto; accent-color: #18181b; box-shadow: none; }
  .pin-hint.bad { color: #b91c1c; }
  button {
    width: 100%;
    margin-top: 20px;
    border: 0;
    border-radius: 12px;
    background: #18181b;
    color: #fff;
    font-size: 15px;
    font-weight: 700;
    min-height: 52px;
    padding: 12px 16px;
    cursor: pointer;
    font-family: inherit;
  }
  button:hover:not(:disabled) { background: #27272a; }
  button:focus-visible { outline: 2px solid #18181b; outline-offset: 2px; }
  button:disabled { opacity: .6; cursor: default; }
  .trust { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 16px; margin: 12px 0 0; padding: 0; list-style: none;
    font-size: 12px; color: #52525b; }
  .trust li { display: inline-flex; align-items: center; gap: 5px; }
  .trust svg { color: #16a34a; }
  .msg { margin-top: 14px; font-size: 13px; }
  .msg.err { color: #b91c1c; background: #fef2f2; border-radius: 10px; padding: 10px 12px; }
  .ok {
    text-align: center;
    padding: 18px 0 8px;
  }
  .ok .tick { width: 56px; height: 56px; margin: 0 auto; border-radius: 50%; background: #dcfce7; color: #16a34a;
    display: flex; align-items: center; justify-content: center; }
  .ok h2 { font-size: 19px; margin: 14px 0 6px; }
  .ok p { font-size: 14px; color: #52525b; margin: 0; line-height: 1.5; }
  .bday-ask { border-top: 1px solid #e4e4e7; margin-top: 16px; padding-top: 16px; }
  .bday-ask p { font-size: 13px; font-weight: 600; color: #18181b; margin: 0 0 12px; }
  .bday-consent { font-size: 11px; color: #71717a; margin-bottom: 12px; line-height: 1.4; }
  .bday-row { display: flex; gap: 8px; margin-bottom: 12px; }
  .bday-row select { flex: 1; height: 36px; font-size: 13px; padding: 0 8px; border: 1px solid #d4d4d8; border-radius: 8px; background: #fff; color: #18181b; }
  .bday-btn { width: 100%; padding: 10px; background: #4f46e5; color: #fff; border: none; border-radius: 9px; font-size: 14px; font-weight: 700; cursor: pointer; min-height: 44px; margin-bottom: 8px; }
  .bday-skip { width: 100%; background: none; border: none; color: #a1a1aa; font-size: 12px; cursor: pointer; padding: 8px; min-height: 44px; }
  .bday-err { font-size: 11px; color: #dc2626; margin-top: 4px; display: none; }
${poColors ? `  /* post-order colour overrides */
  .bday-ask { ${poColors.bg ? `background:${poColors.bg};border-top:none;border-radius:10px;padding:16px;` : `border-top:1px solid ${poColors.sep || '#e4e4e7'};`} }
  .bday-ask p { color:${poColors.text}; }
  .bday-consent { color:${poColors.muted}; }
  .bday-btn { background:${poColors.accent}; color:${poColors.btnFg}; }
  .bday-skip { color:${poColors.skip}; }
  .bday-row select { color:${poColors.text}; }` : ''}
  /* "Pay online and save" offer */
${prepaidButton.css(prepaidLook)}  /* Phase 113 — phone OTP; a correct code fills the saved address. Phase W6b: phone step first, no box. */
  .ccf-otp[hidden], .ccf-otp [hidden], .ccf-rest[hidden] { display: none; }
  .ccf-otp { margin-top: 10px; }
  .ccf-otp .ccf-otp-send { margin: 0; }
  .ccf-otp.ccf-otp-inline .ccf-otp-send { min-height: 46px; border-radius: 10px; background: #fff; color: #18181b; border: 1px solid #18181b; font-size: 14.5px; }
  .ccf-otp.ccf-otp-inline .ccf-otp-send:hover:not(:disabled) { background: #f4f4f5; }
  /* Phase 190: six boxes drawn under one real field, so typing, paste and the phone's own code suggestion all work. */
  .ccf-otp { display: flex; flex-direction: column; }
  .ccf-otp-step { display: contents; }
  .ccf-otp-step label { margin: 2px 0 8px; }
  .ccf-otp-boxes { position: relative; display: flex; gap: 8px; }
  .ccf-otp-boxes span { position: relative; flex: 1; min-width: 0; height: 54px; display: flex; align-items: center; justify-content: center; border: 1px solid #d4d4d8; border-radius: 10px;
    background: #fff; color: #18181b; font-size: 23px; font-weight: 600; font-variant-numeric: tabular-nums; transition: border-color .15s, box-shadow .15s; }
  .ccf-otp-boxes span.full { border-color: #71717a; }
  .ccf-otp-boxes:focus-within span.at { border-color: #18181b; box-shadow: 0 0 0 1px #18181b; }
  .ccf-otp-boxes:focus-within span.at:empty::after { content: ''; width: 2px; height: 24px; border-radius: 1px; background: #18181b; animation: ccf-otp-caret 1.1s step-end infinite; }
  .ccf-otp-boxes.bad span { border-color: #b91c1c; }
  .ccf-otp-boxes.bad span.at { border-color: #b91c1c; box-shadow: 0 0 0 1px #b91c1c; }
  .ccf-otp-boxes input, .ccf-otp-boxes input:focus { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 10px; box-shadow: none;
    background: transparent; color: transparent; -webkit-text-fill-color: transparent; caret-color: transparent; font-size: 16px; }
  .ccf-otp-boxes input::selection { background: transparent; }
  .ccf-otp-boxes input:-webkit-autofill { -webkit-text-fill-color: transparent; transition: background-color 99999s; }
  @keyframes ccf-otp-caret { 50% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .ccf-otp-boxes span.at:empty::after { animation: none; } }
  .ccf-otp .ccf-otp-btn { order: 2; margin: 12px 0 0; }
  .ccf-otp.ccf-otp-inline .ccf-otp-btn { min-height: 46px; border-radius: 10px; background: #fff; color: #18181b; border: 1px solid #18181b; font-size: 14.5px; }
  .ccf-otp.ccf-otp-inline .ccf-otp-btn:hover:not(:disabled) { background: #f4f4f5; }
  .ccf-otp-links:empty, .ccf-otp-msg:empty { display: none; }
  .ccf-otp-msg { order: 1; margin: 8px 0 0; font-size: 13px; color: #52525b; }
  .ccf-otp-msg.bad { color: #b91c1c; }
  .ccf-otp-links { order: 3; margin: 12px 0 0; display: flex; gap: 18px; flex-wrap: wrap; }
  .ccf-otp .ccf-otp-link { background: none; border: 0; padding: 0; width: auto; min-height: 0; margin: 0; font-size: 13px; font-weight: 600; color: #18181b; text-decoration: underline; cursor: pointer; }
  .ccf-otp .ccf-otp-link:hover:not(:disabled) { background: none; color: #52525b; }
  .ccf-otp-done { margin: 0; font-size: 14px; font-weight: 600; color: #15803d; }
  /* Phase W6e: the shopper sends the code on WhatsApp: the button is the wa.me link; desktop shows a QR. */
  .ccf-otp a.ccf-otp-go { display: flex; align-items: center; justify-content: center; gap: 8px; box-sizing: border-box; width: 100%; min-height: 52px; padding: 12px 16px; border-radius: 12px; background: #18181b; color: #fff; font-size: 15px; font-weight: 700; text-decoration: none; cursor: pointer; }
  .ccf-otp a.ccf-otp-go:hover { background: #27272a; }
  .ccf-otp a.ccf-otp-go:focus-visible { outline: 2px solid #18181b; outline-offset: 2px; }
  .ccf-otp a.ccf-otp-go[aria-busy="true"] { opacity: .6; }
  .ccf-otp a.ccf-otp-go svg { flex: none; }
  .ccf-otp.ccf-otp-inline a.ccf-otp-go { min-height: 46px; border-radius: 10px; background: #fff; color: #18181b; border: 1px solid #18181b; font-size: 14.5px; }
  .ccf-otp.ccf-otp-inline a.ccf-otp-go:hover { background: #f4f4f5; }
  .ccf-otp-wait { display: flex; align-items: center; gap: 16px; }
  .ccf-otp-qr { flex: none; display: block; width: 116px; height: 116px; padding: 6px; border: 1px solid #e4e4e7; border-radius: 10px; background: #fff; }
  .ccf-otp-qr img { display: block; width: 100%; height: 100%; }
  .ccf-otp-side { min-width: 0; }
  .ccf-otp-scan { margin: 0 0 8px; font-size: 14px; font-weight: 600; color: #18181b; }
  .ccf-otp-waiting { display: flex; align-items: center; gap: 10px; margin: 0; font-size: 14px; color: #3f3f46; }
  .ccf-otp-spin { flex: none; width: 16px; height: 16px; box-sizing: border-box; border: 2px solid #d4d4d8; border-top-color: #18181b; border-radius: 50%; animation: ccf-otp-spin .8s linear infinite; }
  @keyframes ccf-otp-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .ccf-otp-spin { animation: none; } }
  /* Phase 111 — Partial COD: pay a small advance now, the rest on delivery. */
  .ccf-pc[hidden], .ccf-pc .ccf-pc-opt[hidden], .ccf-pc .ccf-pc-sub[hidden], .trust li[hidden] { display: none; }
  .ccf-pc { margin-top: 18px; }
  .ccf-pc .ccf-pc-opt { display: flex; align-items: flex-start; gap: 10px; margin: 8px 0 0; padding: 12px; border: 1px solid #d4d4d8;
    border-radius: 10px; cursor: pointer; font-weight: 400; }
  .ccf-pc .ccf-pc-opt:has(input:checked) { border-color: #18181b; box-shadow: 0 0 0 1px #18181b; }
  .ccf-pc .ccf-pc-opt input { width: 18px; height: 18px; min-height: 0; margin: 1px 0 0; padding: 0; flex: 0 0 auto; accent-color: #18181b; box-shadow: none; }
  .ccf-pc-txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .ccf-pc-txt strong { font-size: 14.5px; color: #18181b; }
  .ccf-pc-sub { font-size: 12.5px; color: #52525b; line-height: 1.4; }
  .ccf-pc-tag { display: inline-block; margin-left: 6px; background: #dcfce7; color: #166534; font-size: 11px; font-weight: 700;
    border-radius: 999px; padding: 2px 7px; vertical-align: 1px; }
  /* Inside the popup on the product page: the popup is the card. */
  .ccf-embed body { background: #fff; padding: 18px 18px 22px; }
  .ccf-embed .wrap { max-width: none; }
  .ccf-embed .card { border: 0; border-radius: 0; padding: 0; }
  .ccf-embed h1 { padding-right: 40px; }
  /* Phase W6g: iPhones zoom into any field under 16px (and cut the form off): 16px on touch screens and phone widths
     (the desktop popup is 480px wide and keeps 15px). Pinch zoom stays allowed. */
  @media (max-width: 479px), (pointer: coarse) {
    input, textarea, select, .bday-row select { font-size: 16px; }
  }
  /* Phase 141: the seller's button colours */
  #submit-btn { background: ${fd.colors.button}; color: ${fd.colors.buttonText}; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card" id="card">
    <div class="cod-head">
      <span class="cod-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg></span>
      <div>
        <h1>${escapeHtml(fd.texts.title)}</h1>
        <p class="cod-sub">${escapeHtml(fd.texts.subtitle)}</p>
      </div>
    </div>

    <div class="summary" id="ccf-summary">
      <div class="sum-top">
        <div>
          <div class="p-name">${escapeHtml(productName || 'Product')}</div>
          ${variantLabel ? `<div class="p-var" data-testid="cod-variant">${escapeHtml(variantLabel)}</div>` : ''}
        </div>
        <div class="qty" role="group" aria-label="Quantity">
          <button type="button" id="qty-minus" aria-label="One less">&minus;</button>
          <input type="number" form="cod-form" name="quantity" id="ccf-qty" min="1" value="${escapeHtml(String(quantityParam))}" inputmode="numeric" aria-label="Quantity" />
          <button type="button" id="qty-plus" aria-label="One more">+</button>
        </div>
      </div>
      <div class="p-price" id="ccf-price-line">Price: <strong>${escapeHtml(priceLabel)}</strong></div>
    </div>

    <form id="cod-form" novalidate>
      <p class="sec">Delivery details</p>
${otpBoot ? '' : nameField}
      <label for="ccf-phone">Phone number <span class="req">*</span></label>
      <input type="tel" id="ccf-phone" name="phone" autocomplete="tel" inputmode="tel" maxlength="20" placeholder="${otpBoot ? '10-digit mobile number' : 'We call to confirm your order'}" />
      <div class="ccf-otp" id="ccf-otp" hidden>
${otpIn ? `        <div id="ccf-otp-ask"><a class="ccf-otp-send ccf-otp-go" id="ccf-otp-send" href="#" target="_blank" rel="noopener" role="button"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12z"/></svg><span>${otpGetLabel}</span></a></div>
        <div class="ccf-otp-wait" id="ccf-otp-enter" hidden>
          <span class="ccf-otp-qr" id="ccf-otp-qr" hidden><img id="ccf-otp-qrimg" alt="QR code to open WhatsApp" width="116" height="116" /></span>
          <div class="ccf-otp-side">
            <p class="ccf-otp-scan" id="ccf-otp-scan" hidden>Scan with your phone</p>
            <p class="ccf-otp-waiting"><span class="ccf-otp-spin" aria-hidden="true"></span><span id="ccf-otp-waittext">Waiting for your WhatsApp message…</span></p>
          </div>
        </div>` : `        <div id="ccf-otp-ask"><button type="button" class="ccf-otp-send" id="ccf-otp-send">${otpGetLabel}</button></div>
        <div class="ccf-otp-step" id="ccf-otp-enter" hidden>
          <label for="ccf-otp-code">${otpCodeLabel}</label>
          <div class="ccf-otp-boxes" id="ccf-otp-boxes">${'<span aria-hidden="true"></span>'.repeat(6)}<input type="text" id="ccf-otp-code" inputmode="numeric" autocomplete="one-time-code" aria-describedby="ccf-otp-msg" /></div>
          <button type="button" class="ccf-otp-btn" id="ccf-otp-check">Verify</button>
        </div>`}
        <p class="ccf-otp-done" id="ccf-otp-done" hidden>&#10003; Number verified</p>
        <p class="ccf-otp-msg" id="ccf-otp-msg" aria-live="polite"></p>
        <p class="ccf-otp-links">
${otpIn ? '          <a class="ccf-otp-link" id="ccf-otp-open" href="#" target="_blank" rel="noopener" hidden>Open WhatsApp</a>\n' : ''}          <button type="button" class="ccf-otp-link" id="ccf-otp-resend" hidden>Resend code</button>
          <button type="button" class="ccf-otp-link" id="ccf-otp-skip" hidden>Continue without code</button>
        </p>
      </div>
      <div class="ccf-rest" id="ccf-rest">
      <label class="ccf-wa" id="ccf-wa" hidden><input type="checkbox" id="ccf-wa-ok" name="whatsappConsent" value="1" /><span>Message me on WhatsApp about offers and order updates. Reply STOP anytime.</span></label>
${otpBoot ? nameField : ''}
${fdField('email').show ? `      <label for="ccf-email">${fdLabel('email', 'Email', '(optional, for order updates)')}</label>
      <input type="email" id="ccf-email" name="email" placeholder="you@example.com" autocomplete="email" />
` : ''}
      <label for="ccf-address">Full address <span class="req">*</span></label>
      <textarea id="ccf-address" name="address" rows="3" autocomplete="street-address" placeholder="House no., street, area${fdField('landmark').show ? '' : ', landmark'}"></textarea>
${fdField('landmark').show ? `      <label for="ccf-landmark">${fdLabel('landmark', 'Landmark', '(optional)')}</label>
      <input type="text" id="ccf-landmark" name="landmark" maxlength="120" placeholder="Near temple, school, shop…" />
` : ''}
      <div class="row">
        <div>
          <label for="ccf-pincode">Pincode <span class="req">*</span></label>
          <input type="text" id="ccf-pincode" name="pincode" autocomplete="postal-code" inputmode="numeric" maxlength="7" placeholder="6 digits" />
        </div>
${fdField('city').show ? `        <div>
          <label for="ccf-city">City${fdField('city').required ? ' <span class="req">*</span>' : ''}</label>
          <input type="text" id="ccf-city" name="city" autocomplete="address-level2" />
        </div>
` : ''}      </div>
      <div class="pin-hint" id="ccf-pin-hint" aria-live="polite"></div>

      <div class="ccf-pc" id="ccf-pc" role="radiogroup" aria-labelledby="ccf-pc-sec" hidden>
        <p class="sec" id="ccf-pc-sec">How do you want to pay?</p>
        <label class="ccf-pc-opt"><input type="radio" name="ccf-pay" value="partial" checked />
          <span class="ccf-pc-txt"><strong id="ccf-pc-now"></strong><span class="ccf-pc-sub" id="ccf-pc-rest"></span></span></label>
        <label class="ccf-pc-opt" id="ccf-pc-full-opt"><input type="radio" name="ccf-pay" value="full" />
          <span class="ccf-pc-txt"><strong>Pay all on delivery</strong><span class="ccf-pc-sub" id="ccf-pc-full"></span></span></label>
        <p class="ccf-pc-sub" id="ccf-pc-must" hidden>A small advance is needed on this order. Pay the rest in cash when it arrives.</p>
      </div>

      ${prepaidHtml}
      <div class="msg err" id="err" role="alert" style="display:none"></div>

      <button type="submit" id="submit-btn">${escapeHtml(fd.texts.buttonText)}</button>
      <ul class="trust">
        <li id="ccf-trust-noadv"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>No advance payment</li>
        <li><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>Pay when it arrives</li>
      </ul>
      </div>
    </form>
  </div>
</div>

<script>
(function () {
  var BOOT = ${bootJson};
  var form = document.getElementById('cod-form');
  var btn = document.getElementById('submit-btn');
  var errBox = document.getElementById('err');
  var card = document.getElementById('card');
  var priceLine = document.getElementById('ccf-price-line');
  var QT = BOOT.quantityTiers || {};

  // Phase 130: the box about a pincode is the only place that says it (the text under the field is cleared),
  // and it goes as soon as the pincode changes (lookupPin).
  var errPin = false;
  function showError(text, field) {
    errBox.textContent = text;
    errBox.style.display = 'block';
    errPin = field === 'pincode';
    if (errPin) setPinHint('');
  }

  // Same rules as backend/utils/codChecks.js: the server decides, this only shows the message
  // before sending. Written without backslashes (this script sits inside a server template string).
  var PHONE_ERROR = 'Enter a valid 10-digit mobile number.';
  var PINCODE_ERROR = 'Enter your 6-digit pincode.';
  function ccfAllSame(d) {
    for (var i = 1; i < d.length; i++) { if (d.charAt(i) !== d.charAt(0)) return false; }
    return true;
  }
  function ccfJunkDigits(d) {
    return ccfAllSame(d) || '01234567890123456789'.indexOf(d) !== -1 || '98765432109876543210'.indexOf(d) !== -1;
  }
  function phoneProblem(v) {
    var s = String(v || '').replace(/[^0-9+]/g, '');
    if (s.charAt(0) === '+' && s.indexOf('+91') !== 0) return s.length >= 8 ? '' : PHONE_ERROR; // other countries: the server checks
    s = s.replace(/^[+]?91(?=[0-9]{10}$)/, '').replace(/^0(?=[0-9]{10}$)/, '');
    return (/^[6-9][0-9]{9}$/.test(s) && !ccfJunkDigits(s)) ? '' : PHONE_ERROR;
  }
  function pincodeProblem(v) {
    return /^[1-9][0-9]{5}$/.test(String(v || '').split(' ').join('')) ? '' : PINCODE_ERROR;
  }
  function markField(id, text) {
    var el = document.getElementById(id);
    if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); }
    if (text) showError(text);
  }
  ['ccf-phone', 'ccf-pincode'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('input', function () { el.removeAttribute('aria-invalid'); });
  });

  // Pincode -> city from India Post's list (POST /pincode). Fills City unless the shopper typed
  // their own; shows "Ahmedabad, Gujarat" or the not-found message under the row. If the lookup
  // fails, nothing is shown: the order route checks the pincode again.
  var pinEl = document.getElementById('ccf-pincode');
  var cityEl = document.getElementById('ccf-city');
  var pinHint = document.getElementById('ccf-pin-hint');
  var cityAuto = '';
  var pinAsked = '';
  function pinValue() { return String(pinEl.value || '').split(' ').join(''); }
  function setPinHint(text, bad) {
    if (!pinHint) return;
    pinHint.textContent = text || '';
    pinHint.className = bad ? 'pin-hint bad' : 'pin-hint';
    pinHint.style.display = text ? 'block' : 'none';
  }
  function clearAutoCity() { // only a city we filled, never one the shopper typed
    if (cityEl && cityAuto && cityEl.value === cityAuto) cityEl.value = '';
    cityAuto = '';
  }
  function lookupPin() {
    var pin = pinValue();
    if (pin === pinAsked) return;
    if (errPin) { errPin = false; errBox.style.display = 'none'; }
    if (pincodeProblem(pin)) { pinAsked = ''; setPinHint(''); clearAutoCity(); return; }
    pinAsked = pin;
    fetch('/apps/cartncodform/pincode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pincode: pin })
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        if (!body) { pinAsked = ''; return; } // refused or down: say nothing, the order route checks again
        if (pin !== pinValue() || errPin) return; // the shopper has typed on, or the box says it already
        if (body.found) {
          if (body.city && cityEl && (!cityEl.value.trim() || cityEl.value === cityAuto)) {
            cityEl.value = body.city;
            cityAuto = body.city;
          }
          setPinHint(body.refused || [body.city, body.state].filter(Boolean).join(', '), !!body.refused);
          if (body.refused) pinEl.setAttribute('aria-invalid', 'true');
          else pinEl.removeAttribute('aria-invalid');
        } else if (body.error) {
          setPinHint(body.error, true);
          pinEl.setAttribute('aria-invalid', 'true');
          clearAutoCity();
        }
      })
      .catch(function () { pinAsked = ''; });
  }
  if (pinEl) {
    pinEl.addEventListener('input', lookupPin);
    pinEl.addEventListener('change', lookupPin);
  }

  // ── Tier discount helpers (must match backend/utils/quantityTiers.js) ──────
  function qtPickTier(tiers, qty) {
    if (!Array.isArray(tiers) || !tiers.length) return null;
    if (typeof qty !== 'number' || qty < 1) return null;
    var best = null;
    for (var i = 0; i < tiers.length; i++) {
      if (tiers[i].minQty <= qty) best = tiers[i];
    }
    return best;
  }
  // Same rule as backend/utils/quantityTiers.discountedUnitPrice (whole cents, half-up).
  function qtDiscountedUnit(price, pct) {
    var pc = Math.round(Number(price) * 100);
    return Math.round((pc * (100 - pct)) / 100) / 100;
  }
  // Money in the store's currency (BOOT.currency, ISO code), e.g. $20.79 or \u20b91,499.00.
  var CUR = /^[A-Z]{3}$/.test(BOOT.currency || '') ? BOOT.currency : 'INR';
  function ccfMoney(n, dropZeros) {
    var v = Number(n) || 0;
    var whole = dropZeros && Math.round(v) === v;
    try {
      return new Intl.NumberFormat(CUR === 'INR' ? 'en-IN' : 'en-US', {
        style: 'currency', currency: CUR,
        minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2
      }).format(v);
    } catch (e) { return CUR + ' ' + v.toFixed(2); }
  }
  function qtFmtRs(n) { return ccfMoney(n); }

  // Phase 36 — the shopper's popup code (saved by ccf-push.js on this store) and ONE discount: whichever
  // saves more, the quantity tier or the code. The server checks the code with Shopify and decides again.
  // Phase 186: or the offer from an earlier order (routes/orderOfferProxy.js), which may be an amount off or for
  // one product only. With both, the one that saves more.
  function ccfClaim() {
    var best = null;
    ['ccf_claimed_discount', 'ccf_order_offer'].forEach(function (k) {
      try {
        var c = JSON.parse(localStorage.getItem(k) || 'null');
        if (!c || !c.code || !(Number(c.exp) > Date.now()) || !(Number(c.pct) > 0 || Number(c.amt) > 0)) return;
        if (c.pid && String(c.pid) !== String(BOOT.productId || '')) return;
        var one = Math.round((Number(BOOT.price) || 0) * 100);
        if (!best || ccfCodeOff(one, c) > ccfCodeOff(one, best)) best = c;
      } catch (e) {}
    });
    return best;
  }
  // What a code saves, in cents. Rounded down, like Shopify's cart (same rule as backend/utils/codDiscount).
  function ccfCodeOff(subC, c) {
    if (!c) return 0;
    if (Number(c.pct) > 0) return Math.floor((subC * Number(c.pct)) / 100 + 1e-9);
    return Math.min(subC, Math.round(Number(c.amt) * 100));
  }
  var CLAIM = ccfClaim();
  var chosenCode = '';
  // Bundle price, same rule as backend/utils/quantityTiers.tierTotal:
  // flat 'amount' off the bundle, 'free' units cost nothing, or % off each item (rounded per item).
  function qtTotal(price, qty, tier) {
    var full = Math.round(price * qty * 100) / 100;
    if (!tier) return full;
    if (QT.discountType === 'amount') return Math.max(0, Math.round((full - (Number(tier.amount) || 0)) * 100) / 100);
    if (QT.discountType === 'free') return Math.round(price * Math.max(0, qty - (Number(tier.freeQty) || 0)) * 100) / 100;
    if (QT.discountType === 'bundle') {
      // Biggest set-price bundle first, again and again; leftovers at their own price (Phase 96).
      var ts = (QT.tiers || []).slice().sort(function (a, b) { return a.minQty - b.minQty; });
      var left = qty, sum = 0;
      for (var bi = ts.length - 1; bi >= 0 && left > 0;) {
        if (ts[bi].minQty <= left) { sum += Math.min(Number(ts[bi].price) || 0, price * ts[bi].minQty); left -= ts[bi].minQty; } else bi -= 1;
      }
      return Math.round((sum + price * left) * 100) / 100;
    }
    return Math.round(qtDiscountedUnit(price, tier.percent) * qty * 100) / 100;
  }

  function updateSummary() {
    if (!priceLine) return;
    var qtyInput = document.getElementById('ccf-qty');
    var qty = qtyInput ? (Number(qtyInput.value) || 1) : 1;
    var price = Number(BOOT.price) || 0;
    var tier = QT.enabled ? qtPickTier(QT.tiers, qty) : null;
    var subC = Math.round(price * 100) * qty;
    var tierOffC = tier ? subC - Math.round(qtTotal(price, qty, tier) * 100) : 0;
    var codeOffC = ccfCodeOff(subC, CLAIM);
    chosenCode = '';
    if (codeOffC > 0 && codeOffC > tierOffC) {
      chosenCode = CLAIM.code;
      priceLine.innerHTML = '';
      priceLine.appendChild(document.createTextNode(
        qty + ' \u00d7 ' + qtFmtRs(price) + ' = ' + qtFmtRs((subC - codeOffC) / 100) + ' \u2014 ' + (Number(CLAIM.pct) > 0 ? CLAIM.pct + '%' : ccfMoney(codeOffC / 100, true)) + ' off'));
      var cs = document.createElement('span');
      cs.style.cssText = 'display:block;font-size:12px;color:#16a34a;margin-top:2px;';
      cs.textContent = 'Your code ' + CLAIM.code + ' applied \u00b7 You save ' + qtFmtRs(codeOffC / 100);
      priceLine.appendChild(cs);
      if (tierOffC > 0) {
        var cn = document.createElement('span');
        cn.style.cssText = 'display:block;font-size:11px;color:#6b7280;margin-top:2px;';
        cn.textContent = 'One discount per order \u2014 your code saves more than the quantity discount.';
        priceLine.appendChild(cn);
      }
      return;
    }
    if (tier && QT.discountType !== 'bxgy') {
      var total = qtTotal(price, qty, tier);
      var orig = Math.round(price * qty * 100) / 100;
      var saving = Math.round((orig - total) * 100) / 100;
      priceLine.innerHTML = '';
      var t = document.createTextNode(QT.discountType === 'free'
        ? qty + ' × ' + qtFmtRs(price) + ' = ' + qtFmtRs(total) + ' — ' + (Number(tier.freeQty) || 0) + ' free'
        : QT.discountType === 'bundle'
        ? qty + ' × ' + qtFmtRs(price) + ' = ' + qtFmtRs(total) + ' — bundle price'
        : QT.discountType === 'amount'
        ? qty + ' × ' + qtFmtRs(price) + ' = ' + qtFmtRs(total) + ' — ' + qtFmtRs(Number(tier.amount) || 0) + ' off'
        : qty + ' × ' + qtFmtRs(qtDiscountedUnit(price, tier.percent)) + ' = ' + qtFmtRs(total) +
          ' — ' + tier.percent + '% off'
      );
      priceLine.appendChild(t);
      var s = document.createElement('span');
      s.style.cssText = 'display:block;font-size:12px;color:#16a34a;margin-top:2px;';
      s.textContent = 'You save ' + qtFmtRs(saving);
      priceLine.appendChild(s);
      if (CLAIM) {
        var tn = document.createElement('span');
        tn.style.cssText = 'display:block;font-size:11px;color:#6b7280;margin-top:2px;';
        tn.textContent = 'One discount per order \u2014 this saves more than your code ' + CLAIM.code + '.';
        priceLine.appendChild(tn);
      }
      // Tier perks (free shipping / free gift) — carry upward from lower tiers, same rule as
      // backend/utils/quantityTiers.perksFor. The merchant adds them to the COD order.
      var perks = [];
      var pShip = false, pGift = null;
      for (var pi = 0; pi < QT.tiers.length; pi++) {
        var pt = QT.tiers[pi];
        if (!(pt.minQty <= qty)) continue;
        if (pt.freeShipping) pShip = true;
        if (pt.gift && pt.gift.variantId) pGift = pt.gift;
      }
      if (pShip) perks.push('Free shipping');
      if (pGift && pGift.title) perks.push('Free gift: ' + pGift.title);
      if (perks.length) {
        var pk = document.createElement('span');
        pk.style.cssText = 'display:block;font-size:12px;color:#16a34a;margin-top:2px;';
        pk.textContent = '+ ' + perks.join(' · ');
        priceLine.appendChild(pk);
      }
    } else {
      priceLine.innerHTML = '';
      var label = document.createElement('span');
      label.textContent = 'Price: ';
      var strong = document.createElement('strong');
      strong.textContent = qtFmtRs(price) + (qty > 1 ? ' × ' + qty + ' = ' + qtFmtRs(price * qty) : '');
      priceLine.appendChild(label);
      priceLine.appendChild(strong);
    }
  }

  // ── "Pay online and save": the amount and the words come from backend/utils/prepaidButton.js, the same
  // code the server uses for the discount and the seller sees in the preview ──────
  var ppAmount = ${prepaidButton.amount.toString()};
  var ppTexts = ${prepaidButton.texts.toString()};
  var PP = BOOT.prepaid;
  var ppBox = document.getElementById('ccf-pp');
  var ppOr = document.getElementById('ccf-pp-or');
  var ppBtn = document.getElementById('ccf-pp-btn');
  var ppErr = document.getElementById('ccf-pp-err');
  var PP_UNAVAILABLE = 'Paying online is not available right now. Please use Cash on Delivery.';
  function ppMoney(n) { return ccfMoney(n, true); }
  function ppQty() {
    var el = document.getElementById('ccf-qty');
    return Math.max(1, Math.floor(el ? (Number(el.value) || 1) : 1));
  }
  function ppSubtotal(qty) {
    var price = Number(BOOT.price) || 0;
    var tier = QT.enabled ? qtPickTier(QT.tiers, qty) : null;
    return qtTotal(price, qty, tier);
  }
  function ppSay(id, text) {
    var el = document.getElementById(id);
    if (el && el.textContent !== text) el.textContent = text;
  }
  function updatePrepaid() {
    if (!PP || !ppBox) return;
    var sub = ppSubtotal(ppQty());
    var amount = ppAmount(PP, sub);
    ppBox.hidden = !amount;
    ppOr.hidden = !amount;
    if (!amount) return;
    var t = ppTexts(PP, { saving: ppMoney(amount), now: ppMoney(Math.round((sub - amount) * 100) / 100), was: ppMoney(sub) });
    ppSay('ccf-pp-head', t.head);
    ppSay('ccf-pp-badge', t.badge);
    ppSay('ccf-pp-main', t.main);
    ppSay('ccf-pp-was', t.was);
  }
  // Loading: the button says so, and (disabled) never moves.
  function ppBusy(on) {
    ppBtn.disabled = on;
    ppBtn.setAttribute('aria-busy', on ? 'true' : 'false');
  }
  if (PP && ppBtn) {
    ppBtn.addEventListener('click', function () {
      ppErr.hidden = true;
      ppBusy(true);
      fetch('/apps/cartncodform/prepaid-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: BOOT.productId, variantId: BOOT.variantId || null, quantity: ppQty() })
      })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (body) {
          var url = body && body.ok && typeof body.url === 'string' ? body.url : '';
          // Checkout opens in the whole window, also when the form is inside the popup.
          if (url.charAt(0) === '/' && url.charAt(1) !== '/') { (window.top || window).location.href = url; return; }
          throw new Error((body && body.error) || PP_UNAVAILABLE);
        })
        .catch(function (err) {
          ppErr.textContent = (err && err.message) || PP_UNAVAILABLE;
          ppErr.hidden = false;
          ppBusy(false);
          updatePrepaid();
        });
    });
  }

  // ── Partial COD (must match backend/utils/partialCod.computeAdvance / advanceRequired) ──────
  // The server works the amount out again from the Shopify price; Shopify checkout takes the advance.
  var PC = BOOT.partial;
  var pcBox = document.getElementById('ccf-pc');
  function pcTotal() {
    var qty = ppQty();
    var price = Number(BOOT.price) || 0;
    var tier = QT.enabled ? qtPickTier(QT.tiers, qty) : null;
    var subC = Math.round(price * 100) * qty;
    var tierOffC = tier ? subC - Math.round(qtTotal(price, qty, tier) * 100) : 0;
    var codeOffC = ccfCodeOff(subC, CLAIM);
    return (subC - Math.max(tierOffC, codeOffC)) / 100;
  }
  function pcAdvance(total) {
    if (!PC || !(total > 0)) return 0;
    var a = PC.advanceType === 'percent' ? total * Number(PC.value) / 100 : Number(PC.value);
    if (PC.advanceType === 'percent' && Number(PC.maxAdvance) > 0) a = Math.min(a, Number(PC.maxAdvance));
    a = Math.floor(a + 1e-6);
    return a >= 1 && a < total ? a : 0;
  }
  function pcMust(total) { return Number(PC.mustAbove) > 0 && total >= Number(PC.mustAbove) && pcAdvance(total) > 0; }
  function pcChosen() {
    if (!PC || !pcBox || pcBox.hidden) return false;
    var r = form.querySelector('input[name="ccf-pay"]:checked');
    return !!r && r.value === 'partial';
  }
  function pcButtonText() {
    if (pcChosen()) btn.textContent = 'Pay ' + ccfMoney(pcAdvance(pcTotal()), true) + ' & place order';
    else btn.textContent = (BOOT.design && BOOT.design.buttonText) || 'Place order \\u00b7 Pay on delivery';
    var noAdv = document.getElementById('ccf-trust-noadv');
    if (noAdv) noAdv.hidden = pcChosen();
  }
  function updatePartial() {
    if (!PC || !pcBox) return;
    var total = pcTotal();
    var adv = BOOT.productId ? pcAdvance(total) : 0;
    pcBox.hidden = !adv;
    if (adv) {
      var must = pcMust(total);
      document.getElementById('ccf-pc-now').textContent = 'Pay ' + ccfMoney(adv, true) + ' now';
      document.getElementById('ccf-pc-rest').textContent = 'and ' + ccfMoney(Math.round((total - adv) * 100) / 100, true) + ' in cash on delivery.';
      document.getElementById('ccf-pc-full').textContent = ccfMoney(total, true) + ' in cash when it arrives.';
      document.getElementById('ccf-pc-full-opt').hidden = must;
      document.getElementById('ccf-pc-must').hidden = !must;
      if (must) form.querySelector('input[name="ccf-pay"][value="partial"]').checked = true;
    }
    if (!btn.disabled) pcButtonText();
  }
  var pcRadios = form.querySelectorAll('input[name="ccf-pay"]');
  for (var pri = 0; pri < pcRadios.length; pri++) pcRadios[pri].addEventListener('change', function () { if (!btn.disabled) pcButtonText(); });

  // Update summary on quantity change
  var qtyInputEl = document.getElementById('ccf-qty');
  if (qtyInputEl) {
    qtyInputEl.addEventListener('input', updateSummary);
    qtyInputEl.addEventListener('change', updateSummary);
    qtyInputEl.addEventListener('input', updatePrepaid);
    qtyInputEl.addEventListener('change', updatePrepaid);
    qtyInputEl.addEventListener('input', updatePartial);
    qtyInputEl.addEventListener('change', updatePartial);
  }
  // − / + next to the quantity (same input, so the totals and the pay-online price follow).
  var qtyMinus = document.getElementById('qty-minus');
  var qtyPlus = document.getElementById('qty-plus');
  function syncQtyButtons() { if (qtyMinus && qtyInputEl) qtyMinus.disabled = (parseInt(qtyInputEl.value, 10) || 1) <= 1; }
  function stepQty(d) {
    if (!qtyInputEl) return;
    qtyInputEl.value = String(Math.max(1, (parseInt(qtyInputEl.value, 10) || 1) + d));
    qtyInputEl.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (qtyMinus) qtyMinus.addEventListener('click', function () { stepQty(-1); });
  if (qtyPlus) qtyPlus.addEventListener('click', function () { stepQty(1); });
  if (qtyInputEl) qtyInputEl.addEventListener('input', syncQtyButtons);
  syncQtyButtons();
  updateSummary();
  updatePrepaid();
  updatePartial();

  // ── Phase 113: phone OTP. A correct code marks the order "phone verified" and fills the details saved
  // on this store's last order with this number. Never blocks the order: Skip shows after 30 s or when the
  // code can't be sent. Written without backslashes (server template string).
  // Phase W6b: when the code is due at load, only the phone step shows; the rest (#ccf-rest) opens inline after
  // a correct code or Continue without code, and never closes again. The code goes on WhatsApp (W6a) or SMS.
  var OTP = BOOT.otp || null;
  var OTP_WHERE = OTP && OTP.channel === 'whatsapp' ? 'WhatsApp' : 'the SMS';
  var restEl = document.getElementById('ccf-rest');
  var otpGated = false;
  if (BOOT.whatsappAsk) document.getElementById('ccf-wa').hidden = false; // Phase W3c
  var otpBox = document.getElementById('ccf-otp');
  var otpEls = {
    ask: document.getElementById('ccf-otp-ask'), enter: document.getElementById('ccf-otp-enter'),
    send: document.getElementById('ccf-otp-send'), check: document.getElementById('ccf-otp-check'),
    code: document.getElementById('ccf-otp-code'), boxes: document.getElementById('ccf-otp-boxes'), done: document.getElementById('ccf-otp-done'),
    msg: document.getElementById('ccf-otp-msg'), resend: document.getElementById('ccf-otp-resend'),
    skip: document.getElementById('ccf-otp-skip'), phone: document.getElementById('ccf-phone'),
    open: document.getElementById('ccf-otp-open'), qr: document.getElementById('ccf-otp-qr'),
    qrimg: document.getElementById('ccf-otp-qrimg'), scan: document.getElementById('ccf-otp-scan'),
    waittext: document.getElementById('ccf-otp-waittext')
  };
  // Phase W6e: the shopper sends the code to the store's WhatsApp (channel whatsapp_in). Phone: the button is the
  // wa.me link itself (the code starts once the number is valid), so the tap opens WhatsApp; desktop: a QR to scan.
  var OTP_IN = !!(OTP && OTP.channel === 'whatsapp_in');
  var IN_KEY = 'ccf-otp-in:' + BOOT.shop;
  var IN_PRE = 'ccf-otp-in-pre:' + BOOT.shop; // W6f: codes started before the tap, so a reload reuses them
  var inState = null; // { phone, ref, waLink, qr, at, until, keep } of the code on screen
  var inCache = {}; // phone -> its open code: a repeat tap reopens the same message
  var inBusy = null;
  var inPre = null;
  var inTimer = null;
  var inAsking = 0; // when the last status call went out (a stuck one is given up after 8 s)
  var inDesk = false;
  try { inDesk = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches); } catch (e) {}
  // Phase W6g: on a phone the form makes the code and its secret ref itself, so "Verify on WhatsApp" is a real wa.me
  // link before any tap and the tap never waits for the server (in-app browsers block a WhatsApp opened after a wait).
  // The tap then tells the server which number the code is for (POST /otp/start), again until it answers.
  function inMint() {
    try {
      var c = window.crypto;
      if (inDesk || !OTP_IN || !OTP.to || !c || !c.getRandomValues) return null;
      var b = new Uint8Array(28);
      c.getRandomValues(b);
      var ref = '';
      for (var i = 0; i < 24; i++) ref += (b[i] < 16 ? '0' : '') + b[i].toString(16);
      var code = String((b[24] * 16777216 + b[25] * 65536 + b[26] * 256 + b[27]) % 1000000);
      while (code.length < 6) code = '0' + code;
      return { code: code, ref: ref, waLink: 'https://wa.me/' + OTP.to + '?text=' + encodeURIComponent((OTP.text || 'Verify my number:') + ' ' + code) };
    } catch (e) { return null; }
  }
  var inNext = inMint(); // the code for the next number tapped (a new one after each)
  var inBeginning = null; // { ref, at } of the start on its way
  var inShowSoon = null; // the step to show once the tap that opened WhatsApp is done
  if (otpEls.open) otpEls.open.textContent = inDesk ? 'Use WhatsApp on this computer' : 'Open WhatsApp';
  var otpToken = '';
  var otpPhoneDone = '';
  var otpSkipped = false;
  var otpSkipTimer = null;
  var otpGetLabel = otpEls.send ? otpEls.send.textContent : '';
  function otpOpenRest(focusNext) {
    if (!otpGated) return;
    otpGated = false;
    if (restEl) restEl.hidden = false;
    if (otpBox) otpBox.classList.add('ccf-otp-inline');
    if (!focusNext) return;
    var ids = ['ccf-name', 'ccf-address', 'ccf-pincode'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && !String(el.value || '').trim()) { try { el.focus(); } catch (e) {} return; }
    }
  }
  function otpNeeded() {
    if (!OTP || !otpBox) return false;
    if (OTP.mode === 'all') return true;
    return pcTotal() >= (Number(OTP.above) || 0);
  }
  function otpMsg(text, bad) {
    otpEls.msg.textContent = text || '';
    otpEls.msg.className = bad ? 'ccf-otp-msg bad' : 'ccf-otp-msg';
  }
  function otpShowSkip() { otpEls.skip.hidden = false; }
  // Phase 190: the boxes show what is in the one real field.
  function otpDraw(bad) {
    if (!otpEls.boxes) return;
    var v = otpEls.code.value;
    var spans = otpEls.boxes.getElementsByTagName('span');
    for (var i = 0; i < spans.length; i++) {
      spans[i].textContent = v.charAt(i);
      spans[i].className = (v.charAt(i) ? 'full' : '') + (i === Math.min(v.length, spans.length - 1) ? ' at' : '');
    }
    otpEls.boxes.className = bad ? 'ccf-otp-boxes bad' : 'ccf-otp-boxes';
    if (bad) otpEls.code.setAttribute('aria-invalid', 'true'); else otpEls.code.removeAttribute('aria-invalid');
  }
  function otpClear(bad) {
    if (!otpEls.boxes) return;
    otpEls.code.value = '';
    otpDraw(bad);
  }
  function otpType() { // the sixth digit checks the code: nothing left to tap
    var v = otpEls.code.value.replace(/[^0-9]/g, '').slice(0, 6);
    if (v !== otpEls.code.value) otpEls.code.value = v;
    otpDraw(false);
    otpMsg('');
    if (v.length === 6) otpCheck();
  }
  function updateOtp() {
    if (!otpBox) return;
    var need = otpNeeded();
    otpBox.hidden = !need;
    if (!need) otpOpenRest(false); // a smaller order: no code due, the form opens
  }
  function otpReset() { // the number changed: verify again
    otpToken = ''; otpPhoneDone = ''; otpSkipped = false;
    if (OTP_IN) { inStop(); if (otpEls.open) otpEls.open.hidden = true; }
    otpEls.ask.hidden = false; otpEls.enter.hidden = true; otpEls.done.hidden = true;
    otpEls.resend.hidden = true; otpEls.skip.hidden = true; otpMsg(''); otpClear(false);
    if (otpSkipTimer) { clearTimeout(otpSkipTimer); otpSkipTimer = null; }
  }
  function otpPost(path, body, keep) {
    return fetch('/apps/cartncodform/otp/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      keepalive: !!keep // W6g: still sent when the tap has just switched to WhatsApp
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function otpSend() {
    var phone = (otpEls.phone.value || '').trim();
    var bad = phoneProblem(phone);
    if (bad) { markField('ccf-phone', ''); otpMsg(bad, true); return; }
    otpEls.send.disabled = true; otpEls.resend.hidden = true;
    otpEls.send.textContent = 'Sending…';
    otpMsg('');
    function sendDone() { otpEls.send.disabled = false; otpEls.send.textContent = otpGetLabel; }
    otpPost('send', { phone: phone }).then(function (r) {
      sendDone();
      if (r && r.ok) {
        otpEls.ask.hidden = true; otpEls.enter.hidden = false;
        otpClear(false);
        try { otpEls.code.focus(); } catch (e) {}
        if (otpSkipTimer) clearTimeout(otpSkipTimer);
        otpSkipTimer = setTimeout(function () { otpEls.resend.hidden = false; otpShowSkip(); }, (Number(r.resendIn) || 30) * 1000);
        return;
      }
      otpMsg((r && r.error) || 'We could not send the code. You can order without it.', true);
      if (!r || r.code !== 'PHONE') otpShowSkip();
      if (r && r.code === 'TOO_SOON') otpEls.resend.hidden = false;
    }).catch(function () {
      sendDone();
      otpMsg('We could not send the code. You can order without it.', true);
      otpShowSkip();
    });
  }
  function otpFill(saved) {
    if (!saved) return false;
    var filled = false;
    [['ccf-name', 'name'], ['ccf-email', 'email'], ['ccf-address', 'address'], ['ccf-city', 'city'], ['ccf-pincode', 'pincode']].forEach(function (p) {
      var el = document.getElementById(p[0]);
      if (el && !String(el.value || '').trim() && saved[p[1]]) { el.value = saved[p[1]]; filled = true; }
    });
    if (filled && typeof lookupPin === 'function') lookupPin();
    return filled;
  }
  function otpCheck() {
    if (otpEls.check.disabled) return; // already being checked
    var code = String(otpEls.code.value || '').split(' ').join('');
    if (!/^[0-9]{6}$/.test(code)) { otpMsg('Enter the 6-digit code from ' + OTP_WHERE + '.', true); return; }
    otpEls.check.disabled = true;
    otpEls.check.textContent = 'Checking…';
    function checkDone() { otpEls.check.disabled = false; otpEls.check.textContent = 'Verify'; }
    var phone = (otpEls.phone.value || '').trim();
    otpPost('verify', { phone: phone, code: code }).then(function (r) {
      checkDone();
      if (r && r.ok) {
        otpToken = r.token; otpPhoneDone = phone;
        if (otpSkipTimer) { clearTimeout(otpSkipTimer); otpSkipTimer = null; }
        otpEls.enter.hidden = true; otpEls.resend.hidden = true; otpEls.skip.hidden = true; otpEls.done.hidden = false;
        otpMsg('');
        otpFill(r.saved); // the saved address shows in the fields themselves
        otpOpenRest(true);
        return;
      }
      otpMsg((r && r.error) || 'Could not check the code.', true);
      if (r && (r.code === 'WRONG' || r.code === 'EXPIRED' || r.code === 'TOO_MANY')) { // type it again; no answer: the digits stay for Verify
        otpClear(true);
        try { otpEls.code.focus(); } catch (e) {}
      }
      if (r && (r.code === 'EXPIRED' || r.code === 'TOO_MANY')) { otpEls.resend.hidden = false; otpShowSkip(); }
    }).catch(function () {
      checkDone();
      otpMsg('Could not check the code. You can order without it.', true);
      otpShowSkip();
    });
  }
  // ---- Phase W6e: the shopper sends the code (POST /otp/start, then /otp/status until the webhook saw it).
  // sessionStorage keeps the step across a reload or a trip to WhatsApp (70 min: the token is good for 60 min after
  // the check). The form asks every 2 s while it is visible, and at once when the shopper comes back.
  function inSave() {
    try {
      if (inState) sessionStorage.setItem(IN_KEY, JSON.stringify(inState));
      else sessionStorage.removeItem(IN_KEY);
    } catch (e) {}
  }
  function inValid(s) {
    return !!(s && /^[0-9a-f]{48}$/.test(String(s.ref)) && Number(s.keep) > Date.now() &&
      /^https:[/][/]wa[.]me[/]/.test(String(s.waLink)) && typeof s.phone === 'string');
  }
  function inLoad() {
    try {
      var s = JSON.parse(sessionStorage.getItem(IN_KEY) || 'null');
      if (inValid(s)) return s;
    } catch (e) {}
    try { sessionStorage.removeItem(IN_KEY); } catch (e2) {}
    return null;
  }
  function inSaveCache() { // W6f: open codes by phone, not only the one on screen
    try {
      var keep = {};
      Object.keys(inCache).forEach(function (p) { if (inCache[p].until > Date.now()) keep[p] = inCache[p]; });
      sessionStorage.setItem(IN_PRE, JSON.stringify(keep));
    } catch (e) {}
  }
  function inLoadCache() {
    try {
      var all = JSON.parse(sessionStorage.getItem(IN_PRE) || '{}') || {};
      Object.keys(all).forEach(function (p) {
        var c = all[p];
        if (inValid(c) && c.phone === p && c.until > Date.now()) inCache[p] = c;
      });
    } catch (e) {}
  }
  function inFresh(phone) {
    var s = inCache[phone];
    return !!(s && s.until > Date.now() + 5000 && (!inDesk || s.qr));
  }
  function inLink(s) {
    var to = s || inNext;
    otpEls.send.setAttribute('href', to && !inDesk ? to.waLink : '#');
    if (otpEls.open) otpEls.open.setAttribute('href', s ? s.waLink : '#');
  }
  function inStart(phone) { // -> the open code for this phone (a new one when needed)
    if (inFresh(phone)) return Promise.resolve(inCache[phone]);
    if (inBusy && inBusy.phone === phone) return inBusy.p;
    var p = otpPost('start', { phone: phone, qr: inDesk ? 1 : 0 }).then(function (r) {
      if (inBusy && inBusy.p === p) inBusy = null;
      if (!r || !r.ok) throw (r || {});
      var now = Date.now();
      var qr = /^data:image[/]svg[+]xml;base64,/.test(String(r.qr || '')) ? r.qr : '';
      var s = { phone: phone, ref: r.ref, waLink: r.waLink, qr: qr, at: now, until: now + (Number(r.expiresIn) || 600) * 1000, keep: now + 70 * 60 * 1000 };
      inCache[phone] = s;
      inSaveCache();
      return s;
    }, function () { if (inBusy && inBusy.p === p) inBusy = null; throw {}; });
    inBusy = { phone: phone, p: p };
    return p;
  }
  function inPhoneInput() { // phone: the button is this number's link at once
    if (inPre) { clearTimeout(inPre); inPre = null; }
    var phone = (otpEls.phone.value || '').trim();
    inLink(inFresh(phone) ? inCache[phone] : null);
    // W6g: with a form-made code nothing starts before the tap. Without one (no crypto): start once valid, as before.
    if (inNext || inDesk || otpBox.hidden || otpEls.ask.hidden || otpToken || otpSkipped || phoneProblem(phone) || inFresh(phone)) return;
    inPre = setTimeout(function () {
      inPre = null;
      inStart(phone).then(function (s) {
        if ((otpEls.phone.value || '').trim() === s.phone && !otpEls.ask.hidden) inLink(s);
      }, function () {});
    }, 500);
  }
  function inOpen(s) { try { window.open(s.waLink, '_blank', 'noopener'); } catch (e) {} }
  function inVerify(e) {
    var phone = (otpEls.phone.value || '').trim();
    var bad = phoneProblem(phone);
    if (bad) { if (e) e.preventDefault(); markField('ccf-phone', ''); otpMsg(bad, true); return; }
    otpMsg('');
    if (inFresh(phone)) { // the same message again: no new code, no wait
      var s = inCache[phone];
      if (inDesk) { if (e) e.preventDefault(); }
      else if (e) { otpEls.send.setAttribute('href', s.waLink); inTapped(s); return; } // the tap follows this link
      else inOpen(s); // Enter: no link was tapped
      inWait(s);
      return;
    }
    if (inNext) { // W6g: a new number: the tap opens WhatsApp with the form's code; the number goes to the server now
      var now = Date.now();
      var n = { phone: phone, ref: inNext.ref, code: inNext.code, waLink: inNext.waLink, qr: '', at: now, until: now + 600000, keep: now + 70 * 60 * 1000, started: false };
      inNext = inMint();
      inCache[phone] = n;
      inSaveCache();
      if (e) { otpEls.send.setAttribute('href', n.waLink); inTapped(n); return; }
      inOpen(n); // Enter: no link was tapped
      inWait(n); // saved for a reload; its first check sends the number
      return;
    }
    if (e) e.preventDefault();
    otpEls.send.setAttribute('aria-busy', 'true');
    inStart(phone).then(function (s2) {
      otpEls.send.removeAttribute('aria-busy');
      if ((otpEls.phone.value || '').trim() !== s2.phone) return;
      if (!inDesk) inOpen(s2); // can be blocked after the wait: Open WhatsApp is right there
      inWait(s2);
    }, function (r) {
      otpEls.send.removeAttribute('aria-busy');
      otpMsg((r && r.error) || 'Could not start the check. You can order without it.', true);
      if (!r || r.code !== 'PHONE') otpShowSkip();
    });
  }
  // W6g: a tap on the link: the step is saved and the number sent in the tap itself, but the tapped link stays on
  // screen until the tap is done (the browser follows it after this handler); "Waiting…" shows right after.
  function inTapped(s) {
    inState = s; inSave(); inLink(s);
    if (s.started === false) inBegin(s);
    inShowSoon = s;
    setTimeout(inShowNow, 0);
  }
  function inShowNow() { // also when the shopper is back from WhatsApp, in case that timer was held up
    var s = inShowSoon;
    inShowSoon = null;
    if (s && inState === s && !otpToken) inWait(s);
  }
  function inWait(s) {
    inState = s; inSave(); inLink(s);
    otpEls.ask.hidden = true; otpEls.enter.hidden = false; otpEls.done.hidden = true;
    if (otpEls.open) otpEls.open.hidden = false;
    var qr = !!(inDesk && /^data:image[/]svg[+]xml;base64,/.test(String(s.qr || ''))); // also when read back from storage
    if (otpEls.qr) otpEls.qr.hidden = !qr;
    if (otpEls.scan) otpEls.scan.hidden = !qr;
    if (qr && otpEls.qrimg) otpEls.qrimg.setAttribute('src', s.qr);
    if (otpEls.waittext) otpEls.waittext.textContent = inDesk ? 'Waiting for your message…' : 'Waiting for your WhatsApp message…';
    if (otpSkipTimer) clearTimeout(otpSkipTimer);
    otpSkipTimer = setTimeout(otpShowSkip, Math.max(0, s.at + 30000 - Date.now())); // 30 s from the start, as before
    inStop();
    inTimer = setInterval(function () {
      if (document.hidden) return;
      inPollNow();
      if (inState && Date.now() > inState.until + 10000) inStop(); // that last answer says expired
    }, 2000);
    inPollNow();
  }
  function inStop() { if (inTimer) { clearInterval(inTimer); inTimer = null; } }
  function inForget(s) {
    if (inCache[s.phone] === s) { delete inCache[s.phone]; inSaveCache(); }
    if (inState === s) { inState = null; inSave(); }
    inLink(null);
  }
  function inBegin(s) { // W6g: tie the form's code to the typed number; again on each check until it answers
    if (inBeginning && inBeginning.ref === s.ref && Date.now() - inBeginning.at < 8000) return;
    inBeginning = { ref: s.ref, at: Date.now() };
    otpPost('start', { phone: s.phone, code: s.code, ref: s.ref }, true).then(function (r) {
      inBeginning = null;
      r = r || {};
      if (r.ok) {
        s.started = true;
        if (r.waLink && r.waLink !== s.waLink) { // that code was taken meanwhile (very rare): send the new message
          s.waLink = r.waLink; s.code = r.code;
          if (inState === s) { inLink(s); otpMsg('Tap Open WhatsApp and send this new message.', true); }
        }
        inSaveCache();
        if (inState === s) { inSave(); inPollNow(); }
        return;
      }
      if (['PHONE', 'OFF', 'TOO_MANY', 'REF'].indexOf(r.code) < 0) return; // no clear answer: tried again later
      inStop(); inForget(s);
      if (inState) return;
      otpEls.enter.hidden = true; otpEls.ask.hidden = false;
      if (otpEls.open) otpEls.open.hidden = true;
      otpMsg(r.error || 'Could not start the check. You can order without it.', true);
      if (r.code !== 'PHONE' && r.code !== 'REF') otpShowSkip();
    }, function () { inBeginning = null; }); // no answer (offline, WhatsApp took over): tried again when back
  }
  function inPollNow() {
    var s = inState;
    if (s && s.started === false) { inBegin(s); return; } // W6g: the number isn't with the server yet
    if (!s || (inAsking && Date.now() - inAsking < 8000)) return;
    inAsking = Date.now();
    otpPost('status', { ref: s.ref }).then(function (r) {
      inAsking = 0;
      if (inState === s) inGot(s, r || {});
    }, function () { inAsking = 0; });
  }
  function inGot(s, r) {
    if (r.state === 'verified' && r.token) {
      inStop();
      otpToken = r.token; otpPhoneDone = s.phone;
      if (otpSkipTimer) { clearTimeout(otpSkipTimer); otpSkipTimer = null; }
      otpEls.ask.hidden = true; otpEls.enter.hidden = true; otpEls.resend.hidden = true; otpEls.skip.hidden = true;
      if (otpEls.open) otpEls.open.hidden = true;
      otpEls.done.hidden = false;
      otpMsg('');
      otpFill(r.saved); // the saved address shows in the fields themselves
      otpOpenRest(true);
      return;
    }
    if (r.state === 'other_number') {
      otpMsg('This message came from a different number. Send it from WhatsApp on ' + s.phone + '.', true);
      return;
    }
    if (r.state === 'no_phone') { // WhatsApp left the number out (username): no proof possible
      inStop();
      otpEls.enter.hidden = true;
      if (otpEls.open) otpEls.open.hidden = true;
      otpMsg("We couldn't see your number on WhatsApp. You can place your order without the code.", true);
      otpShowSkip();
      return;
    }
    if (r.state === 'expired') {
      inStop(); inForget(s);
      otpEls.enter.hidden = true; otpEls.ask.hidden = false;
      if (otpEls.open) otpEls.open.hidden = true;
      otpMsg('This code has expired. Tap Verify on WhatsApp again.', true);
      otpShowSkip();
      inPhoneInput(); // phone: a fresh link for the next tap
    }
  }
  function inResume() { // back from WhatsApp to a reloaded page: the same step
    var s = inLoad();
    if (!s) return;
    if (!String(otpEls.phone.value || '').trim()) otpEls.phone.value = s.phone;
    if ((otpEls.phone.value || '').trim() !== s.phone) return;
    inCache[s.phone] = s;
    if (s.until > Date.now()) { inWait(s); return; }
    inState = s; // its time is over: only a check that already went through comes back
    otpPost('status', { ref: s.ref }).then(function (r) {
      if (r && r.state === 'verified' && r.token) inGot(s, r); else inForget(s);
    }, function () {});
  }

  if (otpBox && OTP) {
    if (OTP_IN) {
      otpEls.send.addEventListener('click', inVerify);
      document.addEventListener('visibilitychange', function () { if (document.hidden) return; inShowNow(); if (inTimer) inPollNow(); });
      window.addEventListener('focus', function () { inShowNow(); if (inTimer) inPollNow(); });
    } else {
      otpEls.send.addEventListener('click', otpSend);
      otpEls.resend.addEventListener('click', function () { otpEls.ask.hidden = true; otpSend(); });
      otpEls.check.addEventListener('click', otpCheck);
      otpEls.code.addEventListener('input', otpType);
      otpDraw(false);
      otpEls.code.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); otpCheck(); } });
    }
    otpEls.skip.addEventListener('click', function () {
      otpSkipped = true; otpEls.ask.hidden = true; otpEls.enter.hidden = true;
      otpEls.resend.hidden = true; otpEls.skip.hidden = true;
      if (OTP_IN) {
        inStop();
        if (otpEls.open) otpEls.open.hidden = true;
        if (inState) { inState = null; inSave(); }
      }
      if (otpSkipTimer) { clearTimeout(otpSkipTimer); otpSkipTimer = null; }
      otpMsg('');
      otpOpenRest(true);
    });
    // Phase W6b: Enter in the phone field asks for the code while the rest is closed.
    otpEls.phone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && otpGated && !otpEls.ask.hidden) { e.preventDefault(); if (OTP_IN) inVerify(null); else otpSend(); }
    });
    otpEls.phone.addEventListener('input', function () {
      if (otpToken || otpSkipped || !otpEls.enter.hidden) {
        if ((otpEls.phone.value || '').trim() !== otpPhoneDone) otpReset();
      }
      if (OTP_IN) inPhoneInput();
    });
    if (qtyInputEl) { qtyInputEl.addEventListener('input', updateOtp); qtyInputEl.addEventListener('change', updateOtp); }
  }
  if (otpBox && OTP && restEl && otpNeeded()) { otpGated = true; restEl.hidden = true; } // phone step first
  else if (otpBox) otpBox.classList.add('ccf-otp-inline');
  updateOtp();
  if (OTP_IN && otpEls.send) inLink(null); // W6g: a real link from the start
  if (OTP_IN && otpBox && !otpBox.hidden) {
    inLoadCache(); // W6f: a code started before a reload is reused, not asked again
    inResume(); // Phase W6e
    if (!inState) inPhoneInput(); // a number the browser kept after the reload gets its link
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errBox.style.display = 'none';
    // Phase W6b: the rest is still closed -> this was Enter on the phone step: send or check the code.
    if (otpGated) {
      if (OTP_IN) { if (!otpEls.ask.hidden) inVerify(null); else if (!otpEls.enter.hidden) inPollNow(); }
      else if (!otpEls.ask.hidden) otpSend();
      else if (!otpEls.enter.hidden) otpCheck();
      return;
    }

    var data = new FormData(form);
    var name = (data.get('name') || '').trim();
    var phone = (data.get('phone') || '').trim();
    var address = (data.get('address') || '').trim();

    if (!name || !phone || !address) {
      showError('Name, phone and address are required.');
      return;
    }
    var phoneErr = phoneProblem(phone);
    if (phoneErr) { markField('ccf-phone', phoneErr); return; }
    var pinErr = pincodeProblem(data.get('pincode'));
    if (pinErr) { markField('ccf-pincode', pinErr); return; }
    // Phase 141: extra fields the seller made a must.
    var need = [['email', 'ccf-email', 'Please enter your email.'], ['city', 'ccf-city', 'Please enter your city.'], ['landmark', 'ccf-landmark', 'Please enter a landmark.']];
    for (var ni = 0; ni < need.length; ni++) {
      var nf = BOOT.design && BOOT.design.fields && BOOT.design.fields[need[ni][0]];
      if (nf && nf.show && nf.required && !String(data.get(need[ni][0]) || '').trim()) { markField(need[ni][1], need[ni][2]); return; }
    }
    // Phase 113: OTP due -> verify first, unless the shopper chose to skip (Skip shows when it can't be done).
    if (otpNeeded() && !otpToken && !otpSkipped) {
      showError('Verify your number first: tap ' + otpGetLabel + '.');
      try { (otpEls.enter.hidden || !otpEls.code ? otpEls.send : otpEls.code).focus(); } catch (err2) {}
      return;
    }

    var orderBody = {
      shopDomain: BOOT.shop,
      name: name,
      phone: phone,
      address: address,
      email: (data.get('email') || '').trim(),
      city: (data.get('city') || '').trim(),
      landmark: (data.get('landmark') || '').trim(),
      askedFields: ['email', 'city', 'landmark'].filter(function (k) { return !!document.getElementById('ccf-' + k); }), // phase 145
      pincode: (data.get('pincode') || '').trim(),
      quantity: Math.max(1, parseInt(qtyInputEl ? qtyInputEl.value : data.get('quantity'), 10) || 1),
      productName: BOOT.productName,
      productPrice: Number(BOOT.price) || 0,
      productId: BOOT.productId,
      variantId: BOOT.variantId || null,
      discountCode: chosenCode || null,
      otpToken: otpToken || null
    };
    // Phase W3c: only a box the shopper ticked counts.
    var waOk = document.getElementById('ccf-wa-ok');
    if (BOOT.whatsappAsk && waOk && waOk.checked) orderBody.whatsappConsent = true;
    // Partial COD (phase AR9): the server makes a Shopify checkout for the advance and the shopper pays there.
    if (pcChosen()) orderBody.payAdvance = true;
    sendOrder(orderBody);
  });

  function sendOrder(orderBody) {
    btn.disabled = true;
    btn.textContent = 'Placing your order\\u2026';

    fetch('/apps/cartncodform/cod-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderBody)
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) {
          return { ok: r.ok, body: body };
        });
      })
      .then(function (result) {
        if (!result.ok || !result.body.success) {
          if (result.body && (result.body.field === 'phone' || result.body.field === 'pincode')) markField('ccf-' + result.body.field);
          // Phase 117: no cash on delivery for this phone / address -> a Pay online button (Shopify checkout).
          if (result.body && (result.body.code === 'PAY_ONLINE' || result.body.code === 'COD_BLOCKED')) {
            btn.disabled = false;
            pcButtonText();
            showError(result.body.error, result.body.field);
            if (BOOT.variantId) {
              var payLink = document.createElement('a');
              payLink.className = 'ccf-payonline';
              payLink.textContent = 'Pay online';
              payLink.href = '/cart/' + encodeURIComponent(BOOT.variantId) + ':' + orderBody.quantity;
              payLink.target = '_top';
              payLink.style.cssText = 'display:block;margin-top:10px;padding:12px;border-radius:10px;background:#111;color:#fff;text-align:center;font-weight:600;text-decoration:none;';
              errBox.appendChild(payLink);
            }
            return;
          }
          var failed = new Error((result.body && result.body.error) || 'Order failed. Please try again.');
          failed.field = result.body && result.body.field;
          throw failed;
        }
        if (result.body.checkoutUrl) {
          btn.textContent = 'Opening secure checkout\u2026';
          try { window.top.location.href = result.body.checkoutUrl; } catch (navErr) { window.location.href = result.body.checkoutUrl; }
          return;
        }
        card.innerHTML = '';
        var ok = document.createElement('div');
        ok.className = 'ok';
        var tick = document.createElement('div');
        tick.className = 'tick';
        tick.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
        var h2 = document.createElement('h2');
        h2.textContent = (BOOT.design && BOOT.design.thankYouTitle) || 'Order placed!';
        var p = document.createElement('p');
        p.textContent = (BOOT.design && BOOT.design.thankYouText) || 'Thank you! We will call or WhatsApp you soon to confirm. Pay in cash when it arrives.';
        ok.appendChild(tick);
        ok.appendChild(h2);
        ok.appendChild(p);
        card.appendChild(ok);

        // Post-order birthday ask: shown on first COD order when enabled and
        // the customer has not already provided their birthday (server + localStorage).
        if (BOOT.postOrderEnabled && result.body.isFirstOrder && !result.body.hasBirthday) {
          var bdKey = 'ccf_bday_' + BOOT.shop;
          var bdSaved = false;
          try { bdSaved = !!localStorage.getItem(bdKey); } catch (e) {}
          if (!bdSaved) {
            var bdAsk = document.createElement('div');
            bdAsk.className = 'bday-ask';

            var bdP = document.createElement('p');
            var bdPitchCustom = BOOT.postOrderCopy && BOOT.postOrderCopy.pitch ? BOOT.postOrderCopy.pitch.split('{pct}').join(String(BOOT.birthdayPct)) : '';
            bdP.textContent = bdPitchCustom || ('One more thing — Share your birthday for ' + BOOT.birthdayPct + '% off on the day.');
            bdAsk.appendChild(bdP);

            var bdConsent = document.createElement('div');
            bdConsent.className = 'bday-consent';
            bdConsent.textContent = BOOT.consentText;
            bdAsk.appendChild(bdConsent);

            var bdRow = document.createElement('div');
            bdRow.className = 'bday-row';
            var MONTHS = ['Month','January','February','March','April','May','June','July','August','September','October','November','December'];
            var bdMonth = document.createElement('select');
            bdMonth.setAttribute('aria-label', 'Birthday month');
            for (var bmi = 0; bmi < MONTHS.length; bmi++) {
              var bmo = document.createElement('option');
              bmo.value = String(bmi);
              bmo.textContent = MONTHS[bmi];
              bdMonth.appendChild(bmo);
            }
            bdRow.appendChild(bdMonth);
            var bdDay = document.createElement('select');
            bdDay.setAttribute('aria-label', 'Birthday day');
            bdDay.style.width = '84px';
            var bdo0 = document.createElement('option');
            bdo0.value = '0'; bdo0.textContent = 'Day'; bdDay.appendChild(bdo0);
            for (var bdi = 1; bdi <= 31; bdi++) {
              var bdo = document.createElement('option');
              bdo.value = String(bdi); bdo.textContent = String(bdi); bdDay.appendChild(bdo);
            }
            bdRow.appendChild(bdDay);
            bdAsk.appendChild(bdRow);

            var bdBtn = document.createElement('button');
            bdBtn.type = 'button'; bdBtn.className = 'bday-btn';
            bdBtn.textContent = (BOOT.postOrderCopy && BOOT.postOrderCopy.button) || 'Save my birthday';
            bdAsk.appendChild(bdBtn);

            var bdSkip = document.createElement('button');
            bdSkip.type = 'button'; bdSkip.className = 'bday-skip';
            bdSkip.textContent = (BOOT.postOrderCopy && BOOT.postOrderCopy.skip) || 'Skip';
            bdAsk.appendChild(bdSkip);

            var bdErr = document.createElement('div');
            bdErr.className = 'bday-err';
            bdAsk.appendChild(bdErr);

            card.appendChild(bdAsk);

            bdSkip.addEventListener('click', function() {
              try { bdAsk.parentNode.removeChild(bdAsk); } catch (_) {}
            });

            bdBtn.addEventListener('click', function() {
              var m = parseInt(bdMonth.value, 10);
              var d = parseInt(bdDay.value, 10);
              if (!m || !d) {
                bdErr.textContent = (BOOT.postOrderCopy && BOOT.postOrderCopy.error) || 'Please select a month and day.';
                bdErr.style.display = '';
                return;
              }
              bdErr.style.display = 'none';
              bdBtn.disabled = true; bdBtn.textContent = 'Saving…';
              fetch(window.location.origin + '/apps/cartncodform/birthday?shop=' + encodeURIComponent(BOOT.shop), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ month: m, day: d, source: 'post_order', phone: phone })
              })
                .then(function() {
                  try { localStorage.setItem(bdKey, '1'); } catch (e) {}
                  bdAsk.innerHTML = '';
                  var thanks = document.createElement('p');
                  thanks.style.cssText = 'text-align:center;font-size:13px;color:#16a34a;margin:8px 0 0;';
                  thanks.textContent = (BOOT.postOrderCopy && BOOT.postOrderCopy.saved) || 'Birthday saved! Your offer will arrive on your birthday.';
                  bdAsk.appendChild(thanks);
                })
                .catch(function() {
                  bdBtn.disabled = false; bdBtn.textContent = (BOOT.postOrderCopy && BOOT.postOrderCopy.button) || 'Save my birthday';
                });
            });
          }
        }
      })
      .catch(function (err) {
        btn.disabled = false;
        pcButtonText();
        showError(err.message || 'Something went wrong. Please try again.', err.field);
      });
  }
})();
</script>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(html);
});

// ---------------------------------------------------------------------------
// COD order submission — the /cod-form page POSTs here through the App Proxy.
// Public storefront route: no requireAuth, protected only by the App Proxy
// signature (hard-enforced).
// ---------------------------------------------------------------------------
/**
 * POST /apps/cartncodform/prepaid-checkout  body: { productId, variantId?, quantity }
 * "Pay online and save" on the COD form: one-time discount code + where to send the customer.
 * The shop comes from the signed App Proxy query only.
 */
router.post('/prepaid-checkout', async (req, res) => {
  if (!verifyProxySignature(req.query)) {
    return res.status(403).json({ ok: false, error: 'Invalid signature' });
  }
  try {
    const body = req.body || {};
    const visitor = String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();
    const r = await createPrepaidCheckout({
      shop: req.query.shop,
      productId: body.productId,
      variantId: body.variantId,
      quantity: body.quantity,
      visitor,
    });
    return res.status(r.status).json(r.body);
  } catch (err) {
    console.error('[prepaid] checkout error:', err.message);
    return res.status(500).json({ ok: false, error: 'Paying online is not available right now. Please use Cash on Delivery.' });
  }
});

// ---------------------------------------------------------------------------
// Phase 113 — phone OTP on the COD form (utils/codOtp.js). Signed App Proxy; never logs the phone or code.
// A failure never stops the order: the form lets the shopper continue without the OTP.
// ---------------------------------------------------------------------------
router.post('/otp/send', async (req, res) => {
  if (!verifyProxySignature(req.query)) return res.status(403).json({ ok: false, error: 'Invalid signature' });
  try {
    const visitor = String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();
    const r = await codOtp.sendCode({ shopDomain: String(req.query.shop || '').toLowerCase(), phone: (req.body || {}).phone, ip: visitor });
    return res.status(r.ok ? 200 : (r.code === 'PHONE' ? 400 : 429)).json(r);
  } catch (err) {
    console.error('[otp] send error:', err.message);
    return res.status(500).json({ ok: false, code: 'SMS_FAILED', error: 'We could not send the code. You can place your order without it.' });
  }
});

router.post('/otp/verify', async (req, res) => {
  if (!verifyProxySignature(req.query)) return res.status(403).json({ ok: false, error: 'Invalid signature' });
  try {
    const body = req.body || {};
    const r = await codOtp.verifyCode({ shopDomain: String(req.query.shop || '').toLowerCase(), phone: body.phone, code: body.code });
    return res.status(r.ok ? 200 : 400).json(r);
  } catch (err) {
    console.error('[otp] verify error:', err.message);
    return res.status(500).json({ ok: false, code: 'ERROR', error: 'Could not check the code. You can place your order without it.' });
  }
});

// Phase W6d — the shopper sends the code to the store's WhatsApp (utils/codOtp.js startInbound / inboundStatus).
// start gives the form a wa.me link and a secret ref; status (ref in the body, out of URLs and logs) reports
// when the Meta webhook saw the code come from the typed number, with the order token.
router.post('/otp/start', async (req, res) => {
  if (!verifyProxySignature(req.query)) return res.status(403).json({ ok: false, error: 'Invalid signature' });
  try {
    const visitor = String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();
    const b = req.body || {};
    // W6g: code and ref come from the form on a phone (it opened WhatsApp with them already).
    const r = await codOtp.startInbound({ shopDomain: String(req.query.shop || '').toLowerCase(), phone: b.phone, code: b.code, ref: b.ref, ip: visitor });
    // W6e: desktop asks for a QR of the link (scan with the phone).
    if (r.ok && (req.body || {}).qr) r.qr = await codOtp.inboundQr(r.waLink).catch(() => null);
    return res.status(r.ok ? 200 : (r.code === 'PHONE' ? 400 : 429)).json(r);
  } catch (err) {
    console.error('[otp] start error:', err.message);
    return res.status(500).json({ ok: false, code: 'ERROR', error: 'Could not start the check. You can place your order without it.' });
  }
});

router.post('/otp/status', async (req, res) => {
  if (!verifyProxySignature(req.query)) return res.status(403).json({ ok: false, error: 'Invalid signature' });
  try {
    const r = await codOtp.inboundStatus({ shopDomain: String(req.query.shop || '').toLowerCase(), ref: (req.body || {}).ref });
    return res.json(r);
  } catch (err) {
    console.error('[otp] status error:', err.message);
    return res.status(500).json({ ok: false, code: 'ERROR' });
  }
});

// ---------------------------------------------------------------------------
// COD form: the shopper typed a 6-digit pincode -> is it on India Post's list, and which
// city / state (utils/pincodes.js). The form fills City with it. POST so the pincode stays
// out of URLs and access logs; nothing is logged or saved. The order route checks it again.
// Phase 130: `refused` = the store's pincode checker has no cash on delivery there; the form says so early.
// ---------------------------------------------------------------------------
router.post('/pincode', async (req, res) => {
  if (!verifyProxySignature(req.query)) {
    return res.status(403).json({ found: false, error: 'Invalid signature' });
  }
  const r = checkPincode(req.body && req.body.pincode);
  if (!r.ok) return res.json({ found: false, error: r.error });
  const refusal = await codRefusal(String(req.query.shop || '').trim().toLowerCase(), r);
  return res.json({
    found: true, pincode: r.pincode, city: r.city, state: r.state, ...(refusal ? { refused: refusal.error } : {}),
  });
});

router.post('/cod-order', async (req, res) => {
  if (!verifyProxySignature(req.query)) {
    console.warn('[proxy] Invalid or missing App Proxy signature on /cod-order — rejecting');
    return res.status(403).json({ success: false, error: 'Invalid signature' });
  }

  try {
    const shop = String(req.query.shop || req.body.shopDomain || '').trim().toLowerCase();
    // Phase 141: the landmark (when the form asks for it) is part of the address the seller sees.
    const address = req.body.address == null ? req.body.address : joinLandmark(req.body.address, req.body.landmark);
    const {
      name,
      phone,
      email,
      city,
      pincode,
      quantity,
      productName,
      productPrice,
    } = req.body;

    if (!shop || !name || !phone || !address) {
      return res
        .status(400)
        .json({ success: false, error: 'shop, name, phone and address are required' });
    }

    // A mobile number the seller can call and a 6-digit pincode (utils/codChecks.js). Checked before
    // the plan limit and before anything is saved. The form shows `error` and marks `field`.
    const contact = checkCodContact({ phone, pincode });
    if (!contact.ok) {
      return res.status(400).json({ success: false, field: contact.field, error: contact.error });
    }
    // Phase 141: extra fields the seller made a must.
    const missing = missingField((await loadDesign(shop)).design, req.body);
    if (missing) return res.status(400).json({ success: false, field: missing.field, error: missing.error });

    // Phase 130 — the seller doesn't deliver to this pincode, or takes no cash there (utils/pincodeChecker.js).
    // PAY_ONLINE makes the form offer a Pay online button.
    const refusal = await codRefusal(shop, contact);
    if (refusal) {
      return res.status(403).json({ success: false, code: refusal.code, field: 'pincode', error: refusal.error });
    }

    if (await isCodOff(shop)) {
      return res.status(403).json({ success: false, code: 'COD_OFF', error: COD_UNAVAILABLE_TEXT });
    }
    if (await isAtLimit(shop, 'codOrders')) {
      return res.status(402).json({ success: false, code: 'PLAN_LIMIT', error: COD_UNAVAILABLE_TEXT });
    }

    const cleanEmail = String(email || '').trim();
    const cleanQty = Math.max(1, Number(quantity) || 1);
    const cleanPrice = Number(productPrice) || 0;

    // Tier saving, the shopper's code and ONE discount (Phase 36), decided on the server — never trust
    // client values (services/codPricing.js, shared with the Partial COD advance).
    const { tierDiscount, best } = await codOrderMoney({
      shop, price: cleanPrice, quantity: cleanQty, productId: req.body.productId, discountCode: req.body.discountCode,
    });

    // Partial COD (phase AR9): "Pay advance" goes to Shopify checkout (services/advanceCheckout.js) and the
    // order is saved when Shopify sends it. An order that must pay the advance cannot skip it.
    const payAdvance = req.body.payAdvance === true;
    const partial = await partialLiveConfig(shop).catch(() => null);
    if (!payAdvance && partial && advanceRequired(partial.settings, best.total)) {
      return res.status(400).json({ success: false, code: 'ADVANCE_REQUIRED', error: 'Please pay the small advance online to place this order.' });
    }
    if (payAdvance && !partial) {
      return res.status(400).json({ success: false, code: 'ADVANCE_UNAVAILABLE', error: advanceCheckout.UNAVAILABLE });
    }

    // Phase 117 — Fake order check: this phone / address refused a parcel or faked an order before.
    // 'online' / 'block' stop the cash order (a shopper paying the advance online goes on to checkout).
    const risk = await fakeOrderCheck.riskForNewOrder(shop, { phone, address, pincode });
    if ((risk.action === 'online' || risk.action === 'block') && !payAdvance) {
      return res.status(403).json({ success: false, code: risk.action === 'online' ? 'PAY_ONLINE' : 'COD_BLOCKED', error: fakeOrderCheck.BLOCK_TEXT });
    }

    // Phase 113 — phone OTP: true = verified, false = OTP was due but skipped / not sent, null = not asked.
    const verified = await codOtp.phoneVerifiedFor({ shopDomain: shop, phone, token: req.body.otpToken });
    const phoneVerified = verified ? true : ((await codOtp.otpDue(shop, best.total)) ? false : null);

    // Phase W3c: the shopper ticked "Message me on WhatsApp" (shown only when the store has WhatsApp connected).
    const waConsent = req.body.whatsappConsent === true && (await whatsappConnected(shop));

    // Phase D: link the captured email to the phone-anchored profile. Phase W3c: with the WhatsApp tick it also
    // records consent for this number (+91 form, as the order confirmation looks it up); STOP still wins
    // (optedOutAt is not touched). Awaited then, so it is saved before the order reaches orders/create.
    const linkProfile = async () => {
      const { upsertProfile } = require('../services/profileService');
      const now = new Date();
      const p = upsertProfile(shop, { phone: String(phone).trim(), email: cleanEmail || null }, {
        ...(cleanEmail
          ? {
              'channels.email.address': cleanEmail.toLowerCase(),
              'channels.email.source': 'cod',
              'channels.email.capturedAt': now,
            }
          : {}),
        ...(waConsent
          ? {
              'channels.whatsapp.phone': contact.phone,
              'channels.whatsapp.consentedAt': now,
              'channels.whatsapp.source': 'cod',
            }
          : {}),
        lastSeenAt: now,
      }).catch((err) => console.error('[profile] cod-proxy upsert error:', err.message));
      if (waConsent) await p;
    };

    if (payAdvance) {
      const visitor = String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();
      if (!advanceRateCheck(shop, visitor)) {
        return res.status(429).json({ success: false, error: 'Too many tries. Please wait a few minutes.' });
      }
      const pid = /^\d{1,20}$/.test(String(req.body.productId || '')) ? String(req.body.productId) : '';
      const vid = /^\d{1,20}$/.test(String(req.body.variantId || '')) ? String(req.body.variantId) : '';
      const store = await Store.findOne({ shopDomain: shop });
      // The price comes from Shopify here, never from the browser.
      let product = null;
      try {
        const token = store && pid ? await refreshAccessTokenIfNeeded(store) : null;
        if (token) product = await resolveProduct(shop, token, pid, vid);
      } catch (err) {
        console.error('[advance] product lookup failed:', err.message);
      }
      if (!product || !(product.price > 0)) {
        return res.status(502).json({ success: false, code: 'ADVANCE_UNAVAILABLE', error: advanceCheckout.UNAVAILABLE });
      }
      const money = await codOrderMoney({
        shop, price: product.price, quantity: cleanQty, productId: pid, discountCode: req.body.discountCode,
      });
      const advance = computeAdvance(partial.settings, money.best.total);
      if (!advance) {
        return res.status(400).json({ success: false, code: 'ADVANCE_UNAVAILABLE', error: 'Part payment is not needed for this order. Please choose Pay all on delivery.' });
      }
      const city0 = String(city || '').trim() || contact.city || '';
      const r = await advanceCheckout.start({
        store,
        advance,
        data: {
          name: String(name).trim(),
          phone: String(phone).trim(),
          email: cleanEmail,
          address: String(address).trim(),
          city: city0,
          pincode: contact.pincode,
          productName: String(productName || '').trim(),
          productPrice: product.price,
          quantity: cleanQty,
          tierDiscount: money.tierDiscount,
          discount: { source: money.best.source, code: money.best.code, percent: money.best.percent, amount: money.best.amount },
          total: money.best.total,
          phoneVerified,
          productId: pid,
          variantId: product.variantId ? String(product.variantId) : vid,
        },
      });
      if (!r.ok) return res.status(r.status).json({ success: false, code: 'ADVANCE_UNAVAILABLE', error: r.error });
      if (verified) {
        codOtp.saveAddress({ shopDomain: shop, phone, name, email: cleanEmail, address, city: city0, pincode: contact.pincode });
      }
      await linkProfile();
      return res.json({
        success: true, checkoutUrl: r.url, advance, total: money.best.total,
        due: Math.max(0, Math.round((money.best.total - advance) * 100) / 100),
      });
    }

    const order = await CodOrder.create({
      shopDomain: shop,
      name: String(name).trim(),
      phone: String(phone).trim(),
      email: cleanEmail,
      address: String(address).trim(),
      city: String(city || '').trim() || contact.city || '', // blank -> the pincode's city (utils/pincodes.js)
      pincode: contact.pincode,
      productName: String(productName || '').trim(),
      productPrice: cleanPrice,
      quantity: cleanQty,
      tierDiscount,
      discount: { source: best.source, code: best.code, percent: best.percent, amount: best.amount },
      total: best.total,
      phoneVerified,
      status: 'pending',
      // Phase AR8: it becomes a real Shopify order (services/codShopifyOrder.js).
      productId: /^\d{1,20}$/.test(String(req.body.productId || '')) ? String(req.body.productId) : '',
      variantId: /^\d{1,20}$/.test(String(req.body.variantId || '')) ? String(req.body.variantId) : '',
      shopify: { status: 'pending', nextTryAt: new Date() },
    });
    if (best.source === 'code') await require('../services/orderOffers').usedOnCodForm(shop, best.code, best.total); // phase 186
    // Phase 113: a verified phone keeps its delivery details for next time on this store.
    if (verified) {
      codOtp.saveAddress({ shopDomain: shop, phone, name, email: cleanEmail, address, city: order.city, pincode: contact.pincode });
    }

    console.log(`[proxy] New COD order for ${order.shopDomain} — orderId: ${order._id}`);
    await linkProfile();
    // Phase 194: at once, and the shopper's thank-you doesn't wait for it. After linkProfile, so that the
    // WhatsApp yes is saved before Shopify's orders/create asks for it.
    require('../services/codShopifyOrder').pushNow(order._id);

    // Notify the store owner — same fire-and-forget notifications as
    // routes/cod.js POST /order.
    const store = await Store.findOne({ shopDomain: order.shopDomain });
    const ownerEmail = (store && store.ownerEmail) || process.env.TEST_OWNER_EMAIL;
    if (ownerEmail) {
      sendNewCodOrderEmail(order, ownerEmail, { currency: store && store.currencyCode });
      console.log(`[proxy] New COD order email triggered for owner`);
    } else {
      console.log('[proxy] No owner email available — skipping notification');
    }

    sendPushToStore(
      order.shopDomain,
      '📦 New COD Order',
      `${order.name} placed a COD order for ${order.productName}`
    );

    // Determine if this is the customer's first COD order (for the post-order birthday ask).
    // Cancelled orders are excluded — they never materialised.
    let isFirstOrder = false;
    let hasBirthday = false;
    try {
      const rawPhone = String(phone).trim();
      const orderCount = await CodOrder.countDocuments({
        shopDomain: shop,
        phone: rawPhone,
        status: { $ne: 'cancelled' },
      });
      isFirstOrder = orderCount === 1;

      if (isFirstOrder) {
        const { normalizePhone } = require('../utils/phone');
        const Profile = require('../models/Profile');
        const e164 = normalizePhone(rawPhone, 'IN') || rawPhone;
        const bdProf = await Profile.findOne({
          shopDomain: shop,
          'identifiers.phones': { $in: [e164, rawPhone] },
          'birthday.month': { $exists: true, $ne: null },
          'birthday.day':   { $exists: true, $ne: null },
        }).select('_id').lean();
        hasBirthday = !!bdProf;
      }
    } catch (_) {}

    return res.status(201).json({
      success: true, orderId: order._id, isFirstOrder, hasBirthday,
      total: best.total, discount: { source: best.source, code: best.code, amount: best.amount },
    });
  } catch (err) {
    console.error('[proxy] POST /cod-order error:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to save COD order' });
  }
});

// Proxy route for storefront push subscription (avoids cross-origin CORS block)
router.post('/subscribe-customer', async (req, res) => {
  try {
    // Validate Shopify App Proxy signature
    const shop = req.query.shop || req.body.shopDomain;
    if (!shop) {
      return res.status(400).json({ error: 'Missing shop' });
    }

    // Forward to the same CustomerPushSubscription upsert logic
    const CustomerPushSubscription = require('../models/CustomerPushSubscription');

    const { token, oldToken, deviceType, cartToken, customerId, ccfSessionId, page } = req.body;

    if (!token) {
      return res.status(400).json({ error: 'Missing token' });
    }
    if (!isUsableToken(token)) {
      return res.status(400).json({ error: 'Not a browser subscription' });
    }

    const normalizedCartToken = cartToken ? cartToken.split('?')[0].trim() || undefined : undefined;

    if (await newSubscriberBlocked(String(shop).trim().toLowerCase(), token, oldToken)) {
      return res.status(402).json(SUBSCRIBER_LIMIT_BODY);
    }

    // Remove old token if rotated
    if (oldToken && oldToken !== token) {
      await CustomerPushSubscription.deleteOne({ token: oldToken });
      console.log(`[proxy:subscribe] Removed old token for: ${shop}`);
    }

    // Upsert new token
    const result = await CustomerPushSubscription.findOneAndUpdate(
      { token },
      {
        shopDomain: shop,
        token,
        page: page || undefined,
        deviceType: deviceType || 'unknown',
        cartToken: normalizedCartToken || undefined,
        customerId: customerId || undefined,
        ccfSessionId: ccfSessionId || undefined,
        lastActivityAt: new Date()
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Remove any OTHER rows with the same cartToken but a different
    // FCM token — prevents same-cart multi-row accumulation. Mirrors
    // the same cleanup in routes/push.js POST /subscribe-customer.
    if (normalizedCartToken) {
      await CustomerPushSubscription.deleteMany({
        shopDomain: shop,
        cartToken: normalizedCartToken,
        token: { $ne: token }
      });
    }

    // Identity resolution — fire-and-forget, never on the critical path.
    // Mirrors the same call in routes/push.js POST /subscribe-customer.
    const { upsertProfile } = require('../services/profileService');
    upsertProfile(shop, {
      sessionId: ccfSessionId,
      cartToken: normalizedCartToken,
      pushToken: token,
    }, {
      'channels.push.subscribed': true,
      'channels.push.lastToken': token,
      'channels.push.subscribedAt': new Date(),
      lastSeenAt: new Date(),
    }).catch((err) => console.error('[profile] upsert error:', err.message));

    console.log(`[proxy:subscribe] Token saved for: ${shop}, deviceType: ${deviceType}, tokenSnippet: ${token.slice(-8)}`);
    return res.status(200).json({ success: true });

  } catch (err) {
    console.error('[proxy:subscribe] Error:', err.message);
    return res.status(500).json({ error: 'Failed to save subscription' });
  }
});

router.get('/festivals', function (req, res) {
  try {
    const festivals = require('../data/festivals.json');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.json(festivals);
  } catch (err) {
    console.error('[proxy:festivals] error:', err.message);
    return res.status(500).json({ error: 'Failed to load festivals' });
  }
});

module.exports = router;
