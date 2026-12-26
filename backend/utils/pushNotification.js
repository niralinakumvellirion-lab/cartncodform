// firebase-admin v14 exposes only the modular API from the default require:
//   admin.apps.length      -> getApps().length
//   admin.credential.cert  -> cert(...)
//   admin.messaging()      -> getMessaging()
// Behaviour / return shapes below match the original spec.
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const { handleStaleToken, isStaleCode, markNoLiveDevice } = require('../services/pushHygiene');
const { isWebPushToken, getPushKeys, sendWebPush } = require('./webPush');

// Initialize only once. Guarded so a missing service-account config does not
// crash server startup — pushes simply no-op with an error until creds are set.
let firebaseReady = false;

if (!getApps().length) {
  const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;

  if (FIREBASE_PROJECT_ID && FIREBASE_CLIENT_EMAIL && FIREBASE_PRIVATE_KEY) {
    try {
      initializeApp({
        credential: cert({
          projectId: FIREBASE_PROJECT_ID,
          clientEmail: FIREBASE_CLIENT_EMAIL,
          privateKey: FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
        }),
      });
      firebaseReady = true;
      console.log('[push] Firebase Admin initialized');
    } catch (err) {
      console.error('[push] Firebase Admin init failed:', err.message);
    }
  } else {
    console.warn(
      '[push] FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY not set — push disabled'
    );
  }
} else {
  firebaseReady = true;
}

// Firebase Admin's sendEachForMulticast hard-rejects more than this many
// registration tokens in one call. Every broadcast-shaped send below chunks
// its token list into batches of this size and sends them sequentially,
// aggregating the results back into one FCM-response-shaped object so every
// existing caller (stale-token pruning, success counts) keeps working
// unchanged regardless of how many batches it took.
const FCM_BATCH_SIZE = 500;

/**
 * Send `baseMessage` (everything except `tokens`) to every token in
 * `tokens`, chunked into FCM_BATCH_SIZE-token batches sent sequentially
 * (parallel batches would multiply Firebase Admin's own per-project rate
 * limit against us for no benefit here — these sends are not
 * latency-sensitive to a human). Returns { successCount, responses }
 * with `responses` in the SAME ORDER as the input `tokens`, so
 * `responses[i]` still corresponds 1:1 to `tokens[i]` exactly as a single
 * unchunked sendEachForMulticast() call would have returned.
 */
async function sendFcmInBatches(baseMessage, tokens) {
  if (!firebaseReady) return tokens.map(() => ({ success: false, error: { code: 'messaging/not-configured' } }));
  const responses = [];
  for (let i = 0; i < tokens.length; i += FCM_BATCH_SIZE) {
    const batch = tokens.slice(i, i + FCM_BATCH_SIZE);
    const res = await getMessaging().sendEachForMulticast({ ...baseMessage, tokens: batch });
    responses.push(...res.responses);
  }
  return responses;
}

// Phase 170: shoppers who sign up now are on our own push keys (utils/webPush.js); older ones still have
// an FCM token. Each token goes its own way and the answers come back in the order of `tokens`.
async function sendMulticastInBatches(baseMessage, tokens) {
  const own = tokens.filter(isWebPushToken);
  const fcm = tokens.filter((t) => !isWebPushToken(t));
  const words = { ...(baseMessage.notification || {}), ...(baseMessage.data || {}) };
  const [ownResults, fcmResults] = await Promise.all([
    own.length ? sendWebPush(words, own) : [],
    fcm.length ? sendFcmInBatches(baseMessage, fcm) : [],
  ]);
  let o = 0;
  let f = 0;
  const responses = tokens.map((t) => (isWebPushToken(t) ? ownResults[o++] : fcmResults[f++]));
  return { successCount: responses.filter((r) => r && r.success).length, responses };
}

/** Can anything be sent at all: Firebase is set up, or our own keys are there. */
async function pushReady() {
  return firebaseReady || Boolean(await getPushKeys());
}

/**
 * Build an absolute click-through URL for a push notification. FCM's
 * webpush fcm_options.link (and the data.url this app also sends) both
 * require a fully-qualified URL — a bare relative path like '/' is not
 * valid there. Callers with nothing more specific (no target picked)
 * should pass targetType 'home' (or omit targetType/productHandle
 * entirely) to get the shop's root URL.
 */
function buildClickUrl(shopDomain, targetType, productHandle) {
  const base = `https://${shopDomain}`;
  if (targetType === 'product' && productHandle) {
    return `${base}/products/${productHandle}`;
  }
  return base;
}

async function sendPushToStore(shopDomain, title, body) {
  const PushSubscription = require('../models/PushSubscription');
  try {
    if (!(await pushReady())) {
      console.log('[push] Skipped — push not configured');
      return { success: false, error: 'Push not configured' };
    }

    const subs = await PushSubscription.find({ shopDomain });
    if (!subs.length) {
      console.log(`[push] No subscribers for ${shopDomain}`);
      return { success: true, sent: 0 };
    }
    const tokens = subs.map((s) => s.token);
    const message = {
      notification: { title, body },
    };
    const response = await sendMulticastInBatches(message, tokens);

    const staleTokens = [];
    response.responses?.forEach((r, i) => {
      if (!r.success) {
        const code = r.error?.code || '';
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          staleTokens.push(tokens[i]);
        }
      }
    });
    if (staleTokens.length > 0) {
      await PushSubscription.deleteMany({ token: { $in: staleTokens } });
      console.log(`[push] Deleted ${staleTokens.length} stale owner token(s)`);
    }

    console.log(`[push] Sent ${response.successCount}/${tokens.length} for ${shopDomain}`);
    return { success: true, sent: response.successCount };
  } catch (err) {
    console.error('[push] Error:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Send a push notification to every STOREFRONT CUSTOMER who subscribed via the
 * Shopify theme script (CustomerPushSubscription), for one shop.
 */
// The device-split query broadcast sends target — factored out so a
// pending-item recipient PREVIEW (routes/queue.js's festival summary
// endpoint) can count against the exact same criteria a real send would
// use, without duplicating it by hand and risking the two drifting
// apart. Exported for that reason; sendPushToCustomers itself can't be
// reused directly for a preview since it has irreducible side effects
// (it actually sends via Firebase and prunes stale tokens).
function buildCustomerSubscriptionQuery(shopDomain, { mobileOnly = false, desktopOnly = false } = {}) {
  const query = { shopDomain: String(shopDomain || '').trim().toLowerCase() };
  if (mobileOnly) {
    query.deviceType = { $in: ['mobile', 'unknown'] };
  } else if (desktopOnly) {
    query.deviceType = { $in: ['desktop'] };
  }
  return query;
}

async function sendPushToCustomers(shopDomain, title, body, url, imageUrl, mobileOnly = false, cartToken = null, skipStaleCleanup = false, desktopOnly = false) {
  const CustomerPushSubscription = require('../models/CustomerPushSubscription');
  try {
    if (!(await pushReady())) {
      console.log('[push] Skipped (customers) — push not configured');
      return { success: false, error: 'Push not configured', tokensFound: 0 };
    }

    // Docs are stored with a lowercased shopDomain — normalise the lookup key
    // so a mixed-case caller still matches.
    const shop = String(shopDomain || '').trim().toLowerCase();
    console.log(`[push-customer] querying subscriptions for shopDomain: ${shop}`);

    const query = buildCustomerSubscriptionQuery(shop, { mobileOnly, desktopOnly });
    if (cartToken) {
      query.cartToken = cartToken;
      console.log(`[push-customer] targeting cartToken: ${cartToken}`);

      // Get ALL rows matching this cartToken, sorted by most recent.
      let cartSubs = await CustomerPushSubscription.find(query)
        .sort({ lastActivityAt: -1 });

      // Fallback when the given cartToken has no live subscription at all
      // (tokensFound === 0 before even trying to send): this function's
      // signature takes a plain cartToken, not a job/profileId — it has
      // no profileId to load a profile by id with. But the SAME cartToken
      // we were given is guaranteed to still be present in
      // profile.identifiers.cartTokens (that's how brain.js picked it),
      // even though CustomerPushSubscription — which only tracks a
      // device's CURRENT cartToken, overwritten on every resync — no
      // longer has a live row for it. So re-derive the profile from that
      // cartToken and retry across every cartToken it has ever had.
      if (cartSubs.length === 0) {
        console.log(`[push-customer] no subscription for cartToken ${cartToken} — trying profile's other cartTokens`);
        const Profile = require('../models/Profile');
        const profile = await Profile.findOne({
          shopDomain: shop,
          'identifiers.cartTokens': cartToken,
        }).select('identifiers.cartTokens identifiers.pushTokens');

        const otherCartTokens = profile?.identifiers?.cartTokens || [];
        const ownTokens = profile?.identifiers?.pushTokens || [];
        if (otherCartTokens.length) {
          // Phase 158: also by the device's own token, for a device whose cart changed since.
          const fallbackQuery = {
            shopDomain: shop,
            $or: [{ cartToken: { $in: otherCartTokens } }, ...(ownTokens.length ? [{ token: { $in: ownTokens } }] : [])],
          };
          if (mobileOnly) {
            fallbackQuery.deviceType = { $in: ['mobile', 'unknown'] };
          }
          cartSubs = await CustomerPushSubscription.find(fallbackQuery)
            .sort({ lastActivityAt: -1 });
          console.log(`[push-customer] fallback found ${cartSubs.length} subscription(s) across profile's cartTokens`);
        } else {
          console.warn(`[push-customer] no profile found for cartToken ${cartToken} — cannot fall back`);
        }
      }

      let deadDevices = true; // false once a send failed for a passing reason
      // Try each matching row until one succeeds.
      for (const sub of cartSubs) {
        const message = {
          data: {
            url: url || `https://${shopDomain}`,
            imageUrl: imageUrl || '',
            title: title,
            body: body,
            icon: imageUrl || 'https://img.icons8.com/color/96/shopping-cart--v1.png',
          },
          webpush: {
            headers: { Urgency: 'high' },
            notification: {
              title,
              body,
              icon: imageUrl || 'https://img.icons8.com/color/96/shopping-cart--v1.png',
              image: imageUrl || undefined,
              badge: 'https://img.icons8.com/color/96/shopping-cart--v1.png',
              requireInteraction: false,
              vibrate: [200, 100, 200],
            },
            fcm_options: { link: url || `https://${shopDomain}` },
          },
        };
        const response = await sendMulticastInBatches(message, [sub.token]);
        const result = response.responses[0];
        if (result.success) {
          console.log(`[push] Sent 1/1 to targeted device of ${shop}`);
          return { success: true, sent: 1, tokensFound: cartSubs.length };
        }
        // Token is stale — prune it (subscription + profile) and try next.
        const code = result.error?.code || '';
        if (isStaleCode(code)) {
          await handleStaleToken(sub.token, shop);
          console.log(`[push-customer] Stale token pruned, trying next...`);
        } else {
          // Non-stale error — stop trying.
          deadDevices = false;
          console.error(`[push-customer] token FAILED: ${code || result.error?.message}`);
          break;
        }
      }

      // No cartToken match succeeded — do not fall back to another subscriber.
      // If the target customer has no valid token, skip this send.
      console.log(`[push-customer] cartToken: no valid token found for cart ${cartToken} — skipping`);
      if (deadDevices && !mobileOnly) {
        const gone = await markNoLiveDevice(shop, cartToken)
          .catch((err) => console.error('[push-customer] could not turn push off:', err.message));
        if (gone && gone.noDevice) return { success: true, sent: 0, tokensFound: 0, noDevice: true };
      }
      return { success: true, sent: 0, tokensFound: 0 };
    }
    const subs = await CustomerPushSubscription.find(query);
    if (!subs.length) {
      console.log(`[push] No customer subscribers for ${shop}`);
      return { success: true, sent: 0, tokensFound: 0, recipients: [] };
    }
    const tokens = subs.map((s) => s.token);

    console.log('[push-customer] imageUrl received:', imageUrl || 'NONE');
    console.log('[push-customer] webpush notification image:',
      imageUrl ? imageUrl.substring(0, 50) + '...' : 'NOT SET');

    const message = {
      data: {
        url: url || `https://${shopDomain}`,
        imageUrl: imageUrl || '',
        title: title,
        body: body,
        icon: imageUrl || 'https://img.icons8.com/color/96/shopping-cart--v1.png',
      },
      webpush: {
        headers: {
          Urgency: 'high',
        },
        notification: {
          title,
          body,
          icon: imageUrl || 'https://img.icons8.com/color/96/shopping-cart--v1.png',
          image: imageUrl || undefined,
          badge: 'https://img.icons8.com/color/96/shopping-cart--v1.png',
          requireInteraction: false,
          vibrate: [200, 100, 200],
        },
        fcm_options: {
          link: url || `https://${shopDomain}`,
        },
      },
    };
    const response = await sendMulticastInBatches(message, tokens);

    console.log('[push-customer] FCM responses:', JSON.stringify(response.responses, null, 2));

    const staleTokens = [];
    response.responses.forEach((r, i) => {
      if (!r.success) {
        const code = r.error?.code || '';
        const msg = r.error?.message || 'unknown error';
        console.error(`[push-customer] token ${i + 1} FAILED: ${code || msg}`);
        if (isStaleCode(code)) {
          staleTokens.push(tokens[i]);
        }
      }
    });

    if (staleTokens.length > 0 && !skipStaleCleanup) {
      for (const staleToken of staleTokens) {
        await handleStaleToken(staleToken, shop);
      }
      console.log(`[push-customer] Pruned ${staleTokens.length} stale token(s)`);
    } else if (staleTokens.length > 0 && skipStaleCleanup) {
      console.log(`[push-customer] ${staleTokens.length} stale token(s) found but not pruned (skipStaleCleanup)`);
    }

    console.log(
      `[push] Sent ${response.successCount}/${tokens.length} to customers of ${shop}`
    );

    // Per-recipient detail for the caller's send log (routes/push.js
    // /send-store, server.js processFestivalQueue) — same order as
    // `subs`/`tokens`/`response.responses`, so this is a straight zip
    // rather than a re-derivation of anything already inspected above.
    const recipients = subs.map((s, i) => {
      const r = response.responses[i];
      return {
        token: s.token,
        customerId: s.customerId || null,
        cartToken: s.cartToken || null,
        sessionId: s.ccfSessionId || null,
        success: !!(r && r.success),
        errorCode: (r && !r.success && r.error?.code) || null,
      };
    });

    return { success: true, sent: response.successCount, tokensFound: tokens.length, recipients };
  } catch (err) {
    console.error('[push] Error (customers):', err.message);
    return { success: false, error: err.message, tokensFound: 0 };
  }
}

/**
 * Send one notification to the given storefront tokens only (e.g. "back in stock" alerts a shopper
 * asked for on one device). Stale tokens are pruned like other sends. Tokens are never logged.
 */
async function sendPushToTokens(shopDomain, tokens, { title, body, url, imageUrl } = {}) {
  const shop = String(shopDomain || '').trim().toLowerCase();
  const list = (tokens || []).filter(Boolean);
  if (!list.length) return { success: true, sent: 0 };
  try {
    if (!(await pushReady())) return { success: false, error: 'Push not configured', sent: 0 };
    const link = url || `https://${shop}`;
    const icon = imageUrl || 'https://img.icons8.com/color/96/shopping-cart--v1.png';
    const response = await sendMulticastInBatches({
      data: { url: link, imageUrl: imageUrl || '', title, body, icon },
      webpush: {
        headers: { Urgency: 'high' },
        notification: { title, body, icon, image: imageUrl || undefined, badge: 'https://img.icons8.com/color/96/shopping-cart--v1.png' },
        fcm_options: { link },
      },
    }, list);
    const codes = [];
    for (let i = 0; i < response.responses.length; i++) {
      const r = response.responses[i];
      if (!r.success) {
        const code = (r.error && r.error.code) || 'unknown';
        codes.push(code);
        if (isStaleCode(code)) await handleStaleToken(list[i], shop);
      }
    }
    return { success: true, sent: response.successCount, errorCode: codes[0] || null };
  } catch (err) {
    console.error('[push] Error (tokens):', err.message);
    return { success: false, error: err.message, sent: 0 };
  }
}

/**
 * Phase 185 — a notification for ONE customer when the message carries no cart token: by the profile's own cart, else
 * to their own devices, newest first, until one takes it. sendPushToCustomers without a cart token is for everyone,
 * so a personal message must never go there. Same answer shape as sendPushToCustomers.
 */
async function sendPushToProfile(shopDomain, profileId, { title, body, url, imageUrl } = {}) {
  const Profile = require('../models/Profile');
  const shop = String(shopDomain || '').trim().toLowerCase();
  const profile = profileId
    ? await Profile.findOne({ _id: profileId, shopDomain: shop }).select('identifiers.pushTokens identifiers.cartTokens').lean()
    : null;
  const ids = (profile && profile.identifiers) || {};
  const cartToken = (ids.cartTokens || []).filter(Boolean).slice(-1)[0];
  if (cartToken) return sendPushToCustomers(shop, title, body, url, imageUrl, false, cartToken, false);
  const tokens = [...new Set((ids.pushTokens || []).filter(Boolean))].reverse();
  let error = null;
  for (const token of tokens) {
    const r = await sendPushToTokens(shop, [token], { title, body, url, imageUrl });
    if (r.success && r.sent) return { success: true, sent: 1, tokensFound: tokens.length };
    error = r.error || null;
  }
  if (error) return { success: false, error, sent: 0, tokensFound: tokens.length };
  return { success: true, sent: 0, tokensFound: tokens.length, noDevice: true };
}

module.exports = { sendPushToStore, sendPushToCustomers, sendPushToTokens, sendPushToProfile, buildClickUrl, buildCustomerSubscriptionQuery };
