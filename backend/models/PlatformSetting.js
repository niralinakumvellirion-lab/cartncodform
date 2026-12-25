const mongoose = require('mongoose');

/** One value of the app owner's own settings (phase 179: 'upiId', where early access sellers pay). No secrets here. */
const platformSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.PlatformSetting || mongoose.model('PlatformSetting', platformSettingSchema);
