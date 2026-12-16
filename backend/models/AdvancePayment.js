const mongoose = require('mongoose');

/**
 * Phase 111 — one Razorpay order made for a Partial COD advance. The amount is decided here on the server;
 * the COD order takes it from this row (never from the browser) and marks it used, so one payment can
 * back only one order.
 */
const advancePaymentSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  rzpOrderId: { type: String, required: true, unique: true },
  amount: { type: Number, required: true }, // rupees
  orderTotal: { type: Number, required: true }, // the COD order total it was worked out from
  productId: { type: String, default: '' },
  quantity: { type: Number, default: 1 },
  usedAt: { type: Date, default: null },
  paymentId: { type: String, default: '' },
  // Unused rows go after a week (Mongo TTL).
  createdAt: { type: Date, default: Date.now, expires: 7 * 24 * 60 * 60 },
});

module.exports = mongoose.model('AdvancePayment', advancePaymentSchema);
