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

describe('phase 195: opened from a message link', () => {
  const visits = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/attribution/visit')).map(([, o]) => JSON.parse(o.body));
  const land = (search, allowed = true) => {
    window.history.pushState({}, '', `/products/kurta${search}`);
    const t = load({ customerPrivacy: { analyticsProcessingAllowed: () => allowed } });
    jest.advanceTimersByTime(2100);
    return t;
  };
  beforeEach(() => { jest.useFakeTimers(); localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { jest.useRealTimers(); window.history.pushState({}, '', '/'); });

  test('tells the server which message, and takes the mark out of the address bar', () => {
    land('?ccf_me=abc.def&size=M');
    expect(visits()).toEqual([{ shopDomain: 'localhost', sessionId: localStorage.getItem('ccf_analytics_session_localhost'), me: 'abc.def' }]);
    expect(visits()[0].sessionId).toMatch(/^[a-f0-9-]{36}$/);
    expect(window.location.search).toBe('?size=M');
  });
  test.each([['?size=M&ccf_me=a.b', '?size=M'], ['?ccf_me=a.b', ''], ['?a=1&ccf_me=a.b&c=2', '?a=1&c=2']])('%s becomes "%s"', (from, to) => {
    land(from);
    expect(window.location.search).toBe(to);
  });
  test("an email's job id goes too; a notification's doesn't, that browser is known", () => {
    land('?ccf_src=email&ccf_job=64b000000000000000000001');
    expect(visits()[0].job).toBe('64b000000000000000000001');
    fetchMock.mockClear();
    land('?ccf_src=push&ccf_job=64b000000000000000000002');
    expect(visits()).toEqual([]);
  });
  test('not when the shopper said no to tracking, and not on an ordinary visit', () => {
    land('?ccf_me=abc.def', false);
    expect(window.location.search).toBe('');
    land('?size=M');
    expect(visits()).toEqual([]);
  });
});
