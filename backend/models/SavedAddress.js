const mongoose = require('mongoose');

/**
 * Phase 113 — a shopper's last delivery details on ONE store, saved after an order with a verified phone.
 * Given back only after a correct OTP for that phone on that store (never across stores).
 */
const savedAddressSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true }, // E.164
  name: { type: String, default: '' },
  email: { type: String, default: '' },
  address: { type: String, default: '' },
  city: { type: String, default: '' },
  pincode: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now },
});

savedAddressSchema.index({ shopDomain: 1, phone: 1 }, { unique: true });

module.exports = mongoose.models.SavedAddress || mongoose.model('SavedAddress', savedAddressSchema);
