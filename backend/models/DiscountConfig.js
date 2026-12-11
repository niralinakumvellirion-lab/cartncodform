const mongoose = require('mongoose');

/**
 * Per-shop discount configuration (discount-feature).
 *
 * A row is created/updated the first time a merchant saves the Discounts
 * screen. Each of the four "action" sub-docs controls the automatic Shopify
 * discount code generated when a storefront visitor completes that action in
 * the push prompt:
 *   pushDiscount  — visitor allows browser push notifications
 *   emailDiscount — visitor leaves an email address
 *   phoneDiscount — visitor leaves a phone number
 *   bothDiscount  — visitor leaves BOTH email and phone (a "VIP" reward)
 *
 * All sub-docs default to enabled:false so nothing is generated until the
 * merchant explicitly turns an action on.
 */
const discountConfigSchema = new mongoose.Schema({
  shopDomain: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },

  // Per-action discount percentages / limits.
  pushDiscount: {
    enabled: { type: Boolean, default: false },
    percentage: { type: Number, default: 10, min: 0, max: 100 },
    maxUses: { type: Number, default: 100 },
    expiryDays: { type: Number, default: 7 },
    prefix: { type: String, default: 'PUSH' },
    offerText: { type: String, default: '' },
  },
  emailDiscount: {
    enabled: { type: Boolean, default: false },
    percentage: { type: Number, default: 15, min: 0, max: 100 },
    maxUses: { type: Number, default: 100 },
    expiryDays: { type: Number, default: 7 },
    prefix: { type: String, default: 'EMAIL' },
    offerText: { type: String, default: '' },
  },
  phoneDiscount: {
    enabled: { type: Boolean, default: false },
    percentage: { type: Number, default: 15, min: 0, max: 100 },
    maxUses: { type: Number, default: 100 },
    expiryDays: { type: Number, default: 7 },
    prefix: { type: String, default: 'PHONE' },
    offerText: { type: String, default: '' },
  },
  bothDiscount: {
    enabled: { type: Boolean, default: false },
    percentage: { type: Number, default: 20, min: 0, max: 100 },
    maxUses: { type: Number, default: 100 },
    expiryDays: { type: Number, default: 7 },
    prefix: { type: String, default: 'VIP' },
    offerText: { type: String, default: '' },
  },

  // WhatsApp consent capture toggle (shown in popup alongside email field).
  whatsappCapture: {
    enabled: { type: Boolean, default: false },
  },

  // Phase 100 — "Unlock your price" line on product pages. Shows only when a
  // push or email discount is on. stackWithOffers: the unlock code combines
  // with the seller's product offers (tiers, set prices).
  unlock: {
    enabled: { type: Boolean, default: true },
    headline: { type: String, default: '', maxlength: 80 },
    stackWithOffers: { type: Boolean, default: true },
  },

  // Birthday capture: show a birthday form via different entry points.
  birthdayCapture: {
    popup: {
      enabled: { type: Boolean, default: false },
    },
    banner: {
      enabled: { type: Boolean, default: false },
      text: { type: String, default: '' },
      buttonText: { type: String, default: 'Get my gift' },
      dismissDays: { type: Number, default: 7, min: 1, max: 30 },
      bgColor: { type: String, default: '#3730A3' },
      textColor: { type: String, default: 'auto', enum: ['auto', 'white', 'dark'] },
      highlight: { type: Boolean, default: true },
    },
    postOrder: {
      enabled:        { type: Boolean, default: false },
      copy: {
        pitch:  { type: String, default: '' },
        button: { type: String, default: '' },
        skip:   { type: String, default: '' },
        saved:  { type: String, default: '' },
        error:  { type: String, default: '' },
      },
      accentColor:    { type: String, default: '' },
      buttonTextMode: { type: String, default: 'auto', enum: ['auto', 'white', 'dark'] },
      bgColor:        { type: String, default: '' },
      textMode:       { type: String, default: 'auto', enum: ['auto', 'white', 'dark'] },
    },
    productPage: {
      enabled:        { type: Boolean, default: false },
      copy: {
        heading:          { type: String, default: '' },
        sub:              { type: String, default: '' },
        emailPlaceholder: { type: String, default: '' },
        consent:          { type: String, default: '' },
        button:           { type: String, default: '' },
        skip:             { type: String, default: '' },
        saved:            { type: String, default: '' },
        error:            { type: String, default: '' },
        emailError:       { type: String, default: '' },
        unlockTitle:      { type: String, default: '' },  // max 60 — teaser heading
        openButton:       { type: String, default: '' },  // max 30 — teaser CTA
      },
      accentColor:    { type: String, default: '' },
      bgColor:        { type: String, default: '' },
      buttonTextMode: { type: String, default: 'auto', enum: ['auto', 'white', 'dark'] },
      textMode:       { type: String, default: 'auto', enum: ['auto', 'white', 'dark'] },
    },
  },

  // Birthday discount settings.
  birthdayDiscount: {
    enabled: { type: Boolean, default: false },
    percentage: { type: Number, default: 15, min: 0, max: 100 },
    expiryDays: { type: Number, default: 7, min: 1, max: 30 },
    leadDays: { type: Number, default: 3, min: 0, max: 7 },
    prefix: { type: String, default: 'BDAY' },
    offerText: { type: String, default: '' },
    consentText: { type: String, default: "We’ll use your birthday only to send you a birthday offer." },
  },

  // Phase 85: set when quantityTiers was moved to the Offer collection (Offer #1). After that the offers
  // are the source of truth and quantityTiers below is kept only as the old record.
  offersMigratedAt: { type: Date, default: null },

  // Quantity-tier automatic discount (Shopify Function based). Replaced by models/Offer.js (Phase 85).
  quantityTiers: {
    enabled:     { type: Boolean, default: false },
    heading:     { type: String,  default: 'Buy more, save more' },
    accentColor: { type: String,  default: '#4F46E5' },
    layout:      { type: String,  default: 'cards', enum: ['cards', 'list', 'rows'] },
    scope:       { type: String,  default: 'all' },
    // 'percent' off each item (original) or a flat 'amount' off the whole bundle (tier.amount).
    discountType: { type: String, default: 'percent', enum: ['percent', 'amount'] },
    // Rows-style extras (shown by the storefront widget; checkout discount ignores them).
    topLabel:      { type: String,  default: '' },    // max 40, e.g. "Limited time offer"
    footerNote:    { type: String,  default: '' },    // max 40, e.g. "Free delivery"
    showCompareAt: { type: Boolean, default: true },  // strike-through original total
    showTotal:     { type: Boolean, default: true },  // "Total: ₹X" line under the rows
    showSingle:    { type: Boolean, default: false }, // extra "1 item, standard price" row
    variantPicker: { type: Boolean, default: false }, // colour/size per item when buying 2+
    // Shopify "Combinations": which other discounts this one may stack with (both must allow it).
    combinesWith: {
      productDiscounts:  { type: Boolean, default: false },
      orderDiscounts:    { type: Boolean, default: false },
      shippingDiscounts: { type: Boolean, default: false },
    },
    tiers: {
      type: [{
        minQty:   { type: Number, required: true },
        percent:  { type: Number, required: true },   // 0 when discountType is 'amount'
        amount:   { type: Number, default: 0 },       // flat off the bundle, shop currency
        // Perks when this tier is reached: free shipping, and/or one free unit of a gift variant.
        freeShipping: { type: Boolean, default: false },
        gift: {
          type: new mongoose.Schema({
            variantId: { type: String, required: true },   // gid://shopify/ProductVariant/<n>
            title:     { type: String, default: '' },      // max 60
            image:     { type: String, default: '' },      // https URL, optional
          }, { _id: false }),
          default: null,
        },
        badge:    { type: String, default: '' },
        subtitle: { type: String, default: '' },     // max 40
        _id: false,
      }],
      default: [
        { minQty: 2, percent: 10, badge: '' },
        { minQty: 3, percent: 15, badge: 'Most popular' },
        { minQty: 4, percent: 25, badge: 'Best value' },
      ],
    },
    discountId:    { type: String, default: '' },
    lastSyncAt:    { type: Date,   default: null },
    lastSyncError: { type: String, default: '' },
  },

  // Popup text customization — shown above the email/phone fields.
  offerHeadline: {
    type: String,
    default: 'Get a discount on your first order!',
  },

  // Per-step merchant copy overrides for the entry popup.
  // Empty string = use the storefront default. Stored trimmed.
  popupCopy: {
    emailPlaceholder: { type: String, default: '' },   // max 40
    captureButton:    { type: String, default: '' },   // max 50
    subscribedTitle:  { type: String, default: '' },   // max 40
    subscribedSub:    { type: String, default: '' },   // max 60
    unlockedTitle:    { type: String, default: '' },   // max 40
    unlockedSub:      { type: String, default: '' },   // max 60
    bdSub:            { type: String, default: '' },   // max 120
    bdButton:         { type: String, default: '' },   // max 30
    bdSkip:           { type: String, default: '' },   // max 30
    bdOkTitle:        { type: String, default: '' },   // max 40
    bdOkSub:          { type: String, default: '' },   // max 120
  },

  updatedAt: { type: Date, default: Date.now },
});

discountConfigSchema.index({ shopDomain: 1 }, { unique: true });

module.exports = mongoose.model('DiscountConfig', discountConfigSchema);
