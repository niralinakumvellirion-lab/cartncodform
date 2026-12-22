/**
 * @jest-environment jsdom
 *
 * Storefront "Reels" (extensions/cartncodform-embed/assets/ccf-reels.js), phase 126.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-reels.js'), 'utf8');
const LIQUID = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/blocks/reels.liquid'), 'utf8');
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

const REELS = [
  { id: 'a1', videoUrl: 'https://cdn.shopify.com/a.mp4', posterUrl: 'https://cdn.shopify.com/a.jpg', caption: 'New <b>drop</b>',
    products: [{ id: '1', title: 'Linen kurta', handle: 'linen-kurta', image: 'https://cdn.shopify.com/k.jpg', variants: [
      { id: '11', title: 'S', available: false, price: '999.00' },
      { id: '12', title: 'M', available: true, price: '1199.00', compareAtPrice: '1499.00' },
      { id: '13', title: 'L', available: true, price: '1299.00' },
    ] }] },
  { id: 'b2', videoUrl: 'https://cdn.shopify.com/b.mp4', posterUrl: '', caption: '', products: [] },
];

let calls;

function setup({ reels = REELS, layout = 'stories', title = 'Watch & shop', page = 'home', design = 'false', addOk = true } = {}) {
  document.head.innerHTML = '';
  document.body.innerHTML = `<div class="ccf-reels-root" data-page="${page}" data-product-id="1" data-currency="INR" data-locale="en-IN" data-design-mode="${design}"></div>`;
  calls = [];
  global.fetch = jest.fn((url, opts) => {
    calls.push({ url: String(url), opts });
    if (String(url).indexOf('/apps/cartncodform/reels?') === 0) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, config: { enabled: true, layout, title }, reels }) });
    }
    if (url === '/cart/add.js') return Promise.resolve({ ok: addOk, json: () => Promise.resolve({}) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
  });
  window.HTMLMediaElement.prototype.play = jest.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = jest.fn();
  window.HTMLMediaElement.prototype.load = jest.fn();
  delete window.__ccfReels;
  // eslint-disable-next-line no-eval
  window.eval(SCRIPT);
}

const events = () => calls.filter((c) => c.url === '/apps/cartncodform/reels/event').map((c) => JSON.parse(c.opts.body));

afterEach(() => {
  const open = document.querySelector('.ccf-rp-close');
  if (open) open.click();
});

test('block: home and product pages, product id passed, script deferred', () => {
  expect(LIQUID).toMatch(/"templates": \["index", "product"/);
  expect(LIQUID).toMatch(/data-product-id="\{\{ product\.id \}\}"/);
  expect(LIQUID).toMatch(/ccf-reels\.js' \| asset_url \}\}" defer/);
});

test('asks for the page reels with the product id', async () => {
  setup({ page: 'product' });
  await flush();
  expect(calls[0].url).toBe('/apps/cartncodform/reels?page=product&productId=1');
});

test('stories: one bubble per reel, title shown, captions as text only', async () => {
  setup();
  await flush();
  expect(document.querySelector('.ccf-rl-title').textContent).toBe('Watch & shop');
  const items = document.querySelectorAll('.ccf-rl-item');
  expect(items).toHaveLength(2);
  expect(items[0].getAttribute('aria-label')).toBe('Watch: New <b>drop</b>');
  expect(document.querySelector('.ccf-rl b')).toBeNull();
  expect(items[1].getAttribute('aria-label')).toBe('Watch: Watch reel');
});

test('carousel: video cards load only when needed', async () => {
  setup({ layout: 'carousel' });
  await flush();
  const vids = document.querySelectorAll('.ccf-rl-card video');
  expect(vids).toHaveLength(2);
  expect(vids[0].getAttribute('src')).toBeNull();
  expect(vids[0].getAttribute('data-src')).toBe('https://cdn.shopify.com/a.mp4');
  expect(vids[0].preload).toBe('none');
});

test('no reels: hidden on the store, a hint in the theme editor', async () => {
  setup({ reels: [] });
  await flush();
  expect(document.querySelector('.ccf-reels-root').style.display).toBe('none');
  setup({ reels: [], design: 'true' });
  await flush();
  expect(document.querySelector('.ccf-rl-empty').textContent).toMatch(/Upload them/);
});

test('tap opens the player, counts one view, shows the product with only in-stock sizes', async () => {
  setup();
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  const player = document.querySelector('.ccf-rp');
  expect(player.getAttribute('role')).toBe('dialog');
  expect(player.querySelector('video').getAttribute('src')).toBe('https://cdn.shopify.com/a.mp4');
  expect(player.querySelector('.ccf-rp-cap').textContent).toBe('New <b>drop</b>');
  const options = [...player.querySelectorAll('select option')].map((o) => o.textContent);
  expect(options).toEqual(['M', 'L']);
  expect(player.querySelector('.ccf-rp-price').textContent).toContain('1,199');
  expect(player.querySelector('.ccf-rp-price s').textContent).toContain('1,499');
  expect(document.documentElement.style.overflow).toBe('hidden');
  await flush();
  expect(events()).toEqual([{ reelId: 'a1', type: 'view' }]);
});

test('next / previous / Escape', async () => {
  setup();
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  document.querySelector('.ccf-rp-next').click();
  expect(document.querySelector('.ccf-rp video').getAttribute('src')).toBe('https://cdn.shopify.com/b.mp4');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  expect(document.querySelector('.ccf-rp video').getAttribute('src')).toBe('https://cdn.shopify.com/a.mp4');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(document.querySelector('.ccf-rp')).toBeNull();
  expect(document.documentElement.style.overflow).toBe('');
});

test('Add to cart adds the picked size and counts a cart event', async () => {
  setup();
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  const sel = document.querySelector('.ccf-rp select');
  sel.value = '13';
  sel.dispatchEvent(new Event('change'));
  document.querySelector('.ccf-rp-add').click();
  await flush();
  const add = calls.find((c) => c.url === '/cart/add.js');
  expect(JSON.parse(add.opts.body)).toEqual({ items: [{ id: 13, quantity: 1 }] });
  expect(events().map((e) => e.type)).toEqual(['view', 'cart']);
  expect(document.querySelector('.ccf-rp-toast').textContent).toMatch(/Added to cart/);
});

test('failed add shows an error and counts nothing', async () => {
  setup({ addOk: false });
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  document.querySelector('.ccf-rp-add').click();
  await flush();
  expect(document.querySelector('.ccf-rp-toast').textContent).toBe('Could not add. Try again.');
  expect(events().map((e) => e.type)).toEqual(['view']);
});

test('script stays small', () => {
  expect(Buffer.byteLength(SCRIPT)).toBeLessThan(25 * 1024);
});

describe('phase 127: pasted Instagram reels', () => {
  const IG = { id: 'c3', videoUrl: '', embedUrl: 'https://www.instagram.com/reel/ABCDE12/embed/', posterUrl: '', caption: 'From Insta',
    products: [{ id: '1', title: 'Linen kurta', handle: 'linen-kurta', image: 'https://cdn.shopify.com/k.jpg', variants: [{ id: '12', title: 'M', available: true, price: '1199.00' }] }] };

  test('plays in Instagram’s embed with the product card; video reels switch back', async () => {
    setup({ reels: [IG, REELS[1]] });
    await flush();
    const bubble = document.querySelector('.ccf-rl-item img');
    expect(bubble.src).toBe('https://cdn.shopify.com/k.jpg?width=160'); // product photo as the picture
    document.querySelector('.ccf-rl-item').click();
    const player = document.querySelector('.ccf-rp');
    expect(player.classList.contains('is-embed')).toBe(true);
    expect(document.querySelector('.ccf-rp-ig').getAttribute('src')).toBe(IG.embedUrl);
    expect(document.querySelector('.ccf-rp-prod a').textContent).toBe('Linen kurta');
    document.querySelector('.ccf-rp-next').click();
    expect(player.classList.contains('is-embed')).toBe(false);
    expect(document.querySelector('.ccf-rp-ig').getAttribute('src')).toBe('about:blank');
    expect(document.querySelector('.ccf-rp video').getAttribute('src')).toBe('https://cdn.shopify.com/b.mp4');
  });

  test('carousel: a picture card tagged Instagram, no video', async () => {
    setup({ reels: [IG], layout: 'carousel' });
    await flush();
    const card = document.querySelector('.ccf-rl-card');
    expect(card.querySelector('video')).toBeNull();
    expect(card.querySelector('.ccf-rl-ig').textContent).toBe('Instagram');
  });

  test('only real Instagram embed addresses are framed', async () => {
    setup({ reels: [{ ...IG, embedUrl: 'https://evil.example/embed/' }] });
    await flush();
    document.querySelector('.ccf-rl-item').click();
    expect(document.querySelector('.ccf-rp').classList.contains('is-embed')).toBe(false);
    expect(document.querySelector('.ccf-rp-ig').getAttribute('src')).toBeNull();
  });
});
