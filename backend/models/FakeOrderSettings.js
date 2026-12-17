const mongoose = require('mongoose');

/**
 * Phase 117 — Fake order check (COD form). enabled: look up refused / fake orders from the same phone or
 * address. action: what happens when one orders again — 'warn' (only a label for the seller), 'online'
 * (the form asks them to pay online), 'block' (no cash on delivery for them).
 */
const fakeOrderSettingsSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
  enabled: { type: Boolean, default: true },
  action: { type: String, enum: ['warn', 'online', 'block'], default: 'warn' },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.FakeOrderSettings || mongoose.model('FakeOrderSettings', fakeOrderSettingsSchema);
