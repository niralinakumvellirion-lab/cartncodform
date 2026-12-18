const mongoose = require('mongoose');

const codOrderSchema = new mongoose.Schema({
  shopDomain: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  phone: {
    type: String,
    required: true,
    trim: true,
  },
  // Phase D: optional email captured on the COD form ("for order updates").
  email: { type: String, default: '' },
  address: {
    type: String,
    required: true,
    trim: true,
  },
  city: {
    type: String,
    trim: true,
  },
  pincode: {
    type: String,
    trim: true,
  },
  productName: {
    type: String,
    trim: true,
  },
  productPrice: {
    type: Number,
    default: 0,
  },
  quantity: {
    type: Number,
    default: 1,
    min: 1,
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'cancelled'],
    default: 'pending',
  },
  tierDiscount: {
    percent: { type: Number, default: 0 },
    amount:  { type: Number, default: 0 },
    // Perks of the reached tier — the merchant fulfils these on the COD order by hand.
    freeShipping: { type: Boolean, default: false },
    freeGift:     { type: String, default: '' },   // gift title
  },
  // Phase 36 — the ONE discount applied (the bigger saving): the quantity tier or the shopper's popup code.
  discount: {
    source:  { type: String, enum: ['tier', 'code', ''], default: '' },
    code:    { type: String, default: '' },
    percent: { type: Number, default: 0 },
    amount:  { type: Number, default: 0 },
  },
  // Amount to collect (price × quantity − discount). null on orders saved before Phase 36.
  total: { type: Number, default: null },
  // Phase 111 — Partial COD: the part paid online (Razorpay) before delivery. Cash to collect = total − amount.
  advance: {
    amount:     { type: Number, default: 0 },
    rzpOrderId: { type: String, default: '' },
    paymentId:  { type: String, default: '' },
  },
  // Phase 113 — phone OTP: true = verified, false = OTP was due but not done (call first), null = not asked.
  phoneVerified: { type: Boolean, default: null },
  // Phase 117 — Fake order check: the seller marks a refused parcel or a fake order. The keys (last 10
  // phone digits, cleaned address + pincode) are kept so later orders from the same phone or address match.
  flag: { type: String, enum: ['', 'refused', 'fake'], default: '' },
  flaggedAt: { type: Date, default: null },
  riskPhone: { type: String, default: '' },
  riskAddress: { type: String, default: '' },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('CodOrder', codOrderSchema);
