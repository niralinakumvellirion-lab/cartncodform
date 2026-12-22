const mongoose = require('mongoose');

/** Phase 141 — the seller's COD form design: words, colours, extra fields, and the COD button on the store. */
const field = { show: { type: Boolean }, required: { type: Boolean } };
const codFormDesignSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, index: true },
  texts: {
    title: String, subtitle: String, buttonText: String, thankYouTitle: String, thankYouText: String,
  },
  colors: { button: String, buttonText: String },
  fields: { email: field, city: field, landmark: field },
  codButton: { label: String, soldOutLabel: String, color: String, textColor: String },
}, { timestamps: true, minimize: false });

module.exports = mongoose.model('CodFormDesign', codFormDesignSchema);
