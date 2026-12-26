const mongoose = require('mongoose');

// Phase 186: one customer's offer after one order (services/orderOffers). `terms` is what they were promised: a later
// change of the offer never changes it. Phone and first name are cleared when it is over; the row goes on GDPR redact
// and after a year.
const OfferGrantSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  offerId: { type: mongoose.Schema.Types.ObjectId, ref: 'OrderOffer', required: true },
  orderId: { type: String, required: true }, // Shopify's number for the order, not #1001
  profileId: { type: mongoose.Schema.Types.ObjectId, ref: 'Profile', default: null },
  phone: { type: String, default: null }, // E.164, only with consent to WhatsApp messages
  values: { type: mongoose.Schema.Types.Mixed, default: null }, // utils/whatsappTemplates orderValues
  productId: { type: String, default: null }, // the order's first item: its photo heads the messages

  terms: { type: mongoose.Schema.Types.Mixed, required: true }, // { give, target, opens, days, text }
  code: { type: String, default: null },
  discountId: { type: String, default: null },

  state: { type: String, enum: ['waiting', 'opening', 'open', 'used', 'ended', 'stopped'], default: 'waiting' },
  shippedAt: { type: Date, default: null },
  opensAt: { type: Date, default: null }, // from here on the poller opens it by itself
  openedAt: { type: Date, default: null },
  endsAt: { type: Date, default: null },
  lastDay: { type: String, default: null }, // "5 January", in the store's time zone
  reminderAt: { type: Date, default: null },
  lastAt: { type: Date, default: null },
  nextAt: { type: Date, default: null }, // when the poller looks at it again
  tries: { type: Number, default: 0 }, // Shopify couldn't make the code yet
  told: { type: [{ _id: false, step: String, way: String, at: Date }], default: [] }, // way null: nothing went out

  usedAt: { type: Date, default: null },
  usedOrderId: { type: String, default: null },
  orderTotal: { type: Number, default: null },
  paidOnline: { type: Boolean, default: null },
  why: { type: String, default: null }, // why it stopped
  cleanedAt: { type: Date, default: null }, // the unused code was taken out of Shopify
  createdAt: { type: Date, default: Date.now },
});

OfferGrantSchema.index({ shopDomain: 1, orderId: 1 }, { unique: true });
OfferGrantSchema.index({ shopDomain: 1, code: 1 });
OfferGrantSchema.index({ state: 1, nextAt: 1 });
OfferGrantSchema.index({ shopDomain: 1, offerId: 1, createdAt: 1 });
OfferGrantSchema.index({ shopDomain: 1, profileId: 1 });
OfferGrantSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

module.exports = mongoose.model('OfferGrant', OfferGrantSchema);
