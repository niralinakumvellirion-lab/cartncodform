'use strict';

/**
 * "Play & win" game (phase 55a): settings, rounds, prize, claim with a one-time Shopify code, order
 * tracking, clean-up, admin + proxy routes, privacy. Real in-memory MongoDB; Shopify and auth replaced.
 */

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
}));
jest.mock('../middleware/requireOwner', () => {
  const Store = require('../models/Store');
  const owner = async (req, res, next) => {
    req.store = await Store.findOne({ shopDomain: req.params.shopDomain });
    if (!req.store) return res.status(404).json({ error: 'Store not found' });
    return next();
  };
  return { requireAuth: (req, _res, next) => next(), requireStoreOwner: owner };
});
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));

const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const GameConfig = require('../models/GameConfig');
const GameRound = require('../models/GameRound');
const GameCode = require('../models/GameCode');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { upsertProfile } = require('../services/profileService');
const g = require('../utils/playWin');

const SHOP = 'game-shop.myshopify.com';
const SESSION = 'sess-abcdef12';
const EMAIL = 'Shopper@Example.com';
const ON = { enabled: true, item: 'tee', title: 'Play & win', buttonText: 'Play', accentColor: '#F5C518', prizes: [{ minScore: 150, percent: 5 }, { minScore: 250, percent: 7 }, { minScore: 350, percent: 10 }], codeDays: 7, playsPerDay: 3 };

let mongod;
let server;
let base;

const store = (tier = 'starter', over = {}) => Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: tier, ...over });
const config = (over = {}) => GameConfig.create({ shopDomain: SHOP, ...ON, ...over });
const later = (ms) => new Date(Date.now() + ms);
const createCall = () => shopifyGraphQL.mock.calls.find(([, , q]) => q.includes('discountCodeBasicCreate'));

function shopify({ createErrors = [] } = {}) {
  let n = 0;
  shopifyGraphQL.mockImplementation(async (_s, _t, query, vars) => {
    if (query.includes('discountCodeBasicCreate')) {
      n += 1;
      return { discountCodeBasicCreate: { codeDiscountNode: { id: `gid://shopify/DiscountCodeNode/${n}` }, userErrors: createErrors } };
    }
    if (query.includes('discountCodeDelete')) return { discountCodeDelete: { deletedCodeDiscountId: vars.id, userErrors: [] } };
    throw new Error('unexpected query');
  });
}

/** Start a round now and finish it 31 s later with the given score. */
async function played(score) {
  const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
  expect(start.status).toBe(200);
  const fin = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score, now: later(31000) });
  return { roundId: start.body.roundId, fin };
}

async function call(method, p, body, { signature = 'valid' } = {}) {
  const q = new URLSearchParams({ shop: SHOP, signature });
  const url = p.startsWith('/api') ? `${base}${p}` : `${base}${p}?${q}`;
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), GameConfig.init(), GameRound.init(), GameCode.init()]);
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform/game', require('../routes/playWinProxy'));
  app.use('/api/play-win', require('../routes/playWin'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  g._resetRateLimits();
  shopify();
  await Promise.all([Store.deleteMany({}), GameConfig.deleteMany({}), GameRound.deleteMany({}), GameCode.deleteMany({})]);
});

describe('settings', () => {
  test('defaults and a valid form', () => {
    expect(g.publicSettings(null).prizes).toEqual([{ minScore: 150, percent: 5 }, { minScore: 250, percent: 7 }, { minScore: 350, percent: 10 }]);
    const r = g.sanitizeSettings({ ...ON, title: '<b>Win</b>', prizes: [{ minScore: 300, percent: 10 }, { minScore: 100, percent: 5 }] });
    expect(r.ok).toBe(true);
    expect(r.settings.title).toBe('bWin/b');
    expect(r.settings.prizes.map((p) => p.minScore)).toEqual([100, 300]);
  });

  test.each([
    [{ prizes: [] }, /1 to 3/],
    [{ prizes: [{ minScore: 100, percent: 5 }, { minScore: 100, percent: 7 }] }, /different score/],
    [{ prizes: [{ minScore: 100, percent: 9 }, { minScore: 200, percent: 7 }] }, /bigger discount/],
    [{ prizes: [{ minScore: 100, percent: 31 }] }, /1 to 30%/],
    [{ prizes: [{ minScore: 601, percent: 5 }] }, /1 to 600/],
    [{ codeDays: 0 }, /1 to 30 days/],
    [{ playsPerDay: 11 }, /1 to 10/],
  ])('refuses %j', (over, msg) => {
    const r = g.sanitizeSettings({ ...ON, ...over });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(msg);
  });

  test('prize levels', () => {
    expect(g.prizeFor(149, ON.prizes)).toBe(0);
    expect(g.prizeFor(150, ON.prizes)).toBe(5);
    expect(g.prizeFor(349, ON.prizes)).toBe(7);
    expect(g.prizeFor(600, ON.prizes)).toBe(10);
  });
});

describe('rounds', () => {
  test('off, Free plan or uninstalled -> not available', async () => {
    await store('free');
    await config();
    expect((await g.startRound({ shop: SHOP, sessionId: SESSION })).status).toBe(403);
    expect(await g.storefrontConfig(SHOP)).toEqual({ enabled: false });
    await Store.updateOne({ shopDomain: SHOP }, { planTier: 'starter' });
    await GameConfig.updateOne({ shopDomain: SHOP }, { enabled: false });
    expect((await g.startRound({ shop: SHOP, sessionId: SESSION })).status).toBe(403);
  });

  test('a round must last the whole game; score is capped; finish is idempotent', async () => {
    await store();
    await config();
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    const early = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 400, now: later(5000) });
    expect(early.status).toBe(400);
    const fin = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 99999, now: later(31000) });
    expect(fin.body).toEqual({ ok: true, score: 600, percent: 10 });
    const again = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 1, now: later(32000) });
    expect(again.body.score).toBe(600);
  });

  test('another visitor cannot finish my round; old rounds expire', async () => {
    await store();
    await config();
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: 'other-sess-1', roundId: start.body.roundId, score: 400, now: later(31000) })).status).toBe(404);
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 400, now: later(11 * 60000) })).status).toBe(400);
  });

  test('plays per day are limited', async () => {
    await store();
    await config({ playsPerDay: 2 });
    const a = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(a.body.playsLeft).toBe(1);
    expect((await g.startRound({ shop: SHOP, sessionId: SESSION })).status).toBe(200);
    const c = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(c.status).toBe(429);
    expect(c.body.error).toMatch(/tomorrow/);
  });
});

// Phase 83a — game picker + Spin the wheel (a luck game: the server picks the prize).
describe('games (phase 83a)', () => {
  test('settings keep a known game; anything else falls back to catch', () => {
    expect(g.sanitizeSettings({ ...ON, game: 'wheel' }).settings.game).toBe('wheel');
    expect(g.sanitizeSettings({ ...ON, game: 'hack' }).settings.game).toBe('catch');
    expect(g.sanitizeSettings({ ...ON }).settings.game).toBe('catch');
  });

  test('pickLuckPrize: lowest most often (60/30/10), every play wins', () => {
    const p = ON.prizes;
    expect(g.pickLuckPrize(p, () => 0)).toBe(5);
    expect(g.pickLuckPrize(p, () => 0.59)).toBe(5);
    expect(g.pickLuckPrize(p, () => 0.61)).toBe(7);
    expect(g.pickLuckPrize(p, () => 0.89)).toBe(7);
    expect(g.pickLuckPrize(p, () => 0.95)).toBe(10);
    expect(g.pickLuckPrize([{ minScore: 1, percent: 8 }, { minScore: 2, percent: 4 }], () => 0.5)).toBe(4); // 70/30, sorted by %
    expect(g.pickLuckPrize([{ minScore: 1, percent: 6 }], () => 0.99)).toBe(6);
    expect(g.pickLuckPrize([], () => 0.5)).toBe(0);
  });

  test('wheel round: short, ignores the browser score, the server picks the prize; storefront config says wheel', async () => {
    await store();
    await config({ game: 'wheel' });
    const cfg = await g.storefrontConfig(SHOP);
    expect(cfg.game).toBe('wheel');
    expect(cfg.duration).toBe(0);
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(start.body.game).toBe('wheel');
    expect((await GameRound.findOne({ roundId: start.body.roundId })).game).toBe('wheel');
    const early = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 0, now: later(1000) });
    expect(early.status).toBe(400);
    const fin = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 99999, now: later(3000), rand: () => 0.95 });
    expect(fin.body).toEqual({ ok: true, score: 0, percent: 10 });
  });

  test('the game is fixed when the round starts (switching mid-round does not change the rules)', async () => {
    await store();
    await config({ game: 'catch' });
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    await GameConfig.updateOne({ shopDomain: SHOP }, { game: 'wheel' });
    const quick = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 400, now: later(3000) });
    expect(quick.status).toBe(400); // still a 30-second catch round
  });
});

describe('scratch card (phase 83b)', () => {
  test('scratch is a luck game: short round, the server picks the prize', async () => {
    expect(g.GAMES.scratch.kind).toBe('luck');
    expect(g.sanitizeSettings({ ...ON, game: 'scratch' }).settings.game).toBe('scratch');
    await store();
    await config({ game: 'scratch' });
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(start.body.game).toBe('scratch');
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 0, now: later(1000) })).status).toBe(400);
    const fin = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 500, now: later(3000), rand: () => 0.7 });
    expect(fin.body).toEqual({ ok: true, score: 0, percent: 7 });
  });
});

describe('gift box (phase 83c)', () => {
  test('gift is a luck game: the server picks what is in the box', async () => {
    expect(g.GAMES.gift.kind).toBe('luck');
    await store();
    await config({ game: 'gift' });
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(start.body.game).toBe('gift');
    const fin = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 0, now: later(3000), rand: () => 0.1 });
    expect(fin.body).toEqual({ ok: true, score: 0, percent: 5 });
  });
});

describe('Find the product cards (phase 83d)', () => {
  test('settings: defaults 5/10/15 + small 3; harder must give more; small below easy', () => {
    const d = g.sanitizeSettings({ ...ON, game: 'cards' }).settings;
    expect(d.cardLevels).toEqual({ easy: 5, normal: 10, hard: 15 });
    expect(d.cardSmall).toBe(3);
    expect(g.sanitizeSettings({ ...ON, cardLevels: { easy: 8, normal: 8, hard: 12 }, cardSmall: 2 }).error).toMatch(/Easy < Normal < Hard/);
    expect(g.sanitizeSettings({ ...ON, cardLevels: { easy: 5, normal: 9, hard: 12 }, cardSmall: 5 }).error).toMatch(/small card/);
    expect(g.sanitizeSettings({ ...ON, cardLevels: { easy: 5, normal: 9, hard: 40 }, cardSmall: 2 }).error).toMatch(/1 to 30%/);
  });

  test('planShuffle: swap count by level; layout follows the swaps', () => {
    let i = 0;
    const seq = [0.1, 0.1, 0.9, 0.9]; // [0,1] then [2,1]
    const p = g.planShuffle('easy', () => seq[i++ % seq.length]);
    expect(p.swaps).toHaveLength(5);
    expect(p.swaps[0]).toEqual([0, 1]);
    expect(p.swaps[1]).toEqual([2, 1]);
    const layout = ['product', 'small', 'none'];
    p.swaps.forEach(([a, b]) => { const t = layout[a]; layout[a] = layout[b]; layout[b] = t; });
    expect(p.layout).toEqual(layout);
    expect(g.planShuffle('hard').swaps).toHaveLength(10);
  });

  test('a round: /start plans the shuffle; the pick is checked on the server; the level sets the prize', async () => {
    await store();
    await config({ game: 'cards', cardLevels: { easy: 4, normal: 8, hard: 12 }, cardSmall: 2 });
    const cfg = await g.storefrontConfig(SHOP);
    expect(cfg.levels).toEqual({ easy: { percent: 4, swaps: 5 }, normal: { percent: 8, swaps: 7 }, hard: { percent: 12, swaps: 10 } });
    expect(cfg.topPercent).toBe(12);
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION, level: 'hard' });
    expect(start.body.swaps).toHaveLength(10);
    const round = await GameRound.findOne({ roundId: start.body.roundId });
    expect(round.level).toBe('hard');
    const productSlot = round.cards.indexOf('product');
    const id = start.body.roundId;
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: id, pick: productSlot, now: later(2000) })).status).toBe(400); // too soon
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: id, pick: 7, now: later(9000) })).status).toBe(400);
    const fin = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: id, pick: productSlot, now: later(9000) });
    expect(fin.body).toMatchObject({ ok: true, percent: 12, card: 'product' });
    expect(fin.body.layout).toEqual(round.cards);
    const again = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: id, pick: (productSlot + 1) % 3, now: later(9500) });
    expect(again.body.card).toBe('product'); // the first pick stands
  });

  test('small card gives the small discount, the empty card nothing; unknown level plays Normal', async () => {
    await store();
    await config({ game: 'cards', cardLevels: { easy: 4, normal: 8, hard: 12 }, cardSmall: 2 });
    const a = await g.startRound({ shop: SHOP, sessionId: SESSION, level: 'cheat' });
    expect(a.body.level).toBe('normal');
    const ra = await GameRound.findOne({ roundId: a.body.roundId });
    const small = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: a.body.roundId, pick: ra.cards.indexOf('small'), now: later(9000) });
    expect(small.body.percent).toBe(2);
    const b = await g.startRound({ shop: SHOP, sessionId: SESSION, level: 'easy' });
    const rb = await GameRound.findOne({ roundId: b.body.roundId });
    const none = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: b.body.roundId, pick: rb.cards.indexOf('none'), now: later(9000) });
    expect(none.body).toMatchObject({ percent: 0, card: 'none' });
  });
});

describe('Tap the product (phase 83f)', () => {
  test('tap is a 20-second skill game: the round must last, the score is capped and maps to the prize levels', async () => {
    expect(g.GAMES.tap).toMatchObject({ kind: 'skill', durationS: 20 });
    await store();
    await config({ game: 'tap' });
    expect((await g.storefrontConfig(SHOP)).duration).toBe(20);
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(start.body).toMatchObject({ game: 'tap', duration: 20 });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 300, now: later(10000) })).status).toBe(400);
    const fin = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 260, now: later(21000) });
    expect(fin.body).toEqual({ ok: true, score: 260, percent: 7 });
  });
});

describe('Fly the bag (phase 99)', () => {
  test('settings: default 5/10/15/20 gaps; 1 to 4 levels; more gaps must give more', () => {
    const ok = g.sanitizeSettings({ ...ON });
    expect(ok.settings.flyPrizes).toEqual([{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }, { gaps: 15, percent: 15 }, { gaps: 20, percent: 20 }]);
    expect(g.sanitizeSettings({ ...ON, flyPrizes: [{ gaps: 12, percent: 8 }, { gaps: 4, percent: 3 }] }).settings.flyPrizes).toEqual([{ gaps: 4, percent: 3 }, { gaps: 12, percent: 8 }]);
    expect(g.sanitizeSettings({ ...ON, flyPrizes: [] }).ok).toBe(false);
    expect(g.sanitizeSettings({ ...ON, flyPrizes: [1, 2, 3, 4, 5].map((n) => ({ gaps: n, percent: n })) }).ok).toBe(false);
    expect(g.sanitizeSettings({ ...ON, flyPrizes: [{ gaps: 5, percent: 10 }, { gaps: 10, percent: 10 }] }).error).toMatch(/bigger discount/);
    expect(g.sanitizeSettings({ ...ON, flyPrizes: [{ gaps: 5, percent: 5 }, { gaps: 5, percent: 9 }] }).error).toMatch(/different number/);
    expect(g.sanitizeSettings({ ...ON, flyPrizes: [{ gaps: 51, percent: 5 }] }).ok).toBe(false);
    expect(g.sanitizeSettings({ ...ON, flyPrizes: [{ gaps: 5, percent: 31 }] }).ok).toBe(false);
  });

  test('flyMaxGaps grows with real play time; flyPrizeFor picks the highest level reached', () => {
    expect(g.flyMaxGaps(4000)).toBe(0);
    expect(g.flyMaxGaps(5000)).toBe(1);
    expect(g.flyMaxGaps(5000 + 9 * 1100)).toBe(10);
    expect(g.flyMaxGaps(10 * 60 * 1000)).toBe(g.FLY_MAX_GAPS);
    const L = [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }];
    expect([g.flyPrizeFor(4, L), g.flyPrizeFor(5, L), g.flyPrizeFor(9, L), g.flyPrizeFor(30, L)]).toEqual([0, 5, 5, 10]);
  });

  test('a round: gaps are capped by play time and the top level; the storefront gets the levels', async () => {
    expect(g.GAMES.fly.kind).toBe('fly');
    await store();
    await config({ game: 'fly', flyPrizes: [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }, { gaps: 20, percent: 20 }] });
    const sf = await g.storefrontConfig(SHOP);
    expect(sf).toMatchObject({ game: 'fly', topPercent: 20, duration: 0 });
    expect(sf.flyPrizes).toHaveLength(3);
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(start.body).toMatchObject({ game: 'fly', duration: 0 });
    // 20 gaps claimed after 8 s: only 3 are possible -> no prize.
    const fast = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 20, now: later(8000) });
    expect(fast.body).toEqual({ ok: true, score: 3, percent: 0 });
    // finish is idempotent
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 20, now: later(60000) })).body).toEqual({ ok: true, score: 3, percent: 0 });
    const s2 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s2.body.roundId, score: 12, now: later(25000) })).body).toEqual({ ok: true, score: 12, percent: 10 });
    const s3 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s3.body.roundId, score: 99, now: later(120000) })).body).toEqual({ ok: true, score: 20, percent: 20 });
  });

  test('bad score and expired rounds are refused', async () => {
    await store();
    await config({ game: 'fly' });
    const start = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: -1, now: later(30000) })).status).toBe(400);
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: start.body.roundId, score: 5, now: later(11 * 60 * 1000) })).status).toBe(400);
  });
});

describe('Lantern pop (phase 115)', () => {
  test('a luck game: the server picks one of the seller\'s prizes; the browser score is ignored; too quick is refused', async () => {
    expect(g.GAMES.lantern).toMatchObject({ kind: 'luck', minMs: 2500 });
    await store();
    await config({ game: 'lantern' });
    const sf = await g.storefrontConfig(SHOP);
    expect(sf.game).toBe('lantern');
    const allowed = sf.prizes.map((p) => p.percent);
    const s1 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s1.body.roundId, score: 999, now: later(1000) })).status).toBe(400);
    const r = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s1.body.roundId, score: 999, now: later(3000) });
    expect(r.body.score).toBe(0);
    expect(allowed).toContain(r.body.percent);
  });
});

describe('Pop & pick (phase 114)', () => {
  test('settings: default 5 / 10 / 15; more products must give more', () => {
    expect(g.sanitizeSettings({ ...ON }).settings.popPrizes).toEqual({ two: 5, four: 10, six: 15 });
    expect(g.sanitizeSettings({ ...ON, popPrizes: { two: 3, four: 9, six: 20 } }).settings.popPrizes).toEqual({ two: 3, four: 9, six: 20 });
    expect(g.sanitizeSettings({ ...ON, popPrizes: { two: 9, four: 9, six: 15 } }).error).toMatch(/2 < 4 < 6/);
    expect(g.sanitizeSettings({ ...ON, popPrizes: { two: 5, four: 10, six: 31 } }).ok).toBe(false);
  });

  test('popMaxProducts / popPrizeFor', () => {
    expect(g.popMaxProducts(2000)).toBe(0);
    expect(g.popMaxProducts(2500 + 700 * 3)).toBe(3);
    expect(g.popMaxProducts(60000)).toBe(6);
    const P = { two: 5, four: 10, six: 15 };
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => g.popPrizeFor(n, P))).toEqual([0, 0, 5, 5, 10, 10, 15]);
  });

  test('a round: the count is capped by round time; all 6 wins the most', async () => {
    expect(g.GAMES.pop.kind).toBe('pop');
    await store();
    await config({ game: 'pop', popPrizes: { two: 4, four: 9, six: 18 } });
    expect(await g.storefrontConfig(SHOP)).toMatchObject({ game: 'pop', topPercent: 18, duration: 0, popPrizes: { two: 4, four: 9, six: 18 } });
    const s1 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s1.body.roundId, score: 6, now: later(3000) })).body).toEqual({ ok: true, score: 0, percent: 0 });
    const s2 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s2.body.roundId, score: 4, now: later(20000) })).body).toEqual({ ok: true, score: 4, percent: 9 });
    const s3 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s3.body.roundId, score: 9, now: later(40000) })).body).toEqual({ ok: true, score: 6, percent: 18 });
  });

  test('bad counts and expired rounds are refused', async () => {
    await store();
    await config({ game: 'pop' });
    const s = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s.body.roundId, score: -1, now: later(30000) })).status).toBe(400);
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s.body.roundId, score: 3, now: later(11 * 60 * 1000) })).status).toBe(400);
  });
});

describe('Deliver the order (phase 113)', () => {
  test('settings: default 5 / 10 / 15; further along must give more', () => {
    expect(g.sanitizeSettings({ ...ON }).settings.truckPrizes).toEqual({ first: 5, half: 10, warehouse: 15 });
    expect(g.sanitizeSettings({ ...ON, truckPrizes: { first: 3, half: 8, warehouse: 20 } }).settings.truckPrizes).toEqual({ first: 3, half: 8, warehouse: 20 });
    expect(g.sanitizeSettings({ ...ON, truckPrizes: { first: 10, half: 10, warehouse: 15 } }).error).toMatch(/First stop < Half way < Warehouse/);
    expect(g.sanitizeSettings({ ...ON, truckPrizes: { first: 5, half: 10, warehouse: 31 } }).ok).toBe(false);
    expect(g.sanitizeSettings({ ...ON, truckPrizes: { first: 0, half: 10, warehouse: 15 } }).ok).toBe(false);
  });

  test('truckMaxProgress follows the trip speed; an honest full trip (~28 s + countdown) reaches 100', () => {
    expect(g.truckMaxProgress(1000)).toBe(0);
    expect(g.truckMaxProgress(8000)).toBeLessThan(25);
    expect(g.truckMaxProgress(2400 + 28400)).toBe(100);
    expect(g.truckMaxProgress(60000)).toBe(100);
    const P = { first: 5, half: 10, warehouse: 15 };
    expect([24, 25, 49, 50, 99, 100].map((p) => g.truckPrizeFor(p, P))).toEqual([0, 5, 5, 10, 10, 15]);
  });

  test('a round: progress is capped by trip time; a crash keeps the last stop; the warehouse wins the most', async () => {
    expect(g.GAMES.truck.kind).toBe('truck');
    await store();
    await config({ game: 'truck', truckPrizes: { first: 4, half: 9, warehouse: 18 } });
    const sf = await g.storefrontConfig(SHOP);
    expect(sf).toMatchObject({ game: 'truck', topPercent: 18, duration: 0, truckPrizes: { first: 4, half: 9, warehouse: 18 } });
    const s1 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect(s1.body).toMatchObject({ game: 'truck', duration: 0 });
    // "Arrived" after 6 s is not possible: capped below the first stop.
    const fast = await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s1.body.roundId, score: 100, now: later(6000) });
    expect(fast.body.percent).toBe(0);
    expect(fast.body.score).toBeLessThan(25);
    const s2 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s2.body.roundId, score: 61, now: later(25000) })).body).toEqual({ ok: true, score: 61, percent: 9 });
    const s3 = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s3.body.roundId, score: 100, now: later(32000) })).body).toEqual({ ok: true, score: 100, percent: 18 });
  });

  test('bad progress and expired rounds are refused', async () => {
    await store();
    await config({ game: 'truck' });
    const s = await g.startRound({ shop: SHOP, sessionId: SESSION });
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s.body.roundId, score: 'x', now: later(30000) })).status).toBe(400);
    expect((await g.finishRound({ shop: SHOP, sessionId: SESSION, roundId: s.body.roundId, score: 50, now: later(11 * 60 * 1000) })).status).toBe(400);
  });
});

describe('claim', () => {
  test('makes a one-time percent code and saves the email with consent', async () => {
    await store();
    await config();
    const { roundId } = await played(260);
    const r = await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId, email: EMAIL, consent: true });
    expect(r.status).toBe(200);
    expect(r.body.code).toMatch(/^PLAY-[A-Z2-9]{8}$/);
    expect(r.body.percent).toBe(7);
    const input = createCall()[3].basicCodeDiscount;
    expect(input.usageLimit).toBe(1);
    expect(input.customerGets.value).toEqual({ percentage: 0.07 });
    expect(new Date(input.endsAt) - Date.now()).toBeGreaterThan(6.9 * 86400000);
    const saved = await GameCode.findOne({ code: r.body.code }).lean();
    expect(saved.emailHash).toHaveLength(64);
    expect(JSON.stringify(saved)).not.toMatch(/example\.com/i);
    expect(upsertProfile).toHaveBeenCalledWith(SHOP, { email: 'shopper@example.com', sessionId: SESSION }, expect.objectContaining({
      'channels.email.source': 'game', 'channels.email.consentedAt': expect.any(Date),
    }));
  });

  test('needs a valid email and the consent tick; no prize -> no code', async () => {
    await store();
    await config();
    const { roundId } = await played(400);
    expect((await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId, email: 'nope', consent: true })).status).toBe(400);
    expect((await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId, email: EMAIL, consent: false })).status).toBe(400);
    const low = await played(10);
    const r = await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId: low.roundId, email: EMAIL, consent: true });
    expect(r.status).toBe(400);
    expect(createCall()).toBeUndefined();
  });

  test('one code per email: same unused code again; refused once used', async () => {
    await store();
    await config();
    const first = await played(400);
    const a = await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId: first.roundId, email: EMAIL, consent: true });
    const again = await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId: first.roundId, email: EMAIL, consent: true });
    expect(again.body.code).toBe(a.body.code);
    const second = await played(400);
    const b = await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId: second.roundId, email: 'shopper@example.com', consent: true });
    expect(b.body).toMatchObject({ code: a.body.code, reused: true });
    expect(shopifyGraphQL.mock.calls.filter(([, , q]) => q.includes('discountCodeBasicCreate'))).toHaveLength(1);

    await GameCode.updateOne({ code: a.body.code }, { usedAt: new Date() });
    const third = await played(400);
    expect((await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId: third.roundId, email: EMAIL, consent: true })).status).toBe(409);
  });

  test('Shopify error -> no code saved and the round can be claimed again', async () => {
    await store();
    await config();
    shopify({ createErrors: [{ message: 'boom' }] });
    const { roundId } = await played(400);
    expect((await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId, email: EMAIL, consent: true })).status).toBe(502);
    expect(await GameCode.countDocuments()).toBe(0);
    shopify();
    expect((await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId, email: EMAIL, consent: true })).status).toBe(200);
  });
});

describe('orders, clean-up, stats', () => {
  async function won() {
    await store();
    await config();
    const { roundId } = await played(400);
    return (await g.claimCode({ shop: SHOP, sessionId: SESSION, roundId, email: EMAIL, consent: true })).body.code;
  }

  test('orders/create marks the code and whether it was paid online', async () => {
    const code = await won();
    const n = await g.recordGameCodeUse(SHOP, { id: 77, total_price: '900.00', discount_codes: [{ code: code.toLowerCase() }], payment_gateway_names: ['razorpay'] });
    expect(n).toBe(1);
    const c = await GameCode.findOne({ code }).lean();
    expect(c).toMatchObject({ orderId: '77', orderTotal: 900, paidOnline: true });
    const stats = await g.gameStats(SHOP);
    expect(stats).toMatchObject({ plays: 1, players: 1, wins: 1, codesGiven: 1, ordersWithCode: 1, paidOnline: 1, revenue: 900 });
  });

  test('COD orders are counted as COD', async () => {
    const code = await won();
    await g.recordGameCodeUse(SHOP, { id: 78, total_price: '500', discount_codes: [{ code }], payment_gateway_names: ['Cash on Delivery (COD)'] });
    expect((await GameCode.findOne({ code }).lean()).paidOnline).toBe(false);
  });

  test('expired unused codes are deleted from Shopify once', async () => {
    const code = await won();
    await GameCode.updateOne({ code }, { expiresAt: new Date(Date.now() - 2 * 3600000) });
    expect(await g.cleanupExpiredGameCodes()).toEqual({ deleted: 1, failed: 0 });
    expect(await g.cleanupExpiredGameCodes()).toEqual({ deleted: 0, failed: 0 });
  });
});

describe('report (phase 55d)', () => {
  const NOW = new Date('2026-12-03T06:30:00Z'); // 12:00 in India
  const ago = (h) => new Date(NOW.getTime() - h * 3600000);
  const round = (o) => GameRound.create({ shopDomain: SHOP, roundId: Math.random().toString(16).slice(2).padEnd(32, '0'), sessionId: 's-aaaaaaaa', ...o });
  const code = (o) => GameCode.create({ shopDomain: SHOP, code: `PLAY-${Math.random().toString(36).slice(2, 10).toUpperCase()}`, discountId: 'd', emailHash: 'h'.repeat(64), expiresAt: later(86400000), ...o });

  test('day by day in the store time zone, newest first; per prize level', async () => {
    // Today (India): two players, one win, one code used online.
    await round({ sessionId: 's-aaaaaaaa', startedAt: ago(1), finishedAt: ago(1), percent: 7 });
    await round({ sessionId: 's-bbbbbbbb', startedAt: ago(2), finishedAt: ago(2), percent: 0 });
    await code({ percent: 7, createdAt: ago(1), usedAt: ago(0.5), paidOnline: true, orderTotal: 1000 });
    // 01:00 IST yesterday = 19:30 UTC two days ago: still "yesterday" in India.
    await round({ startedAt: new Date('2026-12-01T19:30:00Z'), finishedAt: new Date('2026-12-01T19:31:00Z'), percent: 10 });
    await code({ percent: 10, createdAt: new Date('2026-12-01T19:31:00Z'), usedAt: ago(3), paidOnline: false, orderTotal: 500.5 });
    // Too old for 7 days.
    await round({ startedAt: ago(24 * 20), finishedAt: ago(24 * 20), percent: 5 });

    const r = await g.gameReport(SHOP, { days: 7, timezone: 'Asia/Kolkata', now: NOW });
    expect(r.days).toBe(7);
    expect(r.byDay).toHaveLength(7);
    expect(r.byDay[0]).toMatchObject({ date: '2026-12-03', plays: 2, players: 2, wins: 1, codesGiven: 1, orders: 2, revenue: 1500.5 });
    expect(r.byDay[1]).toMatchObject({ date: '2026-12-02', plays: 1, wins: 1, codesGiven: 1, orders: 0 });
    expect(r.byPrize).toEqual([
      { percent: 7, codesGiven: 1, used: 1, paidOnline: 1, usedWithCod: 0, revenue: 1000 },
      { percent: 10, codesGiven: 1, used: 1, paidOnline: 0, usedWithCod: 1, revenue: 500.5 },
    ]);
    expect(r.totals).toMatchObject({ plays: 3, players: 2, wins: 2, codesGiven: 2, orders: 2, revenue: 1500.5 });

    const utc = await g.gameReport(SHOP, { days: 7, timezone: 'UTC', now: NOW });
    expect(utc.byDay[2]).toMatchObject({ date: '2026-12-01', wins: 1 });
  });

  test('only 7 / 14 / 30 days; bad time zone falls back; route works', async () => {
    expect((await g.gameReport(SHOP, { days: 999 })).days).toBe(14);
    expect((await g.gameReport(SHOP, { days: 30, timezone: 'Not/AZone' })).byDay).toHaveLength(30);
    await store();
    const r = await call('GET', `/api/play-win/${SHOP}/report?days=7`);
    expect(r.status).toBe(200);
    expect(r.body.byDay).toHaveLength(7);
  });
});

describe('routes', () => {
  test('proxy needs a valid signature; full play through the proxy', async () => {
    await store();
    await config();
    expect((await call('GET', '/apps/cartncodform/game/config', null, { signature: 'bad' })).status).toBe(403);
    const cfg = await call('GET', '/apps/cartncodform/game/config');
    expect(cfg.body).toMatchObject({ ok: true, enabled: true, topPercent: 10, duration: 30 });
    const start = await call('POST', '/apps/cartncodform/game/start', { sessionId: SESSION });
    expect(start.status).toBe(200);
    await GameRound.updateOne({ roundId: start.body.roundId }, { startedAt: new Date(Date.now() - 31000) });
    const fin = await call('POST', '/apps/cartncodform/game/finish', { sessionId: SESSION, roundId: start.body.roundId, score: 200 });
    expect(fin.body).toMatchObject({ ok: true, percent: 5 });
    const claim = await call('POST', '/apps/cartncodform/game/claim', { sessionId: SESSION, roundId: start.body.roundId, email: EMAIL, consent: true });
    expect(claim.body).toMatchObject({ ok: true, percent: 5 });
  });

  test('admin: load, save, plan gate', async () => {
    await store('free');
    const got = await call('GET', `/api/play-win/${SHOP}`);
    expect(got.body).toMatchObject({ allowed: false, settings: { enabled: false }, limits: { maxPercent: 30 } });
    const blocked = await call('PUT', `/api/play-win/${SHOP}`, ON);
    expect(blocked.status).toBe(402);
    expect((await call('PUT', `/api/play-win/${SHOP}`, { ...ON, enabled: false })).status).toBe(200);
    await Store.updateOne({ shopDomain: SHOP }, { planTier: 'growth' });
    const saved = await call('PUT', `/api/play-win/${SHOP}`, ON);
    expect(saved.body.settings.enabled).toBe(true);
    expect((await call('PUT', `/api/play-win/${SHOP}`, { ...ON, prizes: [] })).status).toBe(400);
  });
});

describe('privacy and wiring', () => {
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

  test('shop/redact wipes game data; customers/redact removes codes by email hash', () => {
    const models = require('../routes/webhooks').SHOP_REDACT_MODELS.map((m) => m.modelName);
    expect(models).toEqual(expect.arrayContaining(['GameConfig', 'GameRound', 'GameCode']));
    expect(src('routes/webhooks.js')).toMatch(/GameCode\.deleteMany\(\{ shopDomain, emailHash \}\)/);
    expect(src('routes/webhooks.js')).toMatch(/recordGameCodeUse\(shopDomain, order\)/);
  });

  test('server mounts the routes and the poller cleans codes', () => {
    const s = src('server.js');
    expect(s).toMatch(/'\/api\/play-win', require\('\.\/routes\/playWin'\)/);
    expect(s).toMatch(/'\/apps\/cartncodform\/game', require\('\.\/routes\/playWinProxy'\)/);
    expect(s).toMatch(/await cleanupExpiredGameCodes\(\)/);
  });

  test('admin routes use requireAuth + requireStoreOwner; no email in logs', () => {
    const admin = src('routes/playWin.js');
    const routes = admin.match(/router\.(get|put|post|delete)\([^\n]*/g) || [];
    expect(routes).toHaveLength(3);
    routes.forEach((r) => expect(r).toMatch(/requireAuth, requireStoreOwner/));
    for (const f of ['utils/playWin.js', 'routes/playWinProxy.js']) {
      (src(f).match(/console\.(log|warn|error)\([^;]*\);/g) || []).forEach((l) => expect(l).not.toMatch(/email|address/i));
    }
  });
});
