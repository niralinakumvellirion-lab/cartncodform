const mongoose = require('mongoose');

// An early-access custom-distribution app ("ShopiReachBoost AI T001", T002, ...). Each one is
// installed on exactly one store and runs on this same backend. The client secret is stored
// encrypted (utils/appCredentials.js); it is never returned by an API or logged.
const betaAppSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, match: /^T\d{3,}$/ },
    name: { type: String, trim: true, default: '' },
    clientId: { type: String, required: true, unique: true, trim: true, match: /^[a-zA-Z0-9]{16,64}$/ },
    // "<iv>.<tag>.<ciphertext>", all base64 (AES-256-GCM).
    secretEnc: { type: String, required: true },
    shopDomain: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/,
    },
    // The app's handle in admin URLs: admin.shopify.com/store/<store>/apps/<handle>.
    appHandle: { type: String, trim: true, lowercase: true, match: /^[a-z0-9-]+$/ },
    active: { type: Boolean, default: true },

    // Trial and payments (phase 84c, utils/betaAccess.js). Paid outside Shopify (UPI, Razorpay, bank).
    trialDays: { type: Number, default: 3, min: 0, max: 365 },
    trialStartedAt: { type: Date, default: null }, // set the first time the store is installed
    paidUntil: { type: Date, default: null },
    planTier: { type: String, enum: ['starter', 'growth', 'pro'], default: 'pro' },
    payments: [
      {
        _id: false,
        amount: { type: Number, min: 0 },
        currency: { type: String, default: 'INR' },
        method: { type: String, enum: ['upi', 'razorpay', 'bank', 'cash', 'other'] },
        months: { type: Number, min: 1, max: 24 },
        note: { type: String, maxlength: 200, default: '' },
        paidAt: { type: Date },
        coversUntil: { type: Date },
        by: { type: String }, // staff email
      },
    ],
    // Phase 179: extra SMS the seller says they paid for by UPI. The owner confirms -> the SMS are added.
    smsTopups: [
      {
        sms: { type: Number, min: 1 },
        amount: { type: Number, min: 0 }, // rupees
        status: { type: String, enum: ['pending', 'added', 'declined'], default: 'pending' },
        at: { type: Date },
        decidedAt: { type: Date, default: null },
        by: { type: String, default: '' }, // staff email
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('BetaApp', betaAppSchema);
