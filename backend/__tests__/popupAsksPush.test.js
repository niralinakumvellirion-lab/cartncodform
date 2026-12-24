/**
 * @jest-environment jsdom
 *
 * Phase 169 — every popup design a seller can pick only collected details, so once a design was picked no
 * shopper was asked for browser alerts any more. The popup asks once, after the details are saved.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-push.js'), 'utf8');
const SHOP = 't.myshopify.com';
const OFF = { enabled: false, percentage: 0 };
const $ = (id) => document.getElementById(id);
const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
let posts;
let saved;

function show(styleId) {
  window.__ccf_test = {};
  document.head.innerHTML = '';
  document.body.innerHTML = `<div id="ccf-embed-root" data-shop="${SHOP}"></div>`;
  window.ShopifyAnalytics = { meta: { page: { pageType: 'home' } } };
  window.Shopify = { shop: SHOP };
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  const t = window.__ccf_test;
  t.setDiscountConfig({ emailDiscount: OFF, pushDiscount: OFF, phoneDiscount: OFF, bothDiscount: OFF,
    whatsappCapture: { enabled: false }, birthdayCapture: { popup: { enabled: false } } });
  t.setPopupConfig({ styleId });
  t.showSoftPrompt('page_load', null);
  window.CCFPush = { canPush: jest.fn(() => true), subscribe: jest.fn(() => Promise.resolve('tok')) };
}
async function fillAndSend() {
  $('ccf-email-input').value = 'asha@example.com';
  $('ccf-contact-input').value = '9876543210';
  $('ccf-offer-btn').click();
  await flush();
}

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  window.Notification = { permission: 'default' };
  posts = [];
  saved = true;
  global.fetch = jest.fn((url, opts) => {
    if (/generate-discount/.test(url)) posts.push(JSON.parse(opts.body));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(/generate-discount/.test(url) ? { success: saved } : {}) });
  });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test.each(['offer_clean', 'offer_gift', 'offer_coupon', 'offer_header', 'offer_editorial', 'offer_mint', 'offer_side'])(
  '%s: details saved first, then asks for browser alerts once', async (id) => {
    show(id);
    expect(window.CCFPush.subscribe).not.toHaveBeenCalled();
    await fillAndSend();
    expect(posts[0]).toMatchObject({ action: 'collect', email: 'asha@example.com' });
    expect($('ccf-offer-thanks')).not.toBeNull();
    expect(window.CCFPush.subscribe).toHaveBeenCalledTimes(1);
  });

test('a shopper who says no keeps the offer', async () => {
  show('offer_clean');
  window.CCFPush.subscribe = jest.fn(() => Promise.reject(new Error('denied')));
  await fillAndSend();
  expect($('ccf-offer-thanks')).not.toBeNull();
  expect(localStorage.getItem('ccf_details')).toBe('1');
});

test('not asked when the details were not saved', async () => {
  saved = false;
  show('offer_clean');
  await fillAndSend();
  expect(window.CCFPush.subscribe).not.toHaveBeenCalled();
});

test('not asked when already signed up, or when the browser cannot', async () => {
  show('offer_clean');
  localStorage.setItem(`ccf_subscribed_${SHOP}`, '1');
  await fillAndSend();
  expect(window.CCFPush.subscribe).not.toHaveBeenCalled();
  localStorage.clear(); sessionStorage.clear();
  show('offer_clean');
  window.CCFPush.canPush = () => false;
  await fillAndSend();
  expect(window.CCFPush.subscribe).not.toHaveBeenCalled();
});
