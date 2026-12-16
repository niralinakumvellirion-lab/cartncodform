/**
 * @jest-environment jsdom
 *
 * Phase AR6: storefront visit events (/api/events) follow the shopper's answer on the store's privacy
 * banner (Shopify Customer Privacy API). No API on the page = allowed.
 */
'use strict';

const path = require('path');
const fs = require('fs');

const SCRIPT = fs.readFileSync(
  path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-push.js'),
  'utf8',
);

function load(shopify) {
  window.__ccf_test = {};
  if (shopify === undefined) delete window.Shopify; else window.Shopify = shopify;
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="ccf-embed-root" data-shop="test.myshopify.com"></div>';
  window.ShopifyAnalytics = { meta: { page: { pageType: 'home' } } };
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  return window.__ccf_test;
}

// The script wraps window.fetch (cart tracking), so keep our own handle on the mock underneath.
let fetchMock;
const eventCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/events'));

beforeEach(() => {
  fetchMock = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
  global.fetch = fetchMock;
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

test('shopper declined analytics: no visit events are sent', () => {
  const t = load({ customerPrivacy: { analyticsProcessingAllowed: () => false } });
  expect(t.trackingAllowed()).toBe(false);
  t.trackEvent('page_exit');
  expect(eventCalls()).toHaveLength(0);
});

test('shopper allowed analytics: visit events are sent', () => {
  const t = load({ customerPrivacy: { analyticsProcessingAllowed: () => true } });
  expect(t.trackingAllowed()).toBe(true);
  t.trackEvent('page_exit');
  expect(eventCalls().length).toBeGreaterThan(0);
});

test('no Customer Privacy API on the page: visit events are sent', () => {
  const t = load(undefined);
  expect(t.trackingAllowed()).toBe(true);
  t.trackEvent('page_exit');
  expect(eventCalls().length).toBeGreaterThan(0);
});

test('the script asks Shopify to load the Customer Privacy API', () => {
  const loadFeatures = jest.fn();
  load({ loadFeatures });
  expect(loadFeatures).toHaveBeenCalledWith([{ name: 'consent-tracking-api', version: '0.1' }], expect.any(Function));
});
