const mongoose = require('mongoose');

/**
 * AI try-on pictures (phase 46): a product on a slim / average / curvy avatar, shown in Find my size.
 * One picture per shop + product + body. Stored small (WebP / JPEG, ~100 KB) so the app's own database holds them;
 * served to the storefront through the app proxy with a long cache. Only 'approved' pictures are shown.
 */
const tryOnImageSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  productId:  { type: String, required: true },                 // Shopify product id (numeric string)
  productTitle: { type: String, default: '', maxlength: 200 },  // phase 47: shown in the admin list
  body:       { type: String, required: true, enum: ['slim', 'average', 'curvy'] },
  mime:       { type: String, required: true, enum: ['image/webp', 'image/jpeg', 'image/png'] },
  data:       { type: Buffer, required: true },
  bytes:      { type: Number, required: true },
  status:     { type: String, default: 'approved', enum: ['draft', 'approved'] },
  updatedAt:  { type: Date, default: Date.now },
});

tryOnImageSchema.index({ shopDomain: 1, productId: 1, body: 1 }, { unique: true });

module.exports = mongoose.model('TryOnImage', tryOnImageSchema);
