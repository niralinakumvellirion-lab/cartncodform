const mongoose = require('mongoose');

/**
 * Phase 113 — the seller's phone OTP settings, plus a month counter of OTPs sent (plan quota).
 * mode: 'all' = every COD order, 'above' = orders of `above` rupees or more.
 */
const codOtpSettingsSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
  enabled: { type: Boolean, default: false },
  mode: { type: String, enum: ['all', 'above'], default: 'above' },
  above: { type: Number, default: 500 },
  usageMonth: { type: String, default: '' }, // 'YYYY-MM' (UTC)
  usageSent: { type: Number, default: 0 },
  // Phase 179: SMS above the plan's month quota.
  extraLeft: { type: Number, default: 0 }, // early access: bought SMS still left (they don't expire)
  overOn: { type: Boolean, default: false }, // Shopify stores: keep sending, on the Shopify bill
  overLimit: { type: Number, default: 300 }, // rupees a month, the seller's own limit
  usageOver: { type: Number, default: 0 }, // extra SMS on the Shopify bill in usageMonth
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.CodOtpSettings || mongoose.model('CodOtpSettings', codOtpSettingsSchema);
