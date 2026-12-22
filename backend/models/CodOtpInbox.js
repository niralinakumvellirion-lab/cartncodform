const mongoose = require('mongoose');

/**
 * Phase W6g — a "Verify my number" message that reached the store's WhatsApp before the COD form had tied its code to
 * a number (the tap opens WhatsApp first and tells us the number at the same moment; on a phone that request can
 * land a little later, or only when the shopper comes back). Held 15 minutes: when the form's start lands, a held
 * message from the same number verifies it. Written only by real WhatsApp messages (the webhook), capped per store.
 */
const codOtpInboxSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  inKey: { type: String, required: true }, // HMAC of shop + code, as on CodOtp
  from: { type: String, default: null }, // sender in E.164; null when WhatsApp left it out (username)
  msgId: { type: String, required: true },
  at: { type: Date, required: true }, // when it was sent (Meta's time)
  createdAt: { type: Date, default: Date.now, expires: 15 * 60 },
});

codOtpInboxSchema.index({ shopDomain: 1, msgId: 1 }, { unique: true }); // Meta can deliver a message twice
codOtpInboxSchema.index({ shopDomain: 1, inKey: 1 });

module.exports = mongoose.models.CodOtpInbox || mongoose.model('CodOtpInbox', codOtpInboxSchema);
