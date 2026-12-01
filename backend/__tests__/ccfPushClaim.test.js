/**
 * @jest-environment jsdom
 *
 * Phase 35 — a shopper who already unlocked a discount in the popup is not asked for their email again on
 * product pages (reported on the live store: "Unlock 15% off this order" showed after the popup gave a code).
 */
'use strict';

const path = require('path');
const fs = require('fs');

const SCRIPT = fs.readFileSync(
  path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-push.js'),
  'utf8',
);
const SHOP = 'test.myshopify.com';
const DISCOUNT_CONFIG = {
  emailDiscount: { enabled: true, percentage: 15 },
  pushDiscount: { enabled: false, percentage: 0 },
  phoneDiscount: { enabled: false, percentage: 0 },
  bothDiscount: { enabled: false, percentage: 0 },
  whatsappCapture: { enabled: false },
  birthdayCapture: { popup: { enabled: false } },
};

function loadProductPage() {
  window.__ccf_test = {};
  document.head.innerHTML = '';
  document.body.innerHTML =
    '<div id="ccf-embed-root" data-shop="' + SHOP + '"></div>' +
    '<form><button name="add" class="product-form__submit">Add to cart</button></form>';
  window.ShopifyAnalytics = { meta: { page: { pageType: 'product' } } };
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  const t = window.__ccf_test;
  t.setDiscountConfig(DISCOUNT_CONFIG);
  t.setPopupConfig({ accentColor: '#4f46e5' });
  return t;
}

beforeAll(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

const nudge = () => document.getElementById('ccf-product-nudge');

describe('product-page box', () => {
  test('new visitor: asks for an email to unlock the offer', () => {
    const t = loadProductPage();
    t.injectProductNudge();
    expect(nudge()).not.toBeNull();
    expect(nudge().textContent).toContain('Unlock 15% off this order');
    expect(document.getElementById('ccf-nudge-email')).not.toBeNull();
  });

  test('code already unlocked (another tab, no session flag): shows the code, no email field', () => {
    const t = loadProductPage();
    t.saveClaim({ code: 'EMAIL_REQUYO', percentage: 15, expiryDays: 7 });
    t.injectProductNudge();
    expect(nudge().getAttribute('data-ccf-claimed')).toBe('1');
    expect(nudge().textContent).toContain('15% off is ready for you');
    expect(nudge().textContent).toContain('EMAIL_REQUYO');
    expect(document.getElementById('ccf-nudge-email')).toBeNull();
    const link = nudge().querySelector('a');
    expect(link.getAttribute('href')).toBe('/discount/EMAIL_REQUYO?redirect=' + encodeURIComponent(window.location.pathname));
  });

  test('email given before but no code: no box at all', () => {
    const t = loadProductPage();
    localStorage.setItem('ccf_known_email', JSON.stringify({ email: 'a@b.co', ts: Date.now() }));
    t.injectProductNudge();
    expect(nudge()).toBeNull();
  });

  test('an expired code is forgotten and the offer can be asked again', () => {
    const t = loadProductPage();
    localStorage.setItem('ccf_claimed_discount', JSON.stringify({ code: 'OLD', pct: 15, exp: Date.now() - 1000 }));
    expect(t.getClaim()).toBeNull();
    expect(localStorage.getItem('ccf_claimed_discount')).toBeNull();
    t.injectProductNudge();
    expect(nudge().textContent).toContain('Unlock 15% off this order');
  });

  test('the code is escaped in the box', () => {
    const t = loadProductPage();
    t.saveClaim({ code: '<b>X</b>', percentage: 10, expiryDays: 1 });
    t.injectProductNudge();
    expect(nudge().innerHTML).not.toContain('<b>X</b>');
  });
});

describe('remembering the claim', () => {
  test('the popup saves the code as soon as it shows it (not only at the redirect)', () => {
    const t = loadProductPage();
    const popup = document.createElement('div');
    popup.id = 'ccf-push-prompt';
    popup.innerHTML = '<div id="ccf-content-section"></div>';
    document.body.appendChild(popup);
    jest.useFakeTimers();
    try {
      t.renderDiscountCode({ code: 'EMAIL_SPUZIS', percentage: 15, expiryDays: 7 }, 'email', null, null);
      expect(t.getClaim()).toMatchObject({ code: 'EMAIL_SPUZIS', pct: 15 });
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('a claim keeps the main popup from asking for the discount again', () => {
    window.Notification = { permission: 'default' };
    const t = loadProductPage();
    t.saveClaim({ code: 'EMAIL_REQUYO', percentage: 15, expiryDays: 7 });
    expect(t.canPromptForDiscount()).toBe(false);
  });

  test('the claim lasts as long as the code (expiryDays)', () => {
    const t = loadProductPage();
    const before = Date.now();
    t.saveClaim({ code: 'C', percentage: 15, expiryDays: 3 });
    const saved = JSON.parse(localStorage.getItem('ccf_claimed_discount'));
    expect(saved.exp).toBeGreaterThanOrEqual(before + 3 * 86400000);
    expect(saved.exp).toBeLessThan(before + 3 * 86400000 + 5000);
  });
});
