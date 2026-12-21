const mongoose = require('mongoose');

// A message template the app created in a seller's WhatsApp Business Account (phase W3).
// Meta must approve it before it can be sent. `status` mirrors Meta's template status
// (PENDING, APPROVED, REJECTED, PAUSED, DISABLED, IN_APPEAL, ...) plus our own NOT_CREATED /
// CREATE_FAILED when the create call never reached or was refused by Meta.
const WhatsAppTemplateSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  // cod_otp: W6a. abandoned_cart_image: W7, the cart reminder with the product photo (srb_abandoned_cart_v2).
  key: { type: String, enum: ['order_confirmation', 'abandoned_cart', 'abandoned_cart_image', 'cod_otp'], required: true },
  name: { type: String, required: true },
  language: { type: String, required: true },
  category: { type: String, default: null },
  metaTemplateId: { type: String, default: null },
  status: { type: String, default: 'NOT_CREATED' },
  reason: { type: String, default: null }, // Meta's rejection reason or our create error (no PII)
  lastSyncedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

WhatsAppTemplateSchema.index({ shopDomain: 1, key: 1 }, { unique: true });

module.exports = mongoose.model('WhatsAppTemplate', WhatsAppTemplateSchema);
