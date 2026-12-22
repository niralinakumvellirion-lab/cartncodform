'use strict';

const mongoose = require('mongoose');
const { sealToken, openToken } = require('../utils/tokenCrypto');

/**
 * A store's connected Instagram professional account (phase 127, Instagram Login). Used only to list the
 * seller's own reels and import them into Shopify Files. The token is encrypted at rest; never log it.
 */
const instagramAccountSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
  igUserId: { type: String, required: true },
  username: { type: String, default: '' },
  accessToken: { type: String, required: true, set: sealToken, get: openToken },
  expiresAt: { type: Date, default: null },
}, { timestamps: true, toObject: { getters: true }, toJSON: { getters: true } });

module.exports = mongoose.models.InstagramAccount || mongoose.model('InstagramAccount', instagramAccountSchema);
