const mongoose = require('mongoose');

/**
 * One upsell offer of a shop (Phase 85). Each ON offer is its own automatic Shopify discount, run by the
 * "Quantity Tier Discount" function with this offer's settings in the discount's metafield.
 *
 * type 'volume' — "Buy more, save more" quantity tiers (was DiscountConfig.quantityTiers, one per shop).
 * Later types (bundle, cross-sell, add-on, ...) get their own sub-document next to `volume`.
 *
 * target: 'all' products, or picked 'products'. One ON 'all' offer per shop; a product is in at most one
 * ON offer (utils/offers.js checks both), so every product has at most one offer.
 */
const tierSchema = new mongoose.Schema({
  minQty:   { type: Number, required: true },
  percent:  { type: Number, required: true },   // 0 when discountType is 'amount'
  amount:   { type: Number, default: 0 },
  freeQty:  { type: Number, default: 0 },        // units free when discountType is 'free' (Phase 86)
  price:    { type: Number, default: 0 },        // set price of minQty items when discountType is 'bundle' (Phase 96)
  freeShipping: { type: Boolean, default: false },
  gift: {
    type: new mongoose.Schema({
      variantId: { type: String, required: true },   // gid://shopify/ProductVariant/<n>
      title:     { type: String, default: '' },
      image:     { type: String, default: '' },
    }, { _id: false }),
    default: null,
  },
  badge:    { type: String, default: '' },
  subtitle: { type: String, default: '' },
}, { _id: false });

const offerSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  name:       { type: String, required: true },          // max 60, also the Shopify discount title
  type:       { type: String, default: 'volume', enum: ['volume'] },
  enabled:    { type: Boolean, default: false },

  target: {
    mode: { type: String, default: 'all', enum: ['all', 'products'] },
    products: {
      type: [{
        id:    { type: String, required: true },   // numeric product id
        title: { type: String, default: '' },
        image: { type: String, default: '' },
        _id: false,
      }],
      default: [],
    },
  },

  volume: {
    heading:      { type: String,  default: 'Buy more, save more' },
    accentColor:  { type: String,  default: '#4F46E5' },
    layout:       { type: String,  default: 'cards', enum: ['cards', 'list', 'rows'] },
    discountType: { type: String,  default: 'percent', enum: ['percent', 'amount', 'free', 'bxgy', 'bundle'] },
    topLabel:      { type: String,  default: '' },
    footerNote:    { type: String,  default: '' },
    showCompareAt: { type: Boolean, default: true },
    showTotal:     { type: Boolean, default: true },
    showSingle:    { type: Boolean, default: false },
    variantPicker: { type: Boolean, default: false },
    combinesWith: {
      productDiscounts:  { type: Boolean, default: false },
      orderDiscounts:    { type: Boolean, default: false },
      shippingDiscounts: { type: Boolean, default: false },
    },
    tiers: { type: [tierSchema], default: [] },
    // Phase 87: colour of the cart progress bar (Buy X, pick Y free).
    progressColor: { type: String, default: '#1A1A1A' },
    // Phase 89: 'theme' = the storefront takes the colours of the shop's own buttons; 'custom' = accentColor/progressColor.
    colorMode: { type: String, default: 'theme', enum: ['theme', 'custom'] },
    // Phase 89b: cart progress bar template — 'circles' (Buy N / Get M free), 'boxed' (card with a
    // "Add 2 more to unlock" line) or 'bar' (one line and a bar).
    progressStyle: { type: String, default: 'circles', enum: ['circles', 'boxed', 'bar'] },
    // Phase 99: "You saved ₹N" banner under the cart progress bar, with a party popper and confetti.
    savingsBanner: {
      enabled:   { type: Boolean, default: true },
      text:      { type: String, default: 'You saved {amount}' },
      style:     { type: String, default: 'solid', enum: ['solid', 'gradient', 'pill'] },
      bgColor:   { type: String, default: '#16A34A' },
      textColor: { type: String, default: '#FFFFFF' },
      popper:    { type: Boolean, default: true },
    },
    // Phase 89: the tier box has its own Add to cart button and hides the theme's Add to cart, quantity and Buy it now.
    ownButton: { type: Boolean, default: true },
    // Phase 167: true = only for shoppers who filled in the popup, false = for everyone. No default on
    // purpose: an offer without it is older than the choice (utils/tiersNeedDetails.js).
    needsDetails: { type: Boolean },
    // Phase 87, discountType 'bxgy': which products the shopper may pick for free.
    freeItems: {
      mode: { type: String, default: 'any', enum: ['any', 'products'] },
      products: {
        type: [{
          id:     { type: String, required: true },
          title:  { type: String, default: '' },
          image:  { type: String, default: '' },
          handle: { type: String, default: '' },
          _id: false,
        }],
        default: [],
      },
    },
  },

  discountId:    { type: String, default: '' },
  // Phase 90: Shopify built-in automatic discounts (one per tier) used when the shop can't run our function.
  nativeDiscountIds: { type: [String], default: [] },
  lastSyncAt:    { type: Date,   default: null },
  lastSyncError: { type: String, default: '' },
}, { timestamps: true });

offerSchema.index({ shopDomain: 1, createdAt: 1 });

module.exports = mongoose.model('Offer', offerSchema);
