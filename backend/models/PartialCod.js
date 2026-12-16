const mongoose = require('mongoose');

/**
 * Phase 111 — Partial COD: the shopper pays a small advance online (Razorpay) and the rest in cash on
 * delivery. One per shop. Validation lives in utils/partialCod.sanitizeSettings. The Razorpay Key Secret
 * is stored encrypted (utils/appCredentials) and never sent back to the admin.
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
  keyId: { type: String, default: '' },
  keySecretEnc: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('PartialCod', partialCodSchema);
