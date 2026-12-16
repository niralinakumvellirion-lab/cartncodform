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

  status: {
    type: String,
    enum: ['connected', 'disconnected', 'error'],
    default: 'disconnected',
    index: true,
  },
  lastError: { type: String, default: null },
  // Automatic messages the seller switched on (phase W2 saves them, W3 sends them). Default off.
  messages: {
    orderConfirmation: { type: Boolean, default: false },
    abandonedCart: { type: Boolean, default: false },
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
