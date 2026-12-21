const mongoose = require('mongoose');

/**
 * Phase 113 — phone OTP on the COD form. One row per code sent; the code is stored hashed. After a correct
 * code the row gets a one-use token that the order sends back (proves the phone). Rows expire after a day.
 */
const codOtpSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true }, // E.164, e.g. +919876543210
  codeHash: { type: String, required: true },
  channel: { type: String, enum: ['sms', 'whatsapp'], default: 'sms' }, // phase W6a
  expiresAt: { type: Date, required: true }, // code valid 10 minutes
  attempts: { type: Number, default: 0 },
  verifiedAt: { type: Date, default: null },
  token: { type: String, default: null },
  tokenUsedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 },
});

codOtpSchema.index({ shopDomain: 1, phone: 1, createdAt: -1 });
codOtpSchema.index({ shopDomain: 1, createdAt: -1 }); // W6a: WhatsApp OTPs per store per day
codOtpSchema.index({ token: 1 }, { sparse: true });

module.exports = mongoose.models.CodOtp || mongoose.model('CodOtp', codOtpSchema);
