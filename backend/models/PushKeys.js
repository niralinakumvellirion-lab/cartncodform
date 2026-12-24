const mongoose = require('mongoose');

// Phase 170: the app's own web push key pair, one for all stores (utils/webPush.js). Made once, on first use.
// It must never change: every shopper who allowed notifications did so for this public key.
const PushKeysSchema = new mongoose.Schema({
  _id: { type: String, default: 'vapid' },
  publicKey: { type: String, required: true },
  privateKeyEnc: { type: String, required: true }, // utils/appCredentials, like every other secret
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('PushKeys', PushKeysSchema);
