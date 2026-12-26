const mongoose = require('mongoose');

// One WhatsApp message sent through the Cloud API from a seller's number.
// Holds the recipient number and delivery status only, never the message text.
const STATUSES = ['sent', 'delivered', 'read', 'failed'];

const WhatsAppMessageSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true, index: true },
  phone: { type: String, required: true }, // recipient, E.164
  kind: {
    type: String,
    enum: [
      'test', 'order_confirmation', 'abandoned_cart', 'back_in_stock', 'cod_otp',
      'order_shipped', 'order_arriving', 'order_delivered', // phase 185
      'offer_open', 'offer_reminder', 'offer_last', // phase 186
      'other',
    ],
    default: 'other',
  },
  templateName: { type: String, default: null },
  wamid: { type: String, default: null }, // Meta's message id, set when Meta accepts the send
  status: { type: String, enum: STATUSES, default: 'sent' },
  errorCode: { type: Number, default: null },
  errorTitle: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  statusAt: { type: Date, default: Date.now },
});

WhatsAppMessageSchema.index(
  { shopDomain: 1, wamid: 1 },
  { unique: true, partialFilterExpression: { wamid: { $type: 'string' } } }
);
WhatsAppMessageSchema.index({ shopDomain: 1, phone: 1 });
// Kept 90 days for the seller's results, then removed.
WhatsAppMessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

const model = mongoose.model('WhatsAppMessage', WhatsAppMessageSchema);
model.STATUSES = STATUSES;
module.exports = model;
