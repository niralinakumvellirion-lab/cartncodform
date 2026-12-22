const mongoose = require('mongoose');

/**
 * Phase 130 — Pincode checker settings, one per shop.
 * Validation lives in utils/pincodeChecker.sanitizeSettings (the admin route), not here.
 */
const pincodeCheckerConfigSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  enabled:    { type: Boolean, default: false },
  settings:   { type: mongoose.Schema.Types.Mixed, default: undefined },
  updatedAt:  { type: Date, default: Date.now },
});

pincodeCheckerConfigSchema.index({ shopDomain: 1 }, { unique: true });

module.exports = mongoose.models.PincodeCheckerConfig || mongoose.model('PincodeCheckerConfig', pincodeCheckerConfigSchema);
