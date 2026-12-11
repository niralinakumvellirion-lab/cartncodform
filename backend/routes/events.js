const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const StorefrontEvent = require('../models/StorefrontEvent');
const ProductImageCache = require('../models/ProductImageCache');
const { normalizeImageUrl, fetchProductImageWithTimeout } = require('../utils/productImage');

// Returns true for storefront-proxied Shopify image URLs of the form
// https://<store>.myshopify.com/cdn/... — these are password-blocked on
// dev stores and add a redirect hop on live ones. The direct CDN form
// (cdn.shopify.com/s/files/...) is always publicly reachable.
function isStorefrontUrl(url) {
  return typeof url === 'string' &&
    /^https?:\/\/[^/]+\.myshopify\.com\/cdn\//i.test(url);
}
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');

// Phase 1 attribution — incoming storefront event `type` -> AttributedEvent
// enum. Only these 4 currently produce AttributedEvent rows; everything
// else (product_view, collection_view, cart_view, search, ...) is ignored
// for attribution purposes (still saved as a normal StorefrontEvent above).
// NOTE: the storefront tracker (push-notifications.liquid) does not
// currently emit a 'checkout_start' or 'purchase' type event — its closest
// analog to "checkout started" is 'reached_checkout' (the checkout-button
// click handler in initTracking()), and purchase/order attribution is
// handled by a separate, pre-existing mechanism (POST /api/attribution/click
// + the `_ccf_job` Shopify cart attribute, read back on orders/create) —
// not by this event batch pipeline. Mapped here exactly as specified so
// this stays forward-compatible if either type is ever emitted, but as of
// this change those 2 mappings are effectively dormant. See
// audits/phase1-attribution-audit.txt for the full reasoning.
const ATTRIBUTION_TYPE_MAP = {
  page_view: 'revisit',
  add_to_cart: 'add_to_cart',
  // ccf-push.js emits 'reached_checkout' on the checkout-button click.
  reached_checkout: 'checkout_start',
  checkout_start: 'checkout_start', // forward-compat; not currently emitted
  purchase: 'purchase',
};

/**
 * POST /api/events
 * Body: { shopDomain, sessionId?, customerId?, token?, events: [...] }
 * Each event: { type, path, pageType, meta, ts }
 * Accepts a batch of events from the storefront JS.
 * Also callable via navigator.sendBeacon (text/plain body).
 */
router.post('/', async (req, res) => {
  try {
    let body = req.body;

    // sendBeacon sends text/plain — parse it manually if needed.
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { return res.status(400).end(); }
    }

    const { shopDomain, sessionId, customerId, token, events } = body;

    if (!shopDomain || !Array.isArray(events) || events.length === 0) {
      return res.status(400).json({ error: 'shopDomain and events[] required' });
    }

    const shop = shopDomain.trim().toLowerCase();
    const docs = events.map(e => ({
      shopDomain: shop,
      sessionId:  sessionId  || undefined,
      customerId: customerId || undefined,
      token:      token      || undefined,
      type:       e.type     || 'unknown',
      path:       e.path     || undefined,
      pageType:   e.pageType || undefined,
      meta:       e.meta     || undefined,
      ts:         e.ts ? new Date(e.ts) : new Date(),
    }));

    await StorefrontEvent.insertMany(docs, { ordered: false });
    console.log(`[events] Saved ${docs.length} event(s) for ${shop}`);

    // Phase 1 attribution — if this batch carries a ccf_job (see
    // getAttributionJob() in push-notifications.liquid), record an
    // AttributedEvent for each event in the batch whose type maps to a
    // funnel stage this feature tracks. Fire-and-forget: never block the
    // main event save/response on this.
    if (body.ccf_job) {
      (async () => {
        try {
          const mongoose = require('mongoose');
          const AttributedEvent = require('../models/AttributedEvent');
          const Profile = require('../models/Profile');
          const ScheduledJob = require('../models/ScheduledJob');
          const FestivalQueue = require('../models/FestivalQueue');

          let profileId = null;
          let email = null;
          if (sessionId) {
            const profile = await Profile.findOne(
              { shopDomain: shop, 'identifiers.sessionIds': sessionId },
              '_id channels.email.address identifiers.emails'
            ).lean();
            if (profile) {
              profileId = profile._id;
              email = profile.channels?.email?.address || profile.identifiers?.emails?.[0] || null;
            }
          }

          // Resolve whether ccf_job is a ScheduledJob _id or a FestivalQueue _id.
          // Two index lookups at most per batch — both use _id (always indexed).
          let attrJobId = null;
          let attrFestivalQueueId = null;
          if (mongoose.Types.ObjectId.isValid(body.ccf_job)) {
            const schedJob = await ScheduledJob.findOne(
              { _id: body.ccf_job, shopDomain: shop }, '_id'
            ).lean();
            if (schedJob) {
              attrJobId = schedJob._id;
            } else {
              const festDoc = await FestivalQueue.findOne(
                { _id: body.ccf_job, shopDomain: shop }, '_id'
              ).lean();
              if (festDoc) attrFestivalQueueId = festDoc._id;
            }
          }

          if (!attrJobId && !attrFestivalQueueId) {
            // ccf_job didn't resolve to any known doc for this shop.
            // Fallback: write it as a raw jobId (legacy behaviour — keeps
            // old clients and test fixtures that use non-ObjectId strings
            // working without changes on either end).
            attrJobId = body.ccf_job;
          }

          const rows = events
            .filter((e) => ATTRIBUTION_TYPE_MAP[e.type])
            .map((e) => ({
              shopDomain: shop,
              profileId: profileId || undefined,
              jobId: attrJobId || undefined,
              festivalQueueId: attrFestivalQueueId || undefined,
              sessionId: sessionId || undefined,
              email: email || undefined,
              eventType: ATTRIBUTION_TYPE_MAP[e.type],
              meta: {
                productId: e.meta?.productId,
                productTitle: e.meta?.productTitle,
                price: e.meta?.price,
              },
              ts: e.ts ? new Date(e.ts) : new Date(),
            }));

          if (rows.length) {
            await AttributedEvent.insertMany(rows, { ordered: false });
          }
        } catch (err) {
          console.error('[events] attribution save error:', err.message);
        }
      })();
    }

    // Phase C2 — on-ingest identity resolution + signal recompute. Fire-and-
    // forget: the beacon response must not wait on this.
    {
      const { upsertProfile } = require('../services/profileService');
      const { computeSignalsForProfile } = require('../services/signalEngine');
      const Profile = require('../models/Profile');
      upsertProfile(shop, {
        sessionId: sessionId || null,
        customerId: customerId || null,
        pushToken: token || null,
      }, { lastSeenAt: new Date() })
        .then((profile) => {
          // Phase 100 — store the first ad/landing source once; never overwrite.
          if (profile?._id && !(profile.firstTouch && profile.firstTouch.at)) {
            const { sanitizeFirstTouch } = require('../utils/firstTouch');
            const ft = sanitizeFirstTouch(body.firstTouch);
            if (ft) {
              Profile.updateOne(
                { _id: profile._id, 'firstTouch.at': null },
                { $set: { firstTouch: ft } }
              ).catch((err) => console.error('[events] firstTouch save error:', err.message));
            }
          }
          if (profile?._id) {
            computeSignalsForProfile(profile._id, shop)
              .then(() => {
                // Phase 4 — realtime brain triggers. Runs after this
                // profile's signals have just been recomputed above, so
                // any AutomationConfig realtime check reflects current
                // state (checkout_abandon vs. cart_abandon, etc.). Uses
                // `shop` (normalized) and `events`/`e.type` (the real
                // variable names in scope here) — the task's given
                // snippet referenced `shopDomain` and `eventTypes`,
                // neither of which exist in this handler; `shopDomain`
                // is the raw, unnormalized value destructured from the
                // request body (see line ~43), and there is no
                // precomputed `eventTypes` array anywhere in this file —
                // every other check in this same block already uses
                // `events.some((e) => e.type === X)` (e.g. the page_view
                // check a few lines below), so the same idiom is used
                // here instead of introducing a new array.
                const { maybeScheduleRealtime } = require('../services/realtimeTrigger');

                // Check for realtime-trigger signals
                const REALTIME_SIGNALS = ['cart_abandon', 'checkout_abandon', 'browse_abandon'];
                for (const sig of REALTIME_SIGNALS) {
                  // Only trigger if this event type is relevant to the signal
                  if (sig === 'cart_abandon' && events.some((e) => e.type === 'add_to_cart')) {
                    maybeScheduleRealtime(shop, profile._id, sig).catch(() => {});
                  }
                  if (sig === 'checkout_abandon' && events.some((e) => e.type === 'reached_checkout')) {
                    maybeScheduleRealtime(shop, profile._id, sig).catch(() => {});
                  }
                  if (sig === 'browse_abandon' && events.some((e) => e.type === 'product_view')) {
                    maybeScheduleRealtime(shop, profile._id, sig).catch(() => {});
                  }
                }
              })
              .catch((err) => console.error('[signals] events ingest error:', err.message));

            // Link a cartToken to profile so cart_abandon signal can
            // fire — computeCartAbandon() (signalEngine.js) matches
            // ONLY via identifiers.cartTokens, never sessionIds/
            // pushTokens, so a profile that only ever captured a
            // sessionId (e.g. via the discount popup) would otherwise
            // never accumulate one. Uses profile._id directly (already
            // resolved above by upsertProfile) rather than a second
            // identity lookup, so there's no race against that same
            // profile being created.
            const addToCartEvent = events.find(
              (e) => e.type === 'add_to_cart' && e.meta && e.meta.cartToken
            );
            if (addToCartEvent) {
              Profile.updateOne(
                { _id: profile._id },
                { $addToSet: { 'identifiers.cartTokens': addToCartEvent.meta.cartToken } }
              ).catch((err) => console.error('[events] cartToken link error:', err.message));
            }
          }
        })
        .catch((err) => console.error('[profile] events upsert error:', err.message));
    }

    // Phase F — a page_view from a suppressed profile lifts push suppression.
    // Fully fire-and-forget: the beacon response goes out immediately.
    if (sessionId && events.some((e) => e.type === 'page_view')) {
      const { clearPushSuppression } = require('../services/pushHygiene');
      const Profile = require('../models/Profile');
      Profile.findOne({ shopDomain: shop, 'identifiers.sessionIds': sessionId })
        .then((profile) => {
          if (profile) {
            clearPushSuppression(profile._id, shop)
              .catch((err) => console.error('[hygiene] resubscribe error:', err.message));
          }
        })
        .catch((err) => console.error('[hygiene] resubscribe lookup error:', err.message));
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[events] POST /api/events error:', err.message);
    return res.status(500).json({ error: 'Failed to save events' });
  }
});

/**
 * GET /api/events/:shopDomain/customer/:sessionId
 * Returns all events for a customer session, sorted newest first.
 */
router.get('/:shopDomain/customer/:sessionId', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const shop = req.params.shopDomain.trim().toLowerCase();
    const sessionId = req.params.sessionId;

    const events = await StorefrontEvent.find({ shopDomain: shop, sessionId })
      .sort({ ts: -1 })
      .limit(200);

    return res.json(events);
  } catch (err) {
    console.error('[events] GET error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch events' });
  }
});

/**
 * GET /api/events/:shopDomain/summary
 * Returns event counts by type for the shop (last 30 days).
 */
router.get('/:shopDomain/summary', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const shop = req.params.shopDomain.trim().toLowerCase();
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const summary = await StorefrontEvent.aggregate([
      { $match: { shopDomain: shop, ts: { $gte: since } } },
      { $group: { _id: '$type', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    return res.json(summary);
  } catch (err) {
    console.error('[events] summary error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

/**
 * GET /api/events/:shopDomain/ccfsession/:ccfSessionId
 * Returns all events for a stable analytics session UUID, newest first.
 */
router.get('/:shopDomain/ccfsession/:ccfSessionId', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const shop = req.params.shopDomain.trim().toLowerCase();
    const ccfSessionId = req.params.ccfSessionId;

    const events = await StorefrontEvent.find({
      shopDomain: shop,
      sessionId: ccfSessionId  // stored as sessionId in the model
    })
      .sort({ ts: -1 })
      .limit(200);

    return res.json(events);
  } catch (err) {
    console.error('[events] GET ccfsession error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch events' });
  }
});

/**
 * GET /api/events/:shopDomain/resolve/:cartToken
 * Given a Shopify cart token, return the ccfSessionId (stable analytics
 * session UUID) + customerId of the most recently active subscription
 * for that cart, so the dashboard can then query events by ccfSessionId.
 */
router.get('/:shopDomain/resolve/:cartToken', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const shop = req.params.shopDomain.trim().toLowerCase();
    const cartToken = req.params.cartToken;
    const CustomerPushSubscription = require('../models/CustomerPushSubscription');

    const sub = await CustomerPushSubscription.findOne({
      shopDomain: shop,
      cartToken: cartToken
    }).sort({ lastActivityAt: -1 });

    return res.json({
      ccfSessionId: sub?.ccfSessionId || null,
      customerId: sub?.customerId || null
    });
  } catch (err) {
    console.error('[events] GET resolve error:', err.message);
    return res.status(500).json({ error: 'Failed to resolve session' });
  }
});

/**
 * GET /api/events/:shopDomain/product-analytics
 * Deterministic storefront analytics for the Insights screen.
 *  - per-product stats over the last 30 days (top 20 by views)
 *  - store-level stats over the last 7 days
 * No PII: everything is derived from anonymous StorefrontEvent rows.
 */
router.get('/:shopDomain/product-analytics', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const shopDomain = req.params.shopDomain.trim().toLowerCase();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const pipeline = [
      {
        $match: {
          shopDomain,
          ts: { $gte: thirtyDaysAgo },
          'meta.productId': { $exists: true, $ne: null },
        },
      },
      {
        $group: {
          _id: '$meta.productId',
          productTitle: { $max: '$meta.productTitle' }, // $max: any event's title beats a missing one (phase 76)
          productPrice: { $last: '$meta.productPrice' },
          views: { $sum: { $cond: [{ $eq: ['$type', 'product_view'] }, 1, 0] } },
          uniqueViewers: { $addToSet: '$sessionId' },
          addToCarts: { $sum: { $cond: [{ $eq: ['$type', 'add_to_cart'] }, 1, 0] } },
          pageExits: { $sum: { $cond: [{ $eq: ['$type', 'page_exit'] }, 1, 0] } },
          totalDwell: {
            $sum: {
              $cond: [
                { $eq: ['$type', 'product_view'] },
                { $ifNull: ['$meta.dwellSeconds', 0] },
                0,
              ],
            },
          },
        },
      },
      {
        $project: {
          productId: '$_id',
          productTitle: 1,
          productPrice: 1,
          views: 1,
          uniqueViewers: { $size: '$uniqueViewers' },
          addToCarts: 1,
          cartRate: {
            $cond: [
              { $gt: ['$views', 0] },
              { $round: [{ $multiply: [{ $divide: ['$addToCarts', '$views'] }, 100] }, 1] },
              0,
            ],
          },
          avgDwell: {
            $cond: [
              { $gt: ['$views', 0] },
              { $round: [{ $divide: ['$totalDwell', '$views'] }, 0] },
              0,
            ],
          },
        },
      },
      { $sort: { views: -1 } },
      { $limit: 20 },
    ];

    const products = await StorefrontEvent.aggregate(pipeline);

    const [totalViews, totalSessions, cartEvents, promptShown, promptAccepted] =
      await Promise.all([
        StorefrontEvent.countDocuments({
          shopDomain,
          ts: { $gte: sevenDaysAgo },
          type: 'product_view',
        }),
        StorefrontEvent.distinct('sessionId', {
          shopDomain,
          ts: { $gte: sevenDaysAgo },
        }),
        StorefrontEvent.countDocuments({
          shopDomain,
          ts: { $gte: sevenDaysAgo },
          type: 'add_to_cart',
        }),
        StorefrontEvent.countDocuments({
          shopDomain,
          ts: { $gte: sevenDaysAgo },
          type: 'push_prompt_shown',
        }),
        StorefrontEvent.countDocuments({
          shopDomain,
          ts: { $gte: sevenDaysAgo },
          type: 'push_prompt_accepted',
        }),
      ]);

    const sessionCount = totalSessions.length;
    const cartRate =
      sessionCount > 0 ? ((cartEvents / sessionCount) * 100).toFixed(1) : 0;
    const optinRate =
      promptShown > 0 ? ((promptAccepted / promptShown) * 100).toFixed(1) : 0;

    return res.json({
      stats: {
        productViewsThisWeek: totalViews,
        allowedNotifications: optinRate,
        addToCartRate: cartRate,
        sessionCount,
      },
      products,
    });
  } catch (err) {
    console.error('[events] product-analytics error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch product analytics' });
  }
});

/**
 * Customers with active signals, joined with their recent storefront
 * activity — powers the Journey admin screen. Exported separately so it's
 * testable without an HTTP layer (same pattern as discounts.generateDiscount).
 *
 * Grouping relies on Signal.find(...).sort({ strength: -1 }): the FIRST
 * signal seen per profile in that sorted list is guaranteed to already be
 * that profile's strongest, so profileMap[pid] is only ever created once
 * per profile and its `signals` array is never reset after being populated.
 */
// Builds one Journey "customer" entry (recent activity + top products,
// enriched with cached images) for a single profile + its already-sorted
// (strongest-first) signals array. Shared by the list path below and the
// single-profile lookup path (profileId query param) added for the
// Customers-screen merge — see audits/customers-journey-merge-build-audit.txt.
async function buildJourneyEntry(shop, profile, entrySignals) {
  // sessionId is overloaded in this collection — POST /api/events
  // stores the storefront's ccfSessionId there, while cartToken is a
  // separate identifier on some rows. Matching both catches events
  // recorded under either convention.
  const sessionIds = profile?.identifiers?.sessionIds || [];
  const cartTokens = profile?.identifiers?.cartTokens || [];

  const events = await StorefrontEvent.find({
    shopDomain: shop,
    sessionId: { $in: [...sessionIds, ...cartTokens] },
    type: { $in: ['page_view', 'push_prompt_shown', 'push_prompt_accepted', 'product_view', 'add_to_cart', 'reached_checkout', 'purchase'] },
  })
    .sort({ ts: -1 })
    .limit(20)
    .select('type path pageType meta ts');

  // Chronological order (oldest first, newest last) for the Recent
  // Activity timeline. Reversing the already-fetched array here, rather
  // than sorting ascending at the query level, keeps `limit(20)`
  // selecting the 20 MOST RECENT events — sorting ascending with the
  // same limit would instead select this customer's OLDEST 20 events
  // ever recorded, defeating the point of a "recent activity" panel.
  // See audits/journey-order-audit.txt.
  events.reverse();

  // Extract product interests from events.
  const productViews = {};
  events.forEach((e) => {
    if (e.type === 'product_view' && e.meta?.productId) {
      const productId = e.meta.productId;
      if (!productViews[productId]) {
        productViews[productId] = {
          productId,
          title: e.meta.productTitle || productId,
          count: 0,
          lastSeen: e.ts,
        };
      }
      productViews[productId].count++;
      // events are chronological (oldest first) here, so the last
      // non-empty value written wins = the most recent og:image.
      const evImage = normalizeImageUrl(e.meta.imageUrl);
      if (evImage) productViews[productId].eventImageUrl = evImage;
    }
  });

  const totalProductViews = Object.values(productViews).reduce((s, p) => s + p.count, 0);

  const topProducts = Object.values(productViews)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  // Resolve each top product's image: cache -> latest product_view
  // meta.imageUrl -> Shopify Admin API (top 3 only, parallel, 3s cap each).
  const productIds = topProducts.map(p => String(p.productId));
  const cachedImages = productIds.length > 0
    ? await ProductImageCache.find({
        shopDomain: shop,
        productId: { $in: productIds },
      }).select('productId imageUrl').lean()
    : [];

  // Only accept direct cdn.shopify.com URLs from the cache — a myshopify.com/cdn/
  // URL written by a previous cache-miss pass is treated as a miss here so the
  // Admin API fetch below can replace it with the public CDN URL.
  const imageMap = {};
  cachedImages.forEach(c => {
    const normalized = normalizeImageUrl(c.imageUrl);
    if (normalized && !isStorefrontUrl(normalized)) {
      imageMap[String(c.productId)] = normalized;
    }
  });

  const topProductsWithImages = await Promise.all(topProducts.map(async (p) => {
    const { eventImageUrl, ...entry } = p;
    const key = String(p.productId);

    // Priority: (1) clean cache hit, (2) event image if already a direct CDN URL,
    // (3) Admin API fetch (time-boxed, upserts cache on success — also overwrites
    // any bad myshopify.com URL left in the cache from a previous pass).
    let imageUrl = imageMap[key] || null;
    let needsCacheWrite = false;

    if (!imageUrl && eventImageUrl && !isStorefrontUrl(eventImageUrl)) {
      imageUrl = eventImageUrl;
      needsCacheWrite = true;
    }
    if (!imageUrl) {
      imageUrl = await fetchProductImageWithTimeout(shop, key, 3000);
      // fetchProductImage already upserts the cache on success.
    }

    if (needsCacheWrite) {
      // Fire-and-forget: never awaited, never allowed to fail the request.
      try {
        Promise.resolve(ProductImageCache.findOneAndUpdate(
          { shopDomain: shop, productId: key },
          { imageUrl, cachedAt: new Date() },
          { upsert: true }
        )).catch(() => {});
      } catch (e) { /* ignore */ }
    }

    return { ...entry, imageUrl: imageUrl || null };
  }));

  return {
    profile,
    topSignal: entrySignals[0] || null,
    signals: entrySignals,
    recentEvents: events,
    topProducts: topProductsWithImages,
    totalProductViews,
    activeHours: profile?.activeHours || [],
  };
}

async function getJourneyData(shopDomain, { limit = 50, page = 0, profileId = null } = {}) {
  const Signal = require('../models/Signal');
  const Profile = require('../models/Profile');

  const shop = String(shopDomain || '').trim().toLowerCase();

  // Single-profile lookup (Customers-screen "click a row" path) — scoped
  // directly by profileId + shop, independent of the signals-driven list
  // below, so it also works for a profile with NO active signal (the list
  // path below only ever surfaces profiles that have at least one Signal
  // document; a repeat buyer with no current abandonment/lapsing signal
  // would never appear there no matter how high `limit` is set).
  if (profileId) {
    const profile = await Profile.findOne({ _id: profileId, shopDomain: shop })
      .select('identifiers stage orders channels lastSeenAt createdAt activeHours');
    if (!profile) return { customers: [], total: 0 };

    const profileSignals = await Signal.find({ shopDomain: shop, profileId: profile._id })
      .sort({ strength: -1 });

    const entry = await buildJourneyEntry(shop, profile, profileSignals);
    return { customers: [entry], total: 1 };
  }

  const signals = await Signal.find({ shopDomain: shop })
    .sort({ strength: -1 })
    .limit(200)
    .populate('profileId', 'identifiers stage orders channels lastSeenAt');

  // Group by profile, keeping the strongest signal per profile.
  const profileMap = {};
  signals.forEach((sig) => {
    const pid = sig.profileId?._id?.toString();
    if (!pid) return;
    if (!profileMap[pid] || sig.strength > profileMap[pid].signal.strength) {
      profileMap[pid] = {
        profile: sig.profileId,
        signal: sig,
        signals: [],
      };
    }
    profileMap[pid].signals.push(sig);
  });

  // Sort profiles by lastSeenAt descending (most recent first)
  const profileIds = Object.keys(profileMap).sort((a, b) => {
    const aDate = profileMap[a]?.profile?.lastSeenAt
      ? new Date(profileMap[a].profile.lastSeenAt) : new Date(0);
    const bDate = profileMap[b]?.profile?.lastSeenAt
      ? new Date(profileMap[b].profile.lastSeenAt) : new Date(0);
    return bDate - aDate;
  });
  const pageIds = profileIds.slice(page * limit, (page + 1) * limit);

  const results = await Promise.all(
    pageIds.map(async (pid) => {
      const entry = profileMap[pid];
      return buildJourneyEntry(shop, entry.profile, entry.signals);
    })
  );

  return { customers: results, total: profileIds.length };
}

/**
 * GET /api/events/:shopDomain/journey
 * Query params: limit (default 50, max 200), page (default 0),
 * profileId (optional — when given, returns just that one profile's
 * journey entry regardless of whether it has an active signal; see
 * buildJourneyEntry/getJourneyData above).
 */
router.get('/:shopDomain/journey', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    let limit = parseInt(req.query.limit, 10);
    if (!Number.isFinite(limit) || limit <= 0) limit = 50;
    limit = Math.min(limit, 200);

    let page = parseInt(req.query.page, 10);
    if (!Number.isFinite(page) || page < 0) page = 0;

    const profileId = typeof req.query.profileId === 'string' && req.query.profileId
      ? req.query.profileId
      : null;

    if (profileId !== null && !mongoose.Types.ObjectId.isValid(profileId)) {
      return res.status(400).json({ error: 'Invalid profileId' });
    }

    const data = await getJourneyData(req.params.shopDomain, { limit, page, profileId });
    return res.json(data);
  } catch (err) {
    console.error('[events] journey error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch journey data' });
  }
});

module.exports = router;
module.exports.getJourneyData = getJourneyData;
