'use strict';

/**
 * Phase 162: utils/prepaidButton.js, the one drawing code for the prepaid offer (COD form + admin preview):
 * looks, styles, movement, colours, words, amount, and that nothing a seller typed reaches CSS or HTML.
 */

const fs = require('fs');
const path = require('path');
const B = require('../utils/prepaidButton');
const { sanitizeSettings, publicSettings, DEFAULTS } = require('../utils/prepaidOffer');

const BASE = { enabled: true, discountType: 'percent', value: 10, maxDiscount: 0, minOrder: 0, heading: 'Pay online and save', buttonText: 'Pay online', accentColor: '#4F46E5' };
const styled = (over = {}) => ({ ...DEFAULTS, ...BASE, ...over });
const words = (s) => B.texts(s, { saving: '₹150', now: '₹1,349', was: '₹1,499' });
const { attention: MOVES, buttonStyle: STYLES } = B.CHOICES;

it('the admin preview uses the very same file', () => {
  const copy = path.join(__dirname, '../../frontend/lib/prepaidButton.js');
  expect(fs.readFileSync(copy, 'utf8')).toBe(fs.readFileSync(path.join(__dirname, '../utils/prepaidButton.js'), 'utf8'));
});

describe('ready-made looks', () => {
  it('eight, each with a different style or movement, and each passes the server checks unchanged', () => {
    expect(B.LOOKS.map((l) => l.id)).toEqual(['solid', 'gradient', 'glow', 'glass', 'outline', 'raised', 'tint', 'dark']);
    for (const l of B.LOOKS) {
      const r = sanitizeSettings(styled(l.values));
      expect(r.ok).toBe(true);
      expect(r.settings).toMatchObject(l.values);
    }
  });
  it('the text on every look is easy to read (contrast 4.5 or more)', () => {
    for (const l of B.LOOKS) {
      const k = B.colors(l.values);
      const behind = k.light ? ['#FFFFFF'] : [k.c].concat(k.two && l.values.buttonStyle === 'gradient' ? [k.c2] : []);
      for (const c of behind) expect(B.contrast(k.text, c)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('styles and movement', () => {
  it.each(STYLES)('style %s: its own class on the button, and CSS for it', (buttonStyle) => {
    const s = styled({ buttonStyle });
    expect(B.html(s, words(s))).toContain(`class="ccf-pp-btn ccf-pp-b--${buttonStyle} ccf-pp-s--rounded ccf-pp-z--normal"`);
    expect(B.css(s)).toContain(`.ccf-pp-btn.ccf-pp-b--${buttonStyle} {`);
  });

  it.each(MOVES.filter((m) => m !== 'none'))('movement %s: only for people who allow motion, never while disabled', (attention) => {
    const s = styled({ attention, attentionEvery: 9 });
    const css = B.css(s);
    const at = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(at).toBeGreaterThan(0);
    expect(css.slice(0, at)).not.toMatch(/animation|@keyframes/); // nothing moves outside it
    const moving = css.slice(at).split('\n').filter((l) => l.includes('animation:'));
    expect(moving.length).toBeGreaterThan(0);
    for (const line of moving) {
      expect(line).toContain(`.ccf-pp-fx--${attention}:not(:disabled)`);
      expect(line).toMatch(/ 9s (ease-in-out|linear) /);
    }
    expect(css).toContain(`@keyframes ccf-pp-${attention} {`);
    expect(B.buttonHtml(s, words(s))).toContain(`ccf-pp-fx--${attention}`);
  });

  it('a movement keeps its speed: only the rest after it gets longer', () => {
    const end = (attentionEvery) => Number(/0%.*?([\d.]+)%, 100%/.exec(B.css(styled({ attention: 'shine', attentionEvery })))[1]) * attentionEvery;
    expect(end(3)).toBeCloseTo(110, 0);
    expect(end(20)).toBeCloseTo(110, 0);
  });

  it('"None" does not move at all', () => {
    const s = styled({ attention: 'none' });
    expect(B.css(s)).not.toMatch(/animation|@keyframes/);
    expect(B.buttonHtml(s, words(s))).not.toContain('ccf-pp-fx');
  });

  it('icon, price and badge on and off; shape and size', () => {
    const on = styled({ buttonIcon: 'gift', buttonShape: 'pill', buttonSize: 'large' });
    expect(B.html(on, words(on))).toContain(B.ICONS.gift);
    expect(B.html(on, words(on))).toMatch(/ccf-pp-s--pill ccf-pp-z--large/);
    expect(B.html(on, words(on))).toContain('Save ₹150');
    const off = styled({ showBadge: false, showPrice: false });
    const h = B.html(off, words(off));
    expect(h).not.toContain('ccf-pp-badge');
    expect(h).not.toContain('ccf-pp-was');
    expect(h).toContain('<span class="ccf-pp-main" id="ccf-pp-main">Pay online</span>');
  });

  it('the line under the heading starts at the left edge; a store that never styled the offer keeps the old place', () => {
    const s = styled();
    const h = B.html(s, words(s));
    expect(h.indexOf('ccf-pp-sub--full')).toBeGreaterThan(h.indexOf('ccf-pp-badge'));
    expect(h).toMatch(/<\/div>\s*<span class="ccf-pp-sub ccf-pp-sub--full">/); // after the icon row, not beside the icon
    const old = B.html({ ...BASE }, words(s));
    expect(old).toMatch(/<\/div>\n {10}<span class="ccf-pp-sub">Pay now/);
    expect(old).not.toMatch(/--full|--mid/);
  });

  it('"Button only": no card, heading or lines around it; the saving sits on the button', () => {
    const s = styled({ layout: 'button', heading: 'Never shown' });
    const h = B.html(s, words(s));
    expect(h).toContain('class="ccf-pp ccf-pp--bare ccf-pp--tag"');
    expect(h).not.toMatch(/Never shown|ccf-pp-top|ccf-pp-sub|ccf-pp-secure/);
    expect(h).toMatch(/<button[^>]*>.*<span class="ccf-pp-badge ccf-pp-badge--on" id="ccf-pp-badge">Save ₹150<\/span>.*<\/button>/);
    expect(h).toContain('id="ccf-pp-err"'); // a failed checkout can still say why
    expect(h).toContain('or pay with Cash on Delivery');
    expect(B.html({ ...s, showBadge: false }, words(s))).not.toContain('ccf-pp-badge');
    expect(B.html({ ...BASE, layout: 'button' }, words(s))).toContain('ccf-pp-top'); // never styled: always the card
  });

  it('the preview is a picture: no button to press and no ids', () => {
    const s = styled({ attention: 'border' });
    const h = B.html(s, words(s), { preview: true });
    expect(h).not.toMatch(/<button| id="/);
  });
});

describe('colours', () => {
  it('automatic text: dark on a light colour, white on a dark one, and the seller can choose', () => {
    expect(B.colors(styled({ accentColor: '#FFEE00' })).text).toBe('#111827');
    expect(B.colors(styled({ accentColor: '#111827' })).text).toBe('#ffffff');
    expect(B.colors(styled({ accentColor: '#111827', buttonTextColor: '#FFEE00' })).text).toBe('#FFEE00');
  });
  it('light styles: the colour as text is darkened until it reads', () => {
    for (const buttonStyle of ['outline', 'glass', 'tint']) {
      expect(B.contrast(B.colors(styled({ buttonStyle, accentColor: '#FFEE00' })).text, '#FFFFFF')).toBeGreaterThan(4.5);
    }
  });
});

describe('nothing typed or stored can become CSS or HTML', () => {
  const EVIL = [
    '</style><script>alert(1)</script>', '"><img src=x onerror=alert(1)>', '#000;} body{display:none', 'url(https://evil.example)',
    'expression(alert(1))', '#12345', '#GGGGGG', 'red', '__proto__', 'constructor', {}, [], ['solid'], 7, NaN, null,
  ];
  const STYLE_FIELDS = [...Object.keys(B.CHOICES), ...Object.keys(B.FLAGS), 'gradientTo', 'buttonTextColor', 'attentionEvery'];

  it('every style field refuses it (server check)', () => {
    for (const k of STYLE_FIELDS) {
      for (const v of EVIL) {
        const emptyColour = v === null || (Array.isArray(v) && !v.length); // no colour = automatic
        const r = sanitizeSettings(styled({ [k]: v }));
        if (emptyColour && (k === 'gradientTo' || k === 'buttonTextColor')) expect(r.settings[k]).toBe('');
        else if (!(k === 'attentionEvery' && v === 7)) expect([k, v, r.ok]).toEqual([k, v, false]);
      }
    }
  });

  it('put straight into the database, it is replaced by the default before anything is drawn', () => {
    const clean = styled();
    for (const k of [...STYLE_FIELDS, 'accentColor']) {
      for (const v of EVIL.filter((x) => !(k === 'attentionEvery' && (x === 7 || x === null)))) {
        const s = publicSettings({ ...styled(), [k]: v });
        expect(s[k]).toEqual(clean[k]);
        if (k === 'buttonStyle' && !v) continue; // no style = a store from before this phase
        const raw = { ...styled(), [k]: v }; // even without the settings step
        expect(B.css(raw) + B.html(raw, words(clean))).toBe(B.css(clean) + B.html(clean, words(clean)));
      }
    }
  });

  it('texts: tags and control characters go, only {saving} may be used, and the HTML is escaped', () => {
    const r = sanitizeSettings(styled({ heading: 'Save <b>{saving}</b>\u202E now', buttonText: 'Pay\u0000 online, save {saving}', badgeText: '-{saving} "off"' }));
    expect(r.settings).toMatchObject({ heading: 'Save b{saving}/b now', buttonText: 'Pay online, save {saving}', badgeText: '-{saving} "off"' });
    for (const k of ['heading', 'buttonText', 'badgeText']) {
      expect(sanitizeSettings(styled({ [k]: 'Only {stock} left' })).ok).toBe(false);
      expect(sanitizeSettings(styled({ [k]: '  <>  ' })).ok).toBe(false);
    }
    expect(sanitizeSettings(styled({ badgeText: 'x'.repeat(31) })).ok).toBe(false);
    const s = styled({ heading: '<img src=x onerror=1>', buttonText: '"><script>', badgeText: "'&{saving}" });
    const h = B.html(s, words(s));
    expect(h).toContain('&lt;img src=x onerror=1&gt;');
    expect(h).toContain('&quot;&gt;&lt;script&gt;');
    expect(h).toContain('&#39;&amp;₹150');
    expect(h).not.toMatch(/<img|<script/);
  });

  it('the saving is written in as plain text, whatever the money looks like', () => {
    expect(B.texts({ heading: 'Save {saving}, yes {saving}', buttonText: 'Pay' }, { saving: '$&$1', now: 'n', was: 'w' }).head).toBe('Save $&$1, yes $&$1');
  });
});

describe('settings saved before this phase', () => {
  it('need nothing: the defaults are the old look', () => {
    const s = publicSettings({ ...BASE });
    expect(s).toMatchObject({ ...BASE, ...B.DEFAULTS });
    expect(B.buttonClass(BASE)).toBe('ccf-pp-btn'); // no style class: the plain rules from before
    expect(B.css(null)).toBe(B.css(BASE));
    expect(B.css(BASE)).not.toMatch(/animation|@keyframes/);
  });
  it('an admin page from before this phase can still save, and does not wipe the style', () => {
    const r = sanitizeSettings({ ...BASE });
    expect(r).toEqual({ ok: true, settings: BASE });
  });
});

describe('amount', () => {
  const pct = (value, over = {}) => ({ discountType: 'percent', value, maxDiscount: 0, minOrder: 0, ...over });
  it('up to 90 percent; 91 is refused', () => {
    expect(sanitizeSettings({ ...BASE, value: 90 }).ok).toBe(true);
    expect(sanitizeSettings({ ...BASE, value: 91 })).toEqual({ ok: false, error: 'The discount must be a whole number from 1 to 90%.' });
    expect(B.amount(pct(90), 1000)).toBe(900);
    expect(B.amount(pct(90, { maxDiscount: 250 }), 1000)).toBe(250);
  });
  it('never makes an order free: at least 1 always stays to pay, or there is no offer', () => {
    const offers = [pct(90), pct(50), pct(1), { discountType: 'fixed', value: 1 }, { discountType: 'fixed', value: 499 }, { discountType: 'fixed', value: 100000 }];
    for (const s of offers) {
      for (let cents = 1; cents <= 130000; cents += 97) {
        const sub = cents / 100;
        const a = B.amount(s, sub);
        if (a === 0) continue;
        expect(a).toBeGreaterThanOrEqual(1);
        expect(Math.round((sub - a) * 100)).toBeGreaterThanOrEqual(100);
        if (s.discountType === 'percent') expect(a).toBeLessThanOrEqual((sub * s.value) / 100 + 1e-9);
      }
    }
  });
  it.each([0, -5, NaN, Infinity, undefined, null, 'abc'])('no offer for an order of %p', (sub) => {
    expect(B.amount(pct(10), sub)).toBe(0);
  });
});
