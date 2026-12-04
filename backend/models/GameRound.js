const mongoose = require('mongoose');

/**
 * One play of the "Play & win" game. No personal data: the visitor is the storefront session id.
 * Kept 90 days for the results page.
 */
const gameRoundSchema = new mongoose.Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },
  roundId: { type: String, required: true },
  sessionId: { type: String, required: true },
  startedAt: { type: Date, default: Date.now },
  game: { type: String, default: 'catch' }, // phase 83a: the game when the round started
  // Phase 83d card game: the level played, where each card ended up after the shuffle (slot -> card), the pick.
  level: { type: String, default: null },
  cards: { type: [String], default: undefined },
  pick: { type: Number, default: null },
  finishedAt: { type: Date, default: null },
  score: { type: Number, default: null },
  percent: { type: Number, default: 0 },
  claimedAt: { type: Date, default: null },
  code: { type: String, default: null },
});

gameRoundSchema.index({ shopDomain: 1, roundId: 1 }, { unique: true });
gameRoundSchema.index({ shopDomain: 1, sessionId: 1, startedAt: -1 });
gameRoundSchema.index({ startedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('GameRound', gameRoundSchema);
