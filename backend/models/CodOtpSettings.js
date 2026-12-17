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
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.CodOtpSettings || mongoose.model('CodOtpSettings', codOtpSettingsSchema);
