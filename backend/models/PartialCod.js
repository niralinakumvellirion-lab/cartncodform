const mongoose = require('mongoose');

/**
 * Partial COD: the shopper pays a small advance online and the rest in cash on delivery. One per shop.
 * Validation lives in utils/partialCod.sanitizeSettings. Phase AR9: the advance is paid at Shopify checkout;
 * the Razorpay keys saved before AR9 are removed (utils/partialCod.clearRazorpayKeys).
 */
const partialCodSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
  enabled: { type: Boolean, default: false },
  advanceType: { type: String, enum: ['fixed', 'percent'], default: 'fixed' },
  // fixed: rupees; percent: 1-90.
  value: { type: Number, default: 99 },
  // percent only: the most a shopper pays now (0 = no limit).
  maxAdvance: { type: Number, default: 0 },
  // Orders of at least this much must pay the advance (0 = always optional).
  mustAbove: { type: Number, default: 0 },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('PartialCod', partialCodSchema);
