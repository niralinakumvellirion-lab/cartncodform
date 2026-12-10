/**
 * Phase 96 — the store's cart panel (ccf-bxgy-cart.js) with a "Buy N for a set price" offer:
 * circles with the set prices, the next step to unlock, the offer's products to add (paid).
 */
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-bxgy-cart.js'), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const OFFER = {
  enabled: true, offerId: 'o1', discountType: 'bundle', heading: 'Mix & match',
  tiers: [{ minQty: 2, price: 999 }, { minQty: 3, price: 1399 }],
  targetMode: 'products', targetIds: ['1', '2'], excludeIds: [], progressStyle: 'circles', progressColor: '#16A34A',
};
const PRODUCTS = [
  { id: 1, title: 'Kurta', handle: 'kurta', images: [], variants: [{ id: 11, title: 'Default Title', price: '600.00', available: true }] },
  { id: 2, title: 'Dupatta', handle: 'dupatta', images: [], variants: [{ id: 21, title: 'Default Title', price: '500.00', available: true }] },
  { id: 3, title: 'Bag', handle: 'bag', images: [], variants: [{ id: 31, title: 'Default Title', price: '900.00', available: true }] },
];

let cart;
let adds;

function setup(items) {
  cart = { currency: 'INR', total_price: 0, items };
  adds = [];
  window.Shopify = { shop: 'demo.myshopify.com', currency: { active: 'INR', rate: '1.0' } };
  global.fetch = jest.fn((url, init) => {
    const u = String(url);
    const ok = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body), clone() { return this; } });
    if (u.indexOf('/apps/cartncodform/discount-config') === 0) {
      const pid = new URL(u, 'http://x').searchParams.get('product_id');
      return ok({ quantityTiers: ['1', '2'].includes(pid) ? OFFER : { enabled: false } });
    }
    if (u === '/cart.js') return ok(cart);
    if (u.indexOf('/products.json') === 0) return ok({ products: PRODUCTS });
    if (u === '/cart/add.js') {
      const body = JSON.parse(init.body);
      adds.push(body.items[0]);
      cart.items.push({ key: 'k' + adds.length, product_id: 2, quantity: 1, price: 50000, product_title: 'Dupatta', properties: {} });
      return ok({ product_id: 2, properties: {} });
    }
    return ok({});
  });
  window.fetch = global.fetch;
  // eslint-disable-next-line no-eval
  window.eval(SRC);
}

test('after Add to cart: circles with set prices, next step, the offer products to add', async () => {
  setup([{ key: 'k0', product_id: 1, quantity: 1, price: 60000, product_title: 'Kurta', properties: {} }]);
  await window.fetch('/cart/add.js', { method: 'POST', body: JSON.stringify({ items: [{ id: 11, quantity: 1 }] }) });
  adds.length = 0;
  cart.items.pop();
  await wait(400);
  const panel = document.querySelector('[data-ccf-bxgy]');
  expect(panel).not.toBeNull();
  const text = panel.textContent;
  expect(text).toContain('Buy 2');
  expect(text).toMatch(/₹\s?999/);
  expect(text).toMatch(/Add 1 more to get 2 for ₹\s?999/);
  expect(text).toContain('Mix & match any of these');
  // Only the offer's products are listed (Bag is not in the offer), each with a paid Add to cart.
  expect(text).toContain('Dupatta');
  expect(text).not.toContain('Bag');
  expect(text).not.toContain('Get it free');

  // Nothing saved yet: no banner.
  expect(panel.querySelector('.ccfbx-save')).toBeNull();

  panel.querySelector('[data-buy="2"]').click();
  await wait(400);
  expect(adds).toEqual([{ id: 21, quantity: 1 }]);
  expect(panel.textContent).toMatch(/Add 1 more to get 3 for ₹\s?1,399/);
});

// Phase 99: "You saved ₹N" in a green banner with white text and a party popper.
test('savings banner shows the money saved, in the seller colours, with the popper', async () => {
  window.sessionStorage.clear();
  delete window.__ccfBxgyCart;
  document.body.innerHTML = '';
  OFFER.savingsBanner = { enabled: true, text: 'You saved {amount}', style: 'pill', bgColor: '#0A7D3B', textColor: '#FFFFFF', popper: true };
  setup([
    { key: 'a', product_id: 1, quantity: 1, price: 60000, original_line_price: 60000, final_line_price: 49950, product_title: 'Kurta', properties: {} },
    { key: 'b', product_id: 2, quantity: 1, price: 60000, original_line_price: 60000, final_line_price: 49950, product_title: 'Dupatta', properties: {} },
  ]);
  await window.fetch('/cart/add.js', { method: 'POST', body: JSON.stringify({ items: [{ id: 21, quantity: 1 }] }) });
  cart.items.pop();
  await wait(400);
  const b = document.querySelector('[data-ccf-bxgy] .ccfbx-save');
  expect(b).not.toBeNull();
  expect(b.textContent).toMatch(/You saved ₹\s?201/);
  // Plain rectangle: popper right after the text, inside the banner.
  expect(b.lastElementChild.className).toBe('ccfbx-pop');
  expect(b.getAttribute('style')).toContain('--sb-bg:#0A7D3B');
  expect(b.getAttribute('style')).toContain('--sb-t:#FFFFFF');
  expect(b.querySelector('.ccfbx-pop svg')).not.toBeNull();
  expect(document.getElementById('ccfbx-style') || document.querySelector('style')).toBeTruthy();
});
