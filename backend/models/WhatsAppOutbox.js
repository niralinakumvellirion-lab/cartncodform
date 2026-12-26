const mongoose = require('mongoose');

// Automatic WhatsApp messages waiting to go out (phase W3). Webhooks queue a row; the 30 s poller
// sends it (services/whatsappAutomation.js). One row per (shop, kind, refId), so a webhook Shopify
// delivers twice never sends twice. Holds the shopper's number and the template variables, so rows
// are removed after 14 days and on GDPR redact.
const STATUSES = ['queued', 'sending', 'sent', 'skipped', 'failed'];

const WhatsAppOutboxSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  kind: { type: String, enum: ['order_confirmation', 'abandoned_cart', 'order_shipped', 'order_arriving', 'order_delivered', 'offer_open', 'offer_reminder', 'offer_last'], required: true },
  refId: { type: String, required: true }, // order id, or checkout token for abandoned carts
  cartToken: { type: String, default: null }, // abandoned carts: lets orders/create cancel the reminder
  productId: { type: String, default: null }, // first item's product: its photo heads the message (W7 cart, W8 order)
  phone: { type: String, required: true }, // E.164
  vars: { type: [String], default: [] }, // template body variables, plain text
  // W8: the same values by name (customer_name, order_number, total, store_name, items, cart_link), for a
  // seller's own message and library templates. null on rows queued before W8: those use our template.
  values: { type: mongoose.Schema.Types.Mixed, default: null },
  sendAfter: { type: Date, required: true },
  status: { type: String, enum: STATUSES, default: 'queued' },
  reason: { type: String, default: null }, // why skipped / failed / deferred (no PII)
  attempts: { type: Number, default: 0 },
  wamid: { type: String, default: null },
  claimedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

WhatsAppOutboxSchema.index({ shopDomain: 1, kind: 1, refId: 1 }, { unique: true });
WhatsAppOutboxSchema.index({ status: 1, sendAfter: 1 });
WhatsAppOutboxSchema.index({ shopDomain: 1, phone: 1 });
WhatsAppOutboxSchema.index({ createdAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });

const model = mongoose.model('WhatsAppOutbox', WhatsAppOutboxSchema);
model.STATUSES = STATUSES;
module.exports = model;
