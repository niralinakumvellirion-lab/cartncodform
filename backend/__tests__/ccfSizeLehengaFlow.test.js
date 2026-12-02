/**
 * @jest-environment jsdom
 *
 * Phase 42 — storefront Find my size for a lehenga / chaniya choli: straight to height & weight (no
 * Woman / Man), optional bust / waist / hips, a result that says how the blouse, waist and chaniya length fit,
 * its own size chart, and Free Size products (no Size option on the page).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-size.js'), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));

const FREE = { size: 'Free Size', bust: 101.6, waistMin: 71.1, waistMax: 106.7, hips: 0, length: 106.7, flare: 4, semiStitched: true };
const SETTINGS = {
  storeType: 'lehenga', enabled: true, productTag: '', buttonText: 'Find my ideal size', accentColor: '#111827', unit: 'in',
  genders: [], charts: { women: [], men: [] },
  lehenga: { title: 'Find your lehenga size', text: 't', caption: 'c', chart: [FREE] },
};
const RESULT = {
  ok: true, size: 'Free Size', outOfRange: false, saved: false,
  reasons: [
    { area: 'bust', status: 'alter', value: 101.6 },
    { area: 'waist', status: 'right', min: 71.1, max: 106.7 },
    { area: 'length', status: 'floor', value: 106.7, floor: 107 },
    { area: 'flare', status: 'info', value: 4 },
  ],
};

let bodies;
async function load({ sizeOption = '', sizeValues = '', recommend = RESULT, settings = SETTINGS } = {}) {
  document.head.innerHTML = '';
  localStorage.clear();
  bodies = [];
  const form = sizeOption
    ? `<form action="/cart/add"><fieldset><legend>Size</legend>${sizeValues.split('|').map((v, i) => `<input type="radio" name="Size" value="${v}"${i ? '' : ' checked'}>`).join('')}</fieldset>
       <button type="submit" name="add" id="add">Add to cart</button></form>`
    : '<form action="/cart/add"><button type="submit" name="add" id="add">Add to cart</button></form>';
  document.body.innerHTML = `<div class="shopify-section">${form}
    <div id="ccf-sf-root" data-shop="demo.myshopify.com" data-tags="" ${sizeOption ? `data-size-option="${sizeOption}"` : ''}
      data-size-values="${sizeValues}" data-product-title="Muslin Cotton Navratri Lehenga Choli" data-product-price="$20.79"
      data-product-image="//cdn.shopify.com/c.jpg" data-design-mode="false"></div></div>`;
  global.fetch = jest.fn((url, opts) => {
    if (String(url).includes('/size-finder/config')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, settings }) });
    if (String(url).includes('/size-finder/recommend')) {
      bodies.push(JSON.parse(opts.body));
      return Promise.resolve({ ok: true, json: () => Promise.resolve(recommend) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve(null) });
  });
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  await flush(); await flush();
}
const q = (sel) => document.querySelector(sel);
const btn = (text) => Array.from(document.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === text);
const open = () => q('.ccf-sf-trigger').click();
window.__ccfSizeCreatingMs = 0;
afterAll(() => { delete global.fetch; });

describe('lehenga flow', () => {
  test('Free Size product (no Size option): the button shows', async () => {
    await load();
    expect(q('.ccf-sf-trigger')).not.toBeNull();
  });

  test('opens on height & weight (no Woman / Man), 3 steps, no back button', async () => {
    await load();
    open();
    expect(q('.ccf-sf-stepper').getAttribute('aria-label')).toBe('Step 1 of 3');
    expect(btn('Woman')).toBeUndefined();
    expect(q('.ccf-sf-back')).toBeNull();
    btn('Continue').click();
    expect(q('.ccf-sf-stepper').getAttribute('aria-label')).toBe('Step 2 of 3');
    expect(q('details.ccf-sf-lhm summary').textContent).toBe('I know my measurements (optional)');
  });

  test('without measurements: height, weight and build are sent', async () => {
    await load();
    open();
    btn('Continue').click();
    btn('Continue').click();
    await flush(); await flush(); await flush();
    expect(bodies[0]).toMatchObject({ heightCm: expect.any(Number), weightKg: expect.any(Number), shape: 'average' });
    expect(bodies[0].bustCm).toBeUndefined();
    expect(bodies[0].gender).toBeUndefined();
  });

  test('with bust and waist in inches: sent in cm', async () => {
    await load();
    open();
    btn('Continue').click();
    const set = (label, v) => {
      const i = q(`input[aria-label="${label}"]`);
      i.value = v;
      i.dispatchEvent(new Event('input'));
    };
    set('Bust in inches', '36');
    set('Waist in inches', '30');
    btn('Continue').click();
    await flush(); await flush(); await flush();
    expect(bodies[0]).toMatchObject({ bustCm: 91.4, waistCm: 76.2 });
    expect(bodies[0].hipsCm).toBeUndefined();
  });

  test('result: the size, how the chaniya falls, and the fit facts', async () => {
    await load();
    open();
    btn('Continue').click();
    btn('Continue').click();
    await flush(); await flush(); await flush();
    expect(q('.ccf-sf-big b').textContent).toBe('Free Size');
    expect(q('.ccf-sf-fit').textContent).toBe('Chaniya touches the floor at your height (42″ long)');
    const facts = Array.from(document.querySelectorAll('.ccf-sf-lhfacts li')).map((li) => li.textContent);
    expect(facts).toEqual([
      'Semi-stitched blouse — it can be stitched to your bust',
      'Waist fits — 28″–42″ with the drawstring',
      'Flare 4 m',
    ]);
    expect(btn('Just select size Free Size')).toBeUndefined(); // nothing to select on a Free Size page
    expect(btn('Add to cart')).toBeTruthy();
  });

  test('the size chart shows the lehenga columns', async () => {
    await load();
    open();
    btn('Continue').click();
    btn('Continue').click();
    await flush(); await flush(); await flush();
    btn('View size chart').click();
    const t = q('table[aria-label="Lehenga size chart"]');
    expect(Array.from(t.querySelectorAll('th')).map((th) => th.textContent)).toEqual(['Size', 'Bust (in)', 'Waist (in)', 'Length (in)', 'Flare (m)']);
    expect(Array.from(t.querySelectorAll('td')).map((td) => td.textContent)).toEqual(['Free Size', '40', '28–42', '42', '4']);
  });

  test('a sized lehenga (S / M / L on the page) keeps "Just select size"', async () => {
    const chart = [{ ...FREE, size: 'S' }, { ...FREE, size: 'M' }];
    await load({ sizeOption: 'Size', sizeValues: 'S|M', settings: { ...SETTINGS, lehenga: { ...SETTINGS.lehenga, chart } }, recommend: { ...RESULT, size: 'M' } });
    open();
    btn('Continue').click();
    btn('Continue').click();
    await flush(); await flush(); await flush();
    expect(btn('Just select size M')).toBeTruthy();
  });
});

describe('Free Size and One size are the same size', () => {
  test('page sizes "One size | S | M | L", chart "Free Size": sold, Add to cart, and "One size" gets selected', async () => {
    await load({ sizeOption: 'Size', sizeValues: 'S|One size|M|L' });
    open();
    btn('Continue').click();
    btn('Continue').click();
    await flush(); await flush(); await flush();
    expect(btn('Free Size — Not available')).toBeUndefined();
    expect(btn('Free Size — Recommended')).toBeTruthy();
    expect(btn('Just select size Free Size')).toBeTruthy();
    btn('Just select size Free Size').click();
    expect(document.querySelector('input[name="Size"][value="One size"]').checked).toBe(true);
    expect(q('.ccf-sf-trigger').textContent).toContain('Your size: Free Size');
  });

  test('sameSize: case, spaces and free-size names', async () => {
    await load();
    const same = window.__ccfSizeFinder.sameSize;
    expect(same('Free Size', 'One size')).toBe(true);
    expect(same('FREESIZE', 'One Size Fits All')).toBe(true);
    expect(same('free size', 'OS')).toBe(true);
    expect(same('XL', 'x l')).toBe(true);
    expect(same('2.4', '2.4')).toBe(true);
    expect(same('S', 'M')).toBe(false);
    expect(same('Free Size', 'S')).toBe(false);
    expect(same('2.4', '24')).toBe(false);
  });
});

describe('fit words', () => {
  test('length, waist and bust in words (cm)', async () => {
    await load();
    const f = window.__ccfSizeFinder.lehengaFacts;
    expect(f([{ area: 'length', status: 'heels', value: 107 }], 'cm')[0]).toEqual({ ok: true, text: 'A little long — perfect with heels (107 cm long)' });
    expect(f([{ area: 'length', status: 'long', value: 112 }], 'cm')[0].ok).toBe(false);
    expect(f([{ area: 'length', status: 'short', value: 90 }], 'cm')[0].text).toBe('Short for your height (90 cm long)');
    expect(f([{ area: 'waist', status: 'roomy', min: 71, max: 81 }], 'cm')[0]).toEqual({ ok: false, text: 'Waist may stay loose even when tied (71 cm–81 cm)' });
    expect(f([{ area: 'bust', status: 'snug', value: 86 }], 'cm')[0].text).toBe('Blouse may be tight at the bust (up to 86 cm)');
    expect(f([{ area: 'hips', status: 'right', value: 99 }], 'cm')[0].text).toBe('Fits your hips');
  });
});
