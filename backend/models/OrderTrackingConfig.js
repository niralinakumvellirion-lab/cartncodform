const mongoose = require('mongoose');

/**
 * Phase 144 — Order tracking settings, one per shop. Validation: utils/orderTracking.sanitizeSettings.
 */
const orderTrackingConfigSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  enabled:    { type: Boolean, default: false },
  settings:   { type: mongoose.Schema.Types.Mixed, default: undefined },
  updatedAt:  { type: Date, default: Date.now },
});

orderTrackingConfigSchema.index({ shopDomain: 1 }, { unique: true });

module.exports = mongoose.models.OrderTrackingConfig || mongoose.model('OrderTrackingConfig', orderTrackingConfigSchema);
