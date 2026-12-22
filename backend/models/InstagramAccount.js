'use strict';

const mongoose = require('mongoose');
const { sealToken, openToken } = require('../utils/tokenCrypto');

/**
 * A store's connected Instagram professional account (phase 127; Unified Login since phase 132). Used only
 * to list the seller's own reels and import them into Shopify Files. The token may never expire: it is
 * encrypted at rest, never logged, and deleted on disconnect, uninstall and shop/redact.
 */
const instagramAccountSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
  igUserId: { type: String, required: true },
  username: { type: String, default: '' },
  // Every account the seller shared; the one token covers them all. igUserId is the first.
  accounts: { type: [{ _id: false, id: { type: String, required: true }, username: { type: String, default: '' } }], default: [] },
  accessToken: { type: String, required: true, set: sealToken, get: openToken },
  expiresAt: { type: Date, default: null },
}, { timestamps: true, toObject: { getters: true }, toJSON: { getters: true } });

module.exports = mongoose.models.InstagramAccount || mongoose.model('InstagramAccount', instagramAccountSchema);
