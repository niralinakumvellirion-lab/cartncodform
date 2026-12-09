'use strict';

/** Phase 91b: shops on their own domain must reach the storefront endpoints; nothing else changes. */
const { corsOptionsFor, isStorefrontPath } = require('../utils/corsPolicy');

const ALLOWED = ['https://app.shopireachboost.com'];

test('app, Shopify admin list and *.myshopify.com keep credentials', () => {
  expect(corsOptionsFor('https://app.shopireachboost.com', '/api/offers/x', ALLOWED)).toEqual({ origin: true, credentials: true });
  expect(corsOptionsFor('https://demo.myshopify.com', '/api/offers/x', ALLOWED)).toEqual({ origin: true, credentials: true });
  expect(corsOptionsFor(undefined, '/api/offers/x', ALLOWED)).toEqual({ origin: true, credentials: true });
});

test('a custom shop domain reaches storefront endpoints, without credentials', () => {
  for (const p of ['/apps/cartncodform/theme-color', '/apps/cartncodform/discount-config', '/api/events', '/api/push/cart-activity', '/api/attribution/click']) {
    expect(corsOptionsFor('https://aoulnek.com', p, ALLOWED)).toEqual({ origin: true, credentials: false });
  }
});

test('a custom domain gets no CORS on admin APIs, and never an error', () => {
  expect(corsOptionsFor('https://aoulnek.com', '/api/offers/x', ALLOWED)).toEqual({ origin: false });
  expect(corsOptionsFor('https://evil.example', '/api/stores', ALLOWED)).toEqual({ origin: false });
  expect(corsOptionsFor('http://aoulnek.com', '/api/events', ALLOWED)).toEqual({ origin: false });
});

test('storefront paths', () => {
  expect(isStorefrontPath('/apps/cartncodform/game?x=1')).toBe(true);
  expect(isStorefrontPath('/api/eventsx')).toBe(false);
  expect(isStorefrontPath('/api/push/subscribe')).toBe(false);
});
