/**
 * @jest-environment jsdom
 *
 * The offer popup never opens over a cart drawer (seen live 2026-12-15): after Add to cart, the
 * "Taps Add to cart" moment opened the popup on top of the app's "Buy more, save more" drawer and
 * its dark layer hid the drawer's Checkout button.
 */
'use strict';

const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '../..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'extensions/cartncodform-embed/assets/ccf-push.js'), 'utf8');

function boot(behaviour) {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="ccf-embed-root" data-shop="t.myshopify.com"></div>' +
    '<form action="/cart/add" method="post"><input type="hidden" name="id" value="1"><button type="submit" name="add">Add to cart</button></form>';
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  window.__ccf_test = {};
  window.ShopifyAnalytics = { meta: { page: { pageType: 'product' } } };
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  const t = window.__ccf_test;
  t.setDiscountConfig({
    emailDiscount: { enabled: true, percentage: 15 }, pushDiscount: { enabled: false, percentage: 0 },
    phoneDiscount: { enabled: false, percentage: 0 }, bothDiscount: { enabled: false, percentage: 0 },
    whatsappCapture: { enabled: false }, birthdayCapture: { popup: { enabled: false } },
  });
  t.setPopupConfig({ styleId: 'offer_clean', behaviour });
  return t;
}
const open = () => !!document.getElementById('ccf-push-prompt');
const close = () => { ['ccf-push-prompt', 'ccf-overlay'].forEach((id) => { const e = document.getElementById(id); if (e) e.remove(); }); };
const tapAdd = () => document.querySelector('[name="add"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
// The app's own drawer (ccf-bxgy-cart.js): its markup is in the page only while it is open.
const openAppDrawer = () => {
  const root = document.createElement('div');
  root.setAttribute('data-ccf-bxgy', '');
  root.innerHTML = '<div class="ccfbx-back" data-close></div><aside class="ccfbx" role="dialog">Checkout</aside>';
  document.body.appendChild(root);
};
// A theme drawer (Dawn's <cart-drawer>) at a given place on screen.
const themeDrawer = (rect, style = '') => {
  const el = document.createElement('cart-drawer');
  el.setAttribute('style', style);
  el.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height });
  document.body.appendChild(el);
  return el;
};

let fetchMock;
beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  window.Notification = { permission: 'default' };
  fetchMock = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
  global.fetch = fetchMock;
  jest.useFakeTimers();
});
afterEach(() => { jest.useRealTimers(); });

describe('Add to cart moment and cart drawers', () => {
  test('tap Add to cart, the app drawer opens: no popup over it', () => {
    const t = boot({ land: false, product: false });
    t.startMoments();
    tapAdd();
    openAppDrawer();
    jest.advanceTimersByTime(5000);
    expect(open()).toBe(false);
  });

  test('tap Add to cart with no drawer: the popup still opens, after a short wait', () => {
    const t = boot({ land: false, product: false });
    t.startMoments();
    tapAdd();
    expect(open()).toBe(false);
    jest.advanceTimersByTime(3100);
    expect(open()).toBe(true);
  });

  test('an add made by fetch waits for the request, then skips when a theme drawer is open', async () => {
    const t = boot({ land: false, product: false });
    t.startMoments();
    themeDrawer({ left: 624, top: 0, width: 400, height: 800 });
    await window.fetch('/cart/add.js', { method: 'POST', body: JSON.stringify({ id: 1, quantity: 1 }) });
    await Promise.resolve();
    jest.advanceTimersByTime(5000);
    expect(open()).toBe(false);
  });

  test('a closed theme drawer (hidden, or parked off screen) does not count', async () => {
    let t = boot({ land: false, product: false });
    t.startMoments();
    themeDrawer({ left: 624, top: 0, width: 400, height: 800 }, 'visibility:hidden');
    await window.fetch('/cart/add.js', { method: 'POST', body: JSON.stringify({ id: 1, quantity: 1 }) });
    await Promise.resolve();
    jest.advanceTimersByTime(1300);
    expect(open()).toBe(true);

    sessionStorage.clear();
    t = boot({ land: false, product: false });
    t.startMoments();
    themeDrawer({ left: 1024, top: 0, width: 400, height: 800 });
    expect(t.moment('cart')).toBe(true);
    close();

    sessionStorage.clear();
    t = boot({ land: false, product: false });
    themeDrawer({ left: 0, top: 0, width: 1024, height: 800 }, 'opacity:0'); // invisible overlay
    expect(t.moment('cart')).toBe(true);
  });

  test('a drawer dialog inside a size-less wrapper counts (the test store\'s Horizon)', () => {
    const t = boot({ land: false, product: false });
    const wrap = document.createElement('theme-drawer');
    wrap.id = 'cart-drawer';
    wrap.style.display = 'contents';
    wrap.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
    const dlg = document.createElement('dialog');
    dlg.setAttribute('open', '');
    dlg.getBoundingClientRect = () => ({ left: 544, top: 0, width: 480, height: 800, right: 1024, bottom: 800 });
    wrap.appendChild(dlg);
    document.body.appendChild(wrap);
    expect(t.moment('cart')).toBe(false);
    dlg.style.display = 'none'; // closed
    expect(t.moment('cart')).toBe(true);
  });

  test('a small cart icon is not a drawer', () => {
    const t = boot({ land: false, product: false });
    const icon = document.createElement('a');
    icon.id = 'cart-drawer-toggle';
    icon.getBoundingClientRect = () => ({ left: 900, top: 10, width: 40, height: 40, right: 940, bottom: 50 });
    document.body.appendChild(icon);
    expect(t.moment('cart')).toBe(true);
  });

  test('no moment opens the popup while a drawer is open', () => {
    const t = boot({ land: false, exit: true });
    openAppDrawer();
    expect(t.moment('cart')).toBe(false);
    expect(t.moment('exit')).toBe(false);
    document.querySelector('[data-ccf-bxgy]').innerHTML = ''; // drawer closed
    expect(t.moment('exit')).toBe(true);
  });

  test('the cart-add hooks wait instead of opening the popup on the tap', () => {
    // Only the waiting helper opens the Add to cart moment; the tap and the fetch hook go through it.
    expect((SCRIPT.match(/ccfMoment\('cart'\)/g) || []).length).toBe(1);
    expect(SCRIPT).toMatch(/function ccfCartMoment\(ms\) \{[\s\S]{0,400}ccfMoment\('cart'\)/);
    expect(SCRIPT).toMatch(/fetchPromise\.then\(function \(\) \{ ccfCartMoment\(CCF_CART_AFTER_ADD_MS\); \}/);
  });
});
