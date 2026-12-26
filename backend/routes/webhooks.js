const express = require('express');
const AbandonedCustomer = require('../models/AbandonedCustomer');
const Store = require('../models/Store');
const { verifyWebhookHmac } = require('../utils/shopify');
const { sendPushToStore, sendPushToCustomers } = require('../utils/pushNotification');
const PushClick = require('../models/PushClick');
const StorefrontEvent = require('../models/StorefrontEvent');
const CustomerPushSubscription = require('../models/CustomerPushSubscription');
const { fetchProductImage } = require('../utils/productImage');
const { upsertProfile } = require('../services/profileService');
const { computeSignalsForProfile } = require('../services/signalEngine');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const { recordSubscriptionEvent } = require('../utils/subscriptionEvents');
const { tierFromSubscription } = require('../utils/plans');
const { syncCodButton } = require('../utils/subscriptionSync');
const { recordPrepaidUse } = require('../utils/prepaidOffer');
const PrepaidCode = require('../models/PrepaidCode');
const { recordGameCodeUse } = require('../utils/playWin');
const GameConfig = require('../models/GameConfig');
const GameRound = require('../models/GameRound');
const GameCode = require('../models/GameCode');
const PrepaidOffer = require('../models/PrepaidOffer');
const PartialCod = require('../models/PartialCod');
const AdvanceCheckout = require('../models/AdvanceCheckout');
const CodOtp = require('../models/CodOtp');
const CodOtpInbox = require('../models/CodOtpInbox'); // W6g
const CodOtpSettings = require('../models/CodOtpSettings');
const SmsCharge = require('../models/SmsCharge'); // phase 179
const FakeOrderSettings = require('../models/FakeOrderSettings');
const SavedAddress = require('../models/SavedAddress');
const AttributedEvent = require('../models/AttributedEvent');
const AutomationConfig = require('../models/AutomationConfig');
const CodOrder = require('../models/CodOrder');
const CodFormDesign = require('../models/CodFormDesign');
const DiscountConfig = require('../models/DiscountConfig');
const EmailTemplate = require('../models/EmailTemplate');
const Offer = require('../models/Offer');
const FestivalQueue = require('../models/FestivalQueue');
const PushSubscription = require('../models/PushSubscription');
const ShopWeights = require('../models/ShopWeights');
const ReviewSettings = require('../models/ReviewSettings');
const Review = require('../models/Review');
const ReviewVote = require('../models/ReviewVote');
const PurchaseRecord = require('../models/PurchaseRecord');
const { hashEmail, purchaseFromOrder } = require('../utils/reviewsCore');
const Signal = require('../models/Signal');
const SignalConfig = require('../models/SignalConfig');
const ComplianceRequest = require('../models/ComplianceRequest');
const { isInstalled } = require('../services/shopInstalled');
const SizeFinderConfig = require('../models/SizeFinderConfig');
const StickyCartConfig = require('../models/StickyCartConfig');
const PincodeCheckerConfig = require('../models/PincodeCheckerConfig');
const OrderTrackingConfig = require('../models/OrderTrackingConfig');
const OrderTrackingLimit = require('../models/OrderTrackingLimit');
const Reel = require('../models/Reel');
const ReelConfig = require('../models/ReelConfig');
const InstagramAccount = require('../models/InstagramAccount');
const RestockConfig = require('../models/RestockConfig');
const RestockRequest = require('../models/RestockRequest');
const PriceDropConfig = require('../models/PriceDropConfig');
const PriceDropRequest = require('../models/PriceDropRequest');
const TryOnImage = require('../models/TryOnImage');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const LinkOpen = require('../models/LinkOpen');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const WhatsAppCustomTemplate = require('../models/WhatsAppCustomTemplate');
const OfferGrant = require('../models/OfferGrant');
const OrderOffer = require('../models/OrderOffer');
const Shipment = require('../models/Shipment'); // phase 185
const orderOffers = require('../services/orderOffers');
const ORDER_NEWS = [...require('../utils/orderUpdates').KEYS, ...require('../utils/orderOffers').TYPES]; // not cart reminders
const whatsappAuto = require('../services/whatsappAutomation');

// All models that hold shopDomain-scoped data and must be wiped on shop/redact.
// ALLOWLIST (intentionally excluded): SubscriptionEvent (billing analytics, no shopper PII),
// ComplianceRequest (audit trail), AuditLog (admin IP only), CopyCache (no PII, TTL-indexed),
// ProductImageCache (no PII, TTL-indexed), BetaApp (our early-access app credentials, no shopper data).
const SHOP_REDACT_MODELS = [
  AbandonedCustomer,
  AttributedEvent,
  AutomationConfig,
  CodOrder,
  CodFormDesign,
  CustomerPushSubscription,
  DiscountConfig,
  EmailTemplate,
  FestivalQueue,
  GameCode,
  OfferGrant,
  OrderOffer,
  Offer,
  GameConfig,
  GameRound,
  Profile,
  PushClick,
  PushSubscription,
  PrepaidCode,
  PrepaidOffer,
  PartialCod,
  PincodeCheckerConfig,
  OrderTrackingConfig,
  OrderTrackingLimit,
  AdvanceCheckout,
  CodOtp,
  CodOtpInbox,
  CodOtpSettings,
  FakeOrderSettings,
  SavedAddress,
  PurchaseRecord,
  Review,
  ReviewSettings,
  PriceDropConfig,
  PriceDropRequest,
  RestockConfig,
  RestockRequest,
  ReviewVote,
  ScheduledJob,
  InstagramAccount,
  Reel,
  ReelConfig,
  ShopWeights,
  Signal,
  SignalConfig,
  SizeFinderConfig,
  SmsCharge,
  Shipment,
  StickyCartConfig,
  Store,
  StorefrontEvent,
  TryOnImage,
  WhatsAppAccount,
  WhatsAppMessage,
  WhatsAppOptOut,
  LinkOpen,
  WhatsAppOutbox,
  WhatsAppTemplate,
  WhatsAppCustomTemplate,
];

const router = express.Router();

/**
 * Normalise a Shopify cart / checkout payload into an AbandonedCustomer document.
 */
function mapPayloadToCustomer(shopDomain, payload) {
  const lineItems = Array.isArray(payload.line_items) ? payload.line_items : [];

  const cartItems = lineItems.map((item) => ({
    title: item.title || item.name || 'Unknown item',
    quantity: item.quantity || 1,
    price: Number(item.price) || 0,
    imageUrl:
      (item.image && item.image.src) ||
      (Array.isArray(item.images) && item.images[0] && item.images[0].src) ||
      (item.featured_image && item.featured_image.url) ||
      null,
    productId: item.product_id || (item.variant && item.variant.product_id) || null,
    variantId: item.variant_id || null,
  }));

  // First cart item that has an image — used as the notification image.
  const firstImageUrl = (cartItems.find((i) => i.imageUrl) || {}).imageUrl || null;

  const cartValue =
    Number(payload.total_price) ||
    cartItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

  const customer = payload.customer || {};
  const email = payload.email || customer.email || null;
  const phone = payload.phone || customer.phone || (payload.billing_address || {}).phone || null;

  return {
    shopDomain,
    email: email || undefined,
    phone: phone || undefined,
    cartItems,
    productImageUrl: firstImageUrl || undefined,
    cartValue,
    sessionId: (payload.token || payload.cart_token || payload.id || '').toString(),
    customerId: payload.customer?.id ? String(payload.customer.id) : null,
    status: 'abandoned',
  };
}

/**
 * Shared handler for cart + checkout webhooks. Upserts on sessionId so repeated
 * carts/update events for the same cart don't create duplicates.
 */
async function handleWebhook(source, req, res) {
  // --- Enforce Shopify webhook HMAC verification before anything else ---
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyWebhookHmac(req.rawBody || '', hmacHeader, req.get('X-Shopify-Shop-Domain'))) {
    console.warn(
      `[webhook:${source}] Rejected — invalid or missing X-Shopify-Hmac-Sha256 header`
    );
    return res.status(401).json({ error: 'Unauthorized: webhook HMAC verification failed' });
  }

  try {
    const shopDomain = (req.get('X-Shopify-Shop-Domain') || req.body.shopDomain || '')
      .toString()
      .trim()
      .toLowerCase();
    const topic = req.get('X-Shopify-Topic') || source;

    console.log(`\n[webhook:${source}] Received "${topic}" from ${shopDomain || 'unknown shop'}`);

    if (!shopDomain) {
      // Still acknowledge so Shopify doesn't retry forever.
      return res.status(200).json({ received: true, warning: 'no shop domain' });
    }

    const doc = mapPayloadToCustomer(shopDomain, req.body);

    console.log('[webhook] Mapped customer productImageUrl:', doc.productImageUrl);
    console.log('[webhook] Mapped customer cartItems[0]:',
      JSON.stringify(doc.cartItems?.[0], null, 2)
    );

    let savedCustomer;
    if (doc.sessionId) {
      savedCustomer = await AbandonedCustomer.findOneAndUpdate(
        { shopDomain, sessionId: doc.sessionId },
        doc,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } else {
      savedCustomer = await AbandonedCustomer.create(doc);
    }

    // Identity resolution + signal computation — fire-and-forget, off the
    // webhook critical path.
    upsertProfile(shopDomain, {
      customerId: req.body.customer?.id?.toString() || null,
      email: req.body.customer?.email || null,
      phone: req.body.customer?.phone || null,
      cartToken: doc.sessionId || null,
    }, {
      lastSeenAt: new Date(),
    }).then((profile) => {
      if (profile?._id) {
        computeSignalsForProfile(profile._id, shopDomain)
          .catch((err) => console.error('[signals] compute error:', err.message));
      }
    }).catch((err) => console.error('[profile] upsert error:', err.message));

    // WhatsApp abandoned-cart reminder (phase W3): one per checkout, an hour after the last
    // update, only to a number that agreed to WhatsApp messages. Never throws.
    if (source === 'checkout') {
      await whatsappAuto.queueAbandonedCart(shopDomain, req.body);
    }

    // No email from here: the cart reminder email is scheduled by the brain and sent by the
    // poller after the store's delay, once, with the cart link and an unsubscribe link.

    // Push-notify the store owner only on new carts (not updates).
    const isNewCart = !savedCustomer.createdAt ||
      (new Date() - new Date(savedCustomer.createdAt)) < 10000;
    if (isNewCart) {
      sendPushToStore(
        shopDomain,
        '🛒 New Abandoned Cart',
        `A customer left items worth ₹${doc.cartValue} in their cart`
      );
    }

    // Resolve a product image for the customer notification. carts/* line_items
    // have no image, so fall back to the Admin API using the first productId.
    const store = await Store.findOne({ shopDomain });
    const firstItem = savedCustomer.cartItems && savedCustomer.cartItems[0];
    const productId = (firstItem && firstItem.productId)
      ? String(firstItem.productId)
      : null;

    // Always resolve the image for the CURRENT first cart item.
    // The cached productImageUrl may belong to a different product if the
    // customer updated their cart, so we re-fetch whenever the productId
    // is available. fetchProductImage returns null on error (safe).
    let productImageUrl = null;

    if (store && productId) {
      // DEBUG (temporary)
      console.log('[webhook-img] calling fetchProductImage for productId:',
        savedCustomer.cartItems?.[0]?.productId, 'cartItems count:', savedCustomer.cartItems?.length);
      productImageUrl = await fetchProductImage(
        shopDomain,
        store.accessToken,
        productId
      );
      if (productImageUrl) {
        await AbandonedCustomer.findByIdAndUpdate(
          savedCustomer._id,
          { productImageUrl }
        );
      }
    }

    // Fallback: use whatever image is already stored if Admin API returned nothing
    if (!productImageUrl) {
      productImageUrl = savedCustomer.productImageUrl || null;
    }

    console.log('[webhook] Final productImageUrl before push:', productImageUrl);

    // Manual push only — no automatic timer.
    // Owner uses the dashboard "🔔 Push" button to send notifications.
    // (Automated cart-abandon scheduling is handled by the Brain now — the
    //  legacy AutomationRule scheduler was retired.)

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error(`[webhook:${source}] error:`, err.message);
    // Acknowledge to avoid aggressive Shopify retries; error is logged for debugging.
    return res.status(200).json({ received: true, error: err.message });
  }
}

/**
 * Handles orders/create. For v1: just logs receipt and acknowledges.
 * Cancellation of pending ScheduledJobs will be wired in a later stage
 * once ScheduledJob sender logic exists.
 */
async function handleOrderWebhook(req, res) {
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyWebhookHmac(req.rawBody || '', hmacHeader, req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[webhook:order] Rejected — invalid or missing HMAC header');
    return res.status(401).json({ error: 'Unauthorized: webhook HMAC verification failed' });
  }

  try {
    const shopDomain = (req.get('X-Shopify-Shop-Domain') || req.body.shopDomain || '')
      .toString().trim().toLowerCase();
    const order = req.body;
    const cartToken = order.cart_token || order.checkout_token || null;

    console.log(`[webhook:order] Received orders/create from ${shopDomain}, cart_token: ${cartToken || 'none'}`);

    const customerId = order.customer?.id ? String(order.customer.id) : null;

    // Remember which products this customer bought, so reviews can be marked "verified".
    // Never blocks the webhook: a failure here only means a later review is not auto-verified.
    {
      const purchase = purchaseFromOrder(order);
      if (purchase && shopDomain) {
        await PurchaseRecord.updateOne(
          { shopDomain, orderId: purchase.orderId },
          { $set: { customerId: purchase.customerId, emailHash: purchase.emailHash, productIds: purchase.productIds }, $setOnInsert: { createdAt: new Date() } },
          { upsert: true }
        ).catch((err) => console.error('[webhook:order] purchase record error:', err.message));
      }
    }

    // "Pay online and save" codes from the COD form: count the order as prepaid (or as used with COD).
    await recordPrepaidUse(shopDomain, order);
    // "Play & win" game codes: same counting.
    await recordGameCodeUse(shopDomain, order);
    // Phase 186: the code of an offer after an earlier order. Never throws.
    await orderOffers.used(shopDomain, order);

    // A converted shopper should stop getting reminders — cancel any pending
    // job tied to this cart or customer. (Inlined here after the legacy
    // automationEngine.cancelJobsForOrder was retired; works on brain jobs too.)
    {
      const cancelOr = [];
      const nCart = cartToken ? cartToken.split('?')[0].trim() : null;
      if (nCart) cancelOr.push({ cartToken: nCart });
      if (customerId) cancelOr.push({ customerId });
      if (cancelOr.length) {
        await ScheduledJob.updateMany(
          { shopDomain, status: 'pending', signalType: { $nin: ORDER_NEWS }, $or: cancelOr },
          { status: 'cancelled', error: 'order placed' }
        ).catch((err) => console.error('[webhook:order] cancel-on-order error:', err.message));
      }
    }

    // WhatsApp (phase W3): the shopper bought, so drop the cart reminder; send the order
    // confirmation (consented numbers only; Shopify retries never send twice). Never throws.
    await whatsappAuto.cancelCartReminders(shopDomain, [order.checkout_token, order.cart_token]);
    // Phase AR9: a Partial COD advance paid at Shopify checkout becomes its COD order here. While the advance
    // line still has to be swapped for the product, the confirmation waits for that edit. Never throws.
    const advance = await require('../services/advanceCheckout').handleAdvanceOrder(shopDomain, order);
    if (!advance.held) await whatsappAuto.confirmOrder(shopDomain, order);

    const isTestOrder = order.test === true;

    // Preferred: current_total_price_set.shop_money (present money set);
    // fall back to the legacy flat total_price / currency strings.
    const revenueAmount =
      order.current_total_price_set?.shop_money?.amount ||
      order.total_price ||
      null;
    const revenueCurrency =
      order.current_total_price_set?.shop_money?.currency_code ||
      order.currency ||
      null;

    // Mark the matching AbandonedCustomer as recovered + join attribution.
    if (cartToken) {
      const normalizedToken = cartToken.split('?')[0].trim();

      // 1. Clean signal — cart attribute _ccf_job re-emerges in
      //    orders/create as a note_attributes entry.
      let attributedJobId = null;
      const noteAttrs = Array.isArray(order.note_attributes) ? order.note_attributes : [];
      const jobAttr = noteAttrs.find((a) => a && a.name === '_ccf_job' && a.value);
      if (jobAttr) {
        attributedJobId = jobAttr.value;
      } else if (!isTestOrder) {
        // 2. Fallback — most recent PushClick for this cart/customer.
        const orClauses = [{ cartToken: normalizedToken }];
        if (customerId) orClauses.push({ customerId });
        const click = await PushClick.findOne({ shopDomain, $or: orClauses }).sort({ clickedAt: -1 });
        if (click) attributedJobId = click.jobId;
      }

      const updateFields = { status: 'recovered' };
      if (!isTestOrder) {
        updateFields.recoveredAt = new Date();
        updateFields.recoveredOrderId = order.id ? String(order.id) : null;
        updateFields.recoveredOrderName = order.name || null;
        updateFields.recoveredRevenue = revenueAmount != null ? Number(revenueAmount) : null;
        updateFields.recoveredCurrency = revenueCurrency;
        updateFields.attributionSource = attributedJobId ? 'push' : 'organic';
        updateFields.attributedJobId = attributedJobId;
      }

      await AbandonedCustomer.updateMany(
        { shopDomain, sessionId: normalizedToken, status: 'abandoned' },
        updateFields
      );

      console.log(
        `[webhook:order] Recovery recorded — revenue: ${revenueAmount || 'n/a'} ${revenueCurrency || ''} ` +
          `source: ${isTestOrder ? 'skipped(test)' : updateFields.attributionSource} test: ${isTestOrder}`
      );

      // Phase C2 — mark the attributed job + its profile message as 'converted'.
      if (attributedJobId && !isTestOrder) {
        try {
          const job = await ScheduledJob.findById(attributedJobId);
          if (job) {
            await ScheduledJob.findByIdAndUpdate(attributedJobId, { outcome: 'converted' });
            if (job.profileId) {
              await Profile.updateOne(
                { _id: job.profileId, 'messages.jobId': job._id },
                { $set: { 'messages.$.outcome': 'converted' } }
              );
            }

            // Record an AttributedEvent for the purchase so the Activity page can
            // count it. Idempotent: upsert on (shopDomain, eventType, meta.orderId)
            // — Shopify may retry orders/create; the second delivery finds the row
            // and $setOnInsert does nothing.
            if (order.id) {
              try {
                const AttributedEvent = require('../models/AttributedEvent');
                await AttributedEvent.updateOne(
                  { shopDomain, eventType: 'purchase', 'meta.orderId': String(order.id) },
                  {
                    $setOnInsert: {
                      shopDomain,
                      profileId: job.profileId || undefined,
                      jobId: job._id,
                      eventType: 'purchase',
                      ts: new Date(),
                      meta: {
                        orderId: String(order.id),
                        orderTotal: revenueAmount != null ? Number(revenueAmount) : null,
                        currency: revenueCurrency,
                        orderName: order.name || null,
                        product: (order.line_items && order.line_items[0] && order.line_items[0].title) || null,
                      },
                    },
                  },
                  { upsert: true }
                );
              } catch (aeErr) {
                console.error('[webhook:order] AttributedEvent purchase error:', aeErr.message);
              }
            }
          }
        } catch (convErr) {
          console.error('[webhook:order] outcome=converted update error:', convErr.message);
        }
      }
    }

    // Identity resolution — bump the profile's order stats. Fire-and-forget.
    // (Spec's updates object had two `$inc` keys, which JS collapses — merged
    //  into one `$inc` here so orders.count/ltv are not lost.)
    const orderRevenue = revenueAmount != null ? Number(revenueAmount) : 0;
    const gatewayText = (Array.isArray(order.payment_gateway_names) ? order.payment_gateway_names : [])
      .concat(order.gateway ? [order.gateway] : [])
      .join(' ')
      .toLowerCase();
    // Phase AR8: orders this app made from the COD form are completed as payment pending (gateway
    // "manual"), so their CartnCodForm tag marks them as COD.
    const isCod = gatewayText.includes('cash on delivery') || gatewayText.includes('cod')
      || require('../services/codShopifyOrder').isCodFormOrder(order);
    const orderInc = { 'orders.count': 1, 'orders.ltv': orderRevenue };
    if (isCod) orderInc['orders.codCount'] = 1;
    else orderInc['orders.prepaidCount'] = 1;

    upsertProfile(shopDomain, {
      customerId: order.customer?.id?.toString() || null,
      email: order.customer?.email || null,
      phone: order.customer?.phone || null,
      cartToken: cartToken || null,
    }, {
      $inc: orderInc,
      'orders.lastOrderAt': new Date(),
      lastSeenAt: new Date(),
    }).catch((err) => console.error('[profile] upsert error:', err.message))
      // Phase 186: then this order may start an offer (services/codShopifyOrder does it for a held Partial COD order).
      .then(() => (advance.held ? null : orderOffers.start(shopDomain, order)));

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[webhook:order] error:', err.message);
    return res.status(200).json({ received: true, error: err.message });
  }
}

// Shopify's words for a subscription that ran and is over. PENDING and DECLINED were never approved.
const SUBSCRIPTION_ENDED = new Set(['CANCELLED', 'EXPIRED', 'FROZEN']);

/**
 * app_subscriptions/update — fires when a subscription changes
 * status (active, cancelled, frozen, expired, declined).
 */
async function handleAppSubscriptionUpdate(req, res) {
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyWebhookHmac(req.rawBody || '', hmacHeader, req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[billing] app_subscriptions/update — invalid HMAC');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const shopDomain = (req.get('X-Shopify-Shop-Domain') || req.body.shop_domain || '')
      .toString().trim().toLowerCase();
    const subscription = req.body.app_subscription || {};
    const status = subscription.admin_graphql_api_id ? subscription.status : req.body.status;
    const subId = subscription.admin_graphql_api_id || null;

    console.log(`[billing] app_subscriptions/update for ${shopDomain}: status=${status}`);

    const state = String(status || '').toUpperCase();
    const isActive = state === 'ACTIVE';

    // Read current plan before update so we can record fromPlan accurately.
    let fromPlan = null;
    let currentSubId = null;
    let uninstalled = false;
    let noFreePlan = false;
    let wasOff = false;
    try {
      const current = await Store.findOne({ shopDomain }, { plan: 1, subscriptionId: 1, subscriptionStatus: 1, uninstalledAt: 1, noFreePlan: 1, noPlanSince: 1 }).lean();
      fromPlan = current?.plan ?? null;
      currentSubId = current?.subscriptionId || null;
      noFreePlan = current?.noFreePlan === true;
      wasOff = !!current?.noPlanSince;
      uninstalled = !!current && (current.subscriptionStatus === 'uninstalled' || !!current.uninstalledAt);
    } catch { /* non-fatal */ }

    // Shopify ends the subscription after an uninstall. Record that, but keep the store marked
    // uninstalled so a reinstall sets it up again (fresh token, plan chosen again).
    if (!isActive && uninstalled) {
      await recordSubscriptionEvent({
        shopDomain,
        eventType:     'ended',
        fromPlan,
        toPlan:        'free',
        shopifyStatus: status || null,
        planTier:      null,
        source:        'webhook',
      });
      return res.status(200).json({ received: true });
    }

    // Changing plan (e.g. Starter -> Growth) activates the new subscription and cancels the old one, and
    // the two webhooks can arrive in either order. The old one ending must not undo the new one.
    if (!isActive && subId && currentSubId && currentSubId !== subId) {
      console.log(`[billing] ${shopDomain}: an older subscription ended - current plan kept`);
      return res.status(200).json({ received: true });
    }

    // A subscription that was never approved ends nothing.
    if (!isActive && !SUBSCRIPTION_ENDED.has(state)) return res.status(200).json({ received: true });

    // A paid store whose current subscription id we don't know (its plan came from the Partner API): this may be
    // an older one. Ask Shopify at the next poller tick instead of ending a plan that may be paid.
    if (!isActive && fromPlan === 'pro' && !currentSubId) {
      await Store.updateOne({ shopDomain }, { planCheckedAt: null });
      return res.status(200).json({ received: true });
    }

    const price = subscription.currency && subscription.currency !== 'USD' ? null : subscription.price;
    const planTier = isActive ? tierFromSubscription({ names: [subscription.plan_handle, subscription.name], price }) : null;
    const isPaid = isActive && planTier !== 'free';
    // Phase 161: a paid plan that ended, or Shopify's $0 plan on a store that can't have Free = no plan.
    const off = isPaid ? false : noFreePlan || (!isActive && fromPlan === 'pro');
    await Store.findOneAndUpdate(
      { shopDomain },
      {
        plan: isPaid ? 'pro' : 'free',
        planTier: isPaid ? planTier : null,
        subscriptionId: subId,
        subscriptionStatus: status || null,
        planUpdatedAt: new Date(),
        noPlanSince: off ? new Date() : null,
        ...(off ? { noFreePlan: true } : {}),
      }
    );
    if (off !== wasOff && (wasOff || fromPlan === 'pro')) syncCodButton(shopDomain);

    console.log(`[billing] Store ${shopDomain} plan updated to: ${isPaid ? planTier : off ? 'none' : 'free'}`);

    // Starting Shopify's $0 plan is no sale; for a paid store it is the end of its paid plan.
    if (isPaid || !isActive || fromPlan === 'pro') {
      await recordSubscriptionEvent({
        shopDomain,
        eventType:     isPaid ? 'activated' : 'ended',
        fromPlan,
        toPlan:        isPaid ? 'pro' : 'free',
        shopifyStatus: status || null,
        planTier:      isPaid ? planTier : null,
        source:        'webhook',
      });
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[billing] app_subscriptions/update error:', err.message);
    return res.status(200).json({ received: true, error: err.message });
  }
}

/**
 * app/uninstalled — fires immediately when a merchant uninstalls
 * the app. Downgrade to free locally (shop/redact will delete
 * everything 48h later per GDPR).
 */
async function handleAppUninstalled(req, res) {
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyWebhookHmac(req.rawBody || '', hmacHeader, req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[billing] app/uninstalled — invalid HMAC');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const shopDomain = (req.get('X-Shopify-Shop-Domain') || req.body.shop_domain || '')
      .toString().trim().toLowerCase();

    console.log(`[billing] app/uninstalled for ${shopDomain} — downgrading to free`);

    // Read current plan before update so we can record fromPlan accurately.
    let fromPlan = null;
    try {
      const current = await Store.findOne({ shopDomain }, { plan: 1 }).lean();
      fromPlan = current?.plan ?? null;
    } catch { /* non-fatal */ }

    await Store.findOneAndUpdate(
      { shopDomain },
      {
        plan: 'free',
        subscriptionStatus: 'uninstalled',
        uninstalledAt: new Date(),
        planUpdatedAt: new Date(),
      }
    );

    // The Instagram token may never expire, so it goes now, not with shop/redact 48h later (phase 132).
    try {
      await InstagramAccount.deleteOne({ shopDomain });
    } catch (e) {
      console.error('[billing] app/uninstalled: Instagram account not deleted:', e.message);
    }

    await recordSubscriptionEvent({
      shopDomain,
      eventType:     'uninstalled',
      fromPlan,
      toPlan:        'free',
      shopifyStatus: 'uninstalled',
      source:        'webhook',
    });

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[billing] app/uninstalled error:', err.message);
    return res.status(200).json({ received: true, error: err.message });
  }
}

/**
 * GDPR: customers/data_request
 * A customer has requested their data. Shopify sends this when a
 * merchant uses the "Request customer data" feature. We must respond
 * 200 and (per Shopify docs) the merchant is expected to independently
 * fulfill the data request to the customer — but we log what we have
 * so it can be manually retrieved if needed.
 */
async function handleCustomersDataRequest(req, res) {
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyWebhookHmac(req.rawBody || '', hmacHeader, req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[gdpr] customers/data_request — invalid HMAC');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const shopDomain = (req.get('X-Shopify-Shop-Domain') || req.body.shop_domain || '')
    .toString().trim().toLowerCase();
  const customerId = req.body.customer?.id ? String(req.body.customer.id) : null;
  const customerEmail = req.body.customer?.email || null;
  const customerPhone = req.body.customer?.phone || null;

  let cr;
  try {
    cr = await Promise.race([
      ComplianceRequest.create({
        shopDomain,
        topic: 'customers/data_request',
        identifiers: { customerId, customerEmail, customerPhone },
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('insert timeout')), 2000)
      ),
    ]);
  } catch (insertErr) {
    console.error('[gdpr] customers/data_request — failed to persist:', insertErr.message);
    return res.status(503).json({ error: 'Service temporarily unavailable' });
  }

  res.status(200).json({ received: true });

  setImmediate(() => {
    runDataRequestJob(cr).catch((e) =>
      console.error('[gdpr] customers/data_request background job error:', e.message)
    );
  });
}

async function runDataRequestJob(cr) {
  const { shopDomain } = cr;
  const { customerId, customerEmail, customerPhone } = cr.identifiers || {};

  await ComplianceRequest.updateOne(
    { _id: cr._id },
    { $set: { status: 'processing', lastAttemptAt: new Date() }, $inc: { attempts: 1 } }
  );

  try {
    if (customerId || customerEmail || customerPhone) {
      const acQuery = { shopDomain };
      if (customerId) acQuery.customerId = customerId;
      else if (customerEmail) acQuery.email = customerEmail.toLowerCase();

      const profileOr = [];
      if (customerId) profileOr.push({ 'identifiers.customerId': customerId });
      if (customerEmail) profileOr.push({ 'identifiers.emails': customerEmail.toLowerCase() });
      if (customerPhone) profileOr.push({ 'identifiers.phones': customerPhone });

      const codOrClauses = [];
      if (customerEmail) codOrClauses.push({ email: customerEmail.toLowerCase() });
      if (customerPhone) codOrClauses.push({ phone: customerPhone });

      const [carts, events, profiles, codOrders] = await Promise.all([
        AbandonedCustomer.countDocuments(acQuery),
        StorefrontEvent.countDocuments(customerId ? { shopDomain, customerId } : { _id: null }),
        profileOr.length ? Profile.find({ shopDomain, $or: profileOr }).lean() : Promise.resolve([]),
        codOrClauses.length
          ? CodOrder.countDocuments({ shopDomain, $or: codOrClauses })
          : Promise.resolve(0),
      ]);

      const profileIds = profiles.map((p) => p._id);
      const jobQuery = { shopDomain, $or: [] };
      if (customerId) jobQuery.$or.push({ customerId });
      if (profileIds.length) jobQuery.$or.push({ profileId: { $in: profileIds } });
      const jobCount = jobQuery.$or.length ? await ScheduledJob.countDocuments(jobQuery) : 0;

      console.log(
        `[gdpr] data_request — AbandonedCustomer: ${carts}, StorefrontEvent: ${events}, ` +
        `Profile: ${profiles.length}, ScheduledJob: ${jobCount}, CodOrder: ${codOrders}`
      );
    }

    await ComplianceRequest.updateOne(
      { _id: cr._id },
      { $set: { status: 'completed', completedAt: new Date(), identifiers: null } }
    );
  } catch (err) {
    await ComplianceRequest.updateOne(
      { _id: cr._id },
      { $set: { status: 'failed', errorMessage: err.message } }
    );
    console.error('[gdpr] data_request job failed:', err.message);
    throw err;
  }
}

/**
 * GDPR: customers/redact
 * A customer has requested deletion (or 6 months passed with no
 * activity). Delete all data we hold that identifies this customer.
 */
async function handleCustomersRedact(req, res) {
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyWebhookHmac(req.rawBody || '', hmacHeader, req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[gdpr] customers/redact — invalid HMAC');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const shopDomain = (req.get('X-Shopify-Shop-Domain') || req.body.shop_domain || '')
    .toString().trim().toLowerCase();
  const customerId = req.body.customer?.id ? String(req.body.customer.id) : null;
  const customerEmail = req.body.customer?.email || null;
  const customerPhone = req.body.customer?.phone || null;

  if (!customerId && !customerEmail && !customerPhone) {
    console.warn('[gdpr] customers/redact — no customer identifier in payload, nothing to delete');
    return res.status(200).json({ received: true });
  }

  let cr;
  try {
    cr = await Promise.race([
      ComplianceRequest.create({
        shopDomain,
        topic: 'customers/redact',
        identifiers: { customerId, customerEmail, customerPhone },
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('insert timeout')), 2000)
      ),
    ]);
  } catch (insertErr) {
    console.error('[gdpr] customers/redact — failed to persist:', insertErr.message);
    return res.status(503).json({ error: 'Service temporarily unavailable' });
  }

  res.status(200).json({ received: true });

  setImmediate(() => {
    runCustomersRedact(cr).catch((e) =>
      console.error('[gdpr] customers/redact background job error:', e.message)
    );
  });
}

async function runCustomersRedact(cr) {
  const { shopDomain } = cr;
  const { customerId, customerEmail, customerPhone } = cr.identifiers || {};

  await ComplianceRequest.updateOne(
    { _id: cr._id },
    { $set: { status: 'processing', lastAttemptAt: new Date() }, $inc: { attempts: 1 } }
  );

  try {
    const orClauses = [];
    if (customerId) orClauses.push({ customerId });
    if (customerEmail) orClauses.push({ email: customerEmail.toLowerCase() });

    const profileOr = [];
    if (customerId) profileOr.push({ 'identifiers.customerId': customerId });
    if (customerEmail) profileOr.push({ 'identifiers.emails': customerEmail.toLowerCase() });
    if (customerPhone) profileOr.push({ 'identifiers.phones': customerPhone });

    // Read Profile(s) first — cartTokens/sessionIds/pushTokens are needed to
    // match rows created before the customer logged in.
    const profiles = profileOr.length
      ? await Profile.find({ shopDomain, $or: profileOr }).lean()
      : [];
    const profileIds = profiles.map((p) => p._id);
    const cartTokens = [...new Set(profiles.flatMap((p) => p.identifiers?.cartTokens || []))];
    const sessionIds = [...new Set(profiles.flatMap((p) => p.identifiers?.sessionIds || []))];
    const pushTokens = [...new Set(profiles.flatMap((p) => p.identifiers?.pushTokens || []))];

    const cartResult = orClauses.length
      ? await AbandonedCustomer.deleteMany({ shopDomain, $or: orClauses })
      : { deletedCount: 0 };

    const seOrClauses = [];
    if (customerId) seOrClauses.push({ customerId });
    if (sessionIds.length) seOrClauses.push({ sessionId: { $in: sessionIds } });
    if (cartTokens.length) seOrClauses.push({ sessionId: { $in: cartTokens } });
    if (pushTokens.length) seOrClauses.push({ token: { $in: pushTokens } });
    const eventResult = seOrClauses.length
      ? await StorefrontEvent.deleteMany({ shopDomain, $or: seOrClauses })
      : { deletedCount: 0 };

    const subOrClauses = [];
    if (customerId) subOrClauses.push({ customerId });
    if (cartTokens.length) subOrClauses.push({ cartToken: { $in: cartTokens } });
    if (pushTokens.length) subOrClauses.push({ token: { $in: pushTokens } });
    const subResult = subOrClauses.length
      ? await CustomerPushSubscription.deleteMany({ shopDomain, $or: subOrClauses })
      : { deletedCount: 0 };

    // PushClick — gap that was missing from old code
    const clickOrClauses = [];
    if (customerId) clickOrClauses.push({ customerId });
    if (cartTokens.length) clickOrClauses.push({ cartToken: { $in: cartTokens } });
    if (pushTokens.length) clickOrClauses.push({ subscriptionToken: { $in: pushTokens } });
    const clickResult = clickOrClauses.length
      ? await PushClick.deleteMany({ shopDomain, $or: clickOrClauses })
      : { deletedCount: 0 };

    // AttributedEvent — matched via sessionId, profileId, or email
    const attrOrClauses = [];
    if (sessionIds.length) attrOrClauses.push({ sessionId: { $in: sessionIds } });
    if (profileIds.length) attrOrClauses.push({ profileId: { $in: profileIds } });
    if (customerEmail) attrOrClauses.push({ email: customerEmail.toLowerCase() });
    const attrResult = attrOrClauses.length
      ? await AttributedEvent.deleteMany({ shopDomain, $or: attrOrClauses })
      : { deletedCount: 0 };

    // Phase 195: which of this shopper's browsers opened a message link
    if (sessionIds.length) await LinkOpen.deleteMany({ shopDomain, sessionId: { $in: sessionIds } });

    // Signal — has profileId field; delete by profileId
    const signalResult = profileIds.length
      ? await Signal.deleteMany({ shopDomain, profileId: { $in: profileIds } })
      : { deletedCount: 0 };

    // ScheduledJob — anonymise, not delete (aggregate counts feed merchant analytics)
    const jobOr = [];
    if (customerId) jobOr.push({ customerId });
    if (cartTokens.length) jobOr.push({ cartToken: { $in: cartTokens } });
    if (profileIds.length) jobOr.push({ profileId: { $in: profileIds } });
    const jobResult = jobOr.length
      ? await ScheduledJob.updateMany(
          { shopDomain, $or: jobOr },
          {
            $set: {
              customerId: null,
              cartToken: null,
              sessionId: null,
              subscriptionToken: null,
              profileId: null,
              payload: null,
            },
          }
        )
      : { modifiedCount: 0 };

    const codOrClauses = [];
    if (customerEmail) codOrClauses.push({ email: customerEmail.toLowerCase() });
    if (customerPhone) codOrClauses.push({ phone: customerPhone });
    const codResult = codOrClauses.length
      ? await CodOrder.updateMany(
          { shopDomain, $or: codOrClauses },
          { $set: { name: '[redacted]', phone: '[redacted]', email: '', address: '[redacted]', riskPhone: '', riskAddress: '' } }
        )
      : { modifiedCount: 0 };
    // Phase AR9: Partial COD checkouts not paid yet hold the shopper's details too.
    await require('../services/advanceCheckout').redactCustomer(shopDomain, { phone: customerPhone, email: customerEmail })
      .catch((err) => console.error('[gdpr] customers/redact advance checkouts error:', err.message));

    const profileResult = profileOr.length
      ? await Profile.deleteMany({ shopDomain, $or: profileOr })
      : { deletedCount: 0 };

    // Product reviews, helpful votes and purchase records of this customer.
    const emailHash = hashEmail(customerEmail);
    const reviewOr = [];
    if (customerId) reviewOr.push({ customerId });
    if (emailHash) reviewOr.push({ emailHash });
    if (reviewOr.length) {
      await Review.deleteMany({ shopDomain, $or: reviewOr });
      await PurchaseRecord.deleteMany({ shopDomain, $or: reviewOr });
    }
    if (customerId) await ReviewVote.deleteMany({ shopDomain, customerId });
    // "Play & win" codes won with this email (stored as a hash only).
    if (emailHash) await GameCode.deleteMany({ shopDomain, emailHash });

    // Back in stock requests (email / push token of this shopper).
    const restockOr = [];
    if (customerId) restockOr.push({ customerId });
    if (customerEmail) restockOr.push({ email: customerEmail.toLowerCase() });
    if (profileIds.length) restockOr.push({ profileId: { $in: profileIds } });
    if (pushTokens.length) restockOr.push({ pushToken: { $in: pushTokens } });
    if (customerPhone) {
      const { normalizePhone } = require('../utils/phone');
      const e164 = normalizePhone(customerPhone) || customerPhone;
      restockOr.push({ phone: { $in: [...new Set([customerPhone, e164])] } });
    }
    if (restockOr.length) {
      await RestockRequest.deleteMany({ shopDomain, $or: restockOr });
      // Phase 113: saved COD address and OTP rows for this shopper's phone.
      const phoneRule = restockOr.find((o) => o.phone);
      if (phoneRule) {
        await SavedAddress.deleteMany({ shopDomain, phone: phoneRule.phone });
        await CodOtp.deleteMany({ shopDomain, phone: phoneRule.phone });
        await CodOtpInbox.deleteMany({ shopDomain, from: phoneRule.phone }); // W6g: held WhatsApp code messages
      }
      await PriceDropRequest.deleteMany({ shopDomain, $or: restockOr });
    }

    // WhatsApp Cloud API send log and opt-out rows for this shopper's number(s).
    const waPhones = new Set();
    if (customerPhone) {
      const { normalizePhone: toE164 } = require('../utils/phone');
      waPhones.add(customerPhone);
      const e164 = toE164(customerPhone);
      if (e164) waPhones.add(e164);
    }
    for (const p of profiles) {
      for (const ph of p.identifiers?.phones || []) waPhones.add(ph);
      if (p.channels?.whatsapp?.phone) waPhones.add(p.channels.whatsapp.phone);
    }
    if (waPhones.size) {
      const phoneIn = { $in: [...waPhones] };
      await WhatsAppMessage.deleteMany({ shopDomain, phone: phoneIn });
      await WhatsAppOptOut.deleteMany({ shopDomain, phone: phoneIn });
      await WhatsAppOutbox.deleteMany({ shopDomain, phone: phoneIn });
    }
    // Phase 185: their orders on the way.
    const shipmentOr = [];
    if (waPhones.size) shipmentOr.push({ phone: { $in: [...waPhones] } });
    if (profileIds.length) shipmentOr.push({ profileId: { $in: profileIds } });
    if (shipmentOr.length) await Shipment.deleteMany({ shopDomain, $or: shipmentOr });
    await orderOffers.redactCustomer(shopDomain, { phones: [...waPhones], profileIds }); // phase 186

    await ComplianceRequest.updateOne(
      { _id: cr._id },
      { $set: { status: 'completed', completedAt: new Date(), identifiers: null } }
    );

    console.log(
      `[gdpr] customers/redact completed — carts: ${cartResult.deletedCount}, ` +
      `events: ${eventResult.deletedCount}, subscriptions: ${subResult.deletedCount}, ` +
      `pushClicks: ${clickResult.deletedCount}, attributedEvents: ${attrResult.deletedCount}, ` +
      `signals: ${signalResult.deletedCount}, ` +
      `profiles: ${profileResult.deletedCount}, jobs anonymised: ${jobResult.modifiedCount}, ` +
      `cod orders anonymised: ${codResult.modifiedCount}`
    );
  } catch (err) {
    const newAttempts = (cr.attempts || 0) + 1;
    if (newAttempts >= 5) {
      await ComplianceRequest.updateOne(
        { _id: cr._id },
        { $set: { status: 'dead', errorMessage: err.message, completedAt: new Date(), identifiers: {} } }
      );
      console.error(`[compliance] DEAD job ${cr._id} topic=${cr.topic} shop=${cr.shopDomain}`);
    } else {
      await ComplianceRequest.updateOne(
        { _id: cr._id },
        { $set: { status: 'failed', errorMessage: err.message } }
      );
    }
    console.error('[gdpr] customers/redact job failed:', err.message);
    throw err;
  }
}

/**
 * GDPR: shop/redact
 * Fired 48h after a shop uninstalls the app. Delete ALL data for
 * that shop across every collection in SHOP_REDACT_MODELS.
 */
async function handleShopRedact(req, res) {
  const hmacHeader = req.get('X-Shopify-Hmac-Sha256');
  if (!verifyWebhookHmac(req.rawBody || '', hmacHeader, req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[gdpr] shop/redact — invalid HMAC');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const shopDomain = (req.get('X-Shopify-Shop-Domain') || req.body.shop_domain || '')
    .toString().trim().toLowerCase();
  if (!shopDomain) {
    console.warn('[gdpr] shop/redact — no shop domain in payload');
    return res.status(200).json({ received: true });
  }

  let cr;
  try {
    cr = await Promise.race([
      ComplianceRequest.create({
        shopDomain,
        topic: 'shop/redact',
        identifiers: {},
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('insert timeout')), 2000)
      ),
    ]);
  } catch (insertErr) {
    console.error('[gdpr] shop/redact — failed to persist:', insertErr.message);
    return res.status(503).json({ error: 'Service temporarily unavailable' });
  }

  res.status(200).json({ received: true });

  setImmediate(() => {
    runShopRedact(cr).catch((e) =>
      console.error('[gdpr] shop/redact background job error:', e.message)
    );
  });
}

async function runShopRedact(cr) {
  const { shopDomain } = cr;

  await ComplianceRequest.updateOne(
    { _id: cr._id },
    { $set: { status: 'processing', lastAttemptAt: new Date() }, $inc: { attempts: 1 } }
  );

  try {
    // Phase 173: the seller installed the app again within the 48 hours, so the store is using this data.
    if (await isInstalled(shopDomain)) {
      await ComplianceRequest.updateOne(
        { _id: cr._id },
        { $set: { status: 'completed', completedAt: new Date(), identifiers: null, errorMessage: 'kept: installed again' } }
      );
      console.log(`[gdpr] shop/redact: ${shopDomain} has the app installed again, data kept`);
      return;
    }

    // SubscriptionEvent is intentionally NOT deleted — billing analytics only,
    // no shopper PII, required for merchant reporting.
    await Promise.all(
      SHOP_REDACT_MODELS.map((Model) => Model.deleteMany({ shopDomain }))
    );

    await ComplianceRequest.updateOne(
      { _id: cr._id },
      { $set: { status: 'completed', completedAt: new Date(), identifiers: null } }
    );

    console.log(`[gdpr] shop/redact completed for ${shopDomain}`);
  } catch (err) {
    const newAttempts = (cr.attempts || 0) + 1;
    if (newAttempts >= 5) {
      await ComplianceRequest.updateOne(
        { _id: cr._id },
        { $set: { status: 'dead', errorMessage: err.message, completedAt: new Date(), identifiers: {} } }
      );
      console.error(`[compliance] DEAD job ${cr._id} topic=${cr.topic} shop=${cr.shopDomain}`);
    } else {
      await ComplianceRequest.updateOne(
        { _id: cr._id },
        { $set: { status: 'failed', errorMessage: err.message } }
      );
    }
    console.error('[gdpr] shop/redact job failed:', err.message);
    throw err;
  }
}

/**
 * POST /api/webhooks/cart
 * Handles carts/create and carts/update.
 */
router.post('/cart', (req, res) => handleWebhook('cart', req, res));

/**
 * POST /api/webhooks/checkout
 * Handles checkouts/create and checkouts/update.
 */
router.post('/checkout', (req, res) => handleWebhook('checkout', req, res));

/**
 * POST /api/webhooks/order
 * Handles orders/create.
 */
router.post('/order', (req, res) => handleOrderWebhook(req, res));

/**
 * Phase AR8 — orders/cancelled. The seller cancels a COD form order in Shopify; its CodOrder is
 * marked cancelled too. Only the order's id is read. HMAC verified.
 */
async function handleOrderCancelledWebhook(req, res) {
  if (!verifyWebhookHmac(req.rawBody || '', req.get('X-Shopify-Hmac-Sha256'), req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[webhook:order-cancelled] Rejected — invalid or missing HMAC header');
    return res.status(401).json({ error: 'Unauthorized: webhook HMAC verification failed' });
  }
  try {
    const shopDomain = String(req.get('X-Shopify-Shop-Domain') || '').trim().toLowerCase();
    const body = req.body || {};
    const gid = body.admin_graphql_api_id || (body.id != null ? `gid://shopify/Order/${body.id}` : '');
    const n = await require('../services/codShopifyOrder').markCancelledFromShopify(shopDomain, gid);
    if (n) console.log(`[webhook:order-cancelled] ${shopDomain}: COD form order cancelled from Shopify`);
    await orderOffers.stop(shopDomain, body.id, 'order_cancelled'); // phase 186, never throws
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[webhook:order-cancelled] error:', err.message);
    return res.status(200).json({ received: true });
  }
}
router.post('/order-cancelled', (req, res) => handleOrderCancelledWebhook(req, res));

/**
 * Phase 185 — orders/updated. Shopify sends it for any change to an order; only one with a parcel matters here
 * (services/shippingUpdates). HMAC verified; nothing of the order is logged.
 */
async function handleOrderUpdatedWebhook(req, res) {
  if (!verifyWebhookHmac(req.rawBody || '', req.get('X-Shopify-Hmac-Sha256'), req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[webhook:order-updated] Rejected — invalid or missing HMAC header');
    return res.status(401).json({ error: 'Unauthorized: webhook HMAC verification failed' });
  }
  const order = req.body || {};
  if (['refunded', 'voided'].includes(order.financial_status)) await orderOffers.stop(req.get('X-Shopify-Shop-Domain'), order.id, 'order_refunded'); // phase 186
  await require('../services/shippingUpdates').noteOrder(req.get('X-Shopify-Shop-Domain'), order); // never throws
  return res.status(200).json({ received: true });
}
router.post('/order-updated', (req, res) => handleOrderUpdatedWebhook(req, res));

/**
 * Billing state webhooks.
 */
router.post('/app-subscription', (req, res) => handleAppSubscriptionUpdate(req, res));
router.post('/app-uninstalled', (req, res) => handleAppUninstalled(req, res));

/**
 * GDPR mandatory compliance webhooks — Shopify delivers all three
 * compliance topics to a single endpoint; dispatch by X-Shopify-Topic.
 */
router.post('/compliance', (req, res) => {
  // HMAC first, whatever the topic: a bad signature is always 401 (Shopify's automated check).
  if (!verifyWebhookHmac(req.rawBody || '', req.get('X-Shopify-Hmac-Sha256'), req.get('X-Shopify-Shop-Domain'))) {
    console.warn('[gdpr] compliance webhook rejected - invalid HMAC');
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const topic = req.get('X-Shopify-Topic') || '';
  if (topic === 'customers/data_request') {
    return handleCustomersDataRequest(req, res);
  } else if (topic === 'customers/redact') {
    return handleCustomersRedact(req, res);
  } else if (topic === 'shop/redact') {
    return handleShopRedact(req, res);
  } else {
    console.warn(`[gdpr] Unknown compliance topic: ${topic}`);
    return res.status(200).json({ received: true, warning: 'unknown topic' });
  }
});

// fetchProductImage stays exported — the dashboard "🔔 Push" route
// (backend/routes/push.js) still uses it to resolve per-product images.
// Attached to `router` so it survives the `module.exports = router` assignment.
router.fetchProductImage = fetchProductImage;

// Exported for the compliance-retry poller in server.js.
router.runShopRedact = runShopRedact;
router.runCustomersRedact = runCustomersRedact;
router.SHOP_REDACT_MODELS = SHOP_REDACT_MODELS;

// Exported for unit tests only.
router._handleCustomersDataRequest = handleCustomersDataRequest;
router._handleCustomersRedact = handleCustomersRedact;
router._handleShopRedact = handleShopRedact;

module.exports = router;
