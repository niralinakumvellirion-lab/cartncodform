/**
 * @jest-environment jsdom
 *
 * Phase 107 — Gift Box / Reward Card / Coupon Sheet popup styles, Google in
 * every style, and "Match my store" colours.
 */
'use strict';

const path = require('path');
const fs = require('fs');

const SCRIPT = fs.readFileSync(
  path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-push.js'), 'utf8');
const STYLES_SRC = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/app/admin/lib/popupStyles.js'), 'utf8');
const SETTINGS_SRC = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/app/admin/screens/Settings.jsx'), 'utf8');
const { STYLE_IDS, MOBILE_ONLY_STYLE_IDS, sanitizeStyleFields, resolveStyleId } = require('../utils/popupStyles');

const SHOP = 'test.myshopify.com';
const DISCOUNT_CONFIG = {
  emailDiscount: { enabled: true, percentage: 30 },
  pushDiscount: { enabled: false, percentage: 0 },
  phoneDiscount: { enabled: false, percentage: 0 },
  bothDiscount: { enabled: false, percentage: 0 },
  whatsappCapture: { enabled: false },
  birthdayCapture: { popup: { enabled: false } },
};

function setWidth(w) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
}
function load(popup, opts = {}) {
  window.__ccf_test = {};
  document.head.innerHTML = '';
  document.body.innerHTML =
    '<div id="ccf-embed-root" data-shop="' + SHOP + '"></div>' +
    (opts.themeButton ? '<button name="add" style="background-color: rgb(12, 74, 110)">Add</button>' : '');
  window.ShopifyAnalytics = { meta: { page: { pageType: 'home' } } };
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  const t = window.__ccf_test;
  t.setDiscountConfig(DISCOUNT_CONFIG);
  t.setPopupConfig(popup);
  t.setGoogleOn(true);
  return t;
}
const $ = (id) => document.getElementById(id);

beforeAll(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.Notification = { permission: 'default' };
  setWidth(1024);
});

describe('backend registry', () => {
  test('the three new ids are known, coupon_sheet is phone-only', () => {
    expect(STYLE_IDS).toEqual(expect.arrayContaining(['gift_box', 'reward_card', 'coupon_sheet']));
    expect(MOBILE_ONLY_STYLE_IDS).toContain('coupon_sheet');
    expect(resolveStyleId('coupon_sheet', 'desktop')).toBe('classic');
    expect(resolveStyleId('gift_box', 'desktop')).toBe('gift_box');
  });
  test('their text fields are kept and capped', () => {
    const out = sanitizeStyleFields({ giftEyebrow: 'x'.repeat(40), rewardRibbon: 'Hi', sheetRibbon: 'Yo' });
    expect(out.giftEyebrow.length).toBe(24);
    expect(out.rewardRibbon).toBe('Hi');
    expect(out.sheetRibbon).toBe('Yo');
  });
});

describe('storefront: new styles', () => {
  test('Gift Box: gift art, big real discount figure, Google above the email', () => {
    const t = load({ accentColor: '#f43f5e', styleId: 'gift_box' });
    t.showSoftPrompt('page_load', null);
    const w = $('ccf-push-prompt');
    expect(w.getAttribute('data-ccf-style')).toBe('gift_box');
    expect(w.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
    expect(w.textContent).toContain('Save up to');
    expect(w.textContent).toContain('30%');
    expect($('ccf-prompt-text').textContent).toBe('off your first order');
    expect($('ccf-google-btn').nextElementSibling.id).toBe('ccf-google-or');
  });

  test('Reward Card: headline lives in the coupon ticket, ribbon on top', () => {
    const t = load({ accentColor: '#f59e0b', styleId: 'reward_card', headline: 'Welcome gift' });
    t.showSoftPrompt('page_load', null);
    const w = $('ccf-push-prompt');
    expect(w.textContent).toContain('Your reward is ready');
    expect(w.querySelectorAll('#ccf-prompt-text').length).toBe(1);
    expect($('ccf-prompt-text').textContent).toBe('Welcome gift');
    expect(w.textContent).toContain('OFF');
    expect($('ccf-google-btn')).not.toBeNull();
  });

  test('Coupon Sheet: bottom sheet with ticket on phones', () => {
    setWidth(375);
    const t = load({ accentColor: '#e11d48', styleId: 'classic', mobileStyleOverride: true });
    t.setMobilePopupConfig({ styleId: 'coupon_sheet' });
    t.showSoftPrompt('page_load', null);
    const w = $('ccf-push-prompt');
    expect(w.getAttribute('data-ccf-style')).toBe('coupon_sheet');
    expect(w.classList.contains('layout-sheet')).toBe(true);
    expect(w.style.bottom).toBe('0px');
    expect(w.textContent).toContain('Exclusive offer for you');
    expect($('ccf-google-btn')).not.toBeNull();
  });

  test('Coupon Sheet never shows on desktop', () => {
    const t = load({ accentColor: '#e11d48', styleId: 'classic', mobileStyleOverride: true });
    t.setMobilePopupConfig({ styleId: 'coupon_sheet' });
    t.showSoftPrompt('page_load', null);
    expect($('ccf-push-prompt').getAttribute('data-ccf-style')).toBeNull();
  });

  test('no discount: no fake figure', () => {
    const t = load({ accentColor: '#f43f5e', styleId: 'gift_box' });
    t.setDiscountConfig({ ...DISCOUNT_CONFIG, emailDiscount: { enabled: false, percentage: 30 } });
    t.showSoftPrompt('page_load', null);
    const w = $('ccf-push-prompt');
    if (w) expect(w.textContent).not.toContain('30%');
  });
});

describe('storefront: Match my store', () => {
  test('no colour chosen: the popup button uses the theme button colour', () => {
    const t = load({ styleId: 'gift_box' }, { themeButton: true });
    t.showSoftPrompt('page_load', null);
    const svgMarkup = $('ccf-push-prompt').innerHTML.toLowerCase();
    expect(svgMarkup).toContain('#0c4a6e');
  });
  test('seller picked their own colour: kept', () => {
    const t = load({ styleId: 'gift_box', accentColor: '#f43f5e' }, { themeButton: true });
    t.showSoftPrompt('page_load', null);
    const html = $('ccf-push-prompt').innerHTML.toLowerCase();
    expect(html).toContain('#f43f5e');
    expect(html).not.toContain('#0c4a6e');
  });
  test('explicit "store" wins over a saved colour', () => {
    const t = load({ styleId: 'gift_box', accentColor: '#f43f5e', colorSource: 'store' }, { themeButton: true });
    t.showSoftPrompt('page_load', null);
    expect($('ccf-push-prompt').innerHTML.toLowerCase()).toContain('#0c4a6e');
  });
});

describe('admin', () => {
  test('registry has the new styles and the colour-source rule', () => {
    expect(STYLES_SRC).toMatch(/gift_box: \{/);
    expect(STYLES_SRC).toMatch(/reward_card: \{/);
    expect(STYLES_SRC).toMatch(/coupon_sheet: \{\s*id: 'coupon_sheet',\s*name: 'Coupon Sheet',\s*mobileOnly: true,/);
    expect(STYLES_SRC).toMatch(/export function resolveColorSource/);
  });
  test('every preview email field shows Continue with Google', () => {
    expect(SETTINGS_SRC).toMatch(/function PreviewInput\(\{[^}]*google = true/);
    expect(SETTINGS_SRC).toMatch(/Continue with Google/);
  });
  // Phase 191: the styles are a tab of their own, and the phone stays beside every tab about the look.
  test('the page has tabs, so there is no way back to look for', () => {
    expect(SETTINGS_SRC).not.toMatch(/Change style/);
    ['Design', 'Words', 'Colours', 'Details', 'When it shows'].forEach((t) => expect(SETTINGS_SRC).toContain(`'${t}'`));
  });
  test('"Match my store" / "My own colours" switch', () => {
    expect(SETTINGS_SRC).toMatch(/label: 'Match my store'/);
    expect(SETTINGS_SRC).toMatch(/withStoreLook\(popup\)/);
  });
});
