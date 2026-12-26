const mongoose = require('mongoose');
const { sealToken, openToken, openTokenFields } = require('../utils/tokenCrypto');

const storeSchema = new mongoose.Schema({
  shopDomain: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  },
  // Shopify tokens are saved encrypted (utils/tokenCrypto.js, phase 125): set seals, get opens.
  accessToken: {
    type: String,
    required: true,
    set: sealToken,
    get: openToken,
  },
  ownerEmail: {
    type: String,
    lowercase: true,
    trim: true,
  },
  // The store currency (ISO 4217, e.g. INR, USD) for money shown in the admin. Read from Shopify.
  currencyCode: { type: String, default: null },
  // Phase 112 — last time a shopper opened the COD form on the store (signed App Proxy). Shows the seller
  // "Live on your store" whether the button came from the theme block or a Canvas (Sidekick) link.
  codFormSeenAt: { type: Date, default: null },
  // Phase 158 — when each theme block was last on a store page (utils/widgetSeen.js): ticks the setup steps.
  widgetsSeenAt: {
    size: { type: Date, default: null },
    restock: { type: Date, default: null },
    priceDrop: { type: Date, default: null },
    reviews: { type: Date, default: null },
    reelsHome: { type: Date, default: null },
    reelsProduct: { type: Date, default: null },
    game: { type: Date, default: null },
  },
  // Phase 140: the seller switched the COD form off (button hidden, form and orders refused).
  codFormOff: { type: Boolean, default: false },
  // Phase AR9 — Shopify Plus (shop.plan.shopifyPlus): Plus stores take the Partial COD advance as a Shopify
  // deposit. Asked again when older than a day (services/advanceCheckout.isPlus).
  shopifyPlus: { type: Boolean, default: null },
  shopifyPlusCheckedAt: { type: Date, default: null },
  // Phase AR9d — the app's "Hide COD for part payments" payment customization (services/hideCodCustomization.js),
  // and when Shopify was last asked about it (again after a day).
  hideCodCustomizationId: { type: String, default: null },
  hideCodCheckedAt: { type: Date, default: null },
  timezone: {
    type: String,
    default: 'Asia/Kolkata',
  },
  plan: {
    type: String,
    enum: ['free', 'pro'],
    default: 'free',
  },
  // Paid tier from the subscription's plan name (utils/plans.js). Only read while plan === 'pro'.
  planTier: { type: String, enum: ['free', 'starter', 'growth', 'pro', 'all-in-one', null], default: null },
  // Phase 161: true = this store can't have the old Free plan. Set on a new install or reinstall, and when a
  // subscription ends. Stores from before phase 161 don't have it, which is how they keep the plan they were on.
  noFreePlan: { type: Boolean, default: false },
  // When Shopify confirmed that the store has no plan (utils/plans.hasNoPlan): the app is off until it has one.
  noPlanSince: { type: Date, default: null },
  // Last time the plan was confirmed with Shopify (utils/subscriptionSync.refreshPlan).
  planCheckedAt: { type: Date, default: null },
  // When the merchant last started a plan. Kept for the record: nothing reads it since phase 161.
  planChosenAt: { type: Date, default: null },
  // Shop GraphQL id (gid://shopify/Shop/123), needed by the Partner API subscription query.
  shopGid: { type: String, default: null },
  subscriptionId: { type: String },
  subscriptionStatus: { type: String },
  // Set by app/uninstalled, cleared when the store is set up again on reinstall. Shopify's later
  // "subscription cancelled" notice must not hide an uninstall, so this is kept apart from the status.
  uninstalledAt: { type: Date, default: null },
  // Phase 172: installed again, and what Shopify deleted at the uninstall (discounts, payment rule, COD button data)
  // is not back yet (services/reinstallRestore.js). restoreTriedAt, restoreTries: the last try and how many so far.
  restoreNeeded: { type: Boolean, default: false },
  restoreTries: { type: Number, default: 0 },
  restoreTriedAt: { type: Date, default: null },
  planUpdatedAt: { type: Date },
  isTest:     { type: Boolean, default: false },
  isInternal: { type: Boolean, default: false },
  // Early-access (beta) store: the tier its trial or offline payment gives, set by utils/betaAccess.js.
  // Overrides the Shopify plan in utils/plans.tierOf; null for every App Store install.
  betaTier: { type: String, enum: ['starter', 'growth', 'pro', null], default: null },

  // --- Phase C: brain configuration ---
  voice: {
    tone: { type: String, default: 'friendly' },
    emoji: { type: Boolean, default: true },
    lang: { type: String, default: 'en' },
    signOff: { type: String, default: '' },
  },
  caps: {
    perDay: { type: Number, default: 2 },
    perWeek: { type: Number, default: 5 },
    maxUnopenedPush: { type: Number, default: 5 }, // Phase F: suppress push after N unopened
    offersPerWeek: { type: Number, default: 1 }, // Phase 186: offers after an order, for one customer
    countOrderUpdates: { type: Boolean, default: false }, // Phase 184: order updates count too (they always go out else)
  },
  quietHours: {
    start: { type: Number, default: 22 }, // hour 0-23
    end: { type: Number, default: 8 },
  },
  // Setup checklist on first open (utils/onboarding.js). Ticks and completedAt older than installedAt
  // belong to an earlier install and do not count, so a reinstall starts the checklist again.
  onboarding: {
    steps: [{ id: String, done: Boolean, doneAt: Date }],
    completedAt: { type: Date, default: null },
    // Phase 180: the setup guide (services/setupGuide.js). What the seller said they want from the app, the
    // steps they finished, and when the guide was closed. Dates before installedAt do not count.
    guide: {
      goals: { type: [String], default: undefined },
      other: { type: String, default: '' },
      pickedAt: { type: Date, default: null },
      done: { type: [{ _id: false, id: String, at: Date }], default: undefined },
      closedAt: { type: Date, default: null },
    },
  },
  // NOTE: `timezone` already exists above (default 'Asia/Kolkata') — not re-added.

  // --- Phase F: rolling 7-day push delivery health ---
  pushStats: {
    deliveredLast7d: { type: Number, default: 0 },
    attemptedLast7d: { type: Number, default: 0 },
    rateLast7d: { type: Number, default: 0 },
    lastComputedAt: { type: Date, default: null },
  },

  // --- Phase C2: last time the nightly signals+brain gate ran for this shop ---
  lastSignalRunAt: { type: Date, default: null },

  // --- popup-customizer: storefront soft push prompt appearance ---
  // When the "offer waits for the popup" rule was last pushed to this store's checkout discounts, and which
  // version of the rule (services/offerSync.js TIERS_RULE_VERSION).
  tiersRuleSyncedAt: { type: Date, default: null },
  tiersRuleVersion: { type: Number, default: 0 },
  popup: {
    // Phase 101 — seller's Popup on/off switch. Off: no sign-up popup and no
    // popup / product-page discount on the storefront.
    enabled: { type: Boolean, default: true },
    // Phase 108r's store-wide switch. No longer read: the choice is per offer (utils/tiersNeedDetails.js).
    tiersNeedDetails: { type: Boolean, default: false },
    // Phase 109c: when the popup shows (utils/popupBehaviour.js). Unset = defaults.
    behaviour: { type: Object, default: undefined },
    position: {
      type: String,
      enum: ['bottom-right', 'bottom-left', 'center', 'top-right', 'top-left'],
      default: 'bottom-right',
    },
    theme: {
      type: String,
      enum: ['light', 'dark', 'custom'],
      default: 'light',
    },
    // '' = "not chosen": the style's own default accent then applies.
    accentColor: { type: String, default: '' },
    // '' = "not chosen". Resolution per field: merchant mobile value ->
    // merchant desktop value -> the style's own default. Existing documents
    // that already store a value (including '#ffffff') keep it.
    bgColor: { type: String, default: '' },
    textColor: { type: String, default: '' },
    // entry-popup-colours: 'auto'|'white'|'dark'. Validation in the route;
    // invalid values are dropped, not rejected, so no Mongoose enum here.
    buttonTextColor: { type: String, default: 'auto' },
    // 'custom'|'auto'|'white'|'dark'. 'custom' -> use textColor field.
    textMode: { type: String, default: 'custom' },
    fontFamily: { type: String, default: 'inherit' },
    borderRadius: { type: Number, default: 12 },
    imageUrl: { type: String, default: '' },
    // CSS object-position / background-position value: 'top left',
    // 'center center', 'bottom right', etc.
    imagePosition: { type: String, default: 'center center' },
    allowText: { type: String, default: 'Allow' },
    denyText: { type: String, default: 'No thanks' },
    customTitle: { type: String, default: '' },
    showBranding: { type: Boolean, default: true },

    // --- popup-redesign: layout system + split-layout content ---
    layout: {
      type: String,
      // 'banner' was removed; a stored 'banner' still loads (reads never
      // validate; updateOne runs without runValidators) and is treated as
      // 'card' by the renderers and normalized on the next PATCH.
      enum: ['split', 'card'],
      default: 'split',
    },
    headline: { type: String, default: '' },
    subtext: { type: String, default: '' },
    brandName: { type: String, default: '' },
    textAlign: {
      type: String,
      enum: ['left', 'center', 'right'],
      default: 'left',
    },
    ctaStyle: {
      type: String,
      enum: ['rounded', 'square', 'pill', 'outlined', 'soft'],
      default: 'rounded',
    },
    overlayOpacity: { type: Number, default: 0.5 },
    showOverlay: { type: Boolean, default: true },

    // --- popup-style: named visual style layered on top of `layout` (see
    // backend/utils/popupStyles.js — the mirrored, authoritative id list).
    // 'classic' is a no-op: it renders exactly as this subdoc's own fields
    // always have, so an existing shop with no styleId saved yet defaults
    // here to 'classic' and sees zero change. styleFields is a flat bag of
    // every style's own extra-field values (countdownEndsAt, badgeText,
    // etc.) — kept flat rather than nested per-style so switching styles
    // never drops a field's value, since no two currently-registered
    // styles share a field name; PATCH sanitizes its contents against the
    // known field set before writing.
    styleId: {
      type: String,
      // mobile-only styles (bottom_sheet, top_bar, story_card — see
      // audits/mobile-popup-styles-proposal.txt) are
      // listed here too for schema symmetry with mobilePopup.styleId
      // below, even though the admin UI never offers them for THIS field
      // — resolveStyleId()/ccfResolveStyle() are the actual guards that
      // keep one from ever being rendered for a desktop context if it
      // somehow ends up here anyway (a stale save, a direct API write).
      // A removed style ('full_takeover') is deliberately absent. Loading a
      // shop that still has it saved is safe: Mongoose never validates on
      // read, and updateOne() here runs without runValidators; the value
      // is treated as unknown -> classic by resolveStyleId()/ccfResolveStyle().
      enum: ['classic', 'flash_sale', 'gift_reveal',
        'bottom_sheet', 'top_bar', 'story_card',
        'spotlight', 'noir', 'color_block',
        'gift_box', 'reward_card', 'coupon_sheet',
        'offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon', 'offer_header', 'offer_editorial', 'offer_mint', 'offer_side'],
      default: 'classic',
    },
    styleFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Phase 107: 'store' = button colour and font follow the store's theme;
    // 'custom' = the seller's own colours. '' (never chosen) = 'store'
    // unless the seller had already picked an accent colour.
    colorSource: { type: String, enum: ['', 'store', 'custom', 'style'], default: '' },
    // When true, the Mobile tab uses mobilePopup.styleId/styleFields
    // instead of inheriting this (desktop) style. Lives on the desktop
    // subdoc since it's a single shop-level "should mobile diverge"
    // decision, not itself a per-device value.
    mobileStyleOverride: { type: Boolean, default: false },
  },

  // --- popup-responsive: mobile-specific overrides (screen width <= 600px).
  // Mobile only supports card (split is too wide); when a mobile
  // config is empty the storefront falls back to the desktop `popup` above.
  mobilePopup: {
    layout: { type: String, enum: ['card'], default: 'card' },
    headline: { type: String, default: '' },
    subtext: { type: String, default: '' },
    brandName: { type: String, default: '' },
    imageUrl: { type: String, default: '' },
    imagePosition: { type: String, default: '50% 50%' },
    // '' = inherit desktop, then the style's own default accent.
    accentColor: { type: String, default: '' },
    // '' = "not chosen" (see popup.bgColor above): mobile then inherits the
    // desktop value through the storefront's per-field merge.
    bgColor: { type: String, default: '' },
    textColor: { type: String, default: '' },
    buttonTextColor: { type: String, default: 'auto' },
    textMode: { type: String, default: 'custom' },
    fontFamily: { type: String, default: '' },
    borderRadius: { type: Number, default: 16 },
    allowText: { type: String, default: 'Allow' },
    denyText: { type: String, default: 'No thanks' },
    showBranding: { type: Boolean, default: true },
    textAlign: {
      type: String,
      enum: ['left', 'center', 'right'],
      default: 'left',
    },
    // '' = inherit desktop's ctaStyle (must be in the enum: Mongoose enum
    // validation rejects '' otherwise when a document is created).
    ctaStyle: {
      type: String,
      enum: ['', 'rounded', 'square', 'pill', 'outlined', 'soft'],
      default: '',
    },
    position: {
      type: String,
      enum: ['bottom-right', 'bottom-left', 'center'],
      default: 'center',
    },
    showOverlay: { type: Boolean, default: true },

    // --- popup-style: only consulted when popup.mobileStyleOverride is
    // true (see the note on that field above); otherwise the storefront
    // and admin preview both use popup.styleId/styleFields for mobile too.
    // bottom_sheet/top_bar/story_card are mobile-only styles
    // that only ever get saved here, never to the desktop popup.styleId
    // above — the admin gallery hides them on the Desktop tab and forces
    // mobileStyleOverride=true when one is picked (see
    // audits/mobile-popup-styles-proposal.txt Q2/Q3).
    styleId: {
      type: String,
      enum: ['classic', 'flash_sale', 'gift_reveal',
        'bottom_sheet', 'top_bar', 'story_card',
        'spotlight', 'noir', 'color_block',
        'gift_box', 'reward_card', 'coupon_sheet',
        'offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon', 'offer_header', 'offer_editorial', 'offer_mint', 'offer_side'],
      default: 'classic',
    },
    styleFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  },

  // --- discount-feature: per-shop automatic discount codes live in their own
  // collection (models/DiscountConfig.js, keyed by shopDomain) — same pattern
  // as SignalConfig. Nothing discount-related is stored on Store itself.
  //
  // Exception: set true when a Shopify Admin API call is rejected with
  // ACCESS_DENIED (the installed token predates a scope we now need, e.g.
  // write_discounts). The admin surfaces a "reconnect" banner; OAuth clears it.
  needsReauth: { type: Boolean, default: false },

  // Phase 89: the storefront's main button colour (#RRGGBB), reported by the tier box so the
  // admin preview can show the offer in the shop's own colours.
  themeColor: { type: String, default: '' },
  // Phase 90: 'native' once Shopify refused our discount function (custom app on a non-Plus plan).
  offerDiscountMode: { type: String, enum: ['function', 'native'], default: 'function' },
  allProductsCollectionId: { type: String, default: '' },

  // --- online-token-exchange: a short-lived (shpua_) Admin API token minted
  // via OAuth Token Exchange from the admin's live App Bridge session
  // (see /api/auth/refresh-token). Preferred over the offline `accessToken`
  // when present and unexpired, since it reflects whatever scopes the
  // merchant currently has approved. Falls back to `accessToken` once expired.
  onlineAccessToken: { type: String, default: null, set: sealToken, get: openToken },
  onlineTokenExpiresAt: { type: Date, default: null },

  // --- expiring offline token: Shopify's newer offline access tokens carry
  // an expires_in on grant, unlike the old non-expiring format (see
  // audits/api-token-test-audit.txt for the live 403 the old format now
  // gets). Populated alongside `accessToken` at OAuth callback time.
  accessTokenExpiresAt: { type: Date, default: null },
  // Refresh pair for the expiring offline token (90-day refresh token).
  refreshToken: { type: String, default: null, set: sealToken, get: openToken },
  refreshTokenExpiresAt: { type: Date, default: null },

  installedAt: {
    type: Date,
    default: Date.now,
  },

  // --- Phase T1: brand data from Shopify Admin API, fetched at install ---
  shopName: { type: String },
  logoUrl: { type: String },
  primaryColor: { type: String },

  // --- Platform admin: store suspension ---
  suspended:       { type: Boolean, default: false, index: true },
  suspendedAt:     { type: Date,    default: null },
  suspendedReason: { type: String,  default: null },
  suspendedNote:   { type: String,  default: null, maxlength: 500 },
  suspendedBy:     { type: String,  default: null }, // staff email
});

// .lean() results skip getters: open the token fields there too, so every caller gets the plain token.
storeSchema.post(['find', 'findOne', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete'], function openLean(res) {
  if (!res || !this.mongooseOptions().lean) return;
  if (Array.isArray(res)) res.forEach(openTokenFields);
  else openTokenFields(res);
});

module.exports = mongoose.model('Store', storeSchema);
