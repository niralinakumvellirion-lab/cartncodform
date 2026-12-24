/**
 * @jest-environment jsdom
 *
 * Storefront "Play & win" (extensions/cartncodform-embed/assets/ccf-game.js + blocks/play-win.liquid).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const EXT = path.resolve(__dirname, '../../extensions/cartncodform-embed');
const SCRIPT = fs.readFileSync(path.join(EXT, 'assets/ccf-game.js'), 'utf8');
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

const CFG = {
  ok: true, enabled: true, item: 'saree', title: 'Play & win extra off', buttonText: 'Play', accentColor: '#F5C518',
  prizes: [{ minScore: 150, percent: 5 }, { minScore: 250, percent: 7 }, { minScore: 350, percent: 10 }],
  topPercent: 10, duration: 30, codeDays: 7,
};

let calls;
let replies;

async function load({ config = CFG, design = 'false', reply = {}, image = '' } = {}) {
  if (window.__ccfGame) window.__ccfGame.close();
  document.head.innerHTML = '';
  localStorage.clear();
  document.body.innerHTML = `<div id="ccf-pw-root" data-shop="demo.myshopify.com" data-shop-name="Demo Sarees" data-product-id="1"${image ? ` data-product-image="${image}"` : ''} data-design-mode="${design}"></div>`;
  calls = [];
  replies = {
    '/start': { ok: true, roundId: 'a'.repeat(32), duration: 30, playsLeft: 2 },
    '/finish': { ok: true, score: 260, percent: 7 },
    '/claim': { ok: true, code: 'PLAY-ABCD2345', percent: 7, expiresAt: '2026-12-10', reused: false },
    ...reply,
  };
  global.fetch = jest.fn((url, opts) => {
    const u = String(url);
    if (u.includes('/game/config')) return Promise.resolve({ ok: true, json: () => Promise.resolve(config) });
    if (u === '/cart.js') return Promise.resolve({ ok: true, json: () => Promise.resolve(replies.cart || { item_count: 0, discount_codes: [] }) });
    if (u.includes('/discount/')) { calls.push({ path: '/discount', url: u, opts }); return Promise.resolve({ ok: replies['/discount'] !== false }); }
    const key = Object.keys(replies).find((k) => u.includes(`/game${k}?`));
    calls.push({ path: key, body: JSON.parse(opts.body), url: u });
    const r = replies[key];
    return Promise.resolve({ ok: r.ok !== false, json: () => Promise.resolve(r) });
  });
  window.eval(SCRIPT);
  await flush();
}

const strip = () => document.querySelector('.ccf-pw-strip');
const card = () => document.querySelector('.ccf-pw-card');
// Buttons in the popup first, then the strip's PLAY.
const btn = (text) => [...document.querySelectorAll('.ccf-pw-card button'), ...document.querySelectorAll('.ccf-pw-strip button')]
  .find((b) => b.textContent.includes(text));

afterEach(() => { jest.useRealTimers(); });

test('shows the strip with the top prize; nothing when off', async () => {
  await load();
  expect(strip().textContent).toContain('Play & win extra 10% off');
  expect(strip().textContent).toContain('30-second game · when you pay online');
  expect(document.getElementById('ccf-pw-css').textContent).toContain('#F5C518');

  await load({ config: { ok: true, enabled: false } });
  expect(strip()).toBeNull();
});

test('theme editor shows a preview note when the game is off', async () => {
  await load({ config: { ok: true, enabled: false }, design: 'true' });
  expect(strip()).not.toBeNull();
  expect(document.querySelector('.ccf-pw-note').textContent).toMatch(/turn on Play & win/);
});

test('popup: intro with rules and prize levels; Esc closes and unlocks scroll', async () => {
  await load();
  btn('Play').click();
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog.getAttribute('aria-modal')).toBe('true');
  expect(card().textContent).toContain('Catch the saree');
  expect(card().textContent).toContain('150 pts → 5% off');
  expect(document.documentElement.style.overflow).toBe('hidden');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(document.querySelector('.ccf-pw-back')).toBeNull();
  expect(document.documentElement.style.overflow).toBe('');
});

test('full play: start on the server, countdown, finish, claim with email + consent, code screen', async () => {
  await load();
  btn('Play').click();
  btn('Play').click();
  await flush();
  expect(calls[0].path).toBe('/start');
  expect(calls[0].body.sessionId).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  expect(window.__ccfGame.state().round.id).toBe('a'.repeat(32));

  window.__ccfGame.end(260);
  await flush();
  expect(calls[1]).toMatchObject({ path: '/finish', body: { roundId: 'a'.repeat(32), score: 260 } });
  expect(card().textContent).toContain('Extra 7% off');

  const email = document.getElementById('ccf-pw-email');
  btn('Apply my discount').click();
  expect(card().querySelector('.ccf-pw-err').textContent).toMatch(/valid email/);
  email.value = 'me@example.com';
  btn('Apply my discount').click();
  expect(card().querySelector('.ccf-pw-err').textContent).toMatch(/tick the box/);
  expect(calls).toHaveLength(2);
  card().querySelector('input[type="checkbox"]').checked = true;
  btn('Apply my discount').click();
  await flush();
  expect(calls[2]).toMatchObject({ path: '/claim', body: { email: 'me@example.com', consent: true } });
  expect(card().querySelector('.ccf-pw-code').style.display).toBe('none'); // no code to copy: it goes into the cart
  expect(card().textContent).toContain('Pay online at checkout · valid 7 days.');
  expect(btn('Play again for 10% off')).toBeTruthy();
});

test('no prize: "so close" and play again; server errors are shown', async () => {
  await load({ reply: { '/finish': { ok: true, score: 90, percent: 0 } } });
  btn('Play').click();
  btn('Play').click();
  await flush();
  window.__ccfGame.end(90);
  await flush();
  expect(card().textContent).toContain('Score 150 for 5% off');
  expect(btn('Play again (2 left)')).toBeTruthy();

  await load({ reply: { '/start': { ok: false, error: 'You have used all your plays for today. Come back tomorrow!' } } });
  btn('Play').click();
  btn('Play').click();
  await flush();
  expect(card().querySelector('.ccf-pw-err').textContent).toMatch(/Come back tomorrow/);
});

test('game step: catching scores, bombs subtract, score never below 0, time runs out', async () => {
  await load();
  const g = window.__ccfGame.game;
  g.reset();
  g.running = true;
  g.spawnIn = 1e9;
  g.x = 180;
  g.items = [{ kind: 'item', x: 180, y: 420, v: 0 }, { kind: 'star', x: 185, y: 425, v: 0 }, { kind: 'bomb', x: 20, y: 420, v: 0 }];
  g.step(16);
  expect(g.score).toBe(40);
  g.items = [{ kind: 'bomb', x: 180, y: 420, v: 0 }, { kind: 'bomb', x: 180, y: 420, v: 0 }, { kind: 'bomb', x: 180, y: 420, v: 0 }];
  g.step(16);
  expect(g.score).toBe(0);
});

test('the product photo is used in the strip and the rules (55e); emoji only without a photo', async () => {
  await load({ image: '//cdn.shopify.com/s/files/lehenga.jpg' });
  const img = document.querySelector('.ccf-pw-strip .ccf-pw-photo');
  expect(img.getAttribute('src')).toBe('https://cdn.shopify.com/s/files/lehenga.jpg');
  expect(document.querySelector('.ccf-pw-ico').textContent).toBe('');
  btn('Play').click();
  expect(card().querySelector('.ccf-pw-rules .ccf-pw-photo')).not.toBeNull();
  expect(card().textContent).toContain('Catch it: +10');

  await load();
  expect(document.querySelector('.ccf-pw-strip .ccf-pw-photo')).toBeNull();
  expect(document.querySelector('.ccf-pw-ico').textContent).toBe('🥻');
});

test('liquid block: product pages only, no theme code edits', () => {
  const liquid = fs.readFileSync(path.join(EXT, 'blocks/play-win.liquid'), 'utf8');
  expect(liquid).toContain("{{ 'ccf-game.js' | asset_url }}");
  expect(liquid).toMatch(/"templates": \["product"\]/);
  expect(liquid).toContain('id="ccf-pw-root"');
  // The selected variant's photo (or the product photo) is passed to the game.
  expect(liquid).toMatch(/selected_or_first_available_variant\.featured_image \| default: product\.featured_image/);
  expect(liquid).toMatch(/data-product-image="\{\{ ccf_pw_img \| image_url: width: 160/);
});

test('honest shopper copy', () => {
  // The app's own name appears only in the theme-editor note for the seller.
  expect(SCRIPT.replace(/ShopiReachBoost AI/g, '')).not.toMatch(/guarantee|selling fast|only today|\bAI\b/i);
  expect(SCRIPT).toMatch(/unsubscribe anytime/i);
});

// ── Phase 83a: Spin the wheel ──────────────────────────────────────────────────────────────────────────────────
describe('Spin the wheel (phase 83a)', () => {
  const WHEEL = { ...CFG, game: 'wheel', duration: 0 };

  test('strip says "Spin to win"; the popup shows the wheel (no score board) with the prize slices', async () => {
    await load({ config: WHEEL });
    expect(strip().textContent).toContain('Spin to win · when you pay online');
    btn('Play').click();
    await flush();
    expect(document.querySelector('.ccf-pw-hud').style.display).toBe('none');
    expect(document.querySelector('.ccf-pw-canvas')).toBeNull();
    const svg = document.querySelector('.ccf-pw-wheel svg');
    expect(svg.getAttribute('aria-label')).toBe('Prize wheel: 5%, 7%, 10% off');
    expect([...svg.querySelectorAll('text')].map((t) => t.textContent).slice(0, 6)).toEqual(['5%', '7%', '5%', '10%', '5%', '7%']);
    expect(btn('Spin')).toBeTruthy();
  });

  test('Spin: starts a round, asks the server for the prize after the minimum time, lands and shows the win', async () => {
    await load({ config: WHEEL, reply: { '/finish': { ok: true, score: 0, percent: 10 } } });
    jest.useFakeTimers();
    btn('Play').click();
    btn('Spin').click();
    for (let i = 0; i < 12; i++) await Promise.resolve(); // let /start answer and the spin begin
    expect(calls.map((c) => c.path)).toEqual(['/start']);
    jest.advanceTimersByTime(2600);
    expect(calls.map((c) => c.path)).toEqual(['/start']); // not before the minimum time
    jest.advanceTimersByTime(200);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls.map((c) => c.path)).toEqual(['/start', '/finish']);
    for (let i = 0; i < 300; i++) { jest.advanceTimersByTime(16); await Promise.resolve(); }
    jest.advanceTimersByTime(700);
    expect(card().textContent).toContain('The wheel stopped on 10% off!');
    expect(card().textContent).toContain('Extra 10% off');
  });

  test('the product photo sits in the middle of the wheel', async () => {
    await load({ config: WHEEL, image: 'https://cdn.shopify.com/p.jpg' });
    btn('Play').click();
    await flush();
    expect(document.querySelector('.ccf-pw-wheel svg image').getAttribute('href')).toBe('https://cdn.shopify.com/p.jpg');
  });
});

// ── Phase 83b: Scratch card ────────────────────────────────────────────────────────────────────────────────────
describe('Scratch card (phase 83b)', () => {
  const SCRATCH = { ...CFG, game: 'scratch', duration: 0 };

  test('strip says "Scratch to win"; intro has Get my card; no score board', async () => {
    await load({ config: SCRATCH });
    expect(strip().textContent).toContain('Scratch to win · when you pay online');
    btn('Play').click();
    await flush();
    expect(document.querySelector('.ccf-pw-hud').style.display).toBe('none');
    expect(card().textContent).toContain('Every card wins.');
    expect(btn('Get my card')).toBeTruthy();
  });

  test('the prize under the foil is the server\'s; Reveal waits for it, then shows the win', async () => {
    await load({ config: SCRATCH, reply: { '/finish': { ok: true, score: 0, percent: 7 } } });
    jest.useFakeTimers();
    btn('Play').click();
    btn('Get my card').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(document.querySelector('.ccf-pw-sprize b').textContent).toBe('…');
    btn('Reveal').click(); // too early: waits for the server
    expect(document.querySelector('.ccf-pw-foil')).not.toBeNull();
    jest.advanceTimersByTime(2700);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls.map((c) => c.path)).toEqual(['/start', '/finish']);
    expect(document.querySelector('.ccf-pw-foil')).toBeNull(); // revealed once the prize arrived
    jest.advanceTimersByTime(1000);
    expect(card().textContent).toContain('You scratched 7% off!');
  });
});

// ── Phase 83 preview: the admin runs the real game in preview mode ─────────────────────────────────────────────
describe('preview mode (admin)', () => {
  async function loadDemo(cfg) {
    if (window.__ccfGame) window.__ccfGame.close();
    document.head.innerHTML = '';
    localStorage.clear();
    const attr = JSON.stringify(cfg).replace(/"/g, '&quot;');
    document.body.innerHTML = `<div id="ccf-pw-root" data-shop="preview" data-shop-name="Demo" data-demo="1" data-demo-open="1" data-demo-config="${attr}"></div>`;
    calls = [];
    global.fetch = jest.fn(() => Promise.reject(new Error('no network in preview')));
    window.eval(SCRIPT);
    await flush();
  }

  test('opens by itself, never calls the server or uses storage, and gives a sample code', async () => {
    await loadDemo({ game: 'wheel', item: 'tee', title: 'Play & win extra off', buttonText: 'Play', accentColor: '#F5C518', prizes: CFG.prizes, codeDays: 7 });
    expect(document.querySelector('.ccf-pw-box')).not.toBeNull(); // popup open
    expect(strip().textContent).toContain('Spin to win');
    jest.useFakeTimers();
    btn('Spin').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(2800);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    for (let i = 0; i < 300; i++) { jest.advanceTimersByTime(16); await Promise.resolve(); }
    jest.advanceTimersByTime(700);
    expect(card().textContent).toMatch(/The wheel stopped on (5|7|10)% off!/);
    document.querySelector('#ccf-pw-email').value = 'a@b.co';
    document.querySelector('.ccf-pw-consent input').checked = true;
    btn('Apply my discount').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(card().querySelector('.ccf-pw-code').style.display).toBe('none');
    const before = window.location.href;
    expect(card().textContent).toContain('Added to your cart (preview)');
    btn('Go to cart').click();
    expect(window.location.href).toBe(before);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });
});

// ── Phase 83c: Pick a gift box ─────────────────────────────────────────────────────────────────────────────────
describe('Pick a gift box (phase 83c)', () => {
  const GIFT = { ...CFG, game: 'gift', duration: 0 };

  test('strip says "Pick a box to win"; three boxes; picking one opens it with the server prize', async () => {
    await load({ config: GIFT, reply: { '/finish': { ok: true, score: 0, percent: 10 } } });
    expect(strip().textContent).toContain('Pick a box to win · when you pay online');
    jest.useFakeTimers();
    btn('Play').click();
    const boxes = [...document.querySelectorAll('.ccf-pw-gbox')];
    expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual(['Gift box 1', 'Gift box 2', 'Gift box 3']);
    boxes[1].click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(boxes.every((b) => b.disabled)).toBe(true);
    expect(boxes[1].classList.contains('is-pick')).toBe(true);
    expect(boxes[0].classList.contains('is-dim')).toBe(true);
    jest.advanceTimersByTime(2700);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls.map((c) => c.path)).toEqual(['/start', '/finish']);
    expect(boxes[1].textContent).toBe('10% off');
    expect(boxes[0].textContent).toBe('🎁'); // the other boxes stay closed
    jest.advanceTimersByTime(1200);
    expect(card().textContent).toContain('Your box had 10% off!');
  });
});

// ── Phase 115: Lantern pop ──
describe('Lantern pop (phase 115)', () => {
  const LANTERN = { ...CFG, game: 'lantern', duration: 0 };
  const RID = 'd'.repeat(32);
  async function startLantern(finish) {
    await load({ config: LANTERN, reply: { '/start': { ok: true, roundId: RID, game: 'lantern', duration: 0, playsLeft: 2 }, '/finish': finish } });
    btn('Play').click();
    jest.useFakeTimers();
    btn('Play').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    return window.__ccfGame.lantern;
  }

  test('strip and intro: "Pop a lantern to win", the seller\'s prizes, a night-sky board with no HUD', async () => {
    await load({ config: LANTERN });
    expect(strip().textContent).toContain('Pop a lantern to win · when you pay online');
    btn('Play').click();
    expect(card().textContent).toContain('Lantern');
    expect(card().textContent).toContain('Every lantern wins!');
    expect(card().textContent).toContain('5% off');
    expect(document.querySelector('canvas.ccf-pw-canvas.is-lantern')).not.toBeNull();
    expect(document.querySelector('.ccf-pw-hud').style.display).toBe('none');
    expect(window.__ccfGame.lantern.items).toHaveLength(5);
  });

  test('tapping a lantern (key 3) finishes the round; it opens with the server\'s prize and the win card shows', async () => {
    const lan = await startLantern({ ok: true, score: 0, percent: 10 });
    expect(calls[0].path).toBe('/start');
    expect(lan.st).toBe('rise');
    jest.advanceTimersByTime(1500);
    lan.items.forEach((l) => { l.y = 200; });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(lan.st).toBe('wait');
    expect(lan.pick).toBe(2);
    jest.advanceTimersByTime(2800);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls[1]).toMatchObject({ path: '/finish', body: { roundId: RID, score: 0 } });
    expect(lan.items[2].prize).toBe(10);
    expect(lan.items[2].open).toBeGreaterThan(0);
    jest.advanceTimersByTime(2000);
    expect(card().textContent).toContain('Your lantern had 10% off!');
    expect(card().textContent).toContain('Extra 10% off');
  });

  test('a lantern still below the sky cannot be picked; a second tap is ignored', async () => {
    const lan = await startLantern({ ok: true, score: 0, percent: 5 });
    lan.items[0].y = 600;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
    expect(lan.st).toBe('rise');
    lan.items[1].y = 200;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    expect(lan.pick).toBe(1);
  });
});

// ── Phase 83d: Find the product (cards) ────────────────────────────────────────────────────────────────────────
describe('Find the product (phase 83d)', () => {
  const CARDS = { ...CFG, game: 'cards', duration: 0, topPercent: 15, cardSmall: 3,
    levels: { easy: { percent: 5, swaps: 5 }, normal: { percent: 10, swaps: 7 }, hard: { percent: 15, swaps: 10 } } };

  test('intro: three levels with the seller\'s discounts; Play sends the chosen level', async () => {
    await load({ config: CARDS, reply: { '/start': { ok: true, roundId: 'a'.repeat(32), game: 'cards', level: 'hard', swaps: [[0, 1]], ms: 10, showMs: 10, playsLeft: 2 } } });
    expect(strip().textContent).toContain('Find the product · when you pay online');
    expect(strip().textContent).toContain('extra 15% off');
    btn('Play').click();
    await flush();
    const lv = [...document.querySelectorAll('.ccf-pw-lvl')];
    expect(lv.map((b) => b.textContent)).toEqual(['Easy5% off5 shuffles, slow', 'Normal10% off7 shuffles', 'Hard15% off10 shuffles, fast']);
    expect(lv[1].getAttribute('aria-checked')).toBe('true');
    lv[2].click();
    expect(btn('Play Hard')).toBeTruthy();
    btn('Play Hard').click();
    await flush();
    expect(calls[0]).toMatchObject({ path: '/start', body: { level: 'hard' } });
  });

  test('cards shuffle as the server planned; the pick (slot) is sent; the server\'s answer shows', async () => {
    await load({ config: CARDS, reply: {
      '/start': { ok: true, roundId: 'a'.repeat(32), game: 'cards', level: 'normal', swaps: [[0, 2]], ms: 10, showMs: 10, playsLeft: 2 },
      '/finish': { ok: true, score: 0, percent: 10, card: 'product', layout: ['none', 'small', 'product'] },
    } });
    jest.useFakeTimers();
    btn('Play').click();
    btn('Play Normal').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(10); // shown
    jest.advanceTimersByTime(700); // turned over
    jest.advanceTimersByTime(30); // one swap + done
    const cards = [...document.querySelectorAll('.ccf-pw-cc')];
    expect(cards.every((c) => c.classList.contains('is-pick'))).toBe(true);
    // swap [0,2]: the product card (element 0) is now in slot 2
    cards[0].click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls[1]).toMatchObject({ path: '/finish', body: { pick: 2 } });
    jest.advanceTimersByTime(3000);
    expect(card().textContent).toContain('You found the product card!');
    expect(card().textContent).toContain('Extra 10% off');
  });

  test('empty card: "So close" and Play again', async () => {
    await load({ config: CARDS, reply: {
      '/start': { ok: true, roundId: 'a'.repeat(32), game: 'cards', level: 'easy', swaps: [], ms: 10, showMs: 10, playsLeft: 1 },
      '/finish': { ok: true, score: 0, percent: 0, card: 'none', layout: ['product', 'small', 'none'] },
    } });
    jest.useFakeTimers();
    btn('Play').click();
    document.querySelectorAll('.ccf-pw-lvl')[0].click();
    btn('Play Easy').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(800);
    document.querySelectorAll('.ccf-pw-cc')[2].click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(3000);
    expect(card().textContent).toContain('The product was elsewhere.');
    expect(btn('Play again (1 left)')).toBeTruthy();
  });
});

// ── Phase 83f: Tap the product ─────────────────────────────────────────────────────────────────────────────────
describe('Tap the product (phase 83f)', () => {
  const TAP = { ...CFG, game: 'tap', duration: 20 };

  test('strip says 20-second game; score board stays; things pop up; taps score; the score goes to the server at the end', async () => {
    await load({ config: TAP, reply: { '/start': { ok: true, roundId: 'a'.repeat(32), game: 'tap', duration: 20, playsLeft: 2 }, '/finish': { ok: true, score: 10, percent: 0 } } });
    expect(strip().textContent).toContain('20-second game · when you pay online');
    btn('Play').click();
    await flush();
    expect(document.querySelector('.ccf-pw-hud').style.display).toBe('');
    expect(card().textContent).toContain('Tap it: +10');
    jest.useFakeTimers();
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.5); // always a product
    btn('Play').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(20);
    const pop = document.querySelector('.ccf-pw-pop.is-product');
    expect(pop).not.toBeNull();
    pop.click();
    expect(document.querySelector('.ccf-pw-hud b').textContent).toBe('10');
    jest.advanceTimersByTime(20000);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    spy.mockRestore();
    const fin = calls.find((c) => c.path === '/finish');
    expect(fin.body.score).toBe(10);
  });
});

// ── Phase 99: Fly the bag + the code goes into the cart by itself ───────────────────────────────────────────────
describe('auto-apply (phase 99)', () => {
  async function toCode(reply) {
    await load({ reply });
    btn('Play').click();
    btn('Play').click();
    await flush();
    window.__ccfGame.end(260);
    await flush();
    document.getElementById('ccf-pw-email').value = 'me@example.com';
    card().querySelector('input[type="checkbox"]').checked = true;
    btn('Apply my discount').click();
    await flush();
  }

  test('after the code is made it is added to the cart (Shopify /discount/CODE), no copying needed', async () => {
    await toCode();
    const d = calls.find((c) => c.path === '/discount');
    expect(d.url).toBe('/discount/PLAY-ABCD2345?redirect=%2Fcart');
    expect(d.opts).toMatchObject({ credentials: 'same-origin' });
    expect(card().textContent).toContain('Added to your cart');
    expect(btn('Go to cart')).toBeTruthy();
    expect(card().querySelector('.ccf-pw-code').style.display).toBe('none'); // no code shown when it is in the cart
  });

  test('phase 168: the cart already has an offer the code cannot join: says so and shows the code', async () => {
    await toCode({ cart: { item_count: 3, discount_codes: [{ code: 'play-abcd2345', applicable: false }] } });
    expect(card().textContent).toContain('Your cart already has another offer, and only one can be used');
    expect(card().textContent).not.toContain('Added to your cart');
    expect(card().querySelector('.ccf-pw-code').style.display).toBe('');
    expect(btn('Go to cart')).toBeTruthy();
  });

  test('phase 168: an empty cart is not a refusal', async () => {
    await toCode({ cart: { item_count: 0, discount_codes: [{ code: 'PLAY-ABCD2345', applicable: false }] } });
    expect(card().textContent).toContain('Added to your cart');
  });

  test('if adding fails, the Apply button stays', async () => {
    await toCode({ '/discount': false });
    expect(card().textContent).toMatch(/Tap .Apply to my cart., or use this code at checkout/);
    expect(card().querySelector('.ccf-pw-code').style.display).toBe(''); // the code shows only now
    expect(card().querySelector('code').textContent).toBe('PLAY-ABCD2345');
    expect(btn('Apply to my cart')).toBeTruthy();
    expect(btn('Go to cart')).toBeUndefined();
  });
});

describe('Pop & pick (phase 114)', () => {
  const POP = { ...CFG, game: 'pop', duration: 0, topPercent: 15, popPrizes: { two: 5, four: 10, six: 15 } };
  const RID = 'c'.repeat(32);
  async function startPop(finish) {
    await load({ config: POP, reply: { '/start': { ok: true, roundId: RID, game: 'pop', duration: 0, playsLeft: 2 }, '/finish': finish } });
    btn('Play').click();
    jest.useFakeTimers();
    btn('Play').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(2500); // 3-2-1
    return window.__ccfGame.pop;
  }
  // Aim at a product ball with a clear path, turn its left neighbour the same colour, and shoot that colour.
  function setUpShotAtProduct(pop) {
    let tgt = null;
    for (let r = 6; r >= 2 && !tgt; r--) pop.grid[r].forEach((b, c) => { if (!tgt && b && b.p) tgt = [r, c]; });
    const col = pop.grid[tgt[0]][tgt[1]].c;
    for (let r = tgt[0] + 1; r <= 12; r++) pop.grid[r] = pop.grid[r].map(() => null);
    pop.grid[tgt[0]][tgt[1] - 1].c = col;
    pop.ball = col;
    const x = 20 + tgt[1] * 32 + (tgt[0] % 2 ? 16 : 0);
    const y = 24 + tgt[0] * 16 * Math.sqrt(3);
    pop.aim = pop.ang = Math.atan2(446 - y, x - 180);
  }

  test('strip and intro: products → discount; HUD is PRODUCTS / DISCOUNT / SHOTS; a board with 6 product balls', async () => {
    await load({ config: POP });
    expect(strip().textContent).toContain('Play & win extra 15% off');
    expect(strip().textContent).toContain('Pop & pick · when you pay online');
    btn('Play').click();
    expect(card().textContent).toContain('2 products → 5%');
    expect(card().textContent).toContain('6 products → 15%');
    expect(document.querySelector('.ccf-pw-hud').textContent).toMatch(/PRODUCTS0\/6DISCOUNT0%SHOTS30/);
    expect(document.querySelector('canvas.ccf-pw-canvas.is-pop')).not.toBeNull();
    const pop = window.__ccfGame.pop;
    expect(pop.grid.flat().filter((b) => b && b.p)).toHaveLength(6);
  });

  test('a shot pops a group of 3+ with a product in it: the product is picked and a shot is used', async () => {
    const pop = await startPop({ ok: true, score: 0, percent: 0 });
    expect(pop.st).toBe('play');
    setUpShotAtProduct(pop);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(pop.shots).toBe(29);
    for (let i = 0; i < 80 && pop.fly; i++) jest.advanceTimersByTime(16);
    expect(pop.got).toBeGreaterThanOrEqual(1);
    expect(document.querySelector('.ccf-pw-hud').textContent).toContain('SHOTS29');
  });

  test('swap trades the ball in the shooter with the next one', async () => {
    const pop = await startPop({ ok: true, score: 0, percent: 0 });
    pop.ball = 0; pop.next = 2;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }));
    expect([pop.ball, pop.next]).toEqual([2, 0]);
  });

  test('picking the last product ends the game: the board clears and the count goes to the server', async () => {
    const pop = await startPop({ ok: true, score: 6, percent: 15 });
    pop.got = 5;
    setUpShotAtProduct(pop);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    for (let i = 0; i < 80 && pop.st === 'play'; i++) jest.advanceTimersByTime(16);
    expect(pop.st).toBe('over');
    expect(pop.grid.flat().filter(Boolean)).toHaveLength(0);
    for (let i = 0; i < 120 && calls.length < 2; i++) { jest.advanceTimersByTime(16); await Promise.resolve(); }
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls[1].path).toBe('/finish');
    expect(calls[1].body.score).toBeGreaterThanOrEqual(6);
    expect(card().textContent).toContain('You picked all 6 products!');
    expect(card().textContent).toContain('Extra 15% off');
  });

  test('out of shots with no product: no prize, try again', async () => {
    const pop = await startPop({ ok: true, score: 0, percent: 0 });
    pop.shots = 1;
    pop.aim = pop.ang = 0.5;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    for (let i = 0; i < 200 && calls.length < 2; i++) { jest.advanceTimersByTime(16); await Promise.resolve(); }
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls[1]).toMatchObject({ path: '/finish', body: { roundId: RID } });
    expect(card().textContent).toContain('Products picked');
    expect(card().textContent).toContain('Pick 2 products for 5% off.');
  });
});

describe('Deliver the order (phase 113)', () => {
  const TRUCK = { ...CFG, game: 'truck', duration: 0, topPercent: 15, truckPrizes: { first: 5, half: 10, warehouse: 15 } };
  const RID = 'b'.repeat(32);
  async function startTruck(finish) {
    await load({ config: TRUCK, reply: { '/start': { ok: true, roundId: RID, game: 'truck', duration: 0, playsLeft: 2 }, '/finish': finish } });
    btn('Play').click();
    jest.useFakeTimers();
    btn('Play').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    jest.advanceTimersByTime(2500); // 3-2-1
    return window.__ccfGame.truck;
  }

  test('strip and intro: the 3 stops with the seller\'s discounts; HUD is DELIVERED / DISCOUNT / STARS; ◀ ▶ buttons', async () => {
    await load({ config: TRUCK });
    expect(strip().textContent).toContain('Play & win extra 15% off');
    expect(strip().textContent).toContain('Deliver your order · when you pay online');
    btn('Play').click();
    expect(card().textContent).toContain('Deliver the');
    expect(card().textContent).toContain('First stop → 5%');
    expect(card().textContent).toContain('Half way → 10%');
    expect(card().textContent).toContain('Warehouse → 15%');
    expect(document.querySelector('.ccf-pw-hud').textContent).toMatch(/DELIVERED0%DISCOUNT0%STARS0/);
    expect(document.querySelector('canvas.ccf-pw-canvas.is-truck')).not.toBeNull();
    expect(document.querySelectorAll('.ccf-pw-padbtn')).toHaveLength(2);
  });

  test('steering: buttons, arrow keys and the pointer move the truck between the 3 lanes', async () => {
    const truck = await startTruck({ ok: true, score: 0, percent: 0 });
    expect(truck.st).toBe('play');
    expect(truck.lane).toBe(1);
    document.querySelector('[aria-label="Move left"]').dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(truck.lane).toBe(0);
    document.querySelector('[aria-label="Move left"]').dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(truck.lane).toBe(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(truck.lane).toBe(1);
    const cv = document.querySelector('canvas.ccf-pw-canvas');
    cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 480 });
    const mv = new Event('pointermove', { bubbles: true }); mv.clientX = 350;
    cv.dispatchEvent(mv);
    expect(truck.lane).toBe(2);
  });

  test('a star counts; a gift box gives a shield that saves one crash', async () => {
    const truck = await startTruck({ ok: true, score: 0, percent: 0 });
    truck.items.push({ kind: 'star', lane: truck.lane, y: 360 });
    jest.advanceTimersByTime(16);
    expect(truck.stars).toBe(1);
    expect(document.querySelector('.ccf-pw-hud').textContent).toContain('STARS1');
    truck.items.push({ kind: 'gift', lane: truck.lane, y: 360 });
    jest.advanceTimersByTime(16);
    expect(truck.shield).toBe(true);
    truck.cars.push({ lane: truck.lane, x: truck.x, y: 372, bike: false, v: 0, col: '#000' });
    jest.advanceTimersByTime(16);
    expect(truck.shield).toBe(false);
    expect(truck.st).toBe('play');
  });

  test('a crash after half way sends the progress; the server reply decides the win', async () => {
    const truck = await startTruck({ ok: true, score: 60, percent: 10 });
    truck.dist = 5200 * 0.6;
    truck.cars = [];
    truck.items = [];
    truck.cars.push({ lane: truck.lane, x: truck.x, y: 372, bike: true, v: 0, col: '#000' });
    jest.advanceTimersByTime(16);
    expect(truck.st).toBe('over');
    jest.advanceTimersByTime(700);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls[1]).toMatchObject({ path: '/finish', body: { roundId: RID, score: 60 } });
    expect(card().textContent).toContain('half way');
    expect(card().textContent).toContain('Extra 10% off');
  });

  test('a crash before the first stop: no prize, try again', async () => {
    const truck = await startTruck({ ok: true, score: 5, percent: 0 });
    truck.cars.push({ lane: truck.lane, x: truck.x, y: 372, bike: false, v: 0, col: '#000' });
    jest.advanceTimersByTime(16);
    jest.advanceTimersByTime(700);
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(card().textContent).toContain('Crash! You delivered');
    expect(card().textContent).toContain('Reach the first stop for 5% off.');
  });
});

describe('Fly the bag (phase 99)', () => {
  const FLY = {
    ...CFG, game: 'fly', duration: 0, topPercent: 20,
    flyPrizes: [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }, { gaps: 15, percent: 15 }, { gaps: 20, percent: 20 }],
  };

  test('strip and intro: gaps → discount levels; HUD is GAPS / DISCOUNT on a canvas board', async () => {
    await load({ config: FLY });
    expect(strip().textContent).toContain('Play & win extra 20% off');
    expect(strip().textContent).toContain('Fly the bag · when you pay online');
    btn('Play').click();
    expect(card().textContent).toContain('Fly the bag');
    expect(card().textContent).toContain('5 gaps → 5%');
    expect(card().textContent).toContain('20 gaps → 20%');
    expect(document.querySelector('.ccf-pw-hud').textContent).toMatch(/GAPS0DISCOUNT0%/);
    expect(document.querySelector('canvas.ccf-pw-canvas.is-fly')).not.toBeNull();
  });

  test('round: start on the server; the bag waits for the first tap; with no more taps it falls and the gaps go to the server', async () => {
    await load({ config: FLY, reply: { '/start': { ok: true, roundId: 'a'.repeat(32), game: 'fly', duration: 0, playsLeft: 2 }, '/finish': { ok: true, score: 0, percent: 0 } } });
    btn('Play').click();
    jest.useFakeTimers();
    btn('Play').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls[0].path).toBe('/start');
    jest.advanceTimersByTime(2500); // 3-2-1
    const fly = window.__ccfGame.fly;
    expect(fly.st).toBe('wait');
    const y0 = fly.y;
    for (let i = 0; i < 60; i++) jest.advanceTimersByTime(16);
    expect(fly.st).toBe('wait'); // floats, does not fall
    expect(Math.abs(fly.y - y0)).toBeLessThan(14);
    document.querySelector('canvas.ccf-pw-canvas').dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(fly.st).toBe('play');
    for (let i = 0; i < 400 && fly.st === 'play'; i++) jest.advanceTimersByTime(16);
    expect(fly.st).toBe('over');
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(calls[1]).toMatchObject({ path: '/finish', body: { roundId: 'a'.repeat(32), score: 0 } });
    expect(card().textContent).toContain('Gaps passed');
    expect(card().textContent).toContain('Pass 5 gaps for 5% off');
  });

  test('a win says how many gaps; play again aims at the next level', async () => {
    await load({ config: FLY, reply: { '/finish': { ok: true, score: 12, percent: 10 }, '/claim': { ok: true, code: 'PLAY-ABCD2345', percent: 10, reused: false } } });
    btn('Play').click();
    btn('Play').click();
    await flush();
    window.__ccfGame.end(12);
    await flush();
    expect(card().textContent).toContain('You passed 12 gaps!');
    expect(card().textContent).toContain('Extra 10% off');
    document.getElementById('ccf-pw-email').value = 'me@example.com';
    card().querySelector('input[type="checkbox"]').checked = true;
    btn('Apply my discount').click();
    await flush();
    expect(btn('Play again for 15% off')).toBeTruthy();
  });
});
