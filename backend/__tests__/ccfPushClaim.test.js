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
    // Phase 100: a price line first; the email field lives in the sheet it opens.
    expect(nudge().textContent).toContain('15% off this order');
    expect(nudge().textContent).toContain('Unlock this price');
    nudge().click();
    // Phase 108v: the store's main popup opens, never the separate unlock window.
    expect(document.getElementById('ccf-unlock-sheet')).toBeNull();
    expect(document.getElementById('ccf-push-prompt')).not.toBeNull();
  });
  test('the line comes back if the theme redraws the price (Phase 108y)', () => {
    jest.useFakeTimers();
    const t = loadProductPage();
    t.injectProductNudge();
    expect(nudge()).not.toBeNull();
    nudge().remove();
    t.keepProductLine();
    jest.advanceTimersByTime(1100);
    expect(nudge()).not.toBeNull();
    jest.useRealTimers();
  });
  test('details already given in the main popup: the price unlocks with no window', async () => {
    const t = loadProductPage();
    localStorage.setItem('ccf_details', '1');
    localStorage.setItem('ccf_known_email', JSON.stringify({ email: 'a@b.co', ts: Date.now() }));
    const f = jest.fn((url) => Promise.resolve({ ok: true, json: () => Promise.resolve(
      String(url).indexOf('generate-discount') !== -1 ? { code: 'UNL15', percentage: 15, expiryDays: 7 } : {}) }));
    window.fetch = f;
    t.injectProductNudge();
    await new Promise((r) => setTimeout(r, 20));
    const c = f.mock.calls.find((x) => String(x[0]).indexOf('generate-discount') !== -1);
    expect(JSON.parse(c[1].body)).toMatchObject({ action: 'email', email: 'a@b.co', source: 'unlock' });
    expect(document.getElementById('ccf-unlock-sheet')).toBeNull();
    expect(nudge()).not.toBeNull();
    expect(nudge().getAttribute('data-ccf-claimed')).not.toBeNull();
  });

  test('code already unlocked (another tab, no session flag): no code shown, applied for them', () => {
    const t = loadProductPage();
    const f = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ discount_codes: [] }) });
    window.fetch = f;
    t.saveClaim({ code: 'EMAIL_REQUYO', percentage: 15, expiryDays: 7 });
    t.injectProductNudge();
    expect(nudge().getAttribute('data-ccf-claimed')).toBe('1');
    expect(nudge().textContent).toContain('15% off is ready for you');
    expect(nudge().textContent).toContain('applied automatically');
    // Phase 102: no code and no "apply" link for the shopper.
    expect(nudge().textContent).not.toContain('EMAIL_REQUYO');
    expect(nudge().querySelector('a')).toBeNull();
    expect(document.getElementById('ccf-nudge-email')).toBeNull();
    expect(f).toHaveBeenCalledWith('/discount/EMAIL_REQUYO?redirect=%2Fcart.js', expect.anything());
  });

  test('email given before but no code: the line still shows (Phase 108y)', () => {
    const t = loadProductPage();
    localStorage.setItem('ccf_known_email', JSON.stringify({ email: 'a@b.co', ts: Date.now() }));
    t.injectProductNudge();
    expect(nudge()).not.toBeNull();
    expect(nudge().textContent).toContain('Unlock this price');
  });

  test('an expired code is forgotten and the offer can be asked again', () => {
    const t = loadProductPage();
    localStorage.setItem('ccf_claimed_discount', JSON.stringify({ code: 'OLD', pct: 15, exp: Date.now() - 1000 }));
    expect(t.getClaim()).toBeNull();
    expect(localStorage.getItem('ccf_claimed_discount')).toBeNull();
    t.injectProductNudge();
    expect(nudge().textContent).toContain('Unlock this price');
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

// ---------------------------------------------------------------------------
// Phase 100 — Unlock your price
// ---------------------------------------------------------------------------
function addVariants(selected, variants) {
  const el = document.createElement('script');
  el.type = 'application/json';
  el.id = 'ccf-unlock-variants';
  el.textContent = JSON.stringify({ selected, variants });
  document.body.appendChild(el);
}

describe('unlock your price', () => {
  afterEach(() => { delete window.Notification; delete window.Shopify; });

  test('shows the real was / now price from the variant data', () => {
    const t = loadProductPage();
    addVariants(11, [{ id: 11, price: 149900 }, { id: 12, price: 199900 }]);
    t.injectProductNudge();
    const txt = nudge().textContent.replace(/\s+/g, ' ');
    expect(txt).toContain('1,499');
    expect(txt).toContain('1,274');   // 149900 * 0.85 = 127415 -> ₹1,274.15
    expect(t.unlockPrices(15).nowMinor).toBe(127415);
  });

  test('follows the variant the shopper picked', () => {
    const t = loadProductPage();
    document.querySelector('form').setAttribute('action', '/cart/add');
    const input = document.createElement('input');
    input.name = 'id'; input.value = '12';
    document.querySelector('form').appendChild(input);
    addVariants(11, [{ id: 11, price: 100000 }, { id: 12, price: 200000 }]);
    expect(t.unlockPrices(10).nowMinor).toBe(180000);
  });

  test('no line when the seller turned unlock off', () => {
    const t = loadProductPage();
    t.setDiscountConfig({ ...DISCOUNT_CONFIG, unlock: { enabled: false } });
    t.injectProductNudge();
    expect(nudge()).toBeNull();
  });

  test('no line when no rule can be used (push only, push not possible here)', () => {
    const t = loadProductPage();
    t.setDiscountConfig({ ...DISCOUNT_CONFIG, emailDiscount: { enabled: false, percentage: 15 }, pushDiscount: { enabled: true, percentage: 10 } });
    t.injectProductNudge();
    expect(nudge()).toBeNull();
  });

  test('push subscribers only get the email path in the sheet', () => {
    window.Notification = { permission: 'granted' };
    const t = loadProductPage();
    t.setDiscountConfig({ ...DISCOUNT_CONFIG, pushDiscount: { enabled: true, percentage: 10 } });
    t.openUnlockSheet('line', 15);
    expect(document.getElementById('ccf-unlock-email-btn')).not.toBeNull();
    expect(document.getElementById('ccf-unlock-push-btn')).toBeNull();
  });

  test('closing the sheet stops the soft trigger for this session', () => {
    const t = loadProductPage();
    t.openUnlockSheet('line', 15);
    document.getElementById('ccf-unlock-close').click();
    expect(document.getElementById('ccf-unlock-sheet')).toBeNull();
    expect(sessionStorage.getItem('ccf_unlock_skip')).toBe('1');
  });

  test('an invalid email is not sent', () => {
    const t = loadProductPage();
    const f = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
    window.fetch = f;
    t.openUnlockSheet('line', 15);
    document.getElementById('ccf-unlock-email').value = 'nope';
    document.getElementById('ccf-unlock-email-btn').click();
    expect(document.getElementById('ccf-unlock-hint').style.display).toBe('');
    expect(f).not.toHaveBeenCalledWith(expect.stringContaining('generate-discount'), expect.anything());
  });

  test('a valid email mints a code and swaps the line for "Your price"', async () => {
    const t = loadProductPage();
    addVariants(11, [{ id: 11, price: 100000 }]);
    t.injectProductNudge();
    const f = jest.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).indexOf('generate-discount') !== -1
        ? { code: 'EMAIL_ABC123', percentage: 15, expiryDays: 7 }
        : { token: 'cart-1?key=x' }),
    }));
    window.fetch = f;
    t.openUnlockSheet('line', 15);
    document.getElementById('ccf-unlock-email').value = 'shopper@example.com';
    document.getElementById('ccf-unlock-phone').value = '98765 43210';
    document.getElementById('ccf-unlock-wa-same').checked = true;
    document.getElementById('ccf-unlock-email-btn').click();
    await new Promise((r) => setTimeout(r, 20));
    const call = f.mock.calls.find((c) => String(c[0]).indexOf('generate-discount') !== -1);
    const body = JSON.parse(call[1].body);
    expect(body).toMatchObject({
      action: 'email', email: 'shopper@example.com', cartToken: 'cart-1',
      phone: '9876543210', whatsappPhone: '9876543210', whatsappConsent: true, source: 'unlock',
    });
    const sheet = document.getElementById('ccf-unlock-sheet').textContent;
    expect(sheet).not.toContain('EMAIL_ABC123');
    expect(sheet).toContain('Applied automatically');
    // Phase 102: put on checkout (cookie) and on the cart, no code to copy.
    expect(f).toHaveBeenCalledWith('/discount/EMAIL_ABC123?redirect=%2Fcart.js', expect.anything());
    const upd = f.mock.calls.find((c) => c[0] === '/cart/update.js');
    expect(JSON.parse(upd[1].body)).toEqual({ discount: 'EMAIL_ABC123' });
    expect(nudge().getAttribute('data-ccf-claimed')).toBe('1');
    expect(nudge().textContent).toContain('Your price');
    expect(t.getClaim()).toMatchObject({ code: 'EMAIL_ABC123' });
  });
});

describe('first-touch ad source', () => {
  test('keeps utm + click kind, never the click id', () => {
    const t = loadProductPage();
    window.history.pushState({}, '', '/products/choli?utm_source=facebook&utm_medium=paid_social&utm_campaign=diwali&fbclid=SECRET123');
    t.captureFirstTouch();
    const ft = t.firstTouch();
    expect(ft).toMatchObject({ source: 'facebook', medium: 'paid_social', campaign: 'diwali', clickType: 'fbclid', landingType: 'product' });
    expect(localStorage.getItem('ccf_first_touch')).not.toContain('SECRET123');
    window.history.pushState({}, '', '/');
  });

  test('the first source wins over a later one', () => {
    const t = loadProductPage();
    window.history.pushState({}, '', '/?utm_source=google&gclid=1');
    t.captureFirstTouch();
    window.history.pushState({}, '', '/?utm_source=instagram');
    t.captureFirstTouch();
    expect(t.firstTouch().source).toBe('google');
    window.history.pushState({}, '', '/');
  });

  test('plain visits store nothing', () => {
    const t = loadProductPage();
    window.history.pushState({}, '', '/products/x');
    t.captureFirstTouch();
    expect(t.firstTouch()).toBeUndefined();
  });
});

// Phase 101 — the seller's Popup on/off switch.
describe('popup switch', () => {
  afterEach(() => { delete window.Notification; });

  test('popup off: no product-page discount line', () => {
    const t = loadProductPage();
    t.setPopupConfig({ accentColor: '#4f46e5', enabled: false });
    t.injectProductNudge();
    expect(nudge()).toBeNull();
  });

  test('popup off: the sign-up popup never opens', () => {
    window.Notification = { permission: 'default' };
    const t = loadProductPage();
    t.setPopupConfig({ enabled: false });
    t.showSoftPrompt('page_load', null);
    expect(document.getElementById('ccf-push-prompt')).toBeNull();
  });

  test('popup on (or switch never saved): the line shows', () => {
    const t = loadProductPage();
    t.setPopupConfig({ accentColor: '#4f46e5', enabled: true });
    t.injectProductNudge();
    expect(nudge()).not.toBeNull();
  });
});

// Phase 101b — the Popup switch also hides the birthday banner.
describe('popup switch: birthday banner', () => {
  const BANNER = { birthdayCapture: { banner: { enabled: true, text: 'Birthday!', bgColor: '#3730A3' } }, birthdayDiscount: { percentage: 15 } };
  const bar = () => document.getElementById('ccf-bday-bar-wrap');

  test('popup off: the banner is not drawn', () => {
    const t = loadProductPage();
    expect(t.bannerCreate({ ...BANNER, popupEnabled: false })).toBe(false);
    expect(bar()).toBeNull();
  });

  test('popup on: the banner is drawn; switching off removes it', () => {
    const t = loadProductPage();
    expect(t.bannerCreate({ ...BANNER, popupEnabled: true })).toBe(true);
    expect(bar()).not.toBeNull();
    t.bannerApplyConfig({ ...BANNER, popupEnabled: false });
    expect(bar()).toBeNull();
  });

  test('popup off in the discount config also stops the sign-up popup', () => {
    window.Notification = { permission: 'default' };
    const t = loadProductPage();
    t.setDiscountConfig({ ...DISCOUNT_CONFIG, popupEnabled: false });
    t.showSoftPrompt('page_load', null);
    expect(document.getElementById('ccf-push-prompt')).toBeNull();
    delete window.Notification;
  });
});

// Phase 102 — box under the main price; discount applied with no code.
describe('unlock: placement and auto-apply', () => {
  function pageWithPrice() {
    const t = loadProductPage();
    document.body.insertAdjacentHTML('afterbegin',
      '<main><div class="product-details sticky-content--desktop"><product-price id="main-price">$20.79</product-price>' +
      '<div class="sticky-add-to-cart"><span class="price">$20.79</span></div></div></main>');
    return t;
  }

  test('the line sits right under the main product price', () => {
    const t = pageWithPrice();
    t.injectProductNudge();
    expect(document.getElementById('main-price').nextElementSibling).toBe(nudge());
  });

  test('no price element: falls back to under the buy button', () => {
    const t = loadProductPage();
    t.injectProductNudge();
    expect(document.querySelector('form').nextElementSibling).toBe(nudge());
  });

  test('the "Your price" box also sits under the main price', () => {
    const t = pageWithPrice();
    t.saveClaim({ code: 'EMAIL_P1', percentage: 15, expiryDays: 7 });
    t.injectProductNudge();
    expect(document.getElementById('main-price').nextElementSibling).toBe(nudge());
  });

  test('auto-apply keeps codes already on the cart and runs once per tab', async () => {
    const t = loadProductPage();
    const f = jest.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ discount_codes: [{ code: 'SALE10', applicable: true }, { code: 'DEAD', applicable: false }] }),
    }));
    window.fetch = f;
    await t.autoApply('EMAIL_X');
    const upd = f.mock.calls.find((c) => c[0] === '/cart/update.js');
    expect(JSON.parse(upd[1].body)).toEqual({ discount: 'SALE10,EMAIL_X' });
    f.mockClear();
    await t.autoApply('EMAIL_X');
    expect(f).not.toHaveBeenCalled();
  });

  test('the sheet asks for no code: copy says it is applied automatically', () => {
    const t = loadProductPage();
    t.openUnlockSheet('line', 15);
    const txt = document.getElementById('ccf-unlock-sheet').textContent;
    // Phase 108u (sketch): no footer line; the button says what happens.
    expect(txt).not.toContain('No code needed');
    expect(txt).toContain('Unlock my discount');
    // Phase 103b: short sheet, no long help line.
    expect(txt).not.toContain('Enter your email');
    expect(txt).not.toMatch(/send (my|your) .*code/i);
  });
});

// Phase 103 — contact number + "WhatsApp same as contact" on the unlock sheet.
describe('unlock: contact number and WhatsApp', () => {
  function openSheet() {
    const t = loadProductPage();
    const f = jest.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).indexOf('generate-discount') !== -1
        ? { code: 'EMAIL_P', percentage: 15, expiryDays: 7 } : {}),
    }));
    window.fetch = f;
    t.openUnlockSheet('line', 15);
    return f;
  }
  const $ = (id) => document.getElementById(id);
  const mintBody = (f) => {
    const c = f.mock.calls.find((x) => String(x[0]).indexOf('generate-discount') !== -1);
    return c ? JSON.parse(c[1].body) : null;
  };

  test('the sheet shows email, contact number and the WhatsApp box', () => {
    openSheet();
    expect($('ccf-unlock-email')).not.toBeNull();
    expect($('ccf-unlock-phone').getAttribute('type')).toBe('tel');
    expect($('ccf-unlock-wa-same').type).toBe('checkbox');
    expect($('ccf-unlock-sheet').textContent).toContain('This no is on WhatsApp');
    // Phase 108u: no separate WhatsApp field.
    expect($('ccf-unlock-wa')).toBeNull();
    expect($('ccf-unlock-email').placeholder).toBe('Email');
    expect($('ccf-unlock-phone').placeholder).toBe('Contact number');
  });

  test('the contact number is required', async () => {
    const f = openSheet();
    $('ccf-unlock-email').value = 'a@b.co';
    $('ccf-unlock-email-btn').click();
    await new Promise((r) => setTimeout(r, 10));
    expect($('ccf-unlock-hint').textContent).toBe('Enter a valid contact number.');
    expect(mintBody(f)).toBeNull();
  });

  test('ticking the box uses the contact number for WhatsApp', async () => {
    const f = openSheet();
    $('ccf-unlock-wa-same').checked = true;
    $('ccf-unlock-wa-same').dispatchEvent(new Event('change'));
    $('ccf-unlock-email').value = 'a@b.co';
    $('ccf-unlock-phone').value = '+91 98765-43210';
    $('ccf-unlock-email-btn').click();
    await new Promise((r) => setTimeout(r, 20));
    expect(mintBody(f)).toMatchObject({ phone: '+919876543210', whatsappPhone: '+919876543210', whatsappConsent: true });
  });

  test('unticked: no WhatsApp', async () => {
    const f = openSheet();
    $('ccf-unlock-email').value = 'a@b.co';
    $('ccf-unlock-phone').value = '9876543210';
    $('ccf-unlock-email-btn').click();
    await new Promise((r) => setTimeout(r, 20));
    expect(mintBody(f)).toMatchObject({ whatsappPhone: null, whatsappConsent: false });
  });

});

// Phase 103c — no spinner or "Unlocking..." text while waiting.
test('unlock button: while waiting it keeps its label and dims, no spinner', () => {
  const t = loadProductPage();
  window.fetch = jest.fn(() => new Promise(() => {}));
  t.openUnlockSheet('line', 15);
  document.getElementById('ccf-unlock-email').value = 'a@b.co';
  document.getElementById('ccf-unlock-phone').value = '9876543210';
  const btn = document.getElementById('ccf-unlock-email-btn');
  btn.click();
  expect(btn.textContent).toBe('Unlock my discount');
  expect(btn.querySelector('svg')).toBeNull();
  expect(btn.disabled).toBe(true);
  expect(btn.style.opacity).toBe('0.6');
});

// Phase 103d — confetti when the price is unlocked.
describe('unlock confetti', () => {
  test('plays once the price is unlocked, canvas is click-through and behind the card', async () => {
    const t = loadProductPage();
    window.matchMedia = jest.fn(() => ({ matches: false }));
    const noop = () => {};
    HTMLCanvasElement.prototype.getContext = () => ({ scale: noop, clearRect: noop, save: noop, restore: noop, translate: noop, rotate: noop, fillRect: noop });
    window.requestAnimationFrame = jest.fn();
    window.fetch = jest.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).indexOf('generate-discount') !== -1
        ? { code: 'EMAIL_C', percentage: 15, expiryDays: 7 } : {}),
    }));
    t.openUnlockSheet('line', 15);
    document.getElementById('ccf-unlock-email').value = 'a@b.co';
    document.getElementById('ccf-unlock-phone').value = '9876543210';
    document.getElementById('ccf-unlock-email-btn').click();
    await new Promise((r) => setTimeout(r, 20));
    const cv = document.getElementById('ccf-unlock-confetti');
    expect(cv).not.toBeNull();
    expect(cv.style.pointerEvents).toBe('none');
    // Behind the card, inside the sheet overlay.
    expect(cv.parentNode.id).toBe('ccf-unlock-sheet');
    expect(cv.nextElementSibling.style.zIndex).toBe('1');
  });

  test('skipped for shoppers who ask for reduced motion', () => {
    const t = loadProductPage();
    window.matchMedia = jest.fn(() => ({ matches: true }));
    expect(t.unlockConfetti(document.body, '#4f46e5')).toBe(false);
    expect(document.getElementById('ccf-unlock-confetti')).toBeNull();
    delete window.matchMedia;
  });
});

// Phase 103e — confetti keeps falling over the page after the popup closes.
test('closing the popup moves the confetti over the page instead of removing it', async () => {
  const t = loadProductPage();
  window.matchMedia = jest.fn(() => ({ matches: false }));
  const noop = () => {};
  HTMLCanvasElement.prototype.getContext = () => ({ scale: noop, clearRect: noop, save: noop, restore: noop, translate: noop, rotate: noop, fillRect: noop });
  window.requestAnimationFrame = jest.fn();
  window.fetch = jest.fn((url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(String(url).indexOf('generate-discount') !== -1
      ? { code: 'EMAIL_D', percentage: 15, expiryDays: 7 } : {}),
  }));
  t.openUnlockSheet('line', 15);
  document.getElementById('ccf-unlock-email').value = 'a@b.co';
  document.getElementById('ccf-unlock-phone').value = '9876543210';
  document.getElementById('ccf-unlock-email-btn').click();
  await new Promise((r) => setTimeout(r, 20));
  document.getElementById('ccf-unlock-continue').click();
  expect(document.getElementById('ccf-unlock-sheet')).toBeNull();
  const cv = document.getElementById('ccf-unlock-confetti');
  expect(cv.parentNode).toBe(document.body);
  expect(cv.style.zIndex).toBe('2147483647');
});

// Phase 104 — main popup: Google sign-in, contact number, WhatsApp box.
describe('main popup: Google sign-in and contact number', () => {
  function popup(googleOn) {
    window.Notification = { permission: 'default' };
    const t = loadProductPage();
    t.setGoogleOn(googleOn);
    t.showSoftPrompt('page_load', null);
    return t;
  }
  const $ = (id) => document.getElementById(id);
  afterEach(() => { delete window.Notification; });

  test('email popup gets a contact number and the WhatsApp box under the email', () => {
    popup(false);
    const email = $('ccf-email-input');
    expect(email).not.toBeNull();
    expect(email.nextElementSibling.id).toBe('ccf-contact-input');
    expect($('ccf-contact-input').type).toBe('tel');
    expect($('ccf-contact-wa-row').textContent).toBe('This number is on WhatsApp');
    expect($('ccf-google-btn')).toBeNull();
  });

  test('with Google set up, "Continue with Google" sits above the email', () => {
    popup(true);
    const g = $('ccf-google-btn');
    expect(g.textContent).toContain('Continue with Google');
    expect(g.nextElementSibling.id).toBe('ccf-google-or');
    expect($('ccf-google-or').nextElementSibling.id).toBe('ccf-email-input');
  });

  test('Google window result fills the email and shows the name', () => {
    popup(true);
    let opened = '';
    window.open = jest.fn((u) => { opened = u; return {}; });
    $('ccf-google-btn').click();
    expect(opened).toContain('https://api.shopireachboost.com/auth/google/start?shop=');
    const nonce = new URL(opened).searchParams.get('nonce');
    expect(new URL(opened).searchParams.get('sid')).toMatch(/^[a-f0-9-]{36}$/); // phase 195: whose visit it is
    // A message from another origin is ignored.
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.com', data: { type: 'ccf-google', nonce, ok: true, email: 'x@evil.com' } }));
    expect($('ccf-email-input').value).toBe('');
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://api.shopireachboost.com',
      data: { type: 'ccf-google', nonce, ok: true, email: 'asha@example.com', name: 'Asha K' },
    }));
    expect($('ccf-email-input').value).toBe('asha@example.com');
    expect($('ccf-email-input').readOnly).toBe(true);
    expect($('ccf-google-btn').textContent).toContain('Asha K');
    expect($('ccf-google-or').style.display).toBe('none');
  });

  test('pop-up blocked: asks to allow pop-ups or type the email', () => {
    popup(true);
    window.open = jest.fn(() => null);
    $('ccf-google-btn').click();
    expect($('ccf-contact-hint').textContent).toContain('allow pop-ups');
  });

  test('contact check: required, and the ticked box makes it the WhatsApp number', () => {
    const t = popup(false);
    expect(t.contactCheck().ok).toBe(false);
    expect($('ccf-contact-hint').textContent).toBe('Enter a valid contact number.');
    $('ccf-contact-input').value = '98765 43210';
    expect(t.contactCheck()).toEqual({ ok: true, phone: '9876543210', wa: null });
    $('ccf-contact-wa').checked = true;
    expect(t.contactCheck()).toEqual({ ok: true, phone: '9876543210', wa: '9876543210' });
  });
});

describe('unlock sheet: Google sign-in and mobile look (phase 105)', () => {
  const $ = (id) => document.getElementById(id);
  function sheet(googleOn) {
    const t = loadProductPage();
    t.setGoogleOn(googleOn);
    const f = jest.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).indexOf('generate-discount') !== -1
        ? { code: 'EMAIL_G', percentage: 15, expiryDays: 7 } : {}),
    }));
    window.fetch = f;
    t.openUnlockSheet('line', 15);
    return { t, f };
  }

  test('no Google button when Google is not set up', () => {
    sheet(false);
    expect($('ccf-unlock-google')).toBeNull();
  });

  test('the G logo sits inside the email field, and fills email + name into the unlock', async () => {
    const { f } = sheet(true);
    const g = $('ccf-unlock-google');
    // Phase 108u (sketch): G inside the email field on the right, no words.
    expect(g.parentNode).toBe($('ccf-unlock-email').parentNode);
    expect(g.getAttribute('data-ccf-g-inline')).toBe('1');
    expect(g.style.right).toBe('6px');
    expect(g.textContent).not.toContain('Continue');
    expect($('ccf-unlock-google-or')).toBeNull();
    let opened = '';
    window.open = jest.fn((u) => { opened = u; return {}; });
    g.click();
    const nonce = new URL(opened).searchParams.get('nonce');
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://api.shopireachboost.com',
      data: { type: 'ccf-google', nonce, ok: true, email: 'asha@example.com', name: 'Asha K' },
    }));
    expect($('ccf-unlock-email').value).toBe('asha@example.com');
    expect($('ccf-unlock-google').getAttribute('aria-label')).toContain('Asha K');
    $('ccf-unlock-phone').value = '9876543210';
    $('ccf-unlock-email-btn').click();
    await new Promise((r) => setTimeout(r, 20));
    const c = f.mock.calls.find((x) => String(x[0]).indexOf('generate-discount') !== -1);
    expect(JSON.parse(c[1].body)).toMatchObject({ email: 'asha@example.com', name: 'Asha K', source: 'unlock' });
  });

  test('the first tap on the email field opens Google sign-in, only once', () => {
    sheet(true);
    window.open = jest.fn(() => ({}));
    $('ccf-unlock-email').click();
    $('ccf-unlock-email').click();
    expect(window.open).toHaveBeenCalledTimes(1);
  });

  test('pop-up blocked shows the hint inside the unlock sheet', () => {
    sheet(true);
    window.open = jest.fn(() => null);
    $('ccf-unlock-google').click();
    expect($('ccf-unlock-hint').textContent).toContain('allow pop-ups');
  });

  test('the price box fills the column, small radius, no bounce animation', () => {
    const t = loadProductPage();
    t.setDiscountConfig({ ...DISCOUNT_CONFIG });
    t.injectProductNudge();
    const n = $('ccf-product-nudge');
    expect(n.style.width).toBe('100%');
    expect(n.style.boxSizing).toBe('border-box');
    expect(n.style.borderRadius).toBe('8px');
    expect(n.style.animation).toBe('');
    expect(n.style.background).not.toContain('gradient');
  });
});

describe('popup shows once per shopper (phase 105b)', () => {
  const $ = (id) => document.getElementById(id);
  afterEach(() => { delete window.Notification; });
  function page() {
    window.Notification = { permission: 'default' };
    return loadProductPage();
  }

  test('seen once, it does not come back on a later visit (new session)', () => {
    let t = page();
    t.showSoftPrompt('page_load', null);
    expect($('ccf-push-prompt')).not.toBeNull();
    sessionStorage.clear();
    document.body.innerHTML = '';
    t.showSoftPrompt('page_load', null);
    expect($('ccf-push-prompt')).toBeNull();
  });

  test('opening the unlock window counts as the popup', () => {
    const t = page();
    t.openUnlockSheet('line', 15);
    document.getElementById('ccf-unlock-close').click();
    t.showSoftPrompt('page_load', null);
    expect($('ccf-push-prompt')).toBeNull();
  });

  test('Google sign-in in the unlock window stops the popup for good', () => {
    const t = page();
    t.setGoogleOn(true);
    t.openUnlockSheet('line', 15);
    let opened = '';
    window.open = jest.fn((u) => { opened = u; return {}; });
    $('ccf-unlock-google').click();
    const nonce = new URL(opened).searchParams.get('nonce');
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://api.shopireachboost.com',
      data: { type: 'ccf-google', nonce, ok: true, email: 'asha@example.com', name: 'Asha K' },
    }));
    document.body.innerHTML = '';
    sessionStorage.clear();
    t.showSoftPrompt('page_load', null);
    expect($('ccf-push-prompt')).toBeNull();
    expect(localStorage.getItem('ccf_known_email')).toContain('asha@example.com');
  });

  test('a shopper who already left an email never gets the popup', () => {
    const t = page();
    localStorage.setItem('ccf_known_email', JSON.stringify({ email: 'a@b.co', ts: 1 }));
    t.showSoftPrompt('page_load', null);
    expect($('ccf-push-prompt')).toBeNull();
  });
});

describe('unlock button shine (phase 105c)', () => {
  test('the Unlock button gets the shine class and the shine styles load once', () => {
    const t = loadProductPage();
    t.setDiscountConfig({ ...DISCOUNT_CONFIG });
    t.injectProductNudge();
    const cta = document.querySelector('#ccf-product-nudge .ccf-unlock-cta');
    expect(cta.textContent).toBe('Unlock this price');
    const css = document.getElementById('ccf-shine-styles').textContent;
    expect(css).toContain('@keyframes ccfCtaShine');
    expect(css).toContain('prefers-reduced-motion');
    expect(document.querySelectorAll('#ccf-shine-styles').length).toBe(1);
  });
});

// Phase 107b — the phone popup is short: no repeated "% off" box, no footer.
describe('phone popup is compact', () => {
  test('no discount badge or branding on phones, short default headline', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    const t = loadProductPage();
    window.Notification = { permission: 'default' };
    t.setPopupConfig({ accentColor: '#111111' });
    t.showSoftPrompt('page_load', null);
    const w = document.getElementById('ccf-push-prompt');
    expect(w).not.toBeNull();
    expect(w.querySelector('.ccf-discount-badge')).toBeNull();
    expect(document.getElementById('ccf-email-input').placeholder).toMatch(/15% off/);
    const brand = w.querySelector('.ccf-branding');
    if (brand) expect(brand.style.display).toBe('none');
    expect(document.getElementById('ccf-prompt-text').textContent).toBe('Get deals & restock alerts');
    expect(w.textContent).not.toContain('without notifications');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  });
});

// Phase 107c — popup switched on with no image: only the details show.
describe('popup without an image', () => {
  const show = (w, cfg) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
    const t = loadProductPage();
    window.Notification = { permission: 'default' };
    t.setPopupConfig(cfg);
    t.showSoftPrompt('page_load', null);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    return document.getElementById('ccf-push-prompt');
  };
  test('desktop split: no empty colour panel, one narrow card', () => {
    const w = show(1024, { accentColor: '#111111' });
    expect(w.innerHTML).not.toContain('#667eea');
    expect(w.style.maxWidth).toBe('420px');
    expect(document.getElementById('ccf-email-input')).not.toBeNull();
  });
  test('phone split: no empty colour block', () => {
    const w = show(375, { accentColor: '#111111' });
    expect(w.innerHTML).not.toContain('#667eea');
    expect([...w.children].some((c) => c.style.height === '200px')).toBe(false);
  });
  test('with an image the photo still shows', () => {
    const w = show(1024, { accentColor: '#111111', imageUrl: 'https://cdn.example.com/a.jpg' });
    expect(w.querySelector('img[src="https://cdn.example.com/a.jpg"]')).not.toBeNull();
  });
});
