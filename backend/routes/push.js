const express = require('express');
const PushSubscription = require('../models/PushSubscription');
const CustomerPushSubscription = require('../models/CustomerPushSubscription');
const { sendPushToStore, sendPushToCustomers, sendPushToProfile, buildClickUrl } = require('../utils/pushNotification');
const { isUsableToken } = require('../utils/webPush');
const { sendAbandonedCartEmail, buildEmailHtml } = require('../utils/email');
const { sendFromStore, EMAIL_LIMIT } = require('../utils/emailSender');
const { buildUnsubscribeHeaders, buildUnsubscribeUrl } = require('../utils/unsubscribeToken');
const { logBroadcastSend } = require('../services/sendLogService');
const { fetchProductImage } = require('./webhooks');
const { requireAuth, requireNotSuspended } = require('../middleware/requireOwner');
const { upsertProfile } = require('../services/profileService');
const { newSubscriberBlocked, SUBSCRIBER_LIMIT_BODY, emailsLeft, emailLimitText } = require('../utils/planUsage');
const { Resend } = require('resend');
const { uploadToCloudinary } = require('../utils/cloudinary');
const FestivalQueue = require('../models/FestivalQueue');

// Same safe-fallback pattern as utils/email.js: the Resend constructor
// throws if the key is falsy, which would otherwise take this whole route
// file down on load in an environment where RESEND_API_KEY is unset.
const resend = new Resend(process.env.RESEND_API_KEY || 're_placeholder_no_key');

const { festivalMessages } = require('../utils/festivalMessages');
const router = express.Router();


/**
 * POST /api/push/subscribe
 * Body: { shopDomain, token }
 * Upserts the FCM token for a store (token is unique).
 */
router.post('/subscribe', async (req, res) => {
  try {
    const { shopDomain, token } = req.body;

    if (!shopDomain || !token) {
      return res.status(400).json({ error: 'shopDomain and token are required' });
    }

    await PushSubscription.findOneAndUpdate(
      { token },
      { shopDomain: shopDomain.trim().toLowerCase(), token },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    console.log(`[push] Subscribed token for ${shopDomain}`);
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[push] POST /subscribe error:', err.message);
    return res.status(500).json({ error: 'Failed to save push subscription' });
  }
});

/**
 * POST /api/push/send
 * Body: { shopDomain, title, body }
 * Sends a notification to every token registered for the store.
 */
router.post('/send', requireAuth, requireNotSuspended, async (req, res) => {
  try {
    const { shopDomain, title, body } = req.body;

    const Store = require('../models/Store');
    const store = await Store.findOne({ shopDomain: shopDomain?.trim().toLowerCase() });
    if (!store || req.shopDomain !== shopDomain?.trim().toLowerCase()) {
      return res.status(403).json({ error: 'Not authorized for this store' });
    }

    if (!shopDomain || !title || !body) {
      return res.status(400).json({ error: 'shopDomain, title and body are required' });
    }

    const result = await sendPushToStore(shopDomain, title, body);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error });
    }

    return res.json({ success: true, sent: result.sent || 0 });
  } catch (err) {
    console.error('[push] POST /send error:', err.message);
    return res.status(500).json({ error: 'Failed to send push notification' });
  }
});

/**
 * POST /api/push/subscribe-customer
 * Body: { shopDomain, token, oldToken, page }
 * Upserts a storefront-customer FCM token (from the Shopify theme script) and
 * cleans up a superseded token if one was supplied.
 */
router.post('/subscribe-customer', async (req, res) => {
  console.log('[subscribe-customer:entry] hit — body:', JSON.stringify({
    shopDomain: req.body.shopDomain,
    tokenSnippet: req.body.token ? req.body.token.slice(-8) : 'MISSING',
    deviceType: req.body.deviceType,
    hasOldToken: !!req.body.oldToken,
    cartToken: req.body.cartToken || null
  }));
  try {
    const { shopDomain, token, oldToken, page, deviceType, cartToken, customerId, ccfSessionId } = req.body;

    // Normalize cartToken — strip ?key=... suffix that /cart.js appends.
    const normalizedCartToken = cartToken
      ? cartToken.split('?')[0].trim() || null
      : null;

    if (!shopDomain || !token) {
      return res.status(400).json({ error: 'shopDomain and token required' });
    }
    if (!isUsableToken(token)) {
      return res.status(400).json({ error: 'Not a browser subscription' });
    }

    const shop = shopDomain.trim().toLowerCase();

    if (await newSubscriberBlocked(shop, token, oldToken)) {
      return res.status(402).json(SUBSCRIBER_LIMIT_BODY);
    }

    // Remove old token if different from new token
    if (oldToken && oldToken !== token) {
      await CustomerPushSubscription.deleteOne({ token: oldToken });
      console.log(`[subscribe-customer] Removed old token for: ${shop}`);
    }

    // Upsert new token
    console.log('[subscribe-customer:upsert] attempting upsert for token:', req.body.token ? req.body.token.slice(-8) : 'MISSING');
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
    console.log('[subscribe-customer:saved] token saved:', result.token ? result.token.slice(-8) : 'N/A', 'deviceType:', result.deviceType);

    // Remove any OTHER rows with the same cartToken but a different
    // FCM token — prevents same-cart multi-row accumulation.
    if (normalizedCartToken) {
      await CustomerPushSubscription.deleteMany({
        shopDomain: shop,
        cartToken: normalizedCartToken,
        token: { $ne: token }
      });
    }

    // Identity resolution — fire-and-forget, never on the critical path.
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

    console.log(`[subscribe-customer] Token saved for: ${shop}`);
    return res.status(200).json({ success: true });

  } catch (err) {
    console.log('[subscribe-customer:error] failed:', err.message, err.code);
    console.error('[subscribe-customer] Error:', err.message);
    return res.status(500).json({ error: 'Failed to save subscription' });
  }
});
/**
 * POST /api/push/send-customer
 * Body: { shopDomain, title, body, url, imageUrl }
 * Sends a notification to every storefront customer subscribed for the shop.
 */
router.post('/send-customer', requireAuth, requireNotSuspended, async (req, res) => {
  try {
    const { shopDomain, title, body, url, imageUrl, cartToken, productId } = req.body;

    const Store = require('../models/Store');
    const store = await Store.findOne({ shopDomain: shopDomain?.trim().toLowerCase() });
    if (!store || req.shopDomain !== shopDomain?.trim().toLowerCase()) {
      return res.status(403).json({ error: 'Not authorized for this store' });
    }

    console.log(`[send-customer] shopDomain received: ${shopDomain}`);
    console.log('[send-customer] imageUrl from request:', req.body.imageUrl || 'NONE');

    if (!shopDomain || !title || !body) {
      return res.status(400).json({ error: 'shopDomain, title and body are required' });
    }

    // Normalize cartToken — strip ?key=... suffix if present.
    const normalizedCartToken = cartToken
      ? cartToken.split('?')[0].trim() || null
      : null;

    // If a specific productId was passed, fetch its image from
    // Shopify Admin API to ensure we show the right product image.
    let resolvedImageUrl = imageUrl;
    if (productId && normalizedCartToken) {
      try {
        const Store = require('../models/Store');
        const store = await Store.findOne({
          shopDomain: shopDomain.trim().toLowerCase()
        });
        if (store && store.accessToken) {
          const fetchedImage = await fetchProductImage(
            shopDomain.trim().toLowerCase(),
            store.accessToken,
            String(productId)
          );
          if (fetchedImage) {
            resolvedImageUrl = fetchedImage;
            console.log(`[send-customer] Fetched image for product ${productId}: ${fetchedImage.substring(0, 50)}...`);
          }
        }
      } catch (e) {
        console.log(`[send-customer] Image fetch failed for product ${productId}:`, e.message);
      }
    }

    const result = await sendPushToCustomers(
      shopDomain, title, body, url, resolvedImageUrl,
      false,
      normalizedCartToken || null,
      normalizedCartToken ? false : true
    );

    console.log(`[send-customer] tokens found: ${result.tokensFound ?? 0}`);
    console.log(`[send-customer] FCM result: ${JSON.stringify(result)}`);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error });
    }

    // Log per-recipient ScheduledJob rows so this broadcast appears in the dashboard.
    try {
      await logBroadcastSend({
        shopDomain: shopDomain.trim().toLowerCase(),
        festivalQueueId: null,
        signalType: 'manual',
        channel: 'push',
        title,
        body,
        imageUrl: resolvedImageUrl || '',
        recipients: result.recipients || [],
        origin: 'manual',
        sentBy: 'owner',
      });
    } catch (logErr) {
      console.error('[send-customer] log error:', logErr.message);
    }

    return res.json({ success: true, sent: result.sent || 0 });
  } catch (err) {
    console.error('[push] POST /send-customer error:', err.message);
    return res.status(500).json({ error: 'Failed to send customer push notification' });
  }
});

/**
 * POST /api/push/cart-activity
 * Body: { shopDomain, token, event, url }
 * Records storefront cart activity on the customer subscription.
 */
router.post('/cart-activity', async (req, res) => {
  try {
    const { shopDomain, token, event, url, ccfSessionId, cartToken } = req.body;

    console.log(`[cart-activity] shopDomain: ${shopDomain}, event: ${event}`);

    if (!shopDomain || !token) {
      return res.status(400).json({ error: 'shopDomain and token are required' });
    }

    // Find the subscription by token and stamp its last activity.
    const sub = await CustomerPushSubscription.findOneAndUpdate(
      { token },
      {
        lastEvent: event || 'unknown',
        lastActivityUrl: url || undefined,
        lastActivityAt: new Date(),
      },
      { new: true }
    );
    if (!sub) {
      console.log('[cart-activity] no CustomerPushSubscription matched this token');
    }

    // Identity resolution — fire-and-forget; this beacon fires on every event.
    upsertProfile(shopDomain, {
      sessionId: ccfSessionId,
      cartToken: cartToken || null,
      pushToken: token || null,
    }, {
      lastSeenAt: new Date(),
    }).catch((err) => console.error('[profile] upsert error:', err.message));

    // Phase F — a page_view from a suppressed profile lifts push suppression.
    if (event === 'page_view' && ccfSessionId) {
      const { clearPushSuppression } = require('../services/pushHygiene');
      const Profile = require('../models/Profile');
      const shop = shopDomain.trim().toLowerCase();
      const profile = await Profile.findOne({
        shopDomain: shop,
        'identifiers.sessionIds': ccfSessionId,
      });
      if (profile) {
        clearPushSuppression(profile._id, shop)
          .catch((err) => console.error('[hygiene] resubscribe error:', err.message));
      }
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[push] POST /cart-activity error:', err.message);
    return res.status(500).json({ error: 'Failed to record cart activity' });
  }
});

/**
 * POST /api/push/send-email-test
 * Body: { shopDomain, cartToken, subject, body }
 * Sends a one-off abandoned-cart email to the customer on file for a cart,
 * so the merchant can preview the email content from the dashboard.
 */
router.post('/send-email-test', requireAuth, requireNotSuspended, async (req, res) => {
  try {
    const { shopDomain, cartToken, subject, body } = req.body;
    const shop = shopDomain?.trim().toLowerCase();

    // IDOR: the verified token's shop must match the shop being acted on.
    if (req.shopDomain !== shop) {
      return res.status(403).json({ error: 'Not authorized for this store' });
    }

    const AbandonedCustomer = require('../models/AbandonedCustomer');
    const customer = await AbandonedCustomer.findOne({
      shopDomain: shop,
      sessionId: cartToken,
    });
    if (!customer || !customer.email) {
      return res.status(404).json({ error: 'No customer email found for this cart' });
    }
    if (await emailsLeft(shop) <= 0) {
      return res.status(402).json({ success: false, error: emailLimitText(), code: 'PLAN_LIMIT' });
    }

    const result = await sendAbandonedCartEmail(customer, {
      subject,
      body,
      cartUrl: `https://${shopDomain}/cart`,
    });

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error });
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('[push] POST /send-email-test error:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to send test email' });
  }
});

// Shopify serves product images over both http and https on the same path.
// FCM rejects http:// image URLs, and email clients may block mixed content.
// Normalise before use so callers never need to check protocol themselves.
function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (url.startsWith('//')) return 'https:' + url;
  if (url.startsWith('http://')) return 'https' + url.slice(4);
  return url;
}

/**
 * POST /api/push/send-journey
 * Body: { profileId, title, body, url }
 * Sends a one-off push to a single customer from the Journey screen.
 *
 * There is no :shopDomain in this route's path, so requireStoreOwner (which
 * compares req.shopDomain to req.params.shopDomain) doesn't apply here — the
 * route uses requireAuth only and scopes the Profile lookup by the verified
 * shopDomain from the session token itself (never a client-supplied value),
 * which is what actually prevents one shop from pushing to another shop's
 * customer via a guessed/leaked profileId.
 */
async function sendJourneyPush(shopDomain, { profileId, title, body, url, imageUrl }) {
  const Profile = require('../models/Profile');

  if (!profileId || !title || !body) {
    return { status: 400, payload: { error: 'profileId, title and body are required' } };
  }

  const shop = String(shopDomain || '').trim().toLowerCase();
  const profile = await Profile.findOne({ _id: profileId, shopDomain: shop });

  if (!profile || !profile.channels?.push?.subscribed) {
    return { status: 400, payload: { error: 'No push subscription' } };
  }

  const cartToken = profile.identifiers?.cartTokens?.slice(-1)[0] || null;
  // Phase 185: without a cart token this went to every subscriber.
  const result = cartToken
    ? await sendPushToCustomers(shop, title, body, url, imageUrl || null, false, cartToken)
    : await sendPushToProfile(shop, profile._id, { title, body, url, imageUrl: imageUrl || null });

  // Log ScheduledJob rows for dashboard visibility.
  try {
    await logBroadcastSend({
      shopDomain: shop,
      festivalQueueId: null,
      signalType: 'manual',
      channel: 'push',
      title,
      body,
      imageUrl: imageUrl || '',
      recipients: result.recipients || [],
      origin: 'manual',
      sentBy: 'owner',
    });
  } catch (logErr) {
    console.error('[send-journey] log error:', logErr.message);
  }

  if (!result.success) {
    return { status: 500, payload: { success: false, error: result.error } };
  }
  return { status: 200, payload: result };
}

router.post('/send-journey', requireAuth, requireNotSuspended, async (req, res) => {
  try {
    const { profileId, title, body, url, imageUrl } = req.body;
    const { status, payload } = await sendJourneyPush(req.shopDomain, { profileId, title, body, url, imageUrl: normalizeImageUrl(imageUrl) });
    return res.status(status).json(payload);
  } catch (err) {
    console.error('[push] POST /send-journey error:', err.message);
    return res.status(500).json({ error: 'Failed to send journey notification' });
  }
});

/**
 * POST /api/push/send-now
 * Body: { profileId }
 * Sends push (or email, if not push-subscribed) immediately to a profile
 * from the Today screen's new-subscriber alert. Creates a ScheduledJob
 * with runAt: now so the poller (server.js processScheduledJobs, runs
 * every 30s) picks it up right away, rather than sending directly —
 * this reuses the same claim/send/outcome-tracking path every other
 * job goes through instead of a separate one-off code path.
 */
router.post('/send-now', requireAuth, requireNotSuspended, async (req, res) => {
  try {
    const { profileId } = req.body;
    const shop = req.shopDomain;

    if (!profileId) {
      return res.status(400).json({ error: 'profileId required' });
    }

    const Profile = require('../models/Profile');
    const ScheduledJob = require('../models/ScheduledJob');

    const profile = await Profile.findOne({
      _id: profileId,
      shopDomain: shop,
    }).lean();

    if (!profile) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    const channel = profile.channels?.push?.subscribed ? 'push' : 'email';

    // Generate copy via AI. generateCopy(store, signalType, product, channel)
    // — the store arg needs .shopDomain/.voice (used for the cache key and
    // prompt), signalType is a plain string, and channel must be passed
    // through (it decides push vs. email fallback/prompt shape inside
    // generateCopy itself). See audits/phase1-realtime-build-audit.txt for
    // why this differs from a literal 3-arg call.
    const { generateCopy } = require('../services/aiService');
    const store = { shopDomain: shop, voice: {} };
    const { title, body, subject } = await generateCopy(store, 'email_capture', null, channel);

    // Create job with runAt: now (poller picks up within 30s)
    const cartToken = profile.identifiers?.cartTokens?.slice(-1)[0]
      || null;

    // Cancel any existing pending job for this profile
    await ScheduledJob.updateMany(
      { shopDomain: shop, profileId: profile._id,
        status: 'pending' },
      { status: 'cancelled' }
    );

    const job = await ScheduledJob.create({
      shopDomain: shop,
      profileId: profile._id,
      signalType: 'email_capture',
      channel,
      cartToken,
      runAt: new Date(), // send immediately
      payload: { title, body, subject, imageUrl: '' },
      reason: 'Manual send from Today screen',
      origin: 'manual',
      sentBy: 'owner',
    });

    return res.json({
      success: true,
      jobId: job._id,
      message: 'Notification queued — will send within 30 seconds'
    });
  } catch (err) {
    console.error('[push] send-now error:', err.message);
    return res.status(500).json({ error: 'Failed to queue notification' });
  }
});

/**
 * POST /api/push/send-journey-email
 * Body: { profileId, subject, body }
 * Sends a one-off email to a single customer from the Journey screen.
 *
 * Same IDOR consideration as sendJourneyPush above, and a real gap in the
 * given spec: it looked the profile up with `Profile.findById(profileId)`
 * alone — no shop scope at all — so any authenticated shop could email any
 * other shop's customer by guessing/reusing a profileId. Scoped by the
 * verified req.shopDomain from the session token instead, same fix as
 * sendJourneyPush.
 */
async function sendJourneyEmail(shopDomain, { profileId, subject, body, imageUrl }) {
  const Profile = require('../models/Profile');
  const Store = require('../models/Store');

  if (!profileId || !subject || !body) {
    return { status: 400, payload: { error: 'Missing fields' } };
  }

  const shop = String(shopDomain || '').trim().toLowerCase();
  const profile = await Profile.findOne({ _id: profileId, shopDomain: shop })
    .select('identifiers channels suppressed');
  if (!profile) {
    return { status: 404, payload: { error: 'Profile not found' } };
  }

  if (profile.suppressed) {
    return { status: 400, payload: { error: 'This customer is suppressed and cannot receive emails' } };
  }

  const email = profile.channels?.email?.address ||
    profile.identifiers?.emails?.[0];
  if (!email) {
    return { status: 400, payload: { error: 'No email address' } };
  }

  // Load brand data — best-effort; never block the send on a miss.
  let storeName = shop;
  let logoUrl = null;
  let primaryColor = null;
  try {
    const store = await Store.findOne({ shopDomain: shop }).select('shopName logoUrl primaryColor');
    if (store) {
      storeName = store.shopName || shop;
      logoUrl = store.logoUrl || null;
      primaryColor = store.primaryColor || null;
    }
  } catch (e) {
    // Non-fatal: fall through with defaults.
  }

  const html = buildEmailHtml({
    subject,
    body,
    imageUrl,
    ctaLabel: null,
    ctaUrl: null,
    storeName,
    logoUrl,
    primaryColor,
    layout: 'hero',
    showLogo: true,
    unsubscribeUrl: buildUnsubscribeUrl(shop, String(profile._id)),
  });

  const { data, error } = await sendFromStore(resend, {
    to: email,
    subject,
    html,
    headers: buildUnsubscribeHeaders(shop, String(profile._id)),
  }, storeName, shop);

  if (error && error.name === EMAIL_LIMIT) return { status: 402, payload: { error: error.message, code: 'PLAN_LIMIT' } };
  const sendOk = !error;

  // Log ScheduledJob row for dashboard visibility — must not break the send.
  try {
    const ScheduledJob = require('../models/ScheduledJob');
    await ScheduledJob.create({
      shopDomain: shop,
      profileId: profile._id,
      subscriptionToken: email, // recipient address, so the dashboard can still name the person if the profile is merged later
      signalType: 'manual',
      channel: 'email',
      status: sendOk ? 'sent' : 'failed',
      sentAt: sendOk ? new Date() : undefined,
      runAt: new Date(),
      payload: { subject, body, imageUrl: imageUrl || '' },
      origin: 'manual',
      sentBy: 'owner',
      error: sendOk ? undefined : error.message,
    });
  } catch (logErr) {
    console.error('[send-journey-email] log error:', logErr.message);
  }

  if (!sendOk) {
    console.error('[email] Resend error:', error.message);
    return { status: 500, payload: { error: error.message } };
  }

  console.log('[email] Sent to profile:', profileId);
  return { status: 200, payload: { success: true, id: data?.id } };
}

router.post('/send-journey-email', requireAuth, requireNotSuspended, async (req, res) => {
  try {
    const { profileId, subject, body, imageUrl } = req.body;
    const { status, payload } = await sendJourneyEmail(req.shopDomain, { profileId, subject, body, imageUrl: normalizeImageUrl(imageUrl) });
    return res.status(status).json(payload);
  } catch (err) {
    console.error('[email] send-journey-email error:', err.message);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/push/preview-journey-email
 * Body: { profileId, subject, body }
 * Returns { html } — the rendered email HTML using the same buildEmailHtml
 * path and brand data as send-journey-email. MUST NOT send or log anything.
 */
router.post('/preview-journey-email', requireAuth, async (req, res) => {
  try {
    const Profile = require('../models/Profile');
    const Store = require('../models/Store');
    const { buildEmailHtml } = require('../utils/email');

    const { profileId, subject, body } = req.body;
    if (!profileId || !subject || !body) {
      return res.status(400).json({ error: 'Missing fields' });
    }
    if (subject.length > 200 || body.length > 5000) {
      return res.status(400).json({ error: 'Fields too long' });
    }

    const shop = req.shopDomain;
    const profile = await Profile.findOne({ _id: profileId, shopDomain: shop })
      .select('_id');
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    let storeName = shop;
    let logoUrl = null;
    let primaryColor = null;
    try {
      const store = await Store.findOne({ shopDomain: shop }).select('shopName logoUrl primaryColor');
      if (store) {
        storeName = store.shopName || shop;
        logoUrl = store.logoUrl || null;
        primaryColor = store.primaryColor || null;
      }
    } catch { /* non-fatal */ }

    const html = buildEmailHtml({
      subject,
      body,
      storeName,
      logoUrl,
      primaryColor,
      layout: 'hero',
      showLogo: true,
    });

    return res.json({ html });
  } catch (err) {
    console.error('[email] preview-journey-email error:', err.message);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/push/send-store
 * Body: { title, body, mobileImageUrl, desktopImageUrl }
 * Sends a push notification to every storefront customer subscribed for
 * the shop. Powers the Dashboard's festival Suggestions section
 * (see audits/suggestions-section-audit.txt and
 * audits/festival-image-backend-audit.txt).
 *
 * sendPushToCustomers() takes a single positional imageUrl argument —
 * FCM push notifications carry one image, rendered by whatever device
 * the token belongs to, so there is no per-device image slot to fill
 * separately at send time (unlike the editor's two live previews,
 * which are just a visual mock of how each device *would* render it).
 * mobileImageUrl is preferred when both are set, falling back to
 * desktopImageUrl, per the task's given `mobileImageUrl ||
 * desktopImageUrl || ''` formula.
 *
 * Shop is taken from req.shopDomain (the verified session token), never
 * from a client-supplied field — same IDOR pattern as every other route
 * in this file (see sendJourneyPush's comment above): a client-supplied
 * shop would let one authenticated store blast another store's
 * customers by spoofing the request body.
 *
 * DEVIATION FROM THE GIVEN SPEC: the task asked for a new
 * `sendPushToStore(shopDomain, { title, body, url })` helper in
 * utils/pushNotification.js. A function named `sendPushToStore` ALREADY
 * EXISTS there with a DIFFERENT signature — sendPushToStore(shopDomain,
 * title, body) — and a DIFFERENT purpose: it sends to the STORE OWNER's
 * own PushSubscription (the admin device), and is already used by
 * POST /api/push/send above. Adding the task's version under the same
 * name would have silently overwritten that export and broken the
 * existing /send route (its 3 positional string args would destructure
 * against the new object-shaped second parameter, yielding
 * undefined title/body with no thrown error). Reused the existing
 * sendPushToCustomers() helper instead (already imported at the top of
 * this file) — called with no cartToken, it already sends to every
 * CustomerPushSubscription row for the shop, i.e. exactly "all
 * subscribers" — so no change to utils/pushNotification.js was needed.
 */
router.post('/send-store', requireAuth, requireNotSuspended, async (req, res) => {
  try {
    const { title, body, mobileImageUrl, desktopImageUrl, targetType, productHandle } = req.body;
    const shop = req.shopDomain;

    if (!title || !body) {
      return res.status(400).json({ error: 'title and body required' });
    }

    // Create a FestivalQueue doc so every manual broadcast has a stable id
    // for click / revisit attribution (?ccf_job=<_id> in the notification URL).
    // Created as status='sent'/'tracked:true' immediately — this is a
    // synchronous broadcast, not a queued item. Failure here is not fatal:
    // the notification still goes out; only attribution is lost.
    let manualFqId = null;
    try {
      const manualFq = await FestivalQueue.create({
        shopDomain: shop,
        title,
        body,
        scheduledAt: new Date(),
        status: 'sent',
        sentAt: new Date(),
        channel: 'push',
        tracked: true,
        isManualSend: true,
      });
      manualFqId = manualFq._id;
    } catch (fqErr) {
      console.error('[send-store] FestivalQueue create error:', fqErr.message);
    }

    // Absolute click-through URL with ccf_job tracking when a FestivalQueue
    // id was obtained. Falls back to untracked URL on FestivalQueue failure.
    const clickBase = buildClickUrl(shop, targetType, productHandle);
    const clickUrl = manualFqId
      ? clickBase + (clickBase.includes('?') ? '&' : '?') +
        'ccf_src=push&ccf_job=' + manualFqId.toString()
      : clickBase;

    // FCM only accepts a real, fetchable image URL — a base64 data: URI
    // (what the Dashboard editor's file upload produces, see
    // audits/separate-images-audit.txt) is rejected by FCM. Try
    // uploading each image to Cloudinary separately so mobile and
    // desktop subscribers each get their own image in the notification
    // rather than one shared/collapsed image; if upload isn't
    // configured (or fails) for a given image, fall back to stripping
    // it rather than passing an unusable data: URI through.
    const rawMobile = mobileImageUrl || '';
    const rawDesktop = desktopImageUrl || '';

    let mobileImage = rawMobile.startsWith('data:')
      ? (await uploadToCloudinary(rawMobile)) || ''
      : rawMobile;

    let desktopImage = rawDesktop.startsWith('data:')
      ? (await uploadToCloudinary(rawDesktop)) || ''
      : rawDesktop;

    console.log('[push] send-store mobileImage:',
      mobileImage ? mobileImage.substring(0, 30) + '...' : 'none');
    console.log('[push] send-store desktopImage:',
      desktopImage ? desktopImage.substring(0, 30) + '...' : 'none');

    // Send to mobile subscribers with the mobile image.
    const mobileResult = await sendPushToCustomers(
      shop, title, body, clickUrl, mobileImage, true, null, false, false
    );

    // Send to desktop subscribers with the desktop image.
    const desktopResult = await sendPushToCustomers(
      shop, title, body, clickUrl, desktopImage, false, null, false, true
    );

    // Per-recipient send log. Pass manualFqId so each ScheduledJob row links
    // back to the FestivalQueue doc (enables festival click attribution lookup).
    await logBroadcastSend({
      shopDomain: shop,
      festivalQueueId: manualFqId,
      signalType: 'manual',
      title,
      body,
      imageUrl: mobileImage,
      recipients: mobileResult.recipients,
      origin: 'manual',
      sentBy: 'owner',
    });
    await logBroadcastSend({
      shopDomain: shop,
      festivalQueueId: manualFqId,
      signalType: 'manual',
      title,
      body,
      imageUrl: desktopImage,
      recipients: desktopResult.recipients,
      origin: 'manual',
      sentBy: 'owner',
    });

    if (!mobileResult.success && !desktopResult.success) {
      return res.status(500).json({
        success: false,
        error: mobileResult.error || desktopResult.error,
      });
    }

    const totalSent = (mobileResult.sent || 0) + (desktopResult.sent || 0);
    // Update recipientCount on the manual FestivalQueue doc so it reflects
    // the actual send count if it ever surfaces in reporting queries.
    if (manualFqId) {
      FestivalQueue.findByIdAndUpdate(manualFqId, { recipientCount: totalSent }).catch(() => {});
    }
    console.log(`[push] Festival push split-sent to ${shop}: mobile=${mobileResult.sent || 0} desktop=${desktopResult.sent || 0}`);
    return res.json({
      success: true,
      sent: totalSent,
      mobile: mobileResult,
      desktop: desktopResult,
    });
  } catch (err) {
    console.error('[push] send-store error:', err.message);
    return res.status(500).json({ error: 'Failed to send' });
  }
});

// GET /api/push/festivals
// Serves the shared festival calendar (backend/data/festivals.json) to the
// admin dashboard. Not shop-scoped — every store sees the same calendar —
// so this only needs requireAuth (a valid signed-in session), not
// requireStoreOwner (which requires a :shopDomain route param to compare
// against and would 403 every request on a route shaped like this one).
router.get('/festivals', requireAuth, function (req, res) {
  try {
    const festivals = require('../data/festivals.json');
    // Phase 161: with the ready-made words per kind of message (wishes, offer, gifts...)
    return res.json(festivals.map((f) => ({ ...f, messages: festivalMessages(f) })));
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load festivals' });
  }
});

module.exports = router;
module.exports.sendJourneyPush = sendJourneyPush;
module.exports.sendJourneyEmail = sendJourneyEmail;
// Re-exported so server.js's FestivalQueue poller can use the same helper.
module.exports.uploadToCloudinary = uploadToCloudinary;
