'use strict';

/**
 * ccf-gift-guard.js (Phase 85): a free gift line is taken out of the cart when its product drops below
 * the quantity that unlocked it. The script runs in a small fake browser (vm) with a fake cart.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(
  path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-gift-guard.js'), 'utf8');

const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 10; i++) await tick(); };

function browser({ pathname = '/products/kurta', cart }) {
  const calls = [];
  let reloaded = 0;
  const events = [];
  const state = { cart };
  const fetch = jest.fn(async (url, opts = {}) => {
    calls.push({ url, body: opts.body ? JSON.parse(opts.body) : null });
    if (url === '/cart.js') return { ok: true, json: async () => state.cart };
    if (url === '/cart/update.js') return { ok: true, json: async () => ({}) };
    return { ok: true, json: async () => ({}) };
  });
  const listeners = {};
  const window = {
    fetch,
    location: { pathname, reload: () => { reloaded += 1; } },
  };
  const document = {
    readyState: 'complete',
    addEventListener: (t, f) => { listeners[t] = f; },
    dispatchEvent: (e) => events.push(e.type),
  };
  function CustomEvent(type) { this.type = type; }
  const timers = [];
  const ctx = { window, document, CustomEvent, setTimeout: (f) => { timers.push(f); }, JSON, Number, String, parseInt };
  vm.runInNewContext(SRC, ctx);
  return {
    window, calls, events, state, runTimers: () => { while (timers.length) timers.shift()(); },
    get reloaded() { return reloaded; },
    updates: () => calls.filter((c) => c.url === '/cart/update.js').map((c) => c.body.updates),
  };
}

const item = (key, productId, quantity, properties = {}) => ({ key, product_id: productId, quantity, properties });
const GIFT = (min, forId = 555) => item('gift:1', 900, 1, { _ccf_gift: '1', _ccf_gift_for: String(forId), _ccf_gift_min: String(min) });

describe('giftsToRemove', () => {
  const get = (cart) => browser({ cart }).window.__ccfGiftGuardTest.giftsToRemove(cart);

  test('product still at the gift quantity → keep the gift', () => {
    expect(get({ items: [item('a', 555, 3), GIFT(3)] })).toEqual([]);
  });
  test('below the gift quantity → remove it', () => {
    expect(get({ items: [item('a', 555, 2), GIFT(3)] }).map((i) => i.key)).toEqual(['gift:1']);
  });
  test('product gone → remove it', () => {
    expect(get({ items: [GIFT(2)] })).toHaveLength(1);
  });
  test('several lines of the product (variants) count together', () => {
    expect(get({ items: [item('a', 555, 1), item('b', 555, 2), GIFT(3)] })).toEqual([]);
  });
  test('the gift itself never counts toward its quantity', () => {
    expect(get({ items: [item('a', 900, 1), GIFT(2, 900)] })).toHaveLength(1);
  });
  test('gift lines from before Phase 85 (no _ccf_gift_for) are left alone', () => {
    expect(get({ items: [item('g', 900, 1, { _ccf_gift: '1' })] })).toEqual([]);
  });
});

describe('watching the cart', () => {
  test('after a theme cart change below the gift quantity → the gift is set to 0', async () => {
    const b = browser({ cart: { items: [item('a', 555, 1), GIFT(2)] } });
    await b.window.fetch('/cart/change.js', { method: 'POST', body: '{}' });
    await settle();
    b.runTimers();
    await settle();
    expect(b.updates()).toEqual([{ 'gift:1': 0 }]);
    expect(b.events).toContain('ccf:gift-removed');
    expect(b.reloaded).toBe(0);
  });

  test('a cart write that keeps the tier → nothing removed', async () => {
    const b = browser({ cart: { items: [item('a', 555, 2), GIFT(2)] } });
    await b.window.fetch('/cart/add.js', { method: 'POST', body: '{}' });
    await settle();
    b.runTimers();
    await settle();
    expect(b.updates()).toEqual([]);
  });

  test('other requests are not watched', async () => {
    const b = browser({ cart: { items: [item('a', 555, 1), GIFT(2)] } });
    await b.window.fetch('/products/kurta.js', {});
    await settle();
    b.runTimers();
    await settle();
    expect(b.calls.filter((c) => c.url === '/cart.js')).toHaveLength(0);
  });

  test('cart page: checked on open, page drawn again once after removing', async () => {
    const b = browser({ pathname: '/cart', cart: { items: [item('a', 555, 1), GIFT(2)] } });
    await settle();
    expect(b.updates()).toEqual([{ 'gift:1': 0 }]);
    expect(b.reloaded).toBe(1);
  });

  test('cart page with nothing to remove → no reload', async () => {
    const b = browser({ pathname: '/cart', cart: { items: [item('a', 555, 2), GIFT(2)] } });
    await settle();
    expect(b.updates()).toEqual([]);
    expect(b.reloaded).toBe(0);
  });
});

describe('theme blocks', () => {
  const block = (name) => fs.readFileSync(path.join(__dirname, '../../extensions/cartncodform-embed/blocks', name), 'utf8');

  test('the app embed loads the gift check on every page, even with push turned off', () => {
    const liquid = block('push-notifications.liquid');
    const tag = liquid.indexOf("{{ 'ccf-gift-guard.js' | asset_url }}");
    expect(tag).toBeGreaterThan(-1);
    expect(tag).toBeLessThan(liquid.indexOf('{% if block.settings.enable_push %}'));
  });

  test('the tier block passes the product id', () => {
    expect(block('quantity-tiers.liquid')).toContain('data-product-id="{{ product.id }}"');
  });
});
