const mongoose = require('mongoose');

/**
 * Phase 179 — one extra SMS to put on the store's Shopify bill (services/smsBilling.js sends it to Shopify).
 * `key` is Shopify's idempotency key: Shopify counts one key once, for ever, so a retry never bills twice.
 */
const smsChargeSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true, index: true },
  key: { type: String, required: true, unique: true },
  at: { type: Date, required: true }, // when the SMS went out
  status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
  tries: { type: Number, default: 0 },
  nextTryAt: { type: Date, default: Date.now },
  reason: { type: String, default: '' },
});
smsChargeSchema.index({ status: 1, nextTryAt: 1 });
smsChargeSchema.index({ at: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 });

module.exports = mongoose.models.SmsCharge || mongoose.model('SmsCharge', smsChargeSchema);
