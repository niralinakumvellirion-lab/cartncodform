const express = require('express');
const crypto = require('crypto');
const Store = require('../models/Store');
const OAuthState = require('../models/OAuthState');
const {
  buildAuthUrl,
  verifyHmac,
  exchangeCodeForToken,
  getOnlineToken,
  fetchShopInfo,
  fetchBrandData,
  refreshAccessTokenIfNeeded,
  exchangeSessionToken,
} = require('../utils/shopify');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { getActiveSubscription } = require('../utils/billing');
const { recordSubscriptionEvent } = require('../utils/subscriptionEvents');
const { tierFromSubscriptionName } = require('../utils/plans');

const router = express.Router();

// A shop's own *.myshopify.com host. The OAuth code exchange POSTs our client
// secret to https://<shop>/admin/oauth/access_token, so nothing else may pass.
const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

// Embedded-app URL handle in Shopify admin. Live: 'cartncod-form'. The dev app sets
// SHOPIFY_APP_HANDLE in backend/.env.dev (see utils/appHandle.js).
const { APP_HANDLE } = require('../utils/appHandle');
const { appForShop, betaAppForShop } = require('../utils/appCredentials');

// The handle of the app this shop runs (its early-access app, else the main app).
function handleForShop(shop) {
  return appForShop(shop).handle || APP_HANDLE;
}

// Build the public base URL of THIS backend. In production BACKEND_URL must be
// set (e.g. https://api.shopireachboost.com) so the OAuth redirect_uri
// exactly matches the one registered in the Shopify app. Only when it is unset
// do we fall back to the incoming request's protocol + host.
function getBackendUrl(req) {
  return (
    process.env.BACKEND_URL || `${req.protocol}://${req.headers.host}`
  );
}

/**
 * GET /api/auth/install?shop=example.myshopify.com
 * Kicks off the Shopify OAuth flow by redirecting to the merchant's consent screen.
 */
router.get('/install', async (req, res) => {
  try {
    const shop = (req.query.shop || process.env.SHOP_DOMAIN || '').toString().trim().toLowerCase();

    if (!shop || !SHOP_RE.test(shop)) {
      return res.status(400).json({ error: 'Missing or invalid ?shop=your-store.myshopify.com' });
    }

    if (!appForShop(shop).clientId) {
      return res.status(500).json({ error: 'SHOPIFY_API_KEY is not configured on the backend' });
    }

    // Optional: link the store to the dashboard account that started the install.
    const ownerEmail =
      (req.query.owner_email || '').toString().trim().toLowerCase() || undefined;

    // Check if a recent state already exists for THIS shop (prevents a
    // double-submitted /install request — e.g. a double-click — from
    // creating two OAuthState docs that race each other). Scoped by
    // `shop`, not global: an unscoped lookup would let two DIFFERENT
    // shops installing within the same 60s window collide onto the same
    // nonce, which is worse than the duplicate-request problem this is
    // meant to fix — see audits/oauth-duplicate-fix-audit.txt.
    const existingState = await OAuthState.findOne({
      shop,
      createdAt: { $gte: new Date(Date.now() - 60000) },
    });

    const state = existingState?.nonce || crypto.randomBytes(16).toString('hex');

    if (!existingState) {
      await OAuthState.create({ nonce: state, shop, ownerEmail });
    }

    const redirectUri = `${getBackendUrl(req)}/api/auth/callback`;
    const authUrl = buildAuthUrl(shop, redirectUri, state);

    console.log(`[auth] Starting OAuth for ${shop}`);
    console.log(`[auth] redirect_uri: ${redirectUri}`);
    return res.redirect(authUrl);
  } catch (err) {
    console.error('[auth] /install error:', err.message);
    return res.status(500).json({ error: 'Failed to start OAuth' });
  }
});

/**
 * GET /api/auth/callback
 * Handles the OAuth redirect from Shopify, exchanges the code for a token,
 * saves the store, and registers webhooks.
 */
router.get('/callback', async (req, res) => {
  try {
    const { shop, code, state } = req.query;

    // Plain strings only: express parses ?state[$ne]=x into an object, which
    // would reach Mongo below as a query operator.
    if (
      typeof shop !== 'string' || typeof code !== 'string' || typeof state !== 'string' ||
      !shop || !code || !state
    ) {
      return res.status(400).json({ error: 'Missing shop, code or state in callback' });
    }

    // Normalise: lowercase, no surrounding whitespace, no trailing slash.
    const shopDomain = shop.trim().toLowerCase().replace(/\/+$/, '');
    if (!SHOP_RE.test(shopDomain)) {
      return res.status(400).json({ error: 'Invalid shop' });
    }

    // Shopify signs every OAuth redirect. No valid signature, no install.
    // Checked before the state is consumed so a forged request can't burn it.
    if (!verifyHmac(req.query)) {
      console.warn(`[auth] HMAC verification failed for ${shopDomain} — rejected`);
      return res.status(401).json({ error: 'Invalid signature' });
    }

    // Validate + consume the state nonce (single use). It must belong to the
    // shop that started this install.
    const savedState = await OAuthState.findOneAndDelete({ nonce: state });
    if (!savedState || savedState.shop !== shopDomain) {
      return res.status(400).json({ error: 'Invalid or expired OAuth state' });
    }

    const tokenData = await exchangeCodeForToken(shopDomain, code);
    const accessToken = tokenData.access_token;
    const accessTokenExpiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000)
      : null;

    // A store document already existing under this shopDomain (checked
    // BEFORE the upsert below) is how a fresh install is told apart from a
    // reconnect/re-auth of a known store — never by comparing the timezone
    // value itself, since the schema default ('Asia/Kolkata') is
    // indistinguishable from a merchant who genuinely chose Kolkata.
    const isNewInstall = !(await Store.exists({ shopDomain }));

    // Fetch shop info for ownerEmail, timezone, and shopName. Always called
    // (shopName is a new field we want on every install/reconnect).
    // Timezone is only applied on a new install — a merchant who changed
    // it in Settings must never be overwritten by a reconnect.
    let ownerEmail = savedState.ownerEmail || null;
    let shopTimezone = null;
    const info = await fetchShopInfo(shopDomain, accessToken);
    if (!ownerEmail) ownerEmail = info.email;
    if (isNewInstall) shopTimezone = info.ianaTimezone;

    // Brand data: fire-and-save — fetchBrandData never throws, returns
    // nulls on any error, so the install is never blocked by a brand API miss.
    const brandData = await fetchBrandData(shopDomain, accessToken);

    const update = {
      shopDomain,
      accessToken,
      accessTokenExpiresAt,
      refreshToken: tokenData.refresh_token || null,
      refreshTokenExpiresAt: tokenData.refresh_token_expires_in
        ? new Date(Date.now() + tokenData.refresh_token_expires_in * 1000)
        : null,
      installedAt: new Date(),
      // Fresh grant — clear the "reconnect to enable discounts" flag that a
      // prior ACCESS_DENIED (token predating write_discounts) may have set.
      needsReauth: false,
    };
    if (ownerEmail) update.ownerEmail = ownerEmail;
    if (info.shopName) update.shopName = info.shopName;
    if (info.currencyCode) update.currencyCode = info.currencyCode;
    if (brandData.logoUrl) update.logoUrl = brandData.logoUrl;
    if (brandData.primaryColor) update.primaryColor = brandData.primaryColor;
    if (isNewInstall) {
      // Same validation as the settings PATCH (routes/profiles.js): Intl
      // throws on an unrecognised zone. A missing or bad value falls back to
      // the schema's own Kolkata default by simply not setting the field —
      // setDefaultsOnInsert below fills it in.
      if (shopTimezone) {
        try {
          // eslint-disable-next-line no-new
          new Intl.DateTimeFormat('en-US', { timeZone: shopTimezone });
          update.timezone = shopTimezone;
        } catch {
          console.warn(`[auth] Shop ${shopDomain} returned an unrecognised iana_timezone "${shopTimezone}" — keeping the Asia/Kolkata default`);
        }
      }
    }

    const store = await Store.findOneAndUpdate(
      { shopDomain },
      update,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    console.log(
      `[auth] Store connected: ${shopDomain}${ownerEmail ? ` (owner: ${ownerEmail})` : ''}`
    );

    // Return the merchant into the embedded app inside Shopify Admin.
    const dashboardUrl = `https://admin.shopify.com/store/${shopDomain.replace('.myshopify.com', '')}/apps/${handleForShop(shopDomain)}`;

    // Beta store (its own early-access app): no Shopify billing. Start its trial and go to the app.
    if (betaAppForShop(shopDomain)) {
      await require('../utils/betaAccess').syncBetaStoreForShop(shopDomain);
      return res.redirect(dashboardUrl);
    }

    // Check for an existing active subscription. If found, sync it
    // locally and go straight to the dashboard.
    try {
      const activeSub = await getActiveSubscription(shopDomain, accessToken);
      if (activeSub) {
        const prevPlan = store?.plan ?? null;
        await Store.findOneAndUpdate(
          { shopDomain },
          {
            plan: 'pro',
            planTier: tierFromSubscriptionName(activeSub.name),
            subscriptionId: activeSub.id,
            subscriptionStatus: activeSub.status,
            planUpdatedAt: new Date(),
            isTest: !!activeSub.test,
          }
        );
        await recordSubscriptionEvent({
          shopDomain,
          eventType:     'activated',
          fromPlan:      prevPlan,
          toPlan:        'pro',
          shopifyStatus: activeSub.status,
          planTier:      tierFromSubscriptionName(activeSub.name),
          source:        'oauth_sync',
          isTest:        !!activeSub.test,
        });
        console.log(`[auth] Active subscription found for ${shopDomain} — redirecting to dashboard`);
        return res.redirect(dashboardUrl);
      }
    } catch (billingCheckErr) {
      console.error(`[auth] Billing check failed for ${shopDomain}:`, billingCheckErr.message);
      // Fall through to dashboard on free plan — don't block install on a billing API hiccup.
      return res.redirect(dashboardUrl);
    }

    // No active subscription: open the app. Plans are Shopify managed pricing, so the app's plan
    // chooser sends the merchant to Shopify's own plan page (no Billing API charge from here).
    return res.redirect(dashboardUrl);
  } catch (err) {
    const detail = err.response ? JSON.stringify(err.response.data) : err.message;
    console.error('[auth] /callback error:', detail);
    return res.status(500).json({ error: 'OAuth callback failed' });
  }
});

/**
 * POST /api/auth/refresh-token
 * Called from the embedded admin. Uses OAuth Token Exchange to mint a fresh
 * ONLINE Admin API token (shpua_) from the caller's live App Bridge session
 * token and stores it alongside its expiry — this is how an existing install
 * can pick up newly-added scopes (e.g. write_discounts) without a browser
 * re-install, for as long as an admin has the app open.
 * -> { success: true } | { success: false, error? }
 */
router.post('/refresh-token', requireAuth, async (req, res) => {
  const sessionToken = req.headers.authorization?.split(' ')[1];
  if (!sessionToken) return res.status(400).json({ success: false });

  try {
    const { token, expiresAt } = await getOnlineToken(req.shopDomain, sessionToken);
    if (!token) return res.status(502).json({ success: false });

    await Store.updateOne(
      { shopDomain: req.shopDomain },
      {
        $set: {
          onlineAccessToken: token,
          onlineTokenExpiresAt: expiresAt,
          needsReauth: false,
        },
      }
    );
    console.log('[auth] online token refreshed for', req.shopDomain);
    return res.json({ success: true });
  } catch (err) {
    // err.response.data is Shopify's OAuth error JSON (no PII); never log the token.
    console.error('[auth] token exchange error:', err.message);
    return res.status(502).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/auth/:shopDomain/reconnect
 * Swaps the caller's live App Bridge session token for a fresh expiring offline token and saves it.
 * With managed install Shopify asks the merchant to approve new scopes when the app opens, so the fresh
 * token carries them (e.g. write_discounts, write_products). Replaces the old jump to /api/auth/install.
 * -> { success: true } | 502 { success: false }
 */
router.post('/:shopDomain/reconnect', requireAuth, requireStoreOwner, async (req, res) => {
  const sessionToken = req.headers.authorization?.split(' ')[1];
  try {
    const pair = await exchangeSessionToken(req.store.shopDomain, sessionToken);
    if (!pair || !pair.accessToken) return res.status(502).json({ success: false });
    await Store.updateOne(
      { shopDomain: req.store.shopDomain },
      {
        $set: {
          accessToken: pair.accessToken,
          accessTokenExpiresAt: pair.accessTokenExpiresAt,
          refreshToken: pair.refreshToken,
          refreshTokenExpiresAt: pair.refreshTokenExpiresAt,
          needsReauth: false,
        },
      }
    );
    return res.json({ success: true });
  } catch (err) {
    // Shopify's OAuth error code only; never log a token.
    const code = err && err.response && err.response.data && err.response.data.error;
    console.error('[auth] reconnect failed:', (err.response && err.response.status) || '', code || err.message);
    return res.status(502).json({ success: false });
  }
});

/**
 * GET /api/auth/billing/callback?shop=<domain>&charge_id=<id>
 * Shopify redirects here after the merchant approves (or declines)
 * the subscription on the hosted confirmation page. Re-check the
 * active subscription and sync locally, then send them to the dashboard.
 */
router.get('/billing/callback', async (req, res) => {
  try {
    const shop = (req.query.shop || '').toString().trim().toLowerCase();
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
    const dashboardUrl = `https://admin.shopify.com/store/${shop.replace('.myshopify.com', '')}/apps/${handleForShop(shop)}`;

    if (!shop) {
      return res.redirect(frontendUrl);
    }

    const store = await Store.findOne({ shopDomain: shop });
    if (!store) {
      return res.redirect(dashboardUrl);
    }

    const activeSub = await getActiveSubscription(shop, await refreshAccessTokenIfNeeded(store));
    if (activeSub) {
      const prevPlan = store?.plan ?? null;
      await Store.findOneAndUpdate(
        { shopDomain: shop },
        {
          plan: 'pro',
          planTier: tierFromSubscriptionName(activeSub.name),
          subscriptionId: activeSub.id,
          subscriptionStatus: activeSub.status,
          planUpdatedAt: new Date(),
          isTest: !!activeSub.test,
        }
      );
      await recordSubscriptionEvent({
        shopDomain:    shop,
        eventType:     'activated',
        fromPlan:      prevPlan,
        toPlan:        'pro',
        shopifyStatus: activeSub.status,
        planTier:      tierFromSubscriptionName(activeSub.name),
        source:        'billing_callback',
        isTest:        !!activeSub.test,
      });
      console.log(`[auth] Subscription confirmed for ${shop}`);
    } else {
      console.log(`[auth] No active subscription after billing callback for ${shop} (declined?)`);
    }

    return res.redirect(dashboardUrl);
  } catch (err) {
    console.error('[auth] /billing/callback error:', err.message);
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
    return res.redirect(frontendUrl);
  }
});

module.exports = router;
