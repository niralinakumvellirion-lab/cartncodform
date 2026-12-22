'use strict';

const mongoose = require('mongoose');

/** Shoppable reels settings, one per store (phase 126). */
const reelConfigSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
  enabled: { type: Boolean, default: true },
  layout: { type: String, enum: ['stories', 'carousel'], default: 'stories' },
  title: { type: String, default: 'Watch & shop' },
}, { timestamps: true });

module.exports = mongoose.models.ReelConfig || mongoose.model('ReelConfig', reelConfigSchema);
