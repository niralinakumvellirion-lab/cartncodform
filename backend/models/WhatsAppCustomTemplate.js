const mongoose = require('mongoose');

// Phase W8: a seller's own version of an automatic WhatsApp message (order confirmation, cart reminder). Each
// submission is a new revision and a new template in the seller's WABA (`srb_<message>_c<rev>`), reviewed by Meta.
// Sending uses the newest APPROVED revision that is not superseded; until then the ready-made message keeps
// sending. A newer submission supersedes older ones Meta has not approved. Holds the seller's own words only (no
// shopper data).
const WhatsAppCustomTemplateSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  message: { type: String, enum: ['order_confirmation', 'abandoned_cart', 'order_shipped', 'order_arriving', 'order_delivered'], required: true },
  rev: { type: Number, required: true },
  name: { type: String, required: true },
  language: { type: String, default: 'en' },
  category: { type: String, required: true }, // what we asked for; Meta's answer replaces it on sync
  text: { type: String, required: true }, // the seller's words with {Field} names
  fields: { type: [String], default: [] }, // value name for each {{n}}
  header: { type: String, enum: ['none', 'product', 'offer'], default: 'none' },
  buttons: { type: Boolean, default: false }, // phase 182: made with the message's buttons (Track order, View product)
  offerImageUrl: { type: String, default: null }, // header 'offer': our Cloudinary copy of the seller's image
  metaTemplateId: { type: String, default: null },
  status: { type: String, default: 'NOT_CREATED' }, // Meta's status, or NOT_CREATED / CREATE_FAILED
  reason: { type: String, default: null }, // Meta's rejection reason or our create error (no PII)
  superseded: { type: Boolean, default: false },
  lastSyncedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

WhatsAppCustomTemplateSchema.index({ shopDomain: 1, message: 1, rev: 1 }, { unique: true });
WhatsAppCustomTemplateSchema.index({ status: 1, lastSyncedAt: 1 });

module.exports = mongoose.model('WhatsAppCustomTemplate', WhatsAppCustomTemplateSchema);
