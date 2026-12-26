const mongoose = require('mongoose');

// Phase 186: an offer the seller gives after an order (utils/orderOffers, services/orderOffers). No shopper data.
const product = { productId: { type: String, default: null }, title: { type: String, default: null }, handle: { type: String, default: null }, image: { type: String, default: null } };

const OrderOfferSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  buy: { kind: { type: String, enum: ['any', 'cod', 'product'], required: true }, ...product },
  give: { kind: { type: String, enum: ['amount', 'percent', 'free'], required: true }, value: { type: Number, default: null } },
  target: { kind: { type: String, enum: ['next', 'online', 'product'], required: true }, ...product },
  opens: { type: String, enum: ['now', 'ship', 'done'], required: true },
  days: { type: Number, required: true },
  off: { type: [String], default: [] }, // steps the seller switched off
  words: { type: mongoose.Schema.Types.Mixed, default: {} }, // { <step>: { push: { title, body }, email: { title, body } } }
  enabled: { type: Boolean, default: true }, // off: no new customers; the ones already promised it keep it
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { minimize: false });

OrderOfferSchema.index({ shopDomain: 1, createdAt: -1 });

module.exports = mongoose.model('OrderOffer', OrderOfferSchema);
