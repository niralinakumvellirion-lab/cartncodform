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
  },
  { timestamps: true }
);

module.exports = mongoose.model('BetaApp', betaAppSchema);
