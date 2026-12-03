const mongoose = require('mongoose');

/**
 * One-time discount code won in the "Play & win" game. The email is kept only as a hash (one code per
 * email per 30 days); the address itself lives on the shopper's Profile with their consent.
 */
const gameCodeSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  code: { type: String, required: true },
  discountId: { type: String, required: true },
  percent: { type: Number, required: true },
  emailHash: { type: String, required: true },
  roundId: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  orderId: { type: String, default: null },
  orderTotal: { type: Number, default: null },
  // false = the shopper used the code but paid Cash on Delivery at Shopify checkout.
  paidOnline: { type: Boolean, default: null },
  deletedAt: { type: Date, default: null },
});

gameCodeSchema.index({ shopDomain: 1, code: 1 }, { unique: true });
gameCodeSchema.index({ shopDomain: 1, emailHash: 1, createdAt: -1 });
gameCodeSchema.index({ shopDomain: 1, createdAt: -1 });
gameCodeSchema.index({ usedAt: 1, deletedAt: 1, expiresAt: 1 });

module.exports = mongoose.model('GameCode', gameCodeSchema);
