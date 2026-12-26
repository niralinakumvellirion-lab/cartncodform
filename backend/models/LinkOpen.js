const mongoose = require('mongoose');

// Phase 195: the first browser that opened a message's link. A message names one browser only, so a link the customer
// forwards to a friend doesn't turn the friend into the customer (services/visitorLinks.js). No name, phone or email.
const LinkOpenSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  key: { type: String, required: true }, // 'job:<id>', 'mail:<campaign>:<customer>' or 'order:<id>'
  sessionId: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

LinkOpenSchema.index({ shopDomain: 1, key: 1 }, { unique: true });
LinkOpenSchema.index({ shopDomain: 1, sessionId: 1 });
LinkOpenSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('LinkOpen', LinkOpenSchema);
