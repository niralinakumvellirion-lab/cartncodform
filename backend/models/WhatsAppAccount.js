const mongoose = require('mongoose');

// A seller's own WhatsApp Business Account, connected to our Meta app (one per shop).
// Messages go out from the seller's number; Meta bills the seller.
// The access token is stored only encrypted (utils/appCredentials encryptSecret) and is
// stripped from every JSON/object serialisation below.
const WhatsAppAccountSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true, unique: true },
  wabaId: { type: String, default: null },
  // Meta's id for the number. Webhooks only carry this, so it must map to exactly one shop.
  phoneNumberId: { type: String, default: null },
  displayPhoneNumber: { type: String, default: null },
  verifiedName: { type: String, default: null },

  accessTokenEnc: { type: String, default: null },
  tokenExpiresAt: { type: Date, default: null }, // null = does not expire (system-user token)
  // How the seller connected: pasted token (beta bridge) or the Connect WhatsApp button (phase W4).
  connectedVia: { type: String, enum: ['token', 'embedded_signup', null], default: null },
  // The two-step verification PIN we set when registering the number (W4), encrypted like the
  // token, so a reconnect can register again with the same PIN.
  registrationPinEnc: { type: String, default: null },

  // needs_code (phase W4c): Meta did not verify the number in its popup; we texted a code and wait for the
  // seller to type it in. in_review (phase W4d): Meta holds the new WhatsApp account for review, so the
  // number cannot be registered yet; the poller registers it once Meta clears it. Nothing sends until it is
  // 'connected'.
  status: {
    type: String,
    enum: ['connected', 'disconnected', 'error', 'needs_code', 'in_review'],
    default: 'disconnected',
    index: true,
  },
  lastError: { type: String, default: null },
  // Phase W4d: Meta's last account_review_status (APPROVED / PENDING / DEFERRED / REJECTED, UNKNOWN when it did
  // not say), when the poller looks again, our /register calls of the last 72 h (Meta allows 10), and whether
  // Meta's APPROVED webhook asked for a register on the next tick.
  reviewStatus: { type: String, default: null },
  reviewCheckAt: { type: Date, default: null },
  registerTries: { type: [Date], default: undefined },
  registerAsap: { type: Boolean, default: false },
  // Phase W4d: a /register call is running or Meta did not answer it in time; the card says Meta is still
  // setting up the number, and the poller looks again shortly.
  settingUpSince: { type: Date, default: null },
  // Phase W4c: the last code we asked Meta to text, the sends of the last 24 hours (limit 5) and the wrong
  // tries on the current code (limit 5). The code itself is never stored.
  codeSentAt: { type: Date, default: null },
  codeSends: { type: [Date], default: undefined },
  codeTries: { type: Number, default: 0 },
  // Automatic messages the seller switched on (phase W2 saves them, W3 sends them). Default off.
  messages: {
    orderConfirmation: { type: Boolean, default: false },
    abandonedCart: { type: Boolean, default: false },
    orderShipped: { type: Boolean, default: false }, // phase 185
    orderArriving: { type: Boolean, default: false },
    orderDelivered: { type: Boolean, default: false },
    offers: { type: Boolean, default: false }, // phase 186: on with the store's first offer
    backInStock: { type: Boolean, default: false },
  },
  connectedAt: { type: Date, default: null },
  disconnectedAt: { type: Date, default: null },
  updatedAt: { type: Date, default: Date.now },
});

WhatsAppAccountSchema.index(
  { phoneNumberId: 1 },
  { unique: true, partialFilterExpression: { phoneNumberId: { $type: 'string' } } }
);

function hideToken(_doc, ret) {
  delete ret.accessTokenEnc;
  delete ret.registrationPinEnc;
  return ret;
}
WhatsAppAccountSchema.set('toJSON', { transform: hideToken });
WhatsAppAccountSchema.set('toObject', { transform: hideToken });

module.exports = mongoose.model('WhatsAppAccount', WhatsAppAccountSchema);
