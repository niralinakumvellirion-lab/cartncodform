/**
 * @jest-environment jsdom
 *
 * Phase 46 — the Find my size result shows the AI try-on picture (the real product on the avatar closest to the
 * shopper) when the product has approved pictures; otherwise the drawn avatar as before.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-size.js'), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));

const CHART = [{ size: 'S', bust: 86.4, waistMin: 66, waistMax: 76, hips: 0, length: 104, flare: 3, semiStitched: true }];
const SETTINGS = {
  storeType: 'lehenga', enabled: true, productTag: '', buttonText: 'Find my ideal size', accentColor: '#111827', unit: 'in',
  genders: [], charts: { women: [], men: [] }, lehenga: { title: 't', chart: CHART },
};
const RESULT = { ok: true, size: 'S', outOfRange: false, saved: false, reasons: [{ area: 'length', status: 'floor', value: 104 }] };
const IMAGES = [
  { body: 'slim', url: '/apps/cartncodform/size-finder/tryon/img/aaaaaaaaaaaaaaaaaaaaaaaa?v=1' },
  { body: 'average', url: '/apps/cartncodform/size-finder/tryon/img/bbbbbbbbbbbbbbbbbbbbbbbb?v=1' },
  { body: 'curvy', url: '/apps/cartncodform/size-finder/tryon/img/cccccccccccccccccccccccc?v=1' },
];

let tryonCalls;
async function load({ images = IMAGES, productId = '9561899499757' } = {}) {
  document.head.innerHTML = '';
  localStorage.clear();
  tryonCalls = [];
  document.body.innerHTML = `<div class="shopify-section">
    <form action="/cart/add"><fieldset><legend>Size</legend><input type="radio" name="Size" value="S" checked></fieldset>
    <button type="submit" name="add">Add to cart</button></form>
    <div id="ccf-sf-root" data-shop="cartncod-form.myshopify.com" data-tags="" data-size-option="Size" data-size-values="S"
      data-product-id="${productId}" data-product-title="Lehenga Choli" data-product-image="//cdn.shopify.com/c.jpg" data-design-mode="false"></div></div>`;
  global.fetch = jest.fn((url) => {
    const u = String(url);
    if (u.includes('/size-finder/config')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, settings: SETTINGS }) });
    if (u.includes('/size-finder/tryon')) { tryonCalls.push(u); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, images }) }); }
    if (u.includes('/size-finder/recommend')) return Promise.resolve({ ok: true, json: () => Promise.resolve(RESULT) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(null) });
  });
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  await flush(); await flush();
}
const q = (sel) => document.querySelector(sel);
const btn = (text) => Array.from(document.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === text);
window.__ccfSizeCreatingMs = 0;
afterAll(() => { delete global.fetch; });

async function toResult(build) {
  q('.ccf-sf-trigger').click();
  await flush();
  btn('Continue').click();
  if (build) btn(build).click();
  btn('Continue').click();
  await flush(); await flush(); await flush();
}

describe('AI try-on in the result', () => {
  test('asks once for this product and shows the average picture for an average shopper', async () => {
    await load();
    await toResult();
    expect(tryonCalls).toHaveLength(1);
    expect(tryonCalls[0]).toContain('product=9561899499757');
    const av = q('.ccf-sf-avatar.ccf-sf-tryon');
    expect(av.getAttribute('data-body')).toBe('average');
    expect(av.querySelector('img.ccf-sf-tryimg').getAttribute('src')).toBe(IMAGES[1].url);
    expect(av.querySelector('.ccf-sf-aibadge').textContent).toBe('Try-on'); // not "AI": sellers upload their own photos (1.1.4)
    expect(av.querySelector('.ccf-sf-wearing').textContent).toBe('Wearing S');
    expect(av.querySelector('.ccf-sf-me').textContent).toMatch(/·/); // the shopper's height · weight
    expect(av.querySelector('svg')).toBeNull(); // no drawn avatar
  });

  test('a slim build gets the slim picture', async () => {
    await load();
    await toResult('Slim');
    expect(q('.ccf-sf-tryon').getAttribute('data-body')).toBe('slim');
  });

  test('no pictures for this product → the drawn avatar as before', async () => {
    await load({ images: [] });
    await toResult();
    expect(q('.ccf-sf-tryon')).toBeNull();
    expect(q('.ccf-sf-avatar svg')).not.toBeNull();
  });

  test('no product id on the page → not asked', async () => {
    await load({ productId: '' });
    await toResult();
    expect(tryonCalls).toHaveLength(0);
  });
});

describe('choosing the body', () => {
  test('build first, then BMI; missing body → average, then any', async () => {
    await load();
    const { tryOnBody, pickTryOn } = window.__ccfSizeFinder;
    expect(tryOnBody('slim', 165, 70)).toBe('slim');
    expect(tryOnBody('broad', 165, 50)).toBe('curvy');
    expect(tryOnBody('average', 165, 45)).toBe('slim');   // BMI 16.5
    expect(tryOnBody('average', 160, 75)).toBe('curvy');  // BMI 29
    expect(tryOnBody('athletic', 165, 60)).toBe('average');
    expect(pickTryOn([IMAGES[1]], 'curvy').body).toBe('average');
    expect(pickTryOn([IMAGES[0]], 'curvy').body).toBe('slim');
    expect(pickTryOn([], 'slim')).toBeNull();
  });
});
