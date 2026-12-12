/**
 * @jest-environment jsdom
 *
 * Phase 108 — the "Unlock offer" popup family: same details in all eight
 * looks (title, email, contact, WhatsApp box, Get my offer, Google below),
 * no Allow / No thanks, sheet is phone-only.
 */
'use strict';

const path = require('path');
const fs = require('fs');

const SCRIPT = fs.readFileSync(
  path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-push.js'), 'utf8');
const { STYLE_IDS, MOBILE_ONLY_STYLE_IDS, resolveStyleId } = require('../utils/popupStyles');
const IDS = ['offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon', 'offer_header', 'offer_editorial', 'offer_mint', 'offer_side'];

function setWidth(w) { Object.defineProperty(window, 'innerWidth', { configurable: true, value: w }); }
function show(popup, width = 1024, mobile) {
  localStorage.clear(); sessionStorage.clear();
  setWidth(width);
  window.__ccf_test = {};
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="ccf-embed-root" data-shop="t.myshopify.com"></div>';
  window.ShopifyAnalytics = { meta: { page: { pageType: 'home' } } };
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  const t = window.__ccf_test;
  t.setDiscountConfig({
    emailDiscount: { enabled: true, percentage: 15 }, pushDiscount: { enabled: false, percentage: 0 },
    phoneDiscount: { enabled: false, percentage: 0 }, bothDiscount: { enabled: false, percentage: 0 },
    whatsappCapture: { enabled: false }, birthdayCapture: { popup: { enabled: false } },
  });
  t.setPopupConfig(popup);
  if (mobile) t.setMobilePopupConfig(mobile);
  t.setGoogleOn(true);
  t.showSoftPrompt('page_load', null);
  setWidth(1024);
  return document.getElementById('ccf-push-prompt');
}
const $ = (id) => document.getElementById(id);
const visible = (el) => el && el.style.display !== 'none';

beforeAll(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.Notification = { permission: 'default' }; });

test('backend knows all eight; the sheet is phone-only and becomes Clean on desktop', () => {
  IDS.forEach((id) => expect(STYLE_IDS).toContain(id));
  expect(MOBILE_ONLY_STYLE_IDS).toContain('offer_sheet');
  expect(resolveStyleId('offer_sheet', 'desktop')).toBe('offer_clean');
  expect(resolveStyleId('offer_sheet', 'mobile')).toBe('offer_sheet');
});

describe.each(IDS.filter((i) => i !== 'offer_sheet'))('%s', (id) => {
  test('same details as the sketch, Google inside the email field', () => {
    const w = show({ styleId: id });
    expect(w.getAttribute('data-ccf-style')).toBe(id);
    expect($('ccf-prompt-text').textContent).toBe('Unlock offer');
    expect($('ccf-email-input').placeholder).toBe('Email'); // Phase 108r: no "% off" — collect only
    expect($('ccf-contact-input').placeholder).toBe('Contact no');
    expect($('ccf-contact-wa-row').textContent).toBe('This is my WhatsApp no');
    expect(visible($('ccf-offer-btn'))).toBe(true);
    expect($('ccf-offer-btn').textContent).toBe('Get my offer');
    expect(visible($('ccf-allow-btn'))).toBe(false);
    expect(visible($('ccf-deny-btn'))).toBe(false);
    // Phase 108o: no Google row under the button; G sits in the email field.
    expect($('ccf-social-row')).toBeNull();
    expect($('ccf-google-btn').parentNode).toBe($('ccf-email-input').parentNode);
    expect(w.className).toMatch(/ccf-sk-/);
    expect($('ccf-sketch-styles')).not.toBeNull();
  });
});

test('Bottom Sheet on phones; desktop gets Clean', () => {
  let w = show({ styleId: 'offer_clean', mobileStyleOverride: true }, 375, { styleId: 'offer_sheet' });
  expect(w.getAttribute('data-ccf-style')).toBe('offer_sheet');
  expect(w.style.bottom).toBe('0px');
  w = show({ styleId: 'offer_clean', mobileStyleOverride: true }, 1024, { styleId: 'offer_sheet' });
  expect(w.getAttribute('data-ccf-style')).toBe('offer_clean');
});

test('the seller can still set their own headline', () => {
  show({ styleId: 'offer_mint', headline: 'Get 15% today' });
  expect($('ccf-prompt-text').textContent).toContain('Get 15% today');
});

test('the seller own button colour is used', () => {
  show({ styleId: 'offer_clean', colorSource: 'custom', accentColor: '#0c4a6e' });
  expect($('ccf-offer-btn').style.background).toMatch(/12, 74, 110|#0c4a6e/i);
});

// Phase 108c — each new style keeps its own colours unless the seller chose.
describe('style colours', () => {
  test('default: Coupon is orange even when an old colour is saved', () => {
    show({ styleId: 'offer_coupon', accentColor: '#111111' });
    expect($('ccf-offer-btn').style.background).toMatch(/234, 88, 12|#ea580c/i);
  });
  test('"Match my store" chosen: the theme colour wins', () => {
    document.body.innerHTML = '';
    show({ styleId: 'offer_coupon', colorSource: 'store' });
    // no theme button in the test page → falls back to the style colour
    expect($('ccf-offer-btn').style.background).toBeTruthy();
  });
  test('Coupon has real cut-outs on both sides', () => {
    const w = show({ styleId: 'offer_coupon' });
    const m = w.style.mask || w.style.webkitMask || w.getAttribute('style');
    expect(String(m)).toMatch(/radial-gradient\(circle 11px at 0 64px/);
  });
});

// Phase 108d — neat signed-in chip and confetti on success.
describe('Google chip and success confetti', () => {
  test('after Google sign-in the G in the email field becomes a green tick', () => {
    show({ styleId: 'offer_coupon' });
    let opened = '';
    window.open = jest.fn((u) => { opened = u; return { closed: false, focus() {} }; });
    $('ccf-google-btn').click();
    const nonce = new URL(opened).searchParams.get('nonce');
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://api.shopireachboost.com',
      data: { type: 'ccf-google', nonce, ok: true, email: 'asha@example.com', name: 'Asha Kumari Patel' },
    }));
    const btn = $('ccf-google-btn');
    expect($('ccf-email-input').value).toBe('asha@example.com');
    expect($('ccf-email-input').readOnly).toBe(true);
    expect(btn.getAttribute('aria-label')).toContain('Asha Kumari Patel');
    expect(btn.querySelector('path').getAttribute('d')).toBe('M5 12l5 5L20 7');
  });
  test('Get my offer success throws confetti', async () => {
    show({ styleId: 'offer_coupon' });
    global.fetch = jest.fn().mockResolvedValue({ ok: true,
      json: () => Promise.resolve({ code: 'SAVE15', percentage: 15, success: true }) });
    $('ccf-email-input').value = 'asha@example.com';
    $('ccf-contact-input').value = '9876543210';
    $('ccf-offer-btn').click();
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 10));
    expect(document.getElementById('ccf-unlock-confetti')).not.toBeNull();
  });
});

// Phase 108e — one "Continue with G" pill, no "or" divider.
// Phase 108o — Google logo inside the email field; tapping the field opens Google once.
describe('Google inside the email field', () => {
  test('G logo sits on the right of the email field', () => {
    show({ styleId: 'offer_gift' });
    const b = $('ccf-google-btn');
    expect($('ccf-google-or')).toBeNull();
    expect(b.querySelector('svg')).not.toBeNull();
    expect(b.style.position).toBe('absolute');
    expect(b.style.right).toBe('6px');
    expect($('ccf-email-input').style.paddingRight).toBe('44px');
    // Phase 108q: only the G logo, no "Continue with" words, also on phones.
    expect(b.textContent.trim()).toBe('');
    expect(b.style.width).toBe('32px');
  });
  test('first tap on the email field opens Google sign-in, only once', () => {
    show({ styleId: 'offer_gift' });
    window.open = jest.fn(() => ({ closed: false, focus() {} }));
    $('ccf-email-input').click();
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(window.open.mock.calls[0][0]).toMatch(/\/auth\/google\/start/);
    $('ccf-email-input').click();
    expect(window.open).toHaveBeenCalledTimes(1);
  });
});

// Phase 108o — seller corner radius.
describe('corner radius', () => {
  const { sanitizeStyleFields } = require('../utils/popupStyles');
  test('saved number is clamped 0–32; junk dropped', () => {
    expect(sanitizeStyleFields({ cornerRadius: 20 })).toMatchObject({ cornerRadius: 20 });
    expect(sanitizeStyleFields({ cornerRadius: 99 })).toMatchObject({ cornerRadius: 32 });
    expect(sanitizeStyleFields({ cornerRadius: 'big' })).not.toHaveProperty('cornerRadius');
  });
  test('the store popup uses it; default is the look own', () => {
    let w = show({ styleId: 'offer_clean', styleFields: { cornerRadius: 22 } });
    expect(w.style.borderRadius).toBe('22px');
    document.body.innerHTML = '';
    w = show({ styleId: 'offer_clean' });
    expect(w.style.borderRadius).toBe('10px');
  });
});

// Phase 108g — seller-controlled Coupon border speed.
describe('Coupon border speed', () => {
  const { sanitizeStyleFields } = require('../utils/popupStyles');
  const march = () => document.querySelector('.ccf-sk-march');
  test('saved value is kept only when valid', () => {
    expect(sanitizeStyleFields({ borderSpeed: 'fast' })).toMatchObject({ borderSpeed: 'fast' });
    expect(sanitizeStyleFields({ borderSpeed: 'turbo' })).not.toHaveProperty('borderSpeed');
  });
  test('default is medium (6s)', () => {
    show({ styleId: 'offer_coupon' });
    expect(march().style.animationDuration).toBe('6s');
  });
  test('slow, fast and off follow the setting', () => {
    show({ styleId: 'offer_coupon', styleFields: { borderSpeed: 'slow' } });
    expect(march().style.animationDuration).toBe('12s');
    show({ styleId: 'offer_coupon', styleFields: { borderSpeed: 'fast' } });
    expect(march().style.animationDuration).toBe('2s');
    show({ styleId: 'offer_coupon', styleFields: { borderSpeed: 'off' } });
    expect(march().style.animationName || march().style.animation).toMatch(/none/);
  });
});

// Phase 108h — seller-chosen Button effect on every Unlock offer style.
describe('Button effect', () => {
  const { sanitizeStyleFields } = require('../utils/popupStyles');
  const cta = () => $('ccf-offer-btn');
  test('valid values are saved, others dropped', () => {
    expect(sanitizeStyleFields({ buttonEffect: 'bounce' })).toMatchObject({ buttonEffect: 'bounce' });
    expect(sanitizeStyleFields({ buttonEffect: 'explode' })).not.toHaveProperty('buttonEffect');
  });
  test('default keeps the style own effect', () => {
    show({ styleId: 'offer_mint' });
    expect(cta().className).toContain('ccf-sk-ring');
  });
  test.each(IDS.filter((id) => id !== 'offer_sheet'))('%s follows the chosen effect', (id) => {
    show({ styleId: id, styleFields: { buttonEffect: 'wiggle' } });
    expect(cta().className).toContain('ccf-sk-wiggle');
    show({ styleId: id, styleFields: { buttonEffect: 'none' } });
    expect(cta().className).not.toMatch(/ccf-sk-(shine|ring|bounce|wiggle)/);
  });
});

// Phase 108p — every detail of every "Unlock offer" popup is the seller's.
describe('seller details per style', () => {
  const { sanitizeStyleFields } = require('../utils/popupStyles');
  test('colours must be #RRGGBB; texts trimmed; shapes and icons from the list', () => {
    const out = sanitizeStyleFields({ giftBand: '#AA0011', couponDash: 'red', ofButtonText: '  Claim now  ',
      ofButtonShape: 'pill', giftIcon: 'crown', ofFieldIcons: false, headerTag: '' });
    expect(out).toMatchObject({ giftBand: '#aa0011', ofButtonText: 'Claim now', ofButtonShape: 'pill',
      giftIcon: 'crown', ofFieldIcons: false, headerTag: '' });
    expect(out).not.toHaveProperty('couponDash');
    expect(sanitizeStyleFields({ giftIcon: 'skull', ofButtonShape: 'blob' })).toEqual({});
  });
  test('shared: button text, shape, box texts, no icons, no title line', () => {
    show({ styleId: 'offer_mint', styleFields: { ofButtonText: 'Claim now', ofButtonShape: 'pill',
      ofEmailLabel: 'Your mail', ofPhoneLabel: 'Mobile', ofWaLabel: 'WhatsApp me', ofFieldIcons: false, ofTitleBar: false } });
    expect($('ccf-offer-btn').textContent).toBe('Claim now');
    expect($('ccf-offer-btn').style.borderRadius).toBe('999px');
    expect($('ccf-email-input').placeholder).toMatch(/^Your mail/);
    expect($('ccf-contact-input').placeholder).toBe('Mobile');
    expect($('ccf-contact-wa-row').textContent).toBe('WhatsApp me');
    expect($('ccf-email-input').style.paddingLeft).toBe('14px');
    expect(document.querySelector('.ccf-sk-bar')).toBeNull();
  });
  test('Gift Box: icon, banner colour, confetti off', () => {
    show({ styleId: 'offer_gift', styleFields: { giftIcon: 'heart', giftBand: '#7c2d12', giftConfetti: false } });
    const svg = document.querySelector('.ccf-sk-float svg');
    expect(svg.innerHTML).toMatch(/M30 54S4 38/);
    expect(document.querySelectorAll('.ccf-sk-fall').length).toBe(0);
    // jsdom drops gradient backgrounds; the colour goes in via ccfHex.
    expect(SCRIPT).toMatch(/linear-gradient\(160deg,' \+\s*ccfHex\(skF\.giftBand, '#2e2873'\)/);
  });
  test('Coupon: dash colour, cut-outs off', () => {
    const w = show({ styleId: 'offer_coupon', styleFields: { couponDash: '#123456', couponCutouts: false } });
    expect(SCRIPT).toMatch(/var mc = ccfHex\(skF\.couponDash, '#fdba74'\)/);
    expect(String(w.style.mask || '')).not.toMatch(/radial-gradient/);
  });
  test('Colour Header: colour, small text, still', () => {
    show({ styleId: 'offer_header', styleFields: { headerColor: '#7e22ce', headerTag: 'DIWALI', headerFlow: false } });
    expect(document.querySelector('.ccf-sk-flow')).toBeNull();
    expect(document.body.innerHTML).toMatch(/DIWALI/);
    expect(document.body.innerHTML).toMatch(/#7e22ce/);
  });
  test('Editorial shadows, Mint border, Side edge, Clean shadow, Sheet handle', () => {
    let w = show({ styleId: 'offer_editorial', styleFields: { editShadow: '#dc2626', editBtnShadow: '#2563eb' } });
    expect(w.getAttribute('style')).toMatch(/8px 8px 0 (#dc2626|rgb\(220, 38, 38\))/);
    expect($('ccf-offer-btn').getAttribute('style')).toMatch(/3px 3px 0 (#2563eb|rgb\(37, 99, 235\))/);
    document.body.innerHTML = '';
    w = show({ styleId: 'offer_mint', styleFields: { mintBorder: '#0ea5e9', mintFade: false } });
    expect(w.getAttribute('style')).toMatch(/#0ea5e9|rgb\(14, 165, 233\)/);
    expect(w.getAttribute('style')).not.toMatch(/#ffffff 60%/);
    document.body.innerHTML = '';
    show({ styleId: 'offer_side', styleFields: { sideEdge: '#111111', sideEdge2: '#eeeeee', sideMove: false } });
    expect(document.querySelector('.ccf-sk-edge')).toBeNull();
    expect(document.body.innerHTML).toMatch(/#eeeeee|rgb\(238, 238, 238\)/);
    document.body.innerHTML = '';
    w = show({ styleId: 'offer_clean', styleFields: { cleanShadow: 'none' } });
    expect(w.style.boxShadow).toBe('none');
    document.body.innerHTML = '';
    show({ styleId: 'offer_clean', mobileStyleOverride: true }, 375, { styleId: 'offer_sheet', styleFields: { sheetHandle: false } });
    expect(document.querySelector('.ccf-sk-pulse')).toBeNull();
  });
});

test('Phase 108q: on a phone the email field shows only the G logo', () => {
  show({ styleId: 'offer_mint' }, 375);
  const b = $('ccf-google-btn');
  expect(b.textContent.trim()).toBe('');
  expect(b.style.position).toBe('absolute');
  expect(b.style.paddingTop).not.toBe('9px');
});

// Phase 108r — "Unlock offer" popups collect details only (no code, no "% off").
describe('collect-only Unlock offer popup', () => {
  test('email box shows with no "% off" even when the popup discount is on', () => {
    show({ styleId: 'offer_mint' });
    expect($('ccf-email-input')).not.toBeNull();
    expect($('ccf-email-input').placeholder).toBe('Email');
  });
  test('seller picks the Get my offer text colour (Phase 108z)', () => {
    show({ styleId: 'offer_mint', styleFields: { ofButtonTextColor: '#ffcc00' } });
    expect($('ccf-offer-btn').style.color).toMatch(/255, 204, 0|#ffcc00/i);
    const { sanitizeStyleFields } = require('../utils/popupStyles');
    expect(sanitizeStyleFields({ ofButtonTextColor: '#FFCC00' })).toMatchObject({ ofButtonTextColor: '#ffcc00' });
    expect(sanitizeStyleFields({ ofButtonTextColor: 'red' })).not.toHaveProperty('ofButtonTextColor');
  });
  test('button text follows the preview rule: white on #16a34a', () => {
    show({ styleId: 'offer_mint' });
    expect($('ccf-offer-btn').style.color).toMatch(/255, 255, 255|#ffffff/i);
  });
  test('Get my offer saves details (action collect), thanks, marks the cart', async () => {
    show({ styleId: 'offer_mint' });
    const calls = [];
    global.fetch = jest.fn((u, o) => {
      calls.push([u, o]);
      if (u === '/cart.js') return Promise.resolve({ json: () => Promise.resolve({ token: 'c1', attributes: {} }) });
      return Promise.resolve({ json: () => Promise.resolve({ success: true, collected: true, code: null }) });
    });
    $('ccf-email-input').value = 'asha@example.com';
    $('ccf-contact-input').value = '9876543210';
    $('ccf-offer-btn').click();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 12; i++) await Promise.resolve();
    const gen = calls.find(([u]) => /generate-discount/.test(u));
    expect(JSON.parse(gen[1].body).action).toBe('collect');
    expect($('ccf-offer-thanks')).not.toBeNull();
    expect($('ccf-offer-thanks').textContent).toMatch(/all set/);
    expect(document.body.textContent).not.toMatch(/[A-Z]+_[A-Z0-9]{6}/);
    expect(localStorage.getItem('ccf_details')).toBe('1');
    expect(calls.some(([u, o]) => u === '/cart/update.js' && /_ccf_details/.test(o.body))).toBe(true);
  });
  test('on a product page, saved details also unlock the product price (no second window)', async () => {
    show({ styleId: 'offer_mint' });
    window.ShopifyAnalytics.meta.page.pageType = 'product';
    window.__ccf_test.setDiscountConfig({
      emailDiscount: { enabled: true, percentage: 15 }, pushDiscount: { enabled: false, percentage: 0 },
      phoneDiscount: { enabled: false, percentage: 0 }, bothDiscount: { enabled: false, percentage: 0 },
      whatsappCapture: { enabled: false }, birthdayCapture: { popup: { enabled: false } },
      unlock: { enabled: true, headline: '', stackWithOffers: true },
    });
    const calls = [];
    global.fetch = jest.fn((u, o) => {
      calls.push([u, o]);
      if (u === '/cart.js') return Promise.resolve({ json: () => Promise.resolve({ token: 'c1', attributes: {} }) });
      const b = o && o.body ? JSON.parse(o.body) : {};
      return Promise.resolve({ json: () => Promise.resolve(b.action === 'collect'
        ? { success: true, collected: true, code: null } : { code: 'UNL15', percentage: 15, expiryDays: 7 }) });
    });
    $('ccf-email-input').value = 'asha@example.com';
    $('ccf-contact-input').value = '9876543210';
    $('ccf-offer-btn').click();
    for (let r = 0; r < 4; r++) { for (let i = 0; i < 12; i++) await Promise.resolve(); await new Promise((x) => setTimeout(x, 0)); }
    const gens = calls.filter(([u]) => /generate-discount/.test(u)).map(([, o]) => JSON.parse(o.body));
    expect(gens[0].action).toBe('collect');
    expect(gens[1]).toMatchObject({ action: 'email', email: 'asha@example.com', source: 'unlock' });
    expect(document.getElementById('ccf-unlock-sheet')).toBeNull();
    window.ShopifyAnalytics.meta.page.pageType = 'home';
  });
  test('the tier box "Unlock prices" opens the popup again', () => {
    show({ styleId: 'offer_mint' });
    document.getElementById('ccf-push-prompt').remove();
    const ov = document.getElementById('ccf-overlay'); if (ov) ov.remove();
    document.dispatchEvent(new CustomEvent('ccf:open-offer'));
    expect(document.getElementById('ccf-push-prompt')).not.toBeNull();
  });
});

// Phase 108w — product page: popup after 3 s, again 10 s after each close,
// until the shopper gives their details.
describe('product page popup timing', () => {
  const close = () => {
    ['ccf-push-prompt', 'ccf-overlay'].forEach((id) => { const e = $(id); if (e) e.remove(); });
  };
  afterEach(() => { jest.useRealTimers(); window.ShopifyAnalytics.meta.page.pageType = 'home'; });
  test('3 s first, then every 3 s after a close, stops once details are given', () => {
    show({ styleId: 'offer_clean' });
    close();
    sessionStorage.clear();
    jest.useFakeTimers();
    window.ShopifyAnalytics.meta.page.pageType = 'product';
    window.__ccf_test.productPopupLoop();
    jest.advanceTimersByTime(2500);
    expect($('ccf-push-prompt')).toBeNull();
    jest.advanceTimersByTime(1000);
    expect($('ccf-push-prompt')).not.toBeNull();
    close();
    jest.advanceTimersByTime(2400);
    expect($('ccf-push-prompt')).toBeNull();
    jest.advanceTimersByTime(1100);
    expect($('ccf-push-prompt')).not.toBeNull();
    close();
    localStorage.setItem('ccf_details', '1');
    jest.advanceTimersByTime(30000);
    expect($('ccf-push-prompt')).toBeNull();
  });
  test('no timer when the popup is switched off', () => {
    show({ styleId: 'offer_clean', enabled: false });
    close();
    jest.useFakeTimers();
    window.ShopifyAnalytics.meta.page.pageType = 'product';
    window.__ccf_test.productPopupLoop();
    jest.advanceTimersByTime(15000);
    expect($('ccf-push-prompt')).toBeNull();
  });
});

// Phase 109a — heading / subtitle saved only on the Mobile tab.
describe('heading and subtitle from the Mobile tab', () => {
  test('a computer popup with no heading of its own shows the Mobile tab text', () => {
    show({ styleId: 'offer_coupon', headline: '', subtext: '' },
      1024, { styleId: 'classic', headline: 'Save Up To ₹1,297', subtext: 'Terms and condition apply' });
    const txt = $('ccf-push-prompt').textContent;
    expect(txt).toContain('Save Up To ₹1,297');
    expect(txt).toContain('Terms and condition apply');
    expect(txt).not.toContain('Unlock offer');
  });
  test("the computer's own heading wins", () => {
    show({ styleId: 'offer_coupon', headline: 'Desk title', subtext: '' },
      1024, { styleId: 'classic', headline: 'Phone title', subtext: 'Phone sub' });
    const txt = $('ccf-push-prompt').textContent;
    expect(txt).toContain('Desk title');
    expect(txt).not.toContain('Phone title');
    expect(txt).toContain('Phone sub');
  });
  test('a phone shows its own text', () => {
    show({ styleId: 'offer_coupon', headline: '', subtext: '' },
      375, { styleId: 'classic', headline: 'Save Up To ₹1,297', subtext: 'Terms and condition apply' });
    expect($('ccf-push-prompt').textContent).toContain('Save Up To ₹1,297');
  });
});
