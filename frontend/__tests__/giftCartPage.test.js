/**
 * Phase 140 — Dawn with the cart type "Page" leaves for /cart as soon as its add is answered. The tier's free gift must
 * be in the cart by then (ccf-tiers.js). The form's submit handler follows Dawn's product-form.js.
 */
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-tiers.js'), 'utf8');
const CONFIG = { enabled: true, tiers: [{ minQty: 2, percent: 10 }, { minQty: 3, percent: 15, gift: { variantId: '90', title: 'Wax' } }] };

let cart;       // variant ids, in the order they went in
let left;       // the cart when the theme left for /cart (null = still on the page)
let shown;      // what the theme got back for its add
let times;      // ms each add takes
let refuse;     // variant id the cart refuses
let storeFetch;

const pass = (ms) => jest.advanceTimersByTimeAsync(ms);
const after = (ms, value) => new Promise((r) => { setTimeout(() => r(value), ms); });

function start({ wrap = 'product-form', cartUi = '' } = {}) {
  cart = [];
  left = null;
  shown = null;
  times = { 12: 100, 90: 100 };
  refuse = 0;
  delete window.__ccfQtGiftAdding;
  document.head.innerHTML = `<script type="application/json" id="ccf-qt-config">${JSON.stringify(CONFIG)}</script>`;
  document.body.innerHTML = `${cartUi}<${wrap}><form action="/cart/add"><input name="id" value="12"><input name="quantity" value="3"><input name="properties[Name]" value="Asha"><button type="submit">Add</button></form></${wrap}>` +
    '<div id="ccf-qt-root" data-shop="demo.myshopify.com" data-handle="kurta" data-product-id="1" data-variant-id="12"></div>';
  storeFetch = jest.fn(async (url, init) => {
    const u = String(url);
    const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
    if (u === '/cart.js') return answer({ items: cart.map((id) => ({ variant_id: id, properties: id === 90 ? { _ccf_gift: '1' } : {} })) });
    if (u.indexOf('/cart/add') === 0) {
      const id = init.body instanceof FormData ? Number(init.body.get('id')) : JSON.parse(init.body).items[0].id;
      await after(times[id]);
      if (refuse === id) return answer({ status: 422 }, 422);
      cart.push(id);
      return answer({ variant_id: id });
    }
    return answer({ variants: [] });
  });
  window.fetch = global.fetch = storeFetch;
  document.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    window.fetch('/cart/add', { method: 'POST', body: new FormData(e.target) }).then((r) => r.json()).then((r) => {
      shown = r;
      if (!r.status && !cartUi) left = [...cart];
    }).catch((err) => { shown = err; });
  });
  window.eval(SRC); // eslint-disable-line no-eval
}
const submit = () => document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
const adds = () => storeFetch.mock.calls.filter(([u]) => String(u).indexOf('/cart/add') === 0);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('the page leaves with the gift in the cart, and the theme’s own add is untouched', async () => {
  start();
  submit();
  await pass(150);
  expect(left).toBeNull(); // waiting for the gift
  await pass(1000);
  expect(left).toEqual([12, 90]);
  expect(shown).toEqual({ variant_id: 12 });
  expect(adds()[0][1].body.get('properties[Name]')).toBe('Asha');
  await pass(5000);
  expect(cart).toEqual([12, 90]); // once, not again by the 1.2 s wait
});

test('fetch is put back at once, with or without an add', async () => {
  start();
  submit();
  expect(window.fetch).toBe(storeFetch);
  await pass(3000);
  document.querySelector('form').addEventListener('submit', (e) => { e.stopImmediatePropagation(); e.preventDefault(); }, { capture: true });
  submit();
  await pass(1);
  expect(window.fetch).toBe(storeFetch);
});

test('a slow add: the gift waits for it', async () => {
  start();
  times[12] = 3000;
  submit();
  await pass(2900);
  expect(cart).toEqual([]);
  await pass(1000);
  expect(left).toEqual([12, 90]);
});

test('a refused add: no gift, the theme shows its error, and the next try works', async () => {
  start();
  refuse = 12;
  submit();
  await pass(5000);
  expect(cart).toEqual([]);
  expect(shown).toEqual({ status: 422 });
  refuse = 0;
  submit();
  await pass(2000);
  expect(left).toEqual([12, 90]);
});

test('the connection drops: the theme hears it, no gift, and the next try works', async () => {
  start();
  storeFetch.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
  submit();
  await pass(5000);
  expect(shown.message).toBe('Failed to fetch');
  expect(cart).toEqual([]);
  submit();
  await pass(2000);
  expect(left).toEqual([12, 90]);
});

test('a refused or stuck gift does not keep the shopper on the page', async () => {
  start();
  refuse = 90;
  submit();
  await pass(1000);
  expect(left).toEqual([12]);
  start();
  times[90] = 60000;
  submit();
  await pass(3900);
  expect(left).toBeNull();
  await pass(400);
  expect(left).toEqual([12]);
});

test.each([
  ['Dawn with a cart drawer', { cartUi: '<cart-drawer></cart-drawer>' }],
  ['Dawn with a cart notice', { cartUi: '<cart-notification></cart-notification>' }],
  ['another theme', { wrap: 'div' }],
])('%s: not held, the gift goes in after 1.2 s as before', async (_name, page) => {
  start(page);
  submit();
  await pass(150);
  expect(shown).toEqual({ variant_id: 12 });
  await pass(1000);
  expect(cart).toEqual([12]);
  await pass(500);
  expect(cart).toEqual([12, 90]);
});

test('no gift at this quantity: nothing is held', async () => {
  start();
  document.querySelector('[name="quantity"]').value = '2';
  submit();
  await pass(150);
  expect(left).toEqual([12]);
  await pass(3000);
  expect(cart).toEqual([12]);
});
