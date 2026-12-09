const mongoose = require('mongoose');

/**
 * Phase 95 — Sticky add to cart settings, one per shop.
 * Validation lives in utils/stickyCart.sanitizeSettings (the admin route), not here.
 */
const stickyCartConfigSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  enabled:    { type: Boolean, default: false },
  settings:   { type: mongoose.Schema.Types.Mixed, default: undefined },
  updatedAt:  { type: Date, default: Date.now },
});

stickyCartConfigSchema.index({ shopDomain: 1 }, { unique: true });

module.exports = mongoose.models.StickyCartConfig || mongoose.model('StickyCartConfig', stickyCartConfigSchema);
