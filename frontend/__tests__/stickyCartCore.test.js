/**
 * Phase 95 — sticky add to cart drawing code: the store's copy and the admin preview's copy are
 * identical, and the markup / styles follow the seller's settings.
 */
const fs = require('fs');
const path = require('path');
const CORE = require('../lib/stickyCartCore');

const ASSET = path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-sticky-atc.js');
const LIB = path.join(__dirname, '../lib/stickyCartCore.js');
const block = (src) => src.slice(src.indexOf('/* CCF-STICKY-CORE START'), src.indexOf('/* CCF-STICKY-CORE END */'));

const BASE = {
  devices: 'both', showWhen: 'scroll', desktopPosition: 'bottom', mobileLayout: 'bar', action: 'cart',
  buttonStyle: 'solid', buttonShape: 'pill', barTheme: 'light', colorMode: 'custom', attention: 'none',
  shineSpeed: 'normal', appear: 'slide', savingsFormat: 'percent', showImage: true, showTitle: true,
  showPrice: true, showComparePrice: true, showSavings: true, showVariant: true, showQuantity: true,
  showIcon: true, shine: true, buttonText: 'Add to cart', soldOutText: 'Sold out', subtext: '',
  attentionEvery: 6, buttonColor: '#1A73E8', buttonTextColor: '#FFFFFF', gradientTo: '',
};
const P = {
  title: 'Kurta <b>', image: 'https://cdn/x.jpg', price: '₹999', compare: '₹1,499', saving: { percent: 33, amount: '₹500' },
  available: true, variants: [{ id: 1, title: 'S', available: true }, { id: 2, title: 'M', available: false }], variantId: 1, qty: 1,
};

test('the store script carries exactly the same drawing code as the admin preview', () => {
  const a = block(fs.readFileSync(ASSET, 'utf8'));
  const b = block(fs.readFileSync(LIB, 'utf8'));
  expect(a.length).toBeGreaterThan(1000);
  expect(a).toBe(b);
});

describe('html', () => {
  test('desktop: photo, escaped name, prices, savings, sizes, quantity and the button', () => {
    const h = CORE.html(BASE, P, { mobile: false });
    expect(h).toContain('ccfsa--bottom');
    expect(h).toContain('Kurta &lt;b&gt;');
    expect(h).toContain('<s>₹1,499</s>');
    expect(h).toContain('Save 33%');
    expect(h).toContain('data-ccfsa-var');
    expect(h).toContain('M — sold out');
    expect(h).toContain('data-ccfsa-q="1"');
    expect(h).toContain('ccfsa-b--solid ccfsa-s--pill ccfsa-fx-shine');
  });

  test('mobile: no sizes or quantity; button-only layout puts the price on the button', () => {
    const h = CORE.html(BASE, P, { mobile: true });
    expect(h).toContain('ccfsa--m');
    expect(h).not.toContain('data-ccfsa-var');
    expect(h).not.toContain('data-ccfsa-q');
    const b = CORE.html({ ...BASE, mobileLayout: 'button' }, P, { mobile: true });
    expect(b).toContain('Add to cart · ₹999');
    expect(b).not.toContain('ccfsa-img');
  });

  test('sold out: disabled button with the sold-out words', () => {
    const h = CORE.html(BASE, { ...P, available: false }, { mobile: true });
    expect(h).toMatch(/data-ccfsa-add disabled/);
    expect(h).toContain('Sold out');
  });

  test('top position, fade, attention move and savings in money', () => {
    const h = CORE.html({ ...BASE, desktopPosition: 'top', appear: 'fade', attention: 'bounce', savingsFormat: 'amount', shine: false }, P, { mobile: false, on: true });
    expect(h).toContain('ccfsa--top');
    expect(h).toContain('ccfsa--fade');
    expect(h).toContain('is-on');
    expect(h).toContain('ccfsa-fx-bounce');
    expect(h).not.toContain('ccfsa-fx-shine');
    expect(h).toContain('Save ₹500');
  });
});

describe('css and colours', () => {
  test('theme mode uses the store colour with readable text', () => {
    const k = CORE.colors({ ...BASE, colorMode: 'theme' }, '#F5D90A');
    expect(k.c).toBe('#F5D90A');
    expect(k.t).toBe('#111111');
  });

  test('custom colours and the gradient end', () => {
    expect(CORE.colors({ ...BASE, gradientTo: '#FF0080' }).c2).toBe('#FF0080');
    expect(CORE.colors(BASE).c).toBe('#1A73E8');
  });

  test('shine speed and repeat time reach the CSS; reduced motion turns movement off', () => {
    const c = CORE.css({ ...BASE, shineSpeed: 'fast', attentionEvery: 9 }, '');
    expect(c).toContain('ccfsa-shine 1.8s');
    expect(c).toContain('ccfsa-shake 9s');
    expect(c).toContain('prefers-reduced-motion:reduce');
  });

  test('saving figures', () => {
    expect(CORE.saving(99900, 149900)).toEqual({ percent: 33, amountMinor: 50000 });
    expect(CORE.saving(99900, null)).toBeNull();
    expect(CORE.saving(99900, 99900)).toBeNull();
  });
});
