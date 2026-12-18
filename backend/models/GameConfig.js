const mongoose = require('mongoose');

/** "Play & win" game settings, one per shop. Defaults live in utils/playWin.js. */
const gameConfigSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, unique: true, lowercase: true, trim: true },
  enabled: { type: Boolean, default: false },
  game: { type: String, default: 'catch' }, // phase 83a: which game (utils/playWin.js GAMES)
  item: { type: String, default: 'tee' },
  title: { type: String, default: '' },
  buttonText: { type: String, default: '' },
  accentColor: { type: String, default: '' },
  prizes: [{ _id: false, minScore: Number, percent: Number }],
  // Phase 83d "Find the product": the seller's discount per level and for the small card.
  cardLevels: { type: new mongoose.Schema({ easy: Number, normal: Number, hard: Number }, { _id: false }), default: undefined },
  cardSmall: { type: Number, default: undefined },
  // Phase 99 "Fly the bag": gaps passed -> discount, 1 to 4 levels.
  flyPrizes: { type: [{ _id: false, gaps: Number, percent: Number }], default: undefined },
  // Phase 113 "Deliver the order": discount at the first stop, half way and the warehouse.
  // Phase 114 "Pop & pick": discount for picking 2, 4 and all 6 products.
  popPrizes: { type: new mongoose.Schema({ two: Number, four: Number, six: Number }, { _id: false }), default: undefined },
  truckPrizes: { type: new mongoose.Schema({ first: Number, half: Number, warehouse: Number }, { _id: false }), default: undefined },
  codeDays: { type: Number, default: 7 },
  playsPerDay: { type: Number, default: 3 },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('GameConfig', gameConfigSchema);
