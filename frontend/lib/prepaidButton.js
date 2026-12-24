'use strict';

/**
 * Phase 162: how the "Pay online and save" offer looks and moves, its words, and its discount rule.
 * One drawing code for the COD form shoppers see (routes/proxy.js) and the seller's live preview
 * (frontend/lib/prepaidButton.js is a copy of this file: run `npm run sync:prepaid` in frontend/ after a
 * change; __tests__/prepaidButton.test.js fails when the two differ).
 *
 * Plain ES5, no dependencies. `amount` and `texts` are also sent to the shopper's page as they are written
 * here, so they may use only their arguments.
 * Nothing the seller typed reaches CSS or HTML unchecked: clean() keeps fixed choices and #RRGGBB colours,
 * esc() escapes the words.
 */

var HEX = /^#[0-9a-fA-F]{6}$/;

// Every choice the seller has. The first value is the default, and together they are the look from before
// phase 162. Names follow utils/stickyCart.js.
var CHOICES = {
  layout: ['card', 'button'], // the whole card, or only the button
  buttonStyle: ['solid', 'gradient', 'glow', 'glass', 'outline', 'raised', 'tint'],
  buttonShape: ['rounded', 'pill', 'square'],
  buttonSize: ['normal', 'small', 'large'],
  buttonIcon: ['none', 'phone', 'card', 'bolt', 'gift', 'percent'],
  attention: ['none', 'shine', 'pulse', 'bounce', 'shake', 'heartbeat', 'gradient', 'border'],
  position: ['top', 'bottom'], // top of the form, or just above the Place order button
};
var FLAGS = { showPrice: true, showBadge: true };
var EVERY = { def: 6, min: 3, max: 20 }; // seconds between two movements
var BADGE_TEXT = 'Save {saving}';
var ACCENT = '#4F46E5';
// The COD form's font, so the preview's text is as wide as the shopper's.
var FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** The style settings of a store that never styled the button. '' = automatic colour. */
var DEFAULTS = {
  layout: 'card',
  buttonStyle: 'solid', buttonShape: 'rounded', buttonSize: 'normal', gradientTo: '', buttonTextColor: '',
  buttonIcon: 'none', showPrice: true, showBadge: true, badgeText: BADGE_TEXT,
  attention: 'none', attentionEvery: EVERY.def, position: 'top',
};

function look(id, label, buttonStyle, accentColor, gradientTo, over) {
  var v = {
    buttonStyle: buttonStyle, buttonShape: 'rounded', buttonSize: 'normal', accentColor: accentColor, gradientTo: gradientTo,
    buttonTextColor: '', buttonIcon: 'none', attention: 'none', attentionEvery: EVERY.def,
  };
  for (var k in over) v[k] = over[k];
  return { id: id, label: label, values: v };
}

/** Ready-made looks: one tap fills in the button settings. Words, badge, position and discount stay. */
var LOOKS = [
  look('solid', 'Solid', 'solid', ACCENT, '', {}),
  look('gradient', 'Gradient', 'gradient', '#7C3AED', '#DB2777', { buttonShape: 'pill', buttonIcon: 'bolt', attention: 'gradient' }),
  look('glow', 'Glow', 'glow', '#15803D', '', { buttonShape: 'pill', buttonIcon: 'phone', attention: 'pulse' }),
  look('glass', 'Glass', 'glass', '#2563EB', '#7C3AED', { buttonShape: 'pill', buttonIcon: 'card', attention: 'shine' }),
  look('outline', 'Outline', 'outline', '#0F766E', '#F59E0B', { attention: 'border' }),
  look('raised', '3D raised', 'raised', '#C2410C', '', { buttonIcon: 'gift', attention: 'bounce' }),
  look('tint', 'Soft tint', 'tint', '#BE185D', '', { buttonIcon: 'percent' }),
  look('dark', 'Dark shine', 'solid', '#111827', '', { buttonShape: 'pill', buttonIcon: 'bolt', attention: 'shine' }),
];

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** The style settings with anything missing or not allowed replaced by its default. */
function clean(s) {
  var src = s || {};
  var out = {};
  Object.keys(CHOICES).forEach(function (k) { out[k] = CHOICES[k].indexOf(src[k]) === -1 ? CHOICES[k][0] : src[k]; });
  Object.keys(FLAGS).forEach(function (k) { out[k] = typeof src[k] === 'boolean' ? src[k] : FLAGS[k]; });
  out.accentColor = HEX.test(src.accentColor) ? src.accentColor : ACCENT;
  out.gradientTo = HEX.test(src.gradientTo) ? src.gradientTo : '';
  out.buttonTextColor = HEX.test(src.buttonTextColor) ? src.buttonTextColor : '';
  out.badgeText = typeof src.badgeText === 'string' && src.badgeText ? src.badgeText : BADGE_TEXT;
  var n = Number(src.attentionEvery);
  out.attentionEvery = Math.floor(n) === n && n >= EVERY.min && n <= EVERY.max ? n : EVERY.def;
  return out;
}

// ── Colours ─────────────────────────────────────────────────────────────────────────────────────────

function rgb(hex) {
  var n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, alpha) { return 'rgba(' + rgb(hex).join(', ') + ', ' + alpha + ')'; }
function mix(a, b, part) { // part 0 = a, 1 = b
  var x = rgb(a), y = rgb(b);
  return '#' + x.map(function (v, i) { return ('0' + Math.round(v + (y[i] - v) * part).toString(16)).slice(-2); }).join('').toUpperCase();
}
function luminance(hex) {
  var c = rgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  var x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// Text on one filled colour: dark on a light colour, white otherwise (the rule from before phase 162).
function textOn(hex) {
  var c = rgb(hex);
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 > 0.6 ? '#111827' : '#ffffff';
}
// Text that must read on two colours and everything between them.
function textOnBoth(a, b) {
  var all = [a, mix(a, b, 0.5), b];
  var worst = function (t) { return Math.min.apply(null, all.map(function (c) { return contrast(t, c); })); };
  return worst('#ffffff') >= worst('#111827') ? '#ffffff' : '#111827';
}
// The colour itself as text on a light button: darkened until it reads.
function ink(hex) {
  var c = hex;
  for (var i = 0; i < 12 && contrast(c, mix('#FFFFFF', hex, 0.16)) < 4.6; i++) c = mix(c, '#000000', 0.12);
  return c;
}

/** Which of the seller's colours a style uses, and the automatic ones: { c, c2, text, light, two }. */
function colors(settings) {
  var s = clean(settings);
  var c = s.accentColor;
  var light = s.buttonStyle === 'glass' || s.buttonStyle === 'outline' || s.buttonStyle === 'tint';
  var c2 = s.gradientTo || mix(c, textOn(c) === '#ffffff' ? '#FFFFFF' : '#000000', 0.28);
  var blend = !light && (s.buttonStyle === 'gradient' || s.attention === 'gradient');
  var auto = light ? ink(c) : (blend ? textOnBoth(c, c2) : textOn(c));
  return {
    c: c, c2: c2, light: light, text: s.buttonTextColor || auto, autoText: auto,
    two: s.buttonStyle === 'gradient' || s.buttonStyle === 'glass' || s.attention === 'gradient' || s.attention === 'border',
  };
}

/** Inline custom properties for one offer box (every value is a checked colour). */
function vars(settings) {
  var k = colors(settings);
  return [
    '--pp-c:' + k.c, '--pp-c2:' + k.c2, '--pp-t:' + k.text, '--pp-d:' + mix(k.c, '#000000', 0.35),
    '--pp-edge:' + rgba(k.c, 0.35), '--pp-bg:' + rgba(k.c, 0.05), '--pp-soft:' + rgba(k.c, 0.12),
    '--pp-tint:' + rgba(k.c, 0.14), '--pp-halo:' + rgba(k.c, 0.55), '--pp-g:' + rgba(k.c2, 0.24),
    '--pp-m1:' + (k.light ? mix('#FFFFFF', k.c, 0.1) : k.c), '--pp-m2:' + (k.light ? mix('#FFFFFF', k.c2, 0.38) : k.c2),
    '--pp-ray:' + (k.light ? rgba(k.c, 0.3) : 'rgba(255, 255, 255, 0.5)'),
  ].join(';');
}

// ── Styles ──────────────────────────────────────────────────────────────────────────────────────────

// Each movement: its length in seconds, and what it does as [part of the movement 0..1, CSS]. After it the
// button rests until the next one, so "every 6 s" and "every 20 s" move at the same speed.
var MOVES = {
  shine: { on: '::before', len: 1.1, steps: [[0, 'background-position:130% 0'], [1, 'background-position:-60% 0']] },
  pulse: { on: '::after', len: 1.3, steps: [[0, 'opacity:1;box-shadow:0 0 0 0 var(--pp-halo)'], [0.75, 'opacity:1;box-shadow:0 0 0 11px rgba(0, 0, 0, 0)'], [1, 'opacity:0;box-shadow:0 0 0 0 rgba(0, 0, 0, 0)']] },
  bounce: { on: '', len: 1, steps: [[0, 'transform:none'], [0.25, 'transform:translateY(-8px)'], [0.5, 'transform:none'], [0.7, 'transform:translateY(-4px)'], [1, 'transform:none']] },
  shake: { on: '', len: 0.7, steps: [[0, 'transform:none'], [0.15, 'transform:translateX(-5px)'], [0.35, 'transform:translateX(5px)'], [0.55, 'transform:translateX(-4px)'], [0.75, 'transform:translateX(3px)'], [1, 'transform:none']] },
  heartbeat: { on: '', len: 1.1, steps: [[0, 'transform:none'], [0.2, 'transform:scale(1.04)'], [0.4, 'transform:none'], [0.6, 'transform:scale(1.04)'], [1, 'transform:none']] },
  gradient: { on: '', len: 2.8, steps: [[0, 'background-position:0% 50%'], [0.5, 'background-position:100% 50%'], [1, 'background-position:0% 50%']] },
  border: { on: ' .ccf-pp-fx', len: 2.6, steps: [[0, 'opacity:0'], [0.12, 'opacity:1'], [0.85, 'opacity:1'], [1, 'opacity:0']] },
};
function frames(name, every, len, steps) {
  return '@keyframes ' + name + ' { ' + steps.map(function (st, i) {
    var at = Math.round((st[0] * len * 10000) / every) / 100 + '%';
    return at + (i === steps.length - 1 ? ', 100%' : '') + ' { ' + st[1] + ' }';
  }).join(' ') + ' }';
}

/** The movement the seller picked. Off for people who turned motion off, and while the button is disabled. */
function moveCss(s) {
  var m = MOVES[s.attention];
  if (!m) return '';
  var every = s.attentionEvery;
  var btn = '.ccf-pp .ccf-pp-btn.ccf-pp-fx--' + s.attention + ':not(:disabled)';
  var run = 'ccf-pp-' + s.attention + ' ' + every + 's ease-in-out .6s infinite';
  var css = '  @media (prefers-reduced-motion: no-preference) {\n';
  if (s.attention === 'shine') {
    css += '    ' + btn + '::before { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;'
      + ' background: linear-gradient(105deg, transparent 38%, var(--pp-ray) 50%, transparent 62%) no-repeat 130% 0 / 220% 100%; }\n';
  }
  if (s.attention === 'pulse') css += '    ' + btn + '::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; opacity: 0; }\n';
  if (s.attention === 'gradient') css += '    ' + btn + ' { background: linear-gradient(100deg, var(--pp-m1), var(--pp-m2), var(--pp-m1)) 0% 50% / 200% 100%; }\n';
  if (s.attention === 'border') {
    css += '    ' + btn + ' .ccf-pp-fx::before { animation: ccf-pp-turn ' + every + 's linear .6s infinite; }\n'
      + '    ' + frames('ccf-pp-turn', every, m.len, [[0, 'transform:rotate(0deg)'], [1, 'transform:rotate(540deg)']]) + '\n';
  }
  return css + '    ' + btn + m.on + ' { animation: ' + run + '; }\n'
    + '    ' + frames('ccf-pp-' + s.attention, every, m.len, m.steps) + '\n  }\n';
}

/**
 * All CSS of the offer box, scoped under .ccf-pp. The colours come from vars() on the box itself, so one
 * sheet draws every style (the seller's looks list shows eight at once).
 */
function css(settings) {
  return '  .ccf-pp { border: 1px solid var(--pp-edge); background: var(--pp-bg); border-radius: 12px; padding: 14px; margin: 0; }\n'
    + '  .ccf-pp[hidden], .ccf-pp-or[hidden], .ccf-pp-err[hidden] { display: none; }\n'
    + '  .ccf-pp-top { display: flex; align-items: flex-start; gap: 10px; }\n'
    + '  .ccf-pp-icon { flex: 0 0 auto; width: 34px; height: 34px; border-radius: 9px; display: flex; align-items: center; justify-content: center;\n'
    + '    background: var(--pp-soft); color: var(--pp-c); }\n'
    + '  .ccf-pp-copy { flex: 1 1 auto; min-width: 0; }\n'
    + '  .ccf-pp-title { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }\n'
    + '  .ccf-pp-head { font-size: 15px; font-weight: 700; color: #18181b; line-height: 1.3; }\n'
    + '  .ccf-pp-sub { display: block; font-size: 12.5px; color: #52525b; margin-top: 2px; line-height: 1.45; }\n'
    // Styled offers: the line starts at the box's left edge, not beside the icon with an empty strip under it.
    + '  .ccf-pp-top--mid { align-items: center; }\n'
    + '  .ccf-pp-sub--full { margin-top: 8px; text-wrap: pretty; }\n'
    + '  .ccf-pp-badge { flex: 0 0 auto; background: #dcfce7; color: #166534; font-size: 12px; font-weight: 700; border-radius: 999px;\n'
    + '    padding: 4px 9px; white-space: nowrap; line-height: 1.3; }\n'
    + '  .ccf-pp .ccf-pp-btn { --pp-r: 10px; position: relative; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px;\n'
    + '    width: 100%; margin-top: 12px; min-height: 46px; padding: 0 14px; border: 0; border-radius: var(--pp-r); font-family: inherit; font-size: 15px; font-weight: 700;\n'
    + '    line-height: normal; letter-spacing: normal; text-align: center; cursor: pointer; transition: filter .15s ease; background: var(--pp-c); color: var(--pp-t); }\n'
    + '  .ccf-pp .ccf-pp-btn:hover:not(:disabled) { filter: brightness(1.06); }\n'
    + '  .ccf-pp .ccf-pp-btn:disabled { opacity: .75; cursor: default; }\n'
    + '  .ccf-pp-was { font-weight: 500; font-size: 13px; opacity: .75; }\n'
    + '  .ccf-pp-main, .ccf-pp-was, .ccf-pp-load, .ccf-pp-bi { position: relative; z-index: 1; }\n'
    + '  .ccf-pp-main, .ccf-pp-load { min-width: 0; }\n'
    + '  .ccf-pp-line { display: contents; }\n'
    // Styled buttons: a long text or price wraps cleanly (the old price goes under it) and never touches the edge.
    + '  .ccf-pp .ccf-pp-btn[class*="ccf-pp-b--"] { flex-wrap: wrap; gap: 2px 8px; padding: 8px 14px; }\n'
    + '  .ccf-pp-btn[class*="ccf-pp-b--"]:not([aria-busy="true"]) .ccf-pp-line { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; text-wrap: balance; }\n'
    + '  .ccf-pp-bi { flex: 0 0 auto; width: 18px; height: 18px; }\n'
    + '  .ccf-pp-load, .ccf-pp-btn[aria-busy="true"] > * { display: none; }\n'
    + '  .ccf-pp-btn[aria-busy="true"] > .ccf-pp-load { display: inline; }\n'
    // Only the button: no card around it; the saving sits on the button's top edge
    + '  .ccf-pp.ccf-pp--bare { border: 0; background: none; padding: 0; }\n'
    + '  .ccf-pp.ccf-pp--bare .ccf-pp-btn { margin-top: 0; }\n'
    + '  .ccf-pp.ccf-pp--tag .ccf-pp-btn { padding-top: 12px; }\n' // the text stays clear of the badge
    + '  .ccf-pp-badge.ccf-pp-badge--on { position: absolute; top: -13px; right: 14px; z-index: 2; box-sizing: border-box; max-width: calc(100% - 28px);\n'
    + '    overflow: hidden; text-overflow: ellipsis; padding: 3px 9px; box-shadow: 0 0 0 2px #fff; }\n'
    // Shape and size
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-s--pill { --pp-r: 999px; }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-s--square { --pp-r: 2px; }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-z--small { min-height: 40px; font-size: 14px; }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-z--large { min-height: 56px; font-size: 17px; }\n'
    // Styles
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--solid { background: var(--pp-c); }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--gradient { background: linear-gradient(100deg, var(--pp-c), var(--pp-c2)); }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--glow { background: var(--pp-c); box-shadow: 0 6px 20px -2px var(--pp-halo); }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--glass { border: 1px solid var(--pp-edge); -webkit-backdrop-filter: blur(8px) saturate(160%); backdrop-filter: blur(8px) saturate(160%);\n'
    + '    background: linear-gradient(180deg, rgba(255, 255, 255, .8) 0%, rgba(255, 255, 255, .3) 46%, rgba(255, 255, 255, .04) 54%, rgba(255, 255, 255, .34) 100%), linear-gradient(100deg, var(--pp-tint), var(--pp-g));\n'
    + '    box-shadow: inset 0 1px 0 rgba(255, 255, 255, .95), 0 8px 18px -10px var(--pp-halo); }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--outline { background: #fff; box-shadow: inset 0 0 0 2px var(--pp-c); }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--raised { background: var(--pp-c); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .28), 0 4px 0 var(--pp-d), 0 9px 14px -4px rgba(0, 0, 0, .32); margin-bottom: 14px; }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--raised:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 1px 0 var(--pp-d); }\n'
    + '  .ccf-pp .ccf-pp-btn.ccf-pp-b--tint { background: var(--pp-tint); }\n'
    // Glowing border: a light that runs round the outside of the button
    + '  .ccf-pp-fx { position: absolute; inset: -5px; padding: 3px; border-radius: calc(var(--pp-r) + 5px); overflow: hidden; pointer-events: none; opacity: 0;\n'
    + '    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;\n'
    + '    mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; }\n'
    + '  .ccf-pp-fx::before { content: ""; position: absolute; left: 50%; top: 50%; width: 120%; padding-top: 120%; margin: -60% 0 0 -60%;\n'
    + '    background: conic-gradient(transparent 0 8%, var(--pp-c2) 30%, var(--pp-c) 46%, transparent 50% 58%, var(--pp-c2) 80%, var(--pp-c) 96%, transparent 100%); }\n'
    // Around the button
    + '  .ccf-pp-secure { display: flex; align-items: center; justify-content: center; gap: 5px; margin-top: 8px; font-size: 11.5px; color: #71717a; }\n'
    + '  .ccf-pp-err { font-size: 12.5px; color: #dc2626; margin-top: 8px; text-align: center; }\n'
    + '  .ccf-pp-or { display: flex; align-items: center; gap: 10px; color: #71717a; font-size: 12px; margin: 16px 0 0; }\n'
    + '  .ccf-pp-or::before, .ccf-pp-or::after { content: ""; flex: 1; height: 1px; background: #e4e4e7; }\n'
    + '  .ccf-pp-or + form label:first-child { margin-top: 10px; }\n'
    + '  .ccf-pp-or--gap { margin-bottom: 16px; }\n'
    + '  .ccf-pp-low { margin-top: 20px; }\n'
    + moveCss(clean(settings));
}

// ── Words and markup ────────────────────────────────────────────────────────────────────────────────

/** What the offer says. m: the money already written out, { saving, now, was }. Sent to the page as it is. */
function texts(s, m) {
  var fill = function (t) { return String(t == null ? '' : t).split('{saving}').join(m.saving); };
  return {
    head: fill(s.heading),
    badge: s.showBadge === false ? '' : fill(s.badgeText || 'Save {saving}'),
    main: fill(s.buttonText) + (s.showPrice === false ? '' : ' \u00b7 ' + m.now),
    was: s.showPrice === false ? '' : m.was
  };
}

/**
 * The saving on an order of `subtotal` (after quantity discounts); 0 = no offer. The only discount rule: the
 * server, the form and the preview all use it. Rounded down, so never more than the settings allow. At least 1
 * always stays to pay: no order is ever free, and card and UPI payments need 1 or more. Sent to the page as it is.
 */
function amount(s, subtotal) {
  var sub = Number(subtotal);
  if (!(sub > 0) || sub === Infinity || sub < Number(s.minOrder || 0)) return 0;
  var a = s.discountType === 'fixed' ? Number(s.value) : (sub * Number(s.value)) / 100;
  if (s.discountType === 'percent' && Number(s.maxDiscount) > 0) a = Math.min(a, Number(s.maxDiscount));
  a = Math.floor(a * 100 + 1e-6) / 100;
  return a >= 1 && Math.round((sub - a) * 100) >= 100 ? a : 0;
}

var SVG = '<svg class="ccf-pp-bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
var ICONS = {
  phone: SVG + '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18.5h2"/><path d="M9.5 10.5l2 2 3.5-4"/></svg>',
  card: SVG + '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/></svg>',
  bolt: SVG + '<path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z" fill="currentColor"/></svg>',
  gift: SVG + '<rect x="3" y="8" width="18" height="4.5" rx="1"/><path d="M5 12.5V21h14v-8.5"/><path d="M12 8v13"/><path d="M12 8H8.5a2.5 2.5 0 1 1 0-5C11 3 12 8 12 8zM12 8h3.5a2.5 2.5 0 1 0 0-5C13 3 12 8 12 8z"/></svg>',
  percent: SVG + '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.6"/><circle cx="17" cy="17" r="2.6"/></svg>',
};

/** Class names of the button. A store that never styled it keeps the plain button from before. */
function buttonClass(settings) {
  if (!settings || !settings.buttonStyle) return 'ccf-pp-btn';
  var s = clean(settings);
  return 'ccf-pp-btn ccf-pp-b--' + s.buttonStyle + ' ccf-pp-s--' + s.buttonShape + ' ccf-pp-z--' + s.buttonSize
    + (s.attention === 'none' ? '' : ' ccf-pp-fx--' + s.attention);
}

// Only the button, without the card. A store that never styled the offer always has the card.
function isBare(settings) { return !!(settings && settings.buttonStyle) && clean(settings).layout === 'button'; }

/** The button. t: texts() or nothing (the form's script fills it in). preview: a picture of it, nothing to press. */
function buttonHtml(settings, t, preview) {
  var s = clean(settings);
  var x = t || { main: '', was: '' };
  var id = function (name) { return preview ? '' : ' id="ccf-pp-' + name + '"'; };
  return (preview ? '<span' : '<button type="button"') + ' class="' + buttonClass(settings) + '"' + id('btn') + '>'
    + (s.attention === 'border' ? '<span class="ccf-pp-fx" aria-hidden="true"></span>' : '')
    + '<span class="ccf-pp-line">' + (ICONS[s.buttonIcon] || '')
    + '<span class="ccf-pp-main"' + id('main') + '>' + esc(x.main) + '</span></span>'
    + (s.showPrice ? '<s class="ccf-pp-was"' + id('was') + '>' + esc(x.was) + '</s>' : '')
    + (isBare(settings) && s.showBadge ? '<span class="ccf-pp-badge ccf-pp-badge--on"' + id('badge') + '>' + esc(x.badge) + '</span>' : '')
    + '<span class="ccf-pp-load">Opening secure checkout\u2026</span>' + (preview ? '</span>' : '</button>');
}

/** The whole offer box with the line under it. o: { hidden, preview }. */
function html(settings, t, o) {
  var s = clean(settings);
  var x = t || { head: '', badge: '' };
  var opt = o || {};
  var id = function (name) { return opt.preview ? '' : ' id="ccf-pp' + name + '"'; };
  // A store that never styled the offer keeps the line beside the icon, as before phase 162.
  var full = !!(settings && settings.buttonStyle);
  var bare = isBare(settings);
  var sub = '<span class="ccf-pp-sub' + (full ? ' ccf-pp-sub--full' : '') + '">Pay now by UPI, card or wallet. No cash needed at delivery.</span>\n';
  // Above the Place order button it needs its own space on top.
  return (s.position === 'bottom' ? '<div class="ccf-pp-low">' : '') + '<div class="ccf-pp' + (bare ? ' ccf-pp--bare' + (s.showBadge ? ' ccf-pp--tag' : '') : '') + '"' + id('') + ' style="' + vars(settings) + '"' + (opt.hidden ? ' hidden' : '') + '>\n'
    + (bare ? '' : '      <div class="ccf-pp-top' + (full ? ' ccf-pp-top--mid' : '') + '">\n'
    + '        <span class="ccf-pp-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/></svg></span>\n'
    + '        <div class="ccf-pp-copy">\n'
    + '          <div class="ccf-pp-title"><strong class="ccf-pp-head"' + id('-head') + '>' + esc(x.head) + '</strong>'
    + (s.showBadge ? '<span class="ccf-pp-badge"' + id('-badge') + '>' + esc(x.badge) + '</span>' : '') + '</div>\n'
    + (full ? '' : '          ' + sub)
    + '        </div>\n'
    + '      </div>\n'
    + (full ? '      ' + sub : ''))
    + '      ' + buttonHtml(settings, t, opt.preview) + '\n'
    + (bare ? '' : '      <div class="ccf-pp-secure"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>Secure checkout by Shopify</div>\n')
    + (opt.preview ? '' : '      <div class="ccf-pp-err" id="ccf-pp-err" role="alert" hidden></div>\n')
    + '    </div>\n'
    + '    <div class="ccf-pp-or' + (full && s.position === 'top' ? ' ccf-pp-or--gap' : '') + '"' + id('-or') + (opt.hidden ? ' hidden' : '') + '>or pay with Cash on Delivery</div>' + (s.position === 'bottom' ? '</div>' : '');
}

module.exports = {
  CHOICES: CHOICES, FLAGS: FLAGS, EVERY: EVERY, DEFAULTS: DEFAULTS, LOOKS: LOOKS, ICONS: ICONS, HEX: HEX, FONT: FONT,
  clean: clean, colors: colors, contrast: contrast, vars: vars, css: css, buttonClass: buttonClass, buttonHtml: buttonHtml,
  html: html, texts: texts, amount: amount,
};
