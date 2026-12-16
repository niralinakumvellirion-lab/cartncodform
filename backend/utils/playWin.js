'use strict';

/**
 * "Play & win" game (phase 55).
 * A shopper plays a 30-second catch game on the product page. The score picks a prize (e.g. 5 / 7 / 10 %
 * off); after entering an email with consent they get a one-time Shopify discount code meant for online
 * payment. Orders that use a code are counted from orders/create; unused codes are deleted from Shopify
 * by the poller after they expire.
 *
 * The score is reported by the browser, so it can be faked. The server limits the damage: a round must
 * be started here, must last the full game, the score is capped, plays per visitor per day are limited,
 * one code per email per 30 days, and every code is single use. Worst case a cheater gets the top prize
 * once.
 */
const crypto = require('crypto');
const Store = require('../models/Store');
const GameConfig = require('../models/GameConfig');
const GameRound = require('../models/GameRound');
const GameCode = require('../models/GameCode');
const { PLANS, tierOf, monthStart } = require('./plans');
const { shopifyGraphQL } = require('./shopifyGraphQL');
const { hashEmail } = require('./reviewsCore');
const { paidByCod } = require('./prepaidOffer');

const DURATION_S = 30;
const MIN_ROUND_MS = (DURATION_S - 3) * 1000;
const MAX_ROUND_MS = 10 * 60 * 1000;
const MAX_SCORE = 600;
const PERCENT_MAX = 30;
const EMAIL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CLEANUP_GRACE_MS = 60 * 60 * 1000;
const CODE_PREFIX = 'PLAY-';

const ITEMS = Object.freeze(['tee', 'saree', 'kurti', 'shoe', 'bag', 'jewel', 'gift']);

/**
 * Phase 83a — the games a merchant can pick.
 *  skill: the browser plays for durationS and reports a score; the server checks the time and caps it (as before).
 *  luck:  no score; the server picks the prize level itself (see pickLuckPrize), so it can't be faked.
 */
const GAMES = Object.freeze({
  catch: Object.freeze({ kind: 'skill', durationS: DURATION_S, minMs: MIN_ROUND_MS }),
  wheel: Object.freeze({ kind: 'luck', durationS: 0, minMs: 2500 }),
  scratch: Object.freeze({ kind: 'luck', durationS: 0, minMs: 2500 }), // phase 83b
  gift: Object.freeze({ kind: 'luck', durationS: 0, minMs: 2500 }), // phase 83c
  lantern: Object.freeze({ kind: 'luck', durationS: 0, minMs: 2500 }), // phase 115: Lantern pop
  cards: Object.freeze({ kind: 'cards', durationS: 0, minMs: 2500 }), // phase 83d: "Find the product"
  tap: Object.freeze({ kind: 'skill', durationS: 20, minMs: 17 * 1000 }), // phase 83f: "Tap the product", 20 s
  fly: Object.freeze({ kind: 'fly', durationS: 0, minMs: 0 }), // phase 99: "Fly the bag", no time limit
  truck: Object.freeze({ kind: 'truck', durationS: 0, minMs: 0 }), // phase 113: "Deliver the order"
  pop: Object.freeze({ kind: 'pop', durationS: 0, minMs: 0 }), // phase 114: "Pop & pick"
});
const GAME_KEYS = Object.freeze(Object.keys(GAMES));

/**
 * Phase 83d — "Find the product": three cards (product / small / none) are shown, turned over and shuffled. The
 * server plans the shuffle at /start and keeps where each card ends up, so the pick is checked here: following the
 * product card really wins, and the browser can't claim a better card. Harder levels = more, faster swaps = a bigger
 * discount (the seller sets each level's discount and the small card's).
 */
const CARD_LEVELS = Object.freeze({
  easy: Object.freeze({ swaps: 5, ms: 520 }),
  normal: Object.freeze({ swaps: 7, ms: 400 }),
  hard: Object.freeze({ swaps: 10, ms: 290 }),
});
const CARD_SHOW_MS = 1800; // cards face up before they turn over
const CARD_FLIP_MS = 700;
const CARD_IDS = Object.freeze(['product', 'small', 'none']);
/** Earliest a pick can arrive: the cards must have been shown, turned and shuffled (with some slack). */
const cardMinMs = (level) => CARD_SHOW_MS + CARD_FLIP_MS + CARD_LEVELS[level].swaps * CARD_LEVELS[level].ms - 800;
/** -> { swaps: [[a, b], ...], layout: ['none', 'product', 'small'] } — layout[slot] = card after the swaps. */
function planShuffle(level, rand = Math.random) {
  const L = CARD_LEVELS[level] || CARD_LEVELS.normal;
  const layout = CARD_IDS.slice();
  const swaps = [];
  for (let i = 0; i < L.swaps; i++) {
    const a = Math.min(2, Math.floor(rand() * 3));
    const b = (a + 1 + Math.min(1, Math.floor(rand() * 2))) % 3;
    swaps.push([a, b]);
    const t = layout[a]; layout[a] = layout[b]; layout[b] = t;
  }
  return { swaps, layout };
}
const gameOf = (key) => GAMES[key] || GAMES.catch;

/**
 * Phase 99 — "Fly the bag": tap to keep a bag flying through gaps between posts; each gap passed counts, and the
 * seller's levels turn gaps into a discount (e.g. 5 gaps → 5%, 20 gaps → 20%). The browser reports the gaps, so the
 * server caps them by how long the round really lasted: the countdown plus the first post's flight take about
 * FLY_FIRST_MS, and each later gap at least FLY_GAP_MS even at the top speed (with some slack).
 */
const FLY_FIRST_MS = 5000;
const FLY_GAP_MS = 1100;
const FLY_MAX_GAPS = 50;
const FLY_MAX_LEVELS = 4;
/** Most gaps a round of this length can really pass. */
function flyMaxGaps(elapsedMs) {
  const t = Number(elapsedMs) || 0;
  if (t < FLY_FIRST_MS) return 0;
  return Math.min(FLY_MAX_GAPS, 1 + Math.floor((t - FLY_FIRST_MS) / FLY_GAP_MS));
}
/**
 * Phase 113 — "Deliver the order": a truck drives up a road, dodging cars and bikes, to the warehouse. The seller sets
 * the discount at the first stop (25% of the road), half way (50%) and the warehouse (100%); a crash keeps the last
 * stop passed. The browser reports how far it got (0–100); the server caps that by the trip time. The storefront speed
 * is 130 → 250 px/s over a 5200 px road (t(f) = 5200/120 · ln((130 + 120 f) / 130)); here the countdown is taken off
 * with some slack and the time is stretched by 15%, so an honest trip always passes.
 */
const TRUCK_STOPS = Object.freeze([Object.freeze({ key: 'first', at: 25 }), Object.freeze({ key: 'half', at: 50 }), Object.freeze({ key: 'warehouse', at: 100 })]);
const TRUCK_TRIP = 5200;
const TRUCK_V0 = 130;
const TRUCK_DV = 120;
const TRUCK_LEAD_MS = 1500;
/** Furthest % of the road a round of this length can really reach. */
function truckMaxProgress(elapsedMs) {
  const t = Math.max(0, (Number(elapsedMs) || 0) - TRUCK_LEAD_MS) / 1000 * 1.15;
  const f = (TRUCK_V0 * (Math.exp((TRUCK_DV * t) / TRUCK_TRIP) - 1)) / TRUCK_DV;
  return Math.max(0, Math.min(100, Math.floor(f * 100)));
}
/** Discount for the last stop passed; 0 = none. */
function truckPrizeFor(progress, prizes) {
  let percent = 0;
  for (const st of TRUCK_STOPS) if (progress >= st.at) percent = Number(prizes && prizes[st.key]) || 0;
  return percent;
}

/**
 * Phase 114 — "Pop & pick": a bubble board with 6 product balls. Shoppers pop 3+ of a colour; a product ball that pops
 * or drops is picked. The seller sets the discount for 2, 4 and all 6 products. The browser reports how many were
 * picked (0–6); the server caps that by the round time (countdown, then at most one product every 0.7 s).
 */
const POP_PRODUCTS = 6;
const POP_LEVELS = Object.freeze([Object.freeze({ key: 'two', n: 2 }), Object.freeze({ key: 'four', n: 4 }), Object.freeze({ key: 'six', n: 6 })]);
function popMaxProducts(elapsedMs) {
  const t = (Number(elapsedMs) || 0) - 2500;
  return Math.max(0, Math.min(POP_PRODUCTS, Math.floor(t / 700)));
}
/** Discount for the products picked; 0 = none. */
function popPrizeFor(picked, prizes) {
  let percent = 0;
  for (const l of POP_LEVELS) if (picked >= l.n) percent = Number(prizes && prizes[l.key]) || 0;
  return percent;
}

/** Highest fly level reached; 0 = no prize. */
function flyPrizeFor(gaps, levels) {
  let percent = 0;
  for (const l of levels || []) if (gaps >= l.gaps) percent = Math.max(percent, l.percent);
  return percent;
}

/**
 * Luck games: every play wins; the smallest discount comes up most often. Weights by number of levels:
 * 1 → 100; 2 → 70/30; 3 → 60/30/10 (prizes sorted low → high). rand() in [0, 1).
 */
const LUCK_WEIGHTS = Object.freeze({ 1: [100], 2: [70, 30], 3: [60, 30, 10] });
function pickLuckPrize(prizes, rand = Math.random) {
  const list = (prizes || []).slice().sort((a, b) => a.percent - b.percent);
  if (!list.length) return 0;
  const w = LUCK_WEIGHTS[list.length] || list.map(() => 1);
  const total = w.reduce((a, b) => a + b, 0);
  let r = Math.max(0, Math.min(0.999999, Number(rand()) || 0)) * total;
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r < 0) return list[i].percent; }
  return list[list.length - 1].percent;
}

const DEFAULTS = Object.freeze({
  enabled: false,
  game: 'catch',
  item: 'tee',
  title: 'Play & win extra off',
  buttonText: 'Play',
  accentColor: '#F5C518',
  prizes: Object.freeze([
    Object.freeze({ minScore: 150, percent: 5 }),
    Object.freeze({ minScore: 250, percent: 7 }),
    Object.freeze({ minScore: 350, percent: 10 }),
  ]),
  codeDays: 7,
  playsPerDay: 3,
  cardLevels: Object.freeze({ easy: 5, normal: 10, hard: 15 }),
  cardSmall: 3,
  truckPrizes: Object.freeze({ first: 5, half: 10, warehouse: 15 }),
  popPrizes: Object.freeze({ two: 5, four: 10, six: 15 }),
  flyPrizes: Object.freeze([
    Object.freeze({ gaps: 5, percent: 5 }),
    Object.freeze({ gaps: 10, percent: 10 }),
    Object.freeze({ gaps: 15, percent: 15 }),
    Object.freeze({ gaps: 20, percent: 20 }),
  ]),
});
const TEXT_MAX = { title: 50, buttonText: 20 };

const SESSION_RE = /^[A-Za-z0-9-]{8,64}$/;
const ROUND_RE = /^[a-f0-9]{32}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,24}$/;

const fail = (status, error) => ({ status, body: { ok: false, error } });
const UNAVAILABLE = 'The game is not available right now.';

// ---------------------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------------------

function cleanText(v, max) {
  return String(v == null ? '' : v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function intIn(v, min, max) {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** -> { ok: true, settings } | { ok: false, error } */
function sanitizeSettings(input) {
  const src = input && typeof input === 'object' ? input : {};
  const s = {};
  s.enabled = src.enabled === true;
  s.game = GAME_KEYS.includes(src.game) ? src.game : DEFAULTS.game;
  s.item = ITEMS.includes(src.item) ? src.item : DEFAULTS.item;
  s.title = cleanText(src.title, TEXT_MAX.title) || DEFAULTS.title;
  s.buttonText = cleanText(src.buttonText, TEXT_MAX.buttonText) || DEFAULTS.buttonText;
  s.accentColor = /^#[0-9a-fA-F]{6}$/.test(String(src.accentColor || '')) ? String(src.accentColor) : DEFAULTS.accentColor;

  const codeDays = intIn(src.codeDays, 1, 30);
  if (codeDays == null) return { ok: false, error: 'Code valid for must be 1 to 30 days.' };
  s.codeDays = codeDays;
  const plays = intIn(src.playsPerDay, 1, 10);
  if (plays == null) return { ok: false, error: 'Plays per day must be 1 to 10.' };
  s.playsPerDay = plays;

  const prizes = Array.isArray(src.prizes) ? src.prizes : [];
  if (prizes.length < 1 || prizes.length > 3) return { ok: false, error: 'Add 1 to 3 prize levels.' };
  const clean = [];
  for (const p of prizes) {
    const minScore = intIn(p && p.minScore, 1, MAX_SCORE);
    const percent = intIn(p && p.percent, 1, PERCENT_MAX);
    if (minScore == null) return { ok: false, error: `Scores must be 1 to ${MAX_SCORE}.` };
    if (percent == null) return { ok: false, error: `Discounts must be 1 to ${PERCENT_MAX}%.` };
    clean.push({ minScore, percent });
  }
  clean.sort((a, b) => a.minScore - b.minScore);
  for (let i = 1; i < clean.length; i++) {
    if (clean[i].minScore === clean[i - 1].minScore) return { ok: false, error: 'Each prize level needs a different score.' };
    if (clean[i].percent <= clean[i - 1].percent) return { ok: false, error: 'A higher score must give a bigger discount.' };
  }
  s.prizes = clean;

  // Phase 83d: the card game's discounts (easy < normal < hard; the small card below easy).
  const cl = src.cardLevels && typeof src.cardLevels === 'object' ? src.cardLevels : DEFAULTS.cardLevels;
  const easy = intIn(cl.easy, 1, PERCENT_MAX);
  const normal = intIn(cl.normal, 1, PERCENT_MAX);
  const hard = intIn(cl.hard, 1, PERCENT_MAX);
  const small = intIn(src.cardSmall == null ? DEFAULTS.cardSmall : src.cardSmall, 1, PERCENT_MAX);
  if (easy == null || normal == null || hard == null || small == null) return { ok: false, error: `Card discounts must be 1 to ${PERCENT_MAX}%.` };
  if (!(easy < normal && normal < hard)) return { ok: false, error: 'Harder levels need a bigger discount: Easy < Normal < Hard.' };
  if (!(small < easy)) return { ok: false, error: 'The small card must be less than the Easy discount.' };
  s.cardLevels = { easy, normal, hard };
  s.cardSmall = small;

  // Phase 99: Fly the bag levels (more gaps = a bigger discount).
  const fl = Array.isArray(src.flyPrizes) ? src.flyPrizes : DEFAULTS.flyPrizes;
  if (fl.length < 1 || fl.length > FLY_MAX_LEVELS) return { ok: false, error: `Add 1 to ${FLY_MAX_LEVELS} Fly the bag levels.` };
  const fly = [];
  for (const l of fl) {
    const gaps = intIn(l && l.gaps, 1, FLY_MAX_GAPS);
    const percent = intIn(l && l.percent, 1, PERCENT_MAX);
    if (gaps == null) return { ok: false, error: `Gaps must be 1 to ${FLY_MAX_GAPS}.` };
    if (percent == null) return { ok: false, error: `Discounts must be 1 to ${PERCENT_MAX}%.` };
    fly.push({ gaps, percent });
  }
  fly.sort((a, b) => a.gaps - b.gaps);
  for (let i = 1; i < fly.length; i++) {
    if (fly[i].gaps === fly[i - 1].gaps) return { ok: false, error: 'Each Fly the bag level needs a different number of gaps.' };
    if (fly[i].percent <= fly[i - 1].percent) return { ok: false, error: 'More gaps must give a bigger discount.' };
  }
  s.flyPrizes = fly;

  // Phase 113: Deliver the order (first stop < half way < warehouse).
  const tp = src.truckPrizes && typeof src.truckPrizes === 'object' ? src.truckPrizes : DEFAULTS.truckPrizes;
  const first = intIn(tp.first, 1, PERCENT_MAX);
  const half = intIn(tp.half, 1, PERCENT_MAX);
  const warehouse = intIn(tp.warehouse, 1, PERCENT_MAX);
  if (first == null || half == null || warehouse == null) return { ok: false, error: `Delivery discounts must be 1 to ${PERCENT_MAX}%.` };
  if (!(first < half && half < warehouse)) return { ok: false, error: 'Further along must give more: First stop < Half way < Warehouse.' };
  s.truckPrizes = { first, half, warehouse };

  // Phase 114: Pop & pick (2 < 4 < 6 products).
  const pp = src.popPrizes && typeof src.popPrizes === 'object' ? src.popPrizes : DEFAULTS.popPrizes;
  const two = intIn(pp.two, 1, PERCENT_MAX);
  const four = intIn(pp.four, 1, PERCENT_MAX);
  const six = intIn(pp.six, 1, PERCENT_MAX);
  if (two == null || four == null || six == null) return { ok: false, error: `Pop & pick discounts must be 1 to ${PERCENT_MAX}%.` };
  if (!(two < four && four < six)) return { ok: false, error: 'More products must give more: 2 < 4 < 6 products.' };
  s.popPrizes = { two, four, six };
  return { ok: true, settings: s };
}

function publicSettings(doc) {
  const d = doc || {};
  const out = {};
  for (const k of Object.keys(DEFAULTS)) {
    const v = d[k];
    out[k] = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
      ? (k === 'prizes' ? DEFAULTS.prizes.map((p) => ({ ...p })) : k === 'flyPrizes' ? DEFAULTS.flyPrizes.map((p) => ({ ...p })) : k === 'cardLevels' ? { ...DEFAULTS.cardLevels } : k === 'truckPrizes' ? { ...DEFAULTS.truckPrizes } : k === 'popPrizes' ? { ...DEFAULTS.popPrizes } : DEFAULTS[k])
      : (k === 'prizes' ? v.map((p) => ({ minScore: p.minScore, percent: p.percent })) : k === 'flyPrizes' ? v.map((p) => ({ gaps: p.gaps, percent: p.percent })) : k === 'cardLevels' ? { easy: v.easy, normal: v.normal, hard: v.hard } : k === 'truckPrizes' ? { first: v.first, half: v.half, warehouse: v.warehouse } : k === 'popPrizes' ? { two: v.two, four: v.four, six: v.six } : v);
  }
  return out;
}

async function getSettings(shopDomain) {
  return publicSettings(await GameConfig.findOne({ shopDomain }).lean());
}

async function saveSettings(shopDomain, settings) {
  await GameConfig.updateOne({ shopDomain }, { $set: { ...settings, updatedAt: new Date() } }, { upsert: true });
  return getSettings(shopDomain);
}

/** Same plans as the Prepaid offer (Starter and above): the prize is a discount for paying online. */
function gameAllowed(store) {
  return PLANS[tierOf(store)].prepaidOffer === true;
}

/** Highest prize level reached by the score; 0 = no prize. */
function prizeFor(score, prizes) {
  let percent = 0;
  for (const p of prizes || []) if (score >= p.minScore) percent = Math.max(percent, p.percent);
  return percent;
}

// ---------------------------------------------------------------------------------------------------------
// Rate limits (in memory, per server)
// ---------------------------------------------------------------------------------------------------------

const hits = new Map();
function allow(key, limit, windowMs, now) {
  if (hits.size > 5000) hits.clear();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) { hits.set(key, recent); return false; }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
function _resetRateLimits() { hits.clear(); }

// ---------------------------------------------------------------------------------------------------------
// Storefront
// ---------------------------------------------------------------------------------------------------------

async function liveStore(shopDomain) {
  const store = await Store.findOne({ shopDomain });
  if (!store || store.subscriptionStatus === 'uninstalled' || store.suspended) return null;
  return store;
}

/** Settings the storefront needs; { enabled: false } when the game is off or not in the plan. */
async function storefrontConfig(shopDomain) {
  const store = await liveStore(shopDomain);
  if (!store || !gameAllowed(store)) return { enabled: false };
  const s = await getSettings(shopDomain);
  if (!s.enabled) return { enabled: false };
  return {
    enabled: true,
    game: s.game,
    item: s.item,
    title: s.title,
    buttonText: s.buttonText,
    accentColor: s.accentColor,
    prizes: s.prizes,
    topPercent: s.game === 'cards' ? s.cardLevels.hard : s.game === 'fly' ? Math.max(...s.flyPrizes.map((p) => p.percent)) : s.game === 'truck' ? s.truckPrizes.warehouse : s.game === 'pop' ? s.popPrizes.six : Math.max(...s.prizes.map((p) => p.percent)),
    // Phase 83d: each level's discount and number of swaps, and the small card.
    levels: Object.fromEntries(Object.keys(CARD_LEVELS).map((k) => [k, { percent: s.cardLevels[k], swaps: CARD_LEVELS[k].swaps }])),
    cardSmall: s.cardSmall,
    flyPrizes: s.flyPrizes, // phase 99
    truckPrizes: s.truckPrizes, // phase 113
    popPrizes: s.popPrizes, // phase 114
    duration: gameOf(s.game).durationS,
    codeDays: s.codeDays,
  };
}

/** POST start -> { roundId, duration, playsLeft } */
async function startRound({ shop, sessionId, level, now = new Date(), rand = Math.random }) {
  if (!SESSION_RE.test(String(sessionId || ''))) return fail(400, 'Missing visitor');
  const store = await liveStore(shop);
  if (!store || !gameAllowed(store)) return fail(403, UNAVAILABLE);
  const s = await getSettings(shop);
  if (!s.enabled) return fail(403, UNAVAILABLE);
  const t = now.getTime();
  if (!allow(`s|${shop}`, 600, 60 * 60 * 1000, t) || !allow(`v|${shop}|${sessionId}`, 6, 60 * 1000, t)) {
    return fail(429, 'Too many tries. Please wait a little.');
  }
  const today = await GameRound.countDocuments({ shopDomain: shop, sessionId, startedAt: { $gte: new Date(t - DAY_MS) } });
  if (today >= s.playsPerDay) return fail(429, 'You have used all your plays for today. Come back tomorrow!');
  const roundId = crypto.randomBytes(16).toString('hex');
  const game = GAME_KEYS.includes(s.game) ? s.game : 'catch';
  if (game === 'cards') {
    const lvl = CARD_LEVELS[level] ? level : 'normal';
    const plan = planShuffle(lvl, rand);
    await GameRound.create({ shopDomain: shop, roundId, sessionId, startedAt: now, game, level: lvl, cards: plan.layout });
    return { status: 200, body: { ok: true, roundId, game, level: lvl, swaps: plan.swaps, ms: CARD_LEVELS[lvl].ms, showMs: CARD_SHOW_MS, duration: 0, playsLeft: s.playsPerDay - today - 1 } };
  }
  await GameRound.create({ shopDomain: shop, roundId, sessionId, startedAt: now, game });
  return { status: 200, body: { ok: true, roundId, game, duration: gameOf(game).durationS, playsLeft: s.playsPerDay - today - 1 } };
}

/** POST finish { roundId, score } -> { score, percent } */
async function finishRound({ shop, sessionId, roundId, score, pick, now = new Date(), rand = Math.random }) {
  if (!SESSION_RE.test(String(sessionId || '')) || !ROUND_RE.test(String(roundId || ''))) return fail(400, 'Unknown round');
  const round = await GameRound.findOne({ shopDomain: shop, roundId, sessionId });
  if (!round) return fail(404, 'Unknown round');
  if (round.finishedAt) {
    if (round.game === 'cards') return { status: 200, body: { ok: true, score: 0, percent: round.percent, card: round.cards[round.pick], layout: round.cards } };
    return { status: 200, body: { ok: true, score: round.score, percent: round.percent } };
  }
  if (round.game === 'cards') {
    // Phase 83d: the pick is checked against where the cards really are after the planned shuffle.
    const slot = Number(pick);
    if (!Number.isInteger(slot) || slot < 0 || slot > 2) return fail(400, 'Pick a card.');
    const lvl = CARD_LEVELS[round.level] ? round.level : 'normal';
    const waited = now.getTime() - round.startedAt.getTime();
    if (waited < cardMinMs(lvl)) return fail(400, 'The round is not over yet.');
    if (waited > MAX_ROUND_MS) return fail(400, 'This round has expired. Play again!');
    const st = await getSettings(shop);
    const card = round.cards[slot];
    const pct = !st.enabled ? 0 : card === 'product' ? st.cardLevels[lvl] : card === 'small' ? st.cardSmall : 0;
    await GameRound.updateOne({ _id: round._id, finishedAt: null }, { $set: { finishedAt: now, score: 0, percent: pct, pick: slot } });
    return { status: 200, body: { ok: true, score: 0, percent: pct, card, layout: round.cards } };
  }
  if (round.game === 'pop') {
    // Phase 114: products picked, capped by how long the round really took.
    const elapsedP = now.getTime() - round.startedAt.getTime();
    if (elapsedP > MAX_ROUND_MS) return fail(400, 'This round has expired. Play again!');
    const rawP = Number(score);
    if (!Number.isFinite(rawP) || rawP < 0) return fail(400, 'Bad score');
    const stP = await getSettings(shop);
    const picked = Math.min(Math.floor(rawP), POP_PRODUCTS, popMaxProducts(elapsedP));
    const pctP = stP.enabled ? popPrizeFor(picked, stP.popPrizes) : 0;
    await GameRound.updateOne({ _id: round._id, finishedAt: null }, { $set: { finishedAt: now, score: picked, percent: pctP } });
    return { status: 200, body: { ok: true, score: picked, percent: pctP } };
  }
  if (round.game === 'truck') {
    // Phase 113: how far the truck got, capped by how long the trip really took.
    const elapsedT = now.getTime() - round.startedAt.getTime();
    if (elapsedT > MAX_ROUND_MS) return fail(400, 'This round has expired. Play again!');
    const rawT = Number(score);
    if (!Number.isFinite(rawT) || rawT < 0) return fail(400, 'Bad score');
    const stT = await getSettings(shop);
    const progress = Math.min(Math.floor(rawT), 100, truckMaxProgress(elapsedT));
    const pctT = stT.enabled ? truckPrizeFor(progress, stT.truckPrizes) : 0;
    await GameRound.updateOne({ _id: round._id, finishedAt: null }, { $set: { finishedAt: now, score: progress, percent: pctT } });
    return { status: 200, body: { ok: true, score: progress, percent: pctT } };
  }
  if (round.game === 'fly') {
    // Phase 99: gaps passed, capped by how long the round really lasted and by the top level.
    const elapsedFly = now.getTime() - round.startedAt.getTime();
    if (elapsedFly > MAX_ROUND_MS) return fail(400, 'This round has expired. Play again!');
    const raw = Number(score);
    if (!Number.isFinite(raw) || raw < 0) return fail(400, 'Bad score');
    const sf = await getSettings(shop);
    const top = Math.max(...sf.flyPrizes.map((l) => l.gaps));
    const gaps = Math.min(Math.floor(raw), flyMaxGaps(elapsedFly), top);
    const pct = sf.enabled ? flyPrizeFor(gaps, sf.flyPrizes) : 0;
    await GameRound.updateOne({ _id: round._id, finishedAt: null }, { $set: { finishedAt: now, score: gaps, percent: pct } });
    return { status: 200, body: { ok: true, score: gaps, percent: pct } };
  }
  const g = gameOf(round.game);
  const elapsed = now.getTime() - round.startedAt.getTime();
  if (elapsed < g.minMs) return fail(400, 'The round is not over yet.');
  if (elapsed > MAX_ROUND_MS) return fail(400, 'This round has expired. Play again!');
  const s = await getSettings(shop);
  let finalScore = 0;
  let percent = 0;
  if (g.kind === 'luck') {
    // The server decides; whatever the browser sent is ignored.
    percent = s.enabled ? pickLuckPrize(s.prizes, rand) : 0;
  } else {
    const raw = Number(score);
    if (!Number.isFinite(raw) || raw < 0) return fail(400, 'Bad score');
    finalScore = Math.min(Math.floor(raw), MAX_SCORE);
    percent = s.enabled ? prizeFor(finalScore, s.prizes) : 0;
  }
  await GameRound.updateOne({ _id: round._id, finishedAt: null }, { $set: { finishedAt: now, score: finalScore, percent } });
  return { status: 200, body: { ok: true, score: finalScore, percent } };
}

const CREATE_MUTATION = `mutation GameCode($basicCodeDiscount: DiscountCodeBasicInput!) {
  discountCodeBasicCreate(basicCodeDiscount: $basicCodeDiscount) {
    codeDiscountNode { id }
    userErrors { field message }
  }
}`;
const DELETE_MUTATION = `mutation GameCodeDelete($id: ID!) {
  discountCodeDelete(id: $id) { deletedCodeDiscountId userErrors { field message } }
}`;

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i] % alphabet.length];
  return `${CODE_PREFIX}${out}`;
}

function codeInput(code, percent, expiresAt, now) {
  return {
    title: `Play & win ${percent}% ${code}`,
    code,
    startsAt: new Date(now.getTime() - 60 * 1000).toISOString(),
    endsAt: expiresAt.toISOString(),
    usageLimit: 1,
    appliesOncePerCustomer: true,
    context: { all: 'ALL' },
    combinesWith: { orderDiscounts: false, productDiscounts: true, shippingDiscounts: true },
    customerGets: { value: { percentage: percent / 100 }, items: { all: true } },
  };
}

/**
 * POST claim { roundId, email, consent } -> { code, percent, expiresAt, reused }
 * One code per email per 30 days: an unused code from that window is returned again instead of a new one.
 */
async function claimCode({ shop, sessionId, roundId, email, consent, now = new Date() }) {
  if (!SESSION_RE.test(String(sessionId || '')) || !ROUND_RE.test(String(roundId || ''))) return fail(400, 'Unknown round');
  const address = String(email || '').trim().toLowerCase();
  if (address.length > 254 || !EMAIL_RE.test(address)) return fail(400, 'Please enter a valid email.');
  if (consent !== true) return fail(400, 'Please tick the box to get your code by email and offers.');

  const store = await liveStore(shop);
  if (!store || !gameAllowed(store)) return fail(403, UNAVAILABLE);
  const s = await getSettings(shop);
  if (!s.enabled) return fail(403, UNAVAILABLE);
  if (!allow(`c|${shop}`, 120, 60 * 60 * 1000, now.getTime())) return fail(429, 'Too many tries. Please wait a few minutes.');

  const round = await GameRound.findOne({ shopDomain: shop, roundId, sessionId });
  if (!round || !round.finishedAt) return fail(404, 'Unknown round');
  if (!(round.percent > 0)) return fail(400, 'This score did not win a prize. Play again!');
  if (round.claimedAt && round.code) {
    const prev = await GameCode.findOne({ shopDomain: shop, code: round.code }).lean();
    if (prev) return { status: 200, body: { ok: true, code: prev.code, percent: prev.percent, expiresAt: prev.expiresAt, reused: true } };
  }

  const emailHash = hashEmail(address);
  const recent = await GameCode.findOne({
    shopDomain: shop, emailHash, createdAt: { $gte: new Date(now.getTime() - EMAIL_WINDOW_MS) },
  }).sort({ createdAt: -1 }).lean();
  if (recent) {
    if (recent.usedAt) return fail(409, 'This email already used a game prize this month.');
    if (recent.expiresAt > now) {
      await GameRound.updateOne({ _id: round._id }, { $set: { claimedAt: now, code: recent.code } });
      return { status: 200, body: { ok: true, code: recent.code, percent: recent.percent, expiresAt: recent.expiresAt, reused: true } };
    }
  }

  // Take the round so two clicks cannot mint two codes.
  const taken = await GameRound.findOneAndUpdate({ _id: round._id, claimedAt: null }, { $set: { claimedAt: now } });
  if (!taken) return fail(409, 'This prize was already claimed.');

  const code = newCode();
  const expiresAt = new Date(now.getTime() + s.codeDays * DAY_MS);
  let discountId;
  try {
    const { refreshAccessTokenIfNeeded } = require('./shopify');
    const token = await refreshAccessTokenIfNeeded(store);
    if (!token) throw new Error('no usable access token');
    const data = await shopifyGraphQL(shop, token, CREATE_MUTATION, { basicCodeDiscount: codeInput(code, round.percent, expiresAt, now) });
    const result = data && data.discountCodeBasicCreate;
    const errs = (result && result.userErrors) || [];
    if (errs.length) throw new Error(errs.map((e) => e.message).join('; ').slice(0, 300));
    discountId = result && result.codeDiscountNode && result.codeDiscountNode.id;
    if (!discountId) throw new Error('no discount id returned');
  } catch (err) {
    console.error('[game] discount code not created:', err.message);
    await GameRound.updateOne({ _id: round._id }, { $set: { claimedAt: null } });
    return fail(502, 'Could not make your code right now. Please try again.');
  }

  await GameCode.create({ shopDomain: shop, code, discountId, percent: round.percent, emailHash, roundId, createdAt: now, expiresAt });
  await GameRound.updateOne({ _id: round._id }, { $set: { code } });

  const { upsertProfile } = require('../services/profileService');
  upsertProfile(shop, { email: address, sessionId }, {
    'channels.email.address': address,
    'channels.email.source': 'game',
    'channels.email.capturedAt': now,
    'channels.email.consentedAt': now,
    lastSeenAt: now,
  }).catch((err) => console.error('[profile] game upsert error:', err.message));

  return { status: 200, body: { ok: true, code, percent: round.percent, expiresAt, reused: false } };
}

// ---------------------------------------------------------------------------------------------------------
// Orders, clean-up, numbers
// ---------------------------------------------------------------------------------------------------------

/** orders/create: mark game codes used in this order. Never throws. -> number of codes marked */
async function recordGameCodeUse(shopDomain, order) {
  try {
    const codes = (Array.isArray(order && order.discount_codes) ? order.discount_codes : [])
      .map((d) => String((d && d.code) || '').trim().toUpperCase())
      .filter((c) => c.startsWith(CODE_PREFIX));
    if (!shopDomain || !codes.length) return 0;
    const total = Number(order.current_total_price || order.total_price);
    const res = await GameCode.updateMany(
      { shopDomain, code: { $in: codes }, usedAt: null },
      { $set: {
        usedAt: new Date(),
        orderId: order.id != null ? String(order.id) : null,
        orderTotal: Number.isFinite(total) ? total : null,
        paidOnline: !paidByCod(order),
      } }
    );
    return res.modifiedCount || 0;
  } catch (err) {
    console.error('[game] order record error:', err.message);
    return 0;
  }
}

/** Poller: delete unused codes from Shopify after they expire. */
async function cleanupExpiredGameCodes({ limit = 10, now = new Date() } = {}) {
  const due = await GameCode.find({
    usedAt: null, deletedAt: null, expiresAt: { $lt: new Date(now.getTime() - CLEANUP_GRACE_MS) },
  }).limit(limit).lean();
  if (!due.length) return { deleted: 0, failed: 0 };
  const { refreshAccessTokenIfNeeded } = require('./shopify');
  const tokens = new Map();
  let deleted = 0;
  let failed = 0;
  for (const c of due) {
    try {
      if (!tokens.has(c.shopDomain)) {
        const store = await Store.findOne({ shopDomain: c.shopDomain });
        tokens.set(c.shopDomain, store && store.subscriptionStatus !== 'uninstalled' ? await refreshAccessTokenIfNeeded(store) : null);
      }
      const token = tokens.get(c.shopDomain);
      if (token) {
        const data = await shopifyGraphQL(c.shopDomain, token, DELETE_MUTATION, { id: c.discountId });
        const errs = (data && data.discountCodeDelete && data.discountCodeDelete.userErrors) || [];
        if (errs.length) console.warn('[game] code delete:', errs[0].message);
      }
      deleted++;
    } catch (err) {
      failed++;
      console.warn('[game] code delete failed:', err.message);
    }
    await GameCode.updateOne({ _id: c._id }, { deletedAt: now });
  }
  return { deleted, failed };
}

/** This month's numbers for the admin. */
async function gameStats(shopDomain, now = new Date()) {
  const since = monthStart(now);
  const [rounds, codes] = await Promise.all([
    GameRound.find({ shopDomain, startedAt: { $gte: since } }).select('sessionId finishedAt percent').lean(),
    GameCode.find({ shopDomain, createdAt: { $gte: since } }).select('percent usedAt paidOnline orderTotal').lean(),
  ]);
  const used = codes.filter((c) => c.usedAt);
  const online = used.filter((c) => c.paidOnline === true);
  const sum = (list, f) => Math.round(list.reduce((t, r) => t + (Number(r[f]) || 0), 0) * 100) / 100;
  return {
    plays: rounds.filter((r) => r.finishedAt).length,
    players: new Set(rounds.map((r) => r.sessionId)).size,
    wins: rounds.filter((r) => r.percent > 0).length,
    codesGiven: codes.length,
    ordersWithCode: used.length,
    paidOnline: online.length,
    usedWithCod: used.length - online.length,
    revenue: sum(used, 'orderTotal'),
  };
}

const REPORT_DAYS = Object.freeze([7, 14, 30]);

function dayKey(date, timezone) {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone || 'Asia/Kolkata' }).format(date);
  } catch (e) {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(date);
  }
}

/**
 * Results for the admin: day by day (newest first) and per prize level, for the last `days` days in the
 * store's time zone. Orders count on the day they were placed.
 */
async function gameReport(shopDomain, { days = 14, timezone = 'Asia/Kolkata', now = new Date() } = {}) {
  const n = REPORT_DAYS.includes(Number(days)) ? Number(days) : 14;
  const keys = [];
  for (let i = 0; i < n; i++) keys.push(dayKey(new Date(now.getTime() - i * DAY_MS), timezone));
  const inRange = new Set(keys);
  // One extra day so the first local day is complete whatever the time zone.
  const since = new Date(now.getTime() - (n + 1) * DAY_MS);
  const [rounds, codes] = await Promise.all([
    GameRound.find({ shopDomain, startedAt: { $gte: since } }).select('sessionId startedAt finishedAt percent').lean(),
    GameCode.find({ shopDomain, $or: [{ createdAt: { $gte: since } }, { usedAt: { $gte: since } }] })
      .select('percent createdAt usedAt paidOnline orderTotal').lean(),
  ]);

  const day = new Map(keys.map((k) => [k, { date: k, plays: 0, players: new Set(), wins: 0, codesGiven: 0, orders: 0, revenue: 0 }]));
  for (const r of rounds) {
    const d = day.get(dayKey(r.startedAt, timezone));
    if (!d) continue;
    d.players.add(r.sessionId);
    if (r.finishedAt) d.plays += 1;
    if (r.percent > 0) d.wins += 1;
  }
  const prize = new Map();
  const level = (p) => {
    if (!prize.has(p)) prize.set(p, { percent: p, codesGiven: 0, used: 0, paidOnline: 0, usedWithCod: 0, revenue: 0 });
    return prize.get(p);
  };
  for (const c of codes) {
    if (inRange.has(dayKey(c.createdAt, timezone))) {
      day.get(dayKey(c.createdAt, timezone)).codesGiven += 1;
      level(c.percent).codesGiven += 1;
    }
    if (c.usedAt && inRange.has(dayKey(c.usedAt, timezone))) {
      const total = Number(c.orderTotal) || 0;
      const d = day.get(dayKey(c.usedAt, timezone));
      d.orders += 1;
      d.revenue += total;
      const l = level(c.percent);
      l.used += 1;
      l.revenue += total;
      if (c.paidOnline === true) l.paidOnline += 1; else l.usedWithCod += 1;
    }
  }
  const money = (v) => Math.round(v * 100) / 100;
  const byDay = keys.map((k) => {
    const d = day.get(k);
    return { ...d, players: d.players.size, revenue: money(d.revenue) };
  });
  const byPrize = [...prize.values()].sort((a, b) => a.percent - b.percent).map((l) => ({ ...l, revenue: money(l.revenue) }));
  const sum = (f) => byDay.reduce((t, d) => t + d[f], 0);
  return {
    days: n,
    timezone,
    byDay,
    byPrize,
    totals: {
      plays: sum('plays'),
      players: new Set(rounds.filter((r) => inRange.has(dayKey(r.startedAt, timezone))).map((r) => r.sessionId)).size,
      wins: sum('wins'),
      codesGiven: sum('codesGiven'),
      orders: sum('orders'),
      revenue: money(sum('revenue')),
    },
  };
}

module.exports = {
  REPORT_DAYS, gameReport,
  DEFAULTS, ITEMS, DURATION_S, MAX_SCORE, PERCENT_MAX, CODE_PREFIX,
  sanitizeSettings, publicSettings, getSettings, saveSettings, gameAllowed, prizeFor,
  storefrontConfig, startRound, finishRound, claimCode, GAMES, GAME_KEYS, pickLuckPrize, CARD_LEVELS, planShuffle, cardMinMs,
  flyMaxGaps, flyPrizeFor, FLY_MAX_GAPS, FLY_MAX_LEVELS,
  truckMaxProgress, truckPrizeFor, TRUCK_STOPS,
  popMaxProducts, popPrizeFor, POP_PRODUCTS,
  recordGameCodeUse, cleanupExpiredGameCodes, gameStats, _resetRateLimits,
};
