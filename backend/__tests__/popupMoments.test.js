/**
 * @jest-environment jsdom
 *
 * Phase 109c — the seller picks when the popup shows ("When to show the popup").
 */
'use strict';

const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '../..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'extensions/cartncodform-embed/assets/ccf-push.js'), 'utf8');
const { normalizeBehaviour, DEFAULT_BEHAVIOUR } = require('../utils/popupBehaviour');

function boot(behaviour, pageType = 'home') {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="ccf-embed-root" data-shop="t.myshopify.com"></div>';
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  window.__ccf_test = {};
  window.ShopifyAnalytics = { meta: { page: { pageType } } };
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
const $ = (id) => document.getElementById(id);
const open = () => !!$('ccf-push-prompt');
const close = () => { ['ccf-push-prompt', 'ccf-overlay'].forEach((id) => { const e = $(id); if (e) e.remove(); }); };

beforeAll(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.Notification = { permission: 'default' }; jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

describe('backend settings', () => {
  test('missing or bad values fall back to the defaults', () => {
    expect(normalizeBehaviour(undefined)).toEqual({ ...DEFAULT_BEHAVIOUR });
    const b = normalizeBehaviour({ land: false, landDelay: 7, product: 'yes', repeat: 'always', maxPerVisit: '5', exit: true });
    expect(b.land).toBe(false);
    expect(b.landDelay).toBe(3);
    expect(b.product).toBe(true);
    expect(b.repeat).toBe('next');
    expect(b.maxPerVisit).toBe(5);
    expect(b.exit).toBe(true);
  });
  test('profiles route saves behaviour through the checker', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/routes/profiles.js'), 'utf8');
    expect(src).toMatch(/set\['popup\.behaviour'\] = require\('\.\.\/utils\/popupBehaviour'\)\.normalizeBehaviour/);
  });
  test('admin Popup page has the When to show section', () => {
    const src = fs.readFileSync(path.join(ROOT, 'frontend/app/admin/screens/PopupBehaviourCard.jsx'), 'utf8');
    expect(src).toContain('When to show the popup');
    expect(src).toContain("{ behaviour: b }");
  });
  test('Phase 109d: details stay folded until "Manage behaviour" is clicked', () => {
    const src = fs.readFileSync(path.join(ROOT, 'frontend/app/admin/screens/PopupBehaviourCard.jsx'), 'utf8');
    expect(src).toMatch(/useState\(false\); \/\/ Phase 109d/);
    expect(src).toContain('Manage behaviour');
    expect(src).toMatch(/if \(!open\) \{/);
  });
});

describe('storefront moments', () => {
  test('lands on the store: opens after the chosen wait, only on the first page', () => {
    const t = boot({ landDelay: 5 });
    t.startMoments();
    jest.advanceTimersByTime(4500);
    expect(open()).toBe(false);
    jest.advanceTimersByTime(1000);
    expect(open()).toBe(true);
    close();
    jest.advanceTimersByTime(1000);
    // next page of the same visit: no "land" again
    const t2 = boot({ landDelay: 0 });
    t2.startMoments();
    jest.advanceTimersByTime(5000);
    expect(open()).toBe(false);
  });

  test('product page uses its own wait; switched off = no popup', () => {
    let t = boot({ productDelay: 10 }, 'product');
    t.startMoments();
    jest.advanceTimersByTime(9000);
    expect(open()).toBe(false);
    jest.advanceTimersByTime(1500);
    expect(open()).toBe(true);
    close();
    sessionStorage.clear();
    t = boot({ product: false, land: false }, 'product');
    t.startMoments();
    jest.advanceTimersByTime(20000);
    expect(open()).toBe(false);
  });

  test('add to cart opens it; "not this visit" stops after one close', () => {
    let t = boot({ land: false, repeat: 'never' });
    t.startMoments();
    expect(t.moment('cart')).toBe(true);
    close();
    jest.advanceTimersByTime(1000);
    expect(t.moment('cart')).toBe(false);
    sessionStorage.clear();
    t = boot({ land: false, cart: false });
    expect(t.moment('cart')).toBe(false);
  });

  test('most times per visit is respected', () => {
    const t = boot({ land: false, exit: true, maxPerVisit: 2 });
    expect(t.moment('cart')).toBe(true); close(); jest.advanceTimersByTime(600);
    expect(t.moment('exit')).toBe(true); close(); jest.advanceTimersByTime(600);
    expect(t.moment('cart')).toBe(false);
  });

  test('"after 30 seconds" comes back 30 s after a close, not sooner', () => {
    const t = boot({ landDelay: 0, repeat: '30s' });
    t.startMoments();
    jest.advanceTimersByTime(300);
    expect(open()).toBe(true);
    close();
    jest.advanceTimersByTime(600);
    expect(t.moment('cart')).toBe(false); // too soon
    jest.advanceTimersByTime(29000);
    expect(open()).toBe(false);
    jest.advanceTimersByTime(1500);
    expect(open()).toBe(true);
  });

  test('never again once details are given; nothing when the popup is off', () => {
    let t = boot({});
    localStorage.setItem('ccf_details', '1');
    expect(t.moment('cart')).toBe(false);
    localStorage.clear(); sessionStorage.clear();
    t = boot({});
    t.setPopupConfig({ styleId: 'offer_clean', enabled: false });
    t.startMoments();
    jest.advanceTimersByTime(20000);
    expect(open()).toBe(false);
  });

  test('Phase 109h: no automatic popup over the COD order form, nor later on that page', () => {
    const t = boot({ productDelay: 3 }, 'product');
    t.startMoments();
    jest.advanceTimersByTime(1000);
    // The shopper taps "Order with Cash on Delivery" (ccf-cod-button.js).
    const form = document.createElement('div');
    form.setAttribute('data-ccf-cod-popup', '');
    document.body.appendChild(form);
    document.dispatchEvent(new CustomEvent('ccf:cod-open'));
    jest.advanceTimersByTime(3000);
    expect(open()).toBe(false); // the 3 s product moment came due while the form was open
    form.remove();
    jest.advanceTimersByTime(30000);
    expect(open()).toBe(false);
    expect(t.moment('cart')).toBe(false);
    expect(t.moment('again')).toBe(false);
  });

  test('Phase 109h: an open COD form alone (no event) also holds it back', () => {
    const t = boot({ land: false });
    const form = document.createElement('div');
    form.setAttribute('data-ccf-cod-popup', '');
    document.body.appendChild(form);
    expect(t.moment('cart')).toBe(false);
    form.remove();
    expect(t.moment('cart')).toBe(true);
  });

  test('Phase 109h: the shopper\'s own tap (tier box) still opens it after the COD form', () => {
    boot({ land: false });
    document.dispatchEvent(new CustomEvent('ccf:cod-open'));
    document.dispatchEvent(new CustomEvent('ccf:open-offer'));
    expect(open()).toBe(true);
  });

  test('exit on a computer: mouse leaves through the top', () => {
    const t = boot({ land: false, exit: true });
    t.startMoments();
    const ev = new MouseEvent('mouseout', { clientY: 2, relatedTarget: null });
    document.dispatchEvent(ev);
    expect(open()).toBe(true);
  });
});
