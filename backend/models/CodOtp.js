const mongoose = require('mongoose');

/**
 * Phase 113 — phone OTP on the COD form. One row per code sent; the code is stored hashed. After a correct
 * code the row gets a one-use token that the order sends back (proves the phone). Rows expire after a day.
 * Phase W6d: with channel whatsapp_in the shopper sends the code to the store's WhatsApp instead; the webhook
 * verifies the row when the sender is the typed number.
 */
const codOtpSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true }, // E.164, e.g. +919876543210
  codeHash: { type: String, required: true },
  channel: { type: String, enum: ['sms', 'whatsapp', 'whatsapp_in'], default: 'sms' }, // W6a; W6d whatsapp_in
  expiresAt: { type: Date, required: true }, // code valid 10 minutes
  attempts: { type: Number, default: 0 },
  verifiedAt: { type: Date, default: null },
  token: { type: String, default: null },
  tokenUsedAt: { type: Date, default: null },
  // Phase W6d — the shopper sends the code to the store's WhatsApp (channel whatsapp_in):
  inKey: { type: String, default: null }, // HMAC of shop + code: finds the row from a message with no phone
  refHash: { type: String, default: null }, // sha256 of the form's secret ref: only that form gets the token
  mismatches: { type: Number, default: 0 }, // code sent from another number
  noPhoneAt: { type: Date, default: null }, // code arrived but Meta left out the sender's number (username)
  lastMsgId: { type: String, default: null }, // Meta can deliver a message twice: count it once
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 },
});

codOtpSchema.index({ shopDomain: 1, phone: 1, createdAt: -1 });
codOtpSchema.index({ shopDomain: 1, createdAt: -1 }); // W6a: WhatsApp OTPs per store per day
codOtpSchema.index({ token: 1 }, { sparse: true });
codOtpSchema.index({ shopDomain: 1, inKey: 1 }, { sparse: true }); // W6d: webhook match
codOtpSchema.index({ refHash: 1 }, { sparse: true }); // W6d: form status

module.exports = mongoose.models.CodOtp || mongoose.model('CodOtp', codOtpSchema);
