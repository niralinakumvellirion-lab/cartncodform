'use strict';

const mongoose = require('mongoose');

/**
 * One shoppable reel (phase 126). The video lives in the store's own Shopify Files (fileId); videoUrl and
 * posterUrl are filled in once Shopify has processed it (status 'ready').
 */
const reelSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  fileId: { type: String, required: true }, // gid://shopify/Video/123
  status: { type: String, enum: ['processing', 'ready', 'failed'], default: 'processing' },
  videoUrl: { type: String, default: '' },
  posterUrl: { type: String, default: '' },
  durationSec: { type: Number, default: null },
  caption: { type: String, default: '' },
  productIds: { type: [String], default: [] }, // numeric Shopify product ids
  pages: { type: [String], default: ['home', 'product'] },
  enabled: { type: Boolean, default: true },
  position: { type: Number, default: 0 },
  views: { type: Number, default: 0 },
  productTaps: { type: Number, default: 0 },
  addToCarts: { type: Number, default: 0 },
}, { timestamps: true });

reelSchema.index({ shopDomain: 1, position: 1 });

module.exports = mongoose.models.Reel || mongoose.model('Reel', reelSchema);
