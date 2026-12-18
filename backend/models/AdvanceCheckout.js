const mongoose = require('mongoose');

/**
 * Phase AR9 — a Partial COD advance waiting at Shopify checkout (services/advanceCheckout.js).
 *
 * The COD form saves the order here and sends the shopper to the draft order's checkout. When Shopify sends
 * orders/create for it, the row is taken once and becomes the CodOrder; the shopper's details are then
 * removed from the row. Unpaid rows have their draft deleted after a day; every row is gone after 3 days.
 */
const advanceCheckoutSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  // edit: one "Advance" line, swapped for the product after payment; deposit: Shopify Plus deposit.
  mode: { type: String, enum: ['edit', 'deposit'], default: 'edit' },
  draftOrderId: { type: String, default: '' },
  advance: { type: Number, required: true },
  total: { type: Number, required: true },
  // The CodOrder fields to save once the order arrives (name, phone, address, product, discount ...).
  order: { type: mongoose.Schema.Types.Mixed, default: null },
  // For customers/redact; cleared with `order`.
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  usedAt: { type: Date, default: null },
  codOrderId: { type: mongoose.Schema.Types.ObjectId, default: null },
  cleanupTries: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, expires: 3 * 24 * 60 * 60 },
});

advanceCheckoutSchema.index({ usedAt: 1, createdAt: 1 });
advanceCheckoutSchema.index({ shopDomain: 1, phone: 1 });

module.exports = mongoose.model('AdvanceCheckout', advanceCheckoutSchema);
