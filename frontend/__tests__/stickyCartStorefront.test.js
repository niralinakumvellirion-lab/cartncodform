/**
 * Phase 95 — the storefront sticky bar (ccf-sticky-atc.js) in jsdom: shows after the theme's button
 * scrolls away, follows the variant, and adds through the theme's own button.
 */
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-sticky-atc.js'), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));

const PRODUCT = {
  title: 'Kurta', featured_image: '//cdn.shopify.com/k.jpg',
  variants: [
    { id: 11, title: 'S', price: 99900, compare_at_price: 149900, available: true },
    { id: 12, title: 'M', price: 109900, compare_at_price: null, available: true },
  ],
};
const SETTINGS = {
  devices: 'both', showWhen: 'scroll', desktopPosition: 'bottom', mobileLayout: 'bar', action: 'cart',
  buttonStyle: 'gradient', buttonShape: 'pill', barTheme: 'light', colorMode: 'custom', attention: 'pulse',
  shineSpeed: 'normal', appear: 'slide', savingsFormat: 'percent', showImage: true, showTitle: true,
  showPrice: true, showComparePrice: true, showSavings: true, showVariant: true, showQuantity: true,
  showIcon: true, shine: true, buttonText: 'Grab it now', soldOutText: 'Sold out', subtext: '',
  attentionEvery: 6, buttonColor: '#1A73E8', buttonTextColor: '#FFFFFF', gradientTo: '',
};

let ioCallback;
let submitClicks;

async function boot(settings, enabled = true) {
  jest.resetModules();
  delete window.__ccfSticky;
  window.sessionStorage.clear();
  document.head.innerHTML = '';
  document.body.innerHTML = `
    <main><form action="/cart/add" method="post">
      <input type="hidden" name="id" value="11">
      <input name="quantity" value="1">
      <button type="submit" name="add">Add to cart</button>
    </form></main>
    <div id="ccf-sticky-root" data-shop="demo.myshopify.com" data-handle="kurta" hidden></div>`;
  submitClicks = [];
  const btn = document.querySelector('[name="add"]');
  Object.defineProperty(btn, 'offsetParent', { get: () => document.body, configurable: true });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    const f = btn.form;
    submitClicks.push({ id: f.querySelector('[name="id"]').value, quantity: f.querySelector('[name="quantity"]').value });
  });
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  window.IntersectionObserver = function (cb) { ioCallback = cb; this.observe = () => {}; this.disconnect = () => {}; };
  global.fetch = jest.fn((url) => {
    if (String(url).indexOf('/apps/cartncodform/sticky-cart/config') === 0) {
      return Promise.resolve({ json: () => Promise.resolve(enabled ? { ok: true, enabled: true, settings } : { ok: true, enabled: false }) });
    }
    if (String(url).indexOf('/products/kurta.js') === 0) return Promise.resolve({ json: () => Promise.resolve(PRODUCT) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
  // eslint-disable-next-line no-eval
  window.eval(SRC);
  for (let i = 0; i < 6; i++) await flush();
}

const bar = () => document.querySelector('#ccfsa-host .ccfsa');

test('off: nothing is drawn', async () => {
  await boot(SETTINGS, false);
  expect(bar()).toBeNull();
});

test('hidden while the theme button is on screen, shown once it scrolls away', async () => {
  await boot(SETTINGS);
  expect(bar()).not.toBeNull();
  expect(bar().getAttribute('aria-hidden')).toBe('true');
  ioCallback([{ isIntersecting: false, boundingClientRect: { top: -40 } }]);
  await new Promise((r) => setTimeout(r, 20));
  expect(bar().classList.contains('is-on')).toBe(true);
  expect(bar().getAttribute('aria-hidden')).toBeNull();
  ioCallback([{ isIntersecting: true, boundingClientRect: { top: 200 } }]);
  expect(bar().classList.contains('is-on')).toBe(false);
});

test('draws the seller design: gradient, shine, pulse, their words and the saving', async () => {
  await boot(SETTINGS);
  const b = document.querySelector('[data-ccfsa-add]');
  expect(b.className).toContain('ccfsa-b--gradient');
  expect(b.className).toContain('ccfsa-fx-shine');
  expect(b.className).toContain('ccfsa-fx-pulse');
  expect(b.textContent).toContain('Grab it now');
  expect(bar().textContent).toContain('Save 33%');
  expect(document.getElementById('ccfsa-style').textContent).toContain('--c:#1A73E8');
});

test('adds through the theme button with the chosen size and quantity', async () => {
  await boot(SETTINGS);
  const sel = document.querySelector('[data-ccfsa-var]');
  sel.value = '12';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('[data-ccfsa-q="1"]').click();
  document.querySelector('[data-ccfsa-q="1"]').click();
  document.querySelector('[data-ccfsa-add]').click();
  expect(submitClicks).toEqual([{ id: '12', quantity: '3' }]);
});

test('follows the size picked on the page', async () => {
  await boot(SETTINGS);
  document.querySelector('form [name="id"]').value = '12';
  document.querySelector('form').dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 100));
  expect(document.querySelector('[data-ccfsa-var]').value).toBe('12');
  expect(bar().textContent).not.toContain('Save 33%');
});

test('buy now: adds straight to the cart, not through the theme button', async () => {
  await boot({ ...SETTINGS, action: 'checkout' });
  document.querySelector('[data-ccfsa-add]').click();
  for (let i = 0; i < 4; i++) await flush();
  const call = global.fetch.mock.calls.find((c) => c[0] === '/cart/add.js');
  expect(JSON.parse(call[1].body)).toEqual({ items: [{ id: 11, quantity: 1 }] });
  expect(submitClicks).toEqual([]);
});

test('phones only: nothing on a computer', async () => {
  await boot({ ...SETTINGS, devices: 'mobile' });
  expect(bar()).toBeNull();
});

// Found on a new store: the quantity offer box draws after the bar has started, hides the theme's button and
// brings its own. The bar kept watching the hidden one and never showed.
test('the offer box replaces the theme button: the bar follows the new one', async () => {
  await boot(SETTINGS);
  const watching = []; // the scripts of earlier tests still listen too, so keep them all
  window.IntersectionObserver = function (cb) { this.observe = (el) => watching.push({ el, cb }); this.disconnect = () => {}; };
  Object.defineProperty(document.querySelector('[name="add"]'), 'offsetParent', { get: () => null, configurable: true });
  const cta = document.createElement('button');
  cta.className = 'ccf-qt-cta';
  Object.defineProperty(cta, 'offsetParent', { get: () => document.body });
  document.querySelector('main').appendChild(cta);
  await new Promise((r) => setTimeout(r, 200));
  expect(watching.length).toBeGreaterThan(0);
  watching.forEach(({ el, cb }) => {
    expect(el).toBe(cta);
    cb([{ isIntersecting: false, boundingClientRect: { top: -40 } }]);
  });
  await new Promise((r) => setTimeout(r, 20));
  expect(bar().classList.contains('is-on')).toBe(true);
});

// Found on the new store: the theme's fixed header covered the button, and the bar still counted it as on screen.
test('a button under the theme header counts as scrolled away', async () => {
  let options;
  await boot(SETTINGS);
  window.IntersectionObserver = function (cb, o) { ioCallback = cb; options = o; this.observe = () => {}; this.disconnect = () => {}; };
  const btn = document.querySelector('[name="add"]');
  const next = btn.cloneNode(true);
  Object.defineProperty(next, 'offsetParent', { get: () => document.body });
  btn.replaceWith(next);
  await new Promise((r) => setTimeout(r, 200));
  expect(options.rootMargin).toBe('-64px 0px 0px 0px');
  ioCallback([{ isIntersecting: false, boundingClientRect: { top: 12 } }]);
  await new Promise((r) => setTimeout(r, 20));
  expect(bar().classList.contains('is-on')).toBe(true);
  // Below the screen (not reached yet) is not "scrolled away".
  ioCallback([{ isIntersecting: false, boundingClientRect: { top: 1400 } }]);
  expect(bar().classList.contains('is-on')).toBe(false);
});

// Shopify's own bar for logged-in owners covered ours, so a seller checking the shop never saw it.
test('sits above the bar Shopify shows to the store owner', async () => {
  await boot(SETTINGS);
  expect(bar().style.bottom).toBe('');
  const own = document.createElement('div');
  own.id = 'PBarNextFrameWrapper';
  Object.defineProperty(own, 'offsetHeight', { get: () => 68 });
  document.body.appendChild(own);
  await new Promise((r) => setTimeout(r, 200));
  expect(bar().style.bottom).toBe('68px');
});
