const mongoose = require('mongoose');

// A number that must not get WhatsApp messages from this shop (shopper replied STOP, or the
// seller marked it). Kept until the shopper replies START or a GDPR redact removes it.
const WhatsAppOptOutSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true }, // E.164
  source: { type: String, enum: ['reply_stop', 'seller'], default: 'reply_stop' },
  createdAt: { type: Date, default: Date.now },
});

WhatsAppOptOutSchema.index({ shopDomain: 1, phone: 1 }, { unique: true });

module.exports = mongoose.model('WhatsAppOptOut', WhatsAppOptOutSchema);
