/**
 * @jest-environment jsdom
 *
 * Phase 108s — the seller's discount moves round the "Unlock offer" popup's
 * border: moving text, ticker bands, or a light runner with a badge.
 */
'use strict';

const path = require('path');
const fs = require('fs');

const SCRIPT = fs.readFileSync(
  path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-push.js'), 'utf8');
const { borderOfferWords, pickBorderOffer } = require('../utils/borderOffer');
const { sanitizeStyleFields } = require('../utils/popupStyles');

const WORDS = ['MIX & MATCH', '2 FOR ₹1,699', '3 FOR ₹2,299', 'BEST VALUE', '4 FOR ₹2,699'];

function setWidth(w) { Object.defineProperty(window, 'innerWidth', { configurable: true, value: w }); }
function show(popup, words = WORDS, width = 1024, mobilePopup = null) {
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
    emailDiscount: { enabled: false, percentage: 15 }, pushDiscount: { enabled: false, percentage: 0 },
    phoneDiscount: { enabled: false, percentage: 0 }, bothDiscount: { enabled: false, percentage: 0 },
    whatsappCapture: { enabled: false }, birthdayCapture: { popup: { enabled: false } },
    borderOffer: words,
  });
  t.setPopupConfig(popup);
  if (mobilePopup) t.setMobilePopupConfig(mobilePopup);
  t.setGoogleOn(true);
  t.showSoftPrompt('page_load', null);
  setWidth(1024);
  const w = document.getElementById('ccf-push-prompt');
  if (w) w.getBoundingClientRect = () => ({ left: 300, top: 120, width: 380, height: 330, right: 680, bottom: 450 });
  jest.advanceTimersByTime(1000);
  return w;
}
const frame = () => document.getElementById('ccf-sk-frame');
const SETTINGS_SRC = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/app/admin/screens/Settings.jsx'), 'utf8');

beforeAll(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
beforeEach(() => { jest.useFakeTimers(); window.Notification = { permission: 'default' }; });
afterEach(() => { jest.useRealTimers(); document.body.innerHTML = ''; });

describe('phase 175: light on the shopper’s phone', () => {
  const border = { enabled: true, styleId: 'offer_clean', styleFields: { ofBorder: 'text' } };

  test('the words move about 30 times a second, not on every screen frame', () => {
    show(border);
    const words = frame().querySelector('textPath');
    const moves = jest.spyOn(words, 'setAttribute');
    jest.advanceTimersByTime(1000);
    expect(moves.mock.calls.length).toBeGreaterThan(20);
    expect(moves.mock.calls.length).toBeLessThanOrEqual(34);
    expect(new Set(moves.mock.calls.map((c) => c[1])).size).toBe(moves.mock.calls.length); // each one a real step
  });

  test('its layout work stays inside the frame', () => {
    expect(SCRIPT).toMatch(/font-family:inherit;contain:strict;/);
  });

  test('the answer to the theme colour report is read, so the page can finish loading', () => {
    const tiers = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-tiers.js'), 'utf8');
    [SCRIPT, tiers].forEach((src) => {
      const at = src.indexOf("/apps/cartncodform/theme-color?shop=");
      expect(src.slice(at, src.indexOf('.catch(', at))).toMatch(/return r && r\.text && r\.text\(\)/);
    });
  });
});

describe('offer words (backend)', () => {
  test('bundle offer: heading, prices and badge, shop currency', () => {
    const offer = { enabled: true, volume: { heading: 'Mix & match', discountType: 'bundle',
      tiers: [{ minQty: 2, price: 1699 }, { minQty: 3, price: 2299, badge: 'Best value' }, { minQty: 4, price: 2699 }] } };
    expect(borderOfferWords(offer, 'INR')).toEqual(WORDS);
  });
  test('percent, amount and free offers; default heading left out', () => {
    const v = (discountType, tiers) => ({ enabled: true, volume: { heading: 'Buy more, save more', discountType, tiers } });
    expect(borderOfferWords(v('percent', [{ minQty: 2, percent: 10 }]), 'INR')).toEqual(['BUY 2, GET 10% OFF']);
    expect(borderOfferWords(v('amount', [{ minQty: 3, amount: 200 }]), 'INR')).toEqual(['BUY 3, SAVE ₹200']);
    expect(borderOfferWords(v('free', [{ minQty: 3, freeQty: 1 }]), 'INR')).toEqual(['BUY 2 GET 1 FREE']);
    expect(borderOfferWords(v('bxgy', [{ minQty: 2, freeQty: 1 }]), 'INR')).toEqual(['BUY 2 GET 1 FREE']);
  });
  test('an off offer or no offer shows nothing', () => {
    expect(borderOfferWords({ enabled: false, volume: { tiers: [{ minQty: 2, percent: 10 }] } })).toEqual([]);
    expect(borderOfferWords(null)).toEqual([]);
    expect(pickBorderOffer(null, [{ enabled: false, volume: { tiers: [{}] } }])).toBeNull();
  });
  test('the page offer wins, else the first live one', () => {
    const a = { enabled: true, volume: { tiers: [{ minQty: 2 }] } };
    const b = { enabled: true, volume: { tiers: [{ minQty: 3 }] } };
    expect(pickBorderOffer(b, [a])).toBe(b);
    expect(pickBorderOffer(null, [{ enabled: false }, a])).toBe(a);
  });
  test('seller choices are saved only when valid', () => {
    expect(sanitizeStyleFields({ ofBorder: 'runner', ofBorderText: ' Sale ', ofBorderColor: '#FF0000' }))
      .toMatchObject({ ofBorder: 'runner', ofBorderText: 'Sale', ofBorderColor: '#ff0000' });
    expect(sanitizeStyleFields({ ofBorder: 'spin' })).not.toHaveProperty('ofBorder');
  });
});

describe('store popup border', () => {
  test('default is moving text: words glide round a slim frame', () => {
    const w = show({ styleId: 'offer_clean' });
    const f = frame();
    expect(f).not.toBeNull();
    expect(f.nextSibling).toBe(w); // behind the card
    const tp = f.querySelector('textPath');
    expect(tp.textContent).toContain('MIX & MATCH  •  2 FOR ₹1,699');
    // Phase 108t: the words really move (a timer moves startOffset), and keep moving.
    const at0 = Number(tp.getAttribute('startOffset'));
    jest.advanceTimersByTime(3000);
    const at1 = Number(tp.getAttribute('startOffset'));
    expect(at1).toBeGreaterThan(at0);
    expect(f.querySelector('animate')).toBeNull();
    expect(f.style.left).toBe('280px'); // 20px frame round the card
    expect(f.style.width).toBe('420px');
  });
  test('ticker bands: one above, one below, moving opposite ways', () => {
    show({ styleId: 'offer_gift', styleFields: { ofBorder: 'ticker' } });
    const runs = frame().querySelectorAll('.ccf-sk-tick');
    expect(runs).toHaveLength(2);
    expect(runs[1].className).toContain('ccf-sk-tickr');
    expect(runs[0].textContent).toContain('BEST VALUE');
    expect(runs[0].style.animationDelay).toMatch(/^-?[0-9.]+s$/);
  });
  test('light runner + badge: the badge shows one offer at a time', () => {
    show({ styleId: 'offer_mint', styleFields: { ofBorder: 'runner' } });
    expect(frame().querySelector('.ccf-sk-spin')).not.toBeNull();
    const b = document.getElementById('ccf-sk-badge');
    expect(b.textContent).toBe('MIX & MATCH');
    jest.advanceTimersByTime(2600);
    expect(b.textContent).toBe('2 FOR ₹1,699');
  });
  test('off, or no saved offer: no border', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBorder: 'off' } });
    expect(frame()).toBeNull();
    show({ styleId: 'offer_clean' }, []);
    expect(frame()).toBeNull();
  });
  test("the seller's own words replace the offer", () => {
    show({ styleId: 'offer_clean', styleFields: { ofBorderText: 'DIWALI SALE' } });
    expect(frame().querySelector('textPath').textContent).toContain('DIWALI SALE');
    expect(frame().querySelector('textPath').textContent).not.toContain('MIX');
  });
  test('the border goes when the popup closes', () => {
    const w = show({ styleId: 'offer_clean', styleFields: { ofBorder: 'runner' } });
    w.parentNode.removeChild(w);
    jest.advanceTimersByTime(400);
    expect(frame()).toBeNull();
    expect(document.getElementById('ccf-sk-badge')).toBeNull();
  });
  // Phase 108x — sunburst rays behind the popup.
  test('sunburst rays only when the seller picks them', () => {
    show({ styleId: 'offer_clean' });
    expect(document.getElementById('ccf-sk-rays')).toBeNull();
    const w = show({ styleId: 'offer_gift', styleFields: { ofBgEffect: 'rays' } });
    const rays = document.getElementById('ccf-sk-rays');
    expect(rays).not.toBeNull();
    expect(rays.style.pointerEvents).toBe('none');
    expect(rays.querySelector('.ccf-sk-rays-disc')).not.toBeNull();
    expect(document.getElementById('ccf-sk-rays-styles').textContent).toMatch(/@keyframes ccfSkRays/);
    // sits behind the popup
    expect(rays.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    w.parentNode.removeChild(w);
    jest.advanceTimersByTime(400);
    expect(document.getElementById('ccf-sk-rays')).toBeNull();
  });
  test('rays choice is saved only when valid; border text colour kept', () => {
    expect(sanitizeStyleFields({ ofBgEffect: 'rays', ofBorderTextColor: '#FFCC00' }))
      .toMatchObject({ ofBgEffect: 'rays', ofBorderTextColor: '#ffcc00' });
    expect(sanitizeStyleFields({ ofBgEffect: 'spiral' })).not.toHaveProperty('ofBgEffect');
  });
  test('border text colour from the seller', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBorderTextColor: '#ffcc00' } });
    expect(frame().querySelector('text').getAttribute('fill')).toBe('#ffcc00');
  });
  test('words are text, never markup', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBorder: 'ticker' } }, ['<img src=x onerror=alert(1)>']);
    expect(frame().querySelector('img')).toBeNull();
  });
});

// Phase 108z — rays clearly visible, every "Unlock offer" look, desktop and phone.
describe('sunburst rays (phase 108z)', () => {
  const OFFER_IDS = ['offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon', 'offer_header',
    'offer_editorial', 'offer_mint', 'offer_side'];
  const SETTINGS = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/app/admin/screens/Settings.jsx'), 'utf8');
  const z = (el) => parseInt(el.style.zIndex, 10);
  function checkLayer(w) {
    const rays = document.getElementById('ccf-sk-rays');
    const ov = document.getElementById('ccf-overlay');
    expect(rays).not.toBeNull();
    // over the dark backdrop, under the popup
    expect(rays.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(z(w)).toBeGreaterThanOrEqual(z(rays));
    if (ov) {
      expect(ov.compareDocumentPosition(rays) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(z(rays)).toBeGreaterThanOrEqual(z(ov));
    }
  }
  test.each(OFFER_IDS)('%s draws the rays on desktop', (id) => {
    checkLayer(show({ styleId: id, styleFields: { ofBgEffect: 'rays' } }));
  });
  test.each(OFFER_IDS)('%s draws the rays on a phone', (id) => {
    const w = show({ styleId: id, styleFields: { ofBgEffect: 'rays' } }, WORDS, 375);
    expect(w).not.toBeNull();
    checkLayer(w);
  });
  test('Plain dark draws no rays', () => {
    show({ styleId: 'offer_sheet', styleFields: { ofBgEffect: 'off' } }, WORDS, 375);
    expect(document.getElementById('ccf-sk-rays')).toBeNull();
    show({ styleId: 'offer_coupon', styleFields: { ofBgEffect: 'off' } });
    expect(document.getElementById('ccf-sk-rays')).toBeNull();
  });
  // Phase 108z3: the seller controls colour, strength, count and speed.
  const white = (g) => parseFloat(g.match(/^repeating-conic-gradient\(rgba\(\d+,\d+,\d+,([0-9.]+)\)/)[1]);
  test('automatic rays: clearly visible on desktop, softer white on phones', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const look = window.__ccf_test.raysLook;
    expect(white(look({}, false).background)).toBeGreaterThanOrEqual(0.2);
    expect(white(look({}, true).background)).toBeLessThanOrEqual(0.14);
    expect(look({}, false).seconds).toBe(60);
  });
  test('seller choices change the rays', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const look = window.__ccf_test.raysLook;
    const l = look({ ofRaysColor: '#FFCC00', ofRaysStrength: 'strong', ofRaysCount: '12', ofRaysSpeed: 'fast' }, true);
    expect(l.background).toBe('repeating-conic-gradient(rgba(255,204,0,0.85) 0deg 15deg,rgba(0,0,0,0.85) 15deg 30deg)');
    expect(l.seconds).toBe(20);
    expect(look({ ofRaysSpeed: 'off' }, false).seconds).toBe(0);
    expect(look({ ofRaysCount: '24' }, false).background).toContain('0deg 7.5deg');
    // bad values fall back to the automatic look
    expect(look({ ofRaysColor: 'red;x', ofRaysCount: '99', ofRaysStrength: 'max', ofRaysSpeed: 'warp' }, false))
      .toEqual(look({}, false));
  });
  test('the store disc uses the seller choices', () => {
    show({ styleId: 'offer_gift', styleFields: { ofBgEffect: 'rays', ofRaysSpeed: 'off' } });
    const disc = document.querySelector('#ccf-sk-rays .ccf-sk-rays-disc');
    expect(disc.style.animation).toBe('none');
    show({ styleId: 'offer_gift', styleFields: { ofBgEffect: 'rays', ofRaysSpeed: 'slow' } });
    expect(document.querySelector('#ccf-sk-rays .ccf-sk-rays-disc').style.animationDuration).toBe('120s');
  });
  test('admin preview draws the same rays as the store', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const store = window.__ccf_test.raysLook;
    const { raysLook } = require('../../frontend/app/admin/lib/popupStyles');
    const cases = [{}, { ofRaysColor: '#123456', ofRaysStrength: 'soft', ofRaysCount: '24', ofRaysSpeed: 'slow' },
      { ofRaysStrength: 'medium', ofRaysCount: '12', ofRaysSpeed: 'off' }, { ofRaysColor: 'nope', ofRaysCount: 7 }];
    cases.forEach((c) => [true, false].forEach((ph) => expect(raysLook(c, ph)).toEqual(store(c, ph))));
    const css = document.getElementById('ccf-sk-rays-styles').textContent;
    expect(css).toContain(SETTINGS.match(/const CCF_RAYS_MASK = '([^']+)'/)[1]);
  });
  test('sunburst controls show only with rays on, and are saved only when valid', () => {
    const { POPUP_STYLES } = require('../../frontend/app/admin/lib/popupStyles');
    const keys = ['ofRaysColor', 'ofRaysStrength', 'ofRaysCount', 'ofRaysSpeed'];
    ['offer_clean', 'offer_sheet', 'offer_coupon'].forEach((id) => {
      const fields = POPUP_STYLES[id].extraFields.filter((f) => keys.includes(f.key));
      expect(fields.map((f) => f.key)).toEqual(keys);
      fields.forEach((f) => expect(f.showWhen).toEqual({ ofBgEffect: 'rays' }));
    });
    expect(sanitizeStyleFields({ ofRaysColor: '#FFCC00', ofRaysStrength: 'soft', ofRaysCount: '24', ofRaysSpeed: 'off' }))
      .toMatchObject({ ofRaysColor: '#ffcc00', ofRaysStrength: 'soft', ofRaysCount: '24', ofRaysSpeed: 'off' });
    const bad = sanitizeStyleFields({ ofRaysColor: 'red', ofRaysStrength: 'max', ofRaysCount: '99', ofRaysSpeed: 'warp' });
    keys.forEach((k) => expect(bad).not.toHaveProperty(k));
  });
  test('admin draws the rays over the whole backdrop, for offer looks only', () => {
    expect(SETTINGS).toMatch(/indexOf\('offer_'\) === 0 && \(styleFields \|\| \{\}\)\.ofBgEffect === 'rays'/);
    expect(SETTINGS).toMatch(/<DeviceFrameThumb device=\{device\} spec=\{spec\} maxH=\{maxH\} rays=\{rays\}>/);
    // not squeezed into a small box round the card any more
    expect(SETTINGS).not.toMatch(/rgba\(17,17,17,0\.82\)/);
  });
});

// Phase 108z4 — phones get the sunburst saved on the Desktop tab when the
// Mobile tab has its own style but no sunburst of its own.
describe('sunburst on phones follows the computer (phase 108z4)', () => {
  const DESK = { styleId: 'offer_clean', mobileStyleOverride: true,
    styleFields: { ofBgEffect: 'rays', ofRaysColor: '#ff0000', ofRaysSpeed: 'slow' } };
  test('Mobile tab with its own style and no sunburst: phones show the computer rays', () => {
    show(DESK, WORDS, 375, { styleId: 'offer_coupon', styleFields: { cornerRadius: 10 } });
    expect(document.getElementById('ccf-sk-rays')).not.toBeNull();
    expect(document.querySelector('#ccf-sk-rays .ccf-sk-rays-disc').style.animationDuration).toBe('120s');
  });
  test('Mobile tab set to Plain dark keeps phones plain', () => {
    show(DESK, WORDS, 375, { styleId: 'offer_coupon', styleFields: { ofBgEffect: 'off' } });
    expect(document.getElementById('ccf-sk-rays')).toBeNull();
  });
  test('Mobile tab own sunburst wins over the computer one', () => {
    show(DESK, WORDS, 375, { styleId: 'offer_coupon', styleFields: { ofBgEffect: 'rays', ofRaysSpeed: 'fast' } });
    expect(document.querySelector('#ccf-sk-rays .ccf-sk-rays-disc').style.animationDuration).toBe('20s');
  });
  test('admin and store use the same rule', () => {
    show(DESK);
    const store = window.__ccf_test.withDesktopRays;
    const { withDesktopRays } = require('../../frontend/app/admin/lib/popupStyles');
    const d = { ofBgEffect: 'rays', ofRaysColor: '#00ff00', ofRaysCount: '12', cornerRadius: 4 };
    [[{ cornerRadius: 10 }, d], [{ ofBgEffect: 'off' }, d], [{ ofBgEffect: 'rays', ofRaysCount: '24' }, d],
      [undefined, d], [{ a: 1 }, undefined]].forEach(([m, dd]) => expect(withDesktopRays(m, dd)).toEqual(store(m, dd)));
    expect(withDesktopRays({ cornerRadius: 10 }, d)).toEqual(
      { cornerRadius: 10, ofBgEffect: 'rays', ofRaysColor: '#00ff00', ofRaysCount: '12' });
  });
  test('admin Mobile tab shows and edits the inherited sunburst', () => {
    expect(SETTINGS_SRC).toMatch(/withDesktopRays\(mobilePopup\.styleFields, popup\.styleFields\)/);
    expect(SETTINGS_SRC).toMatch(/\.\.\.raysCarry, \[f\.key\]: v/);
  });
});

// Phase 108z6 — the seller colours both ray parts.
describe('second ray colour (phase 108z6)', () => {
  test('picked colours are drawn strongly; untouched colours keep the soft look', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const look = window.__ccf_test.raysLook;
    expect(look({ ofRaysColor: '#ff69b4', ofRaysColor2: '#808080' }, true).background)
      .toBe('repeating-conic-gradient(rgba(255,105,180,0.5) 0deg 10deg,rgba(128,128,128,0.5) 10deg 20deg)');
    expect(look({ ofRaysColor2: '#00ff00', ofRaysStrength: 'strong' }, false).background)
      .toContain('rgba(0,255,0,0.85)');
    // nothing picked: soft white / dark as before
    expect(look({}, false).background).toBe('repeating-conic-gradient(rgba(255,255,255,0.26) 0deg 10deg,rgba(0,0,0,0.18) 10deg 20deg)');
    expect(look({ ofRaysColor2: 'bad' }, false)).toEqual(look({}, false));
  });
  test('admin matches the store, field shows with rays on, and is saved', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const { raysLook, POPUP_STYLES, withDesktopRays } = require('../../frontend/app/admin/lib/popupStyles');
    const store = window.__ccf_test;
    [{ ofRaysColor2: '#123456' }, { ofRaysColor: '#ff0000', ofRaysColor2: '#000000', ofRaysStrength: 'soft' }]
      .forEach((c) => [true, false].forEach((ph) => expect(raysLook(c, ph)).toEqual(store.raysLook(c, ph))));
    const f = POPUP_STYLES.offer_coupon.extraFields.find((x) => x.key === 'ofRaysColor2');
    expect(f).toMatchObject({ type: 'color', showWhen: { ofBgEffect: 'rays' } });
    expect(sanitizeStyleFields({ ofRaysColor2: '#ABCDEF' })).toEqual({ ofRaysColor2: '#abcdef' });
    // phones inherit it with the rest of the computer sunburst
    const d = { ofBgEffect: 'rays', ofRaysColor2: '#abcdef' };
    expect(withDesktopRays({}, d).ofRaysColor2).toBe('#abcdef');
    expect(store.withDesktopRays({}, d).ofRaysColor2).toBe('#abcdef');
  });
});

// Phase 108z7 — the seller's dark-shade reference: grey and near-black rays.
describe('dark shade sunburst (phase 108z7)', () => {
  const parts = (bg) => [...bg.matchAll(/rgba\((\d+),(\d+),(\d+),([0-9.]+)\)/g)].map((m) => m.slice(1).map(Number));
  test('black + black (saved on the store) still shows: second becomes dark grey, drawn strongly', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const [a, b] = parts(window.__ccf_test.raysLook({ ofRaysColor: '#000000', ofRaysColor2: '#000000' }, true).background);
    expect(a).toEqual([0, 0, 0, 0.5]);
    expect(b.slice(0, 3)).toEqual([56, 56, 56]);
    expect(b[3]).toBe(0.5);
  });
  test('same light colour: second is a darker shade', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const [a, b] = parts(window.__ccf_test.raysLook({ ofRaysColor: '#ffcc00', ofRaysColor2: '#ffcc00' }, false).background);
    expect(a.slice(0, 3)).toEqual([255, 204, 0]);
    expect(b.slice(0, 3)).toEqual([179, 143, 0]);
  });
  test('two different picked colours each show clearly (>= 0.35)', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const look = window.__ccf_test.raysLook;
    ['soft', 'medium', 'strong', 'auto'].forEach((st) => [true, false].forEach((ph) => {
      parts(look({ ofRaysColor: '#3a3a3a', ofRaysColor2: '#0d0d0d', ofRaysStrength: st }, ph).background)
        .forEach((p) => expect(p[3]).toBeGreaterThanOrEqual(0.35));
    }));
  });
  test('admin preview draws exactly the store rays', () => {
    show({ styleId: 'offer_clean', styleFields: { ofBgEffect: 'rays' } });
    const { raysLook } = require('../../frontend/app/admin/lib/popupStyles');
    [{ ofRaysColor: '#000000', ofRaysColor2: '#000000' }, { ofRaysColor: '#ffcc00', ofRaysColor2: '#ffcc00', ofRaysStrength: 'soft' },
      { ofRaysColor: '#3a3a3a', ofRaysColor2: '#0d0d0d', ofRaysCount: '24', ofRaysSpeed: 'off' }, {}, { ofRaysStrength: 'strong' }]
      .forEach((c) => [true, false].forEach((ph) => expect(raysLook(c, ph)).toEqual(window.__ccf_test.raysLook(c, ph))));
  });
});

