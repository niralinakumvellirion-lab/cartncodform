const mongoose = require('mongoose');

// Phase 185: an order on its way, watched until it is delivered (services/shippingUpdates). Holds what the messages
// need: the customer's profile, their WhatsApp number when they agreed to messages, and the plain values of the
// text. Those are cleared once the order has arrived; the row goes after 60 days and on GDPR redact.
const ShipmentSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  orderId: { type: String, required: true }, // Shopify's number for the order, not #1001
  profileId: { type: mongoose.Schema.Types.ObjectId, ref: 'Profile', default: null },
  phone: { type: String, default: null }, // E.164, only with consent to WhatsApp messages
  values: { type: mongoose.Schema.Types.Mixed, default: null }, // utils/whatsappTemplates orderValues
  productId: { type: String, default: null }, // first item: its photo heads the message
  mark: { type: String, default: '' }, // the parcels as the last webhook told them: the same again changes nothing
  stage: { type: String, enum: ['shipped', 'arriving', 'delivered', null], default: null }, // the last one seen
  shippedAt: { type: Date, default: null },
  nextCheckAt: { type: Date, required: true },
  done: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

ShipmentSchema.index({ shopDomain: 1, orderId: 1 }, { unique: true });
ShipmentSchema.index({ done: 1, nextCheckAt: 1 });
ShipmentSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

module.exports = mongoose.model('Shipment', ShipmentSchema);
