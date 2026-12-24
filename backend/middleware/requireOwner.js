const jwt = require('jsonwebtoken');
const Store = require('../models/Store');
const { bootstrapStore } = require('../utils/bootstrapStore');
const { appForClientId, betaAppForShop } = require('../utils/appCredentials');
const { LOCK_REASON, syncBetaStoreForShop } = require('../utils/betaAccess');
const { PLAN_FIELDS, hasNoPlan } = require('../utils/plans');
const { PLAN_REQUIRED_BODY } = require('../utils/planAccess');

// 403 body for a paused store. A beta store paused for payment says so (admin shows "payment due").
function suspendedBody(store) {
  if (store && store.suspendedReason === LOCK_REASON) {
    return { error: 'Your free trial or paid period has ended. Contact us to continue.', code: 'STORE_SUSPENDED', reason: 'payment_due' };
  }
  return { error: 'Your account is paused. Contact support.', code: 'STORE_SUSPENDED' };
}

/**
 * Verifies a Shopify App Bridge session token (Authorization: Bearer <token>).
 * The token is an HS256 JWT signed with the API secret of the app named by its
 * `aud` claim: the main app or an early-access app (utils/appCredentials.js).
 * On success it attaches the token's shop domain to req.shopDomain. Does NOT check that the
 * shop matches the requested resource — see requireStoreOwner for that.
 */
function requireAuth(req, res, next) {
  const authHeader = req.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization header' });
  }

  if (!process.env.SHOPIFY_API_SECRET) {
    console.error('[auth] SHOPIFY_API_SECRET not configured on backend');
    return res.status(500).json({ error: 'Server auth misconfigured' });
  }

  // 1. Decode without verifying, so a malformed token fails fast and clearly.
  const decoded = jwt.decode(token, { complete: true });
  if (!decoded || !decoded.header || !decoded.payload) {
    return res.status(401).json({ error: 'Malformed session token' });
  }

  // The app the token claims to be for picks the secret; the signature check below proves the claim.
  const app = appForClientId(decoded.payload.aud);
  if (!app || !app.secret) {
    return res.status(401).json({ error: 'Session token: aud does not match this app' });
  }
  const secret = app.secret;

  // 2. Verify the signature (HS256, app secret). Time claims are validated
  //    manually below so the app's exact rules (incl. the 10s nbf skew) apply.
  let payload;
  try {
    payload = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      ignoreExpiration: true,
      ignoreNotBefore: true,
    });
  } catch (err) {
    console.error('[auth] Session token verification failed:', err.message);
    return res.status(401).json({ error: 'Invalid session token' });
  }

  // 3. Validate the claims.
  const nowSec = Date.now() / 1000;

  // iss: a real Shopify session token's iss is
  // "https://<shop>.myshopify.com/admin" — the trailing "/admin" is stripped
  // before the host check (see SESSION_TOKEN_SWAP_AUDIT.txt, deviation note).
  if (
    typeof payload.iss !== 'string' ||
    !payload.iss.startsWith('https://') ||
    !payload.iss.replace(/\/admin\/?$/, '').endsWith('.myshopify.com')
  ) {
    return res.status(401).json({ error: 'Session token: invalid iss claim' });
  }
  if (
    typeof payload.dest !== 'string' ||
    !payload.dest.startsWith('https://') ||
    !payload.dest.endsWith('.myshopify.com')
  ) {
    return res.status(401).json({ error: 'Session token: invalid dest claim' });
  }
  if (payload.aud !== app.clientId) {
    return res.status(401).json({ error: 'Session token: aud does not match this app' });
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return res.status(401).json({ error: 'Session token expired' });
  }
  if (typeof payload.nbf !== 'number' || payload.nbf > nowSec + 10) {
    return res.status(401).json({ error: 'Session token not yet valid' });
  }

  // 4. Extract the shop domain from `dest` and attach it.
  let shopDomain;
  try {
    shopDomain = new URL(payload.dest).hostname;
  } catch (err) {
    return res.status(401).json({ error: 'Session token: unparseable dest claim' });
  }

  // An early-access app is installed on one store only.
  if (app.shopDomain && app.shopDomain !== shopDomain.toLowerCase()) {
    return res.status(401).json({ error: 'Session token: app is not set up for this store' });
  }

  req.shopDomain = shopDomain;
  next();
}

/**
 * Requires requireAuth to have run first (sets req.shopDomain).
 * Loads the Store for that shop and asserts the token's shop matches the
 * shop named in the request path (IDOR protection). Attaches the loaded
 * store to req.store for downstream handlers to reuse.
 * Also blocks suspended stores — merchants see a 403 with code STORE_SUSPENDED — and stores that Shopify confirmed
 * have no plan (phase 161): 402 with code PLAN_REQUIRED, and the admin shows the plan screen. anyPlan: no plan
 * check, for the billing and account-deletion routes.
 */
function makeStoreOwner({ anyPlan = false } = {}) {
  return async function storeOwner(req, res, next) {
    try {
      let store = await Store.findOne({ shopDomain: req.shopDomain });

      // Installed by Shopify itself (managed install / App Store review) or re-installed after an
      // uninstall: no usable Store yet. Set it up from this request's own session token.
      if (!store || store.subscriptionStatus === 'uninstalled' || store.uninstalledAt) {
        const header = typeof req.get === 'function' ? req.get('Authorization') || '' : '';
        if (header.startsWith('Bearer ')) {
          let fresh = await bootstrapStore(req.shopDomain, header.slice(7));
          // Beta store: start its trial and give it its tier before the first screen (no Shopify plan screen).
          if (fresh && betaAppForShop(req.shopDomain)) {
            await syncBetaStoreForShop(req.shopDomain);
            fresh = (await Store.findOne({ shopDomain: req.shopDomain })) || fresh;
          }
          if (fresh) store = fresh;
          else if (!store) {
            return res.status(503).json({
              error: 'We could not finish setting up your store. Please reload the app.',
              code: 'STORE_SETUP_FAILED',
            });
          }
        }
      }

      if (!store) {
        return res.status(404).json({ error: 'Store not found' });
      }

      if (req.shopDomain !== req.params.shopDomain) {
        return res.status(403).json({ error: 'Not authorized for this store' });
      }

      if (store.suspended) {
        return res.status(403).json(suspendedBody(store));
      }
      if (!anyPlan && hasNoPlan(store)) return res.status(402).json(PLAN_REQUIRED_BODY);

      req.store = store;
      next();
    } catch (err) {
      console.error('[auth] requireStoreOwner error:', err.message);
      return res.status(500).json({ error: 'Authorization check failed' });
    }
  };
}

const requireStoreOwner = makeStoreOwner();
const requireStoreOwnerAnyPlan = makeStoreOwner({ anyPlan: true });

/**
 * For routes that use requireAuth only (no requireStoreOwner / no :shopDomain
 * param), load the store by req.shopDomain and block if suspended or without a plan.
 * Must run after requireAuth.
 */
async function requireNotSuspended(req, res, next) {
  try {
    const store = await Store.findOne(
      { shopDomain: req.shopDomain },
      `suspended suspendedReason ${PLAN_FIELDS}`
    ).lean();
    if (store && store.suspended) {
      return res.status(403).json(suspendedBody(store));
    }
    if (hasNoPlan(store)) return res.status(402).json(PLAN_REQUIRED_BODY);
    next();
  } catch (err) {
    console.error('[auth] requireNotSuspended error:', err.message);
    return res.status(500).json({ error: 'Authorization check failed' });
  }
}

/**
 * Requires requireStoreOwner to have run first (sets req.store).
 * Blocks access unless the store's plan is 'pro'.
 */
function requirePaidPlan(req, res, next) {
  if (!req.store) {
    return res.status(500).json({ error: 'requirePaidPlan must run after requireStoreOwner' });
  }
  if (req.store.plan !== 'pro') {
    return res.status(402).json({
      error: 'This feature requires the All-in-one plan',
      upgradeRequired: true,
    });
  }
  next();
}

module.exports = { requireAuth, requireStoreOwner, requireStoreOwnerAnyPlan, requirePaidPlan, requireNotSuspended };
