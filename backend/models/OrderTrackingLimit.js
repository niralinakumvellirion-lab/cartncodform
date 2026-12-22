const mongoose = require('mongoose');

/**
 * Phase 144 — counters that slow down guessing on the public tracking page. _id is an HMAC of shop + kind +
 * value (order number, phone or visitor address), so nothing a shopper typed is stored. Rows remove themselves.
 */
const orderTrackingLimitSchema = new mongoose.Schema({
  _id:        { type: String, required: true },
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  count:      { type: Number, default: 0 },
  expiresAt:  { type: Date, required: true },
});

orderTrackingLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
orderTrackingLimitSchema.index({ shopDomain: 1 });

module.exports = mongoose.models.OrderTrackingLimit || mongoose.model('OrderTrackingLimit', orderTrackingLimitSchema);
