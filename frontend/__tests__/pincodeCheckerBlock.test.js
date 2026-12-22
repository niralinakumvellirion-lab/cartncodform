/**
 * Pincode checker on the store (phase 130): blocks/pincode-checker.liquid + assets/ccf-pincode.js. jsdom.
 */
import fs from 'fs';
import path from 'path';
import { waitFor } from '@testing-library/react';

const EXT = path.join(__dirname, '../../extensions/cartncodform-embed');
const SCRIPT = path.join(EXT, 'assets/ccf-pincode.js');
const LIQUID = fs.readFileSync(path.join(EXT, 'blocks/pincode-checker.liquid'), 'utf8');
const flush = async (n = 6) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0)); };

const ANSWERS = {
  395010: { ok: true, found: true, pincode: '395010', city: 'Surat', state: 'Gujarat', deliver: true, dateText: 'Thu, 24 Dec', cod: true },
  781001: { ok: true, found: true, pincode: '781001', city: 'Kamrup Metro', state: 'Assam', deliver: true, dateText: 'Thu, 31 Dec', cod: false },
  400001: { ok: true, found: true, pincode: '400001', city: 'Mumbai', state: 'Maharashtra', deliver: true, dateText: 'Mon, 28 Dec', cod: null },
  744101: { ok: true, found: true, pincode: '744101', city: 'South Andamans', state: 'Andaman and Nicobar Islands', deliver: false, message: 'We don’t deliver to 744101 yet.' },
  999999: { ok: true, found: false, error: "We couldn't find this pincode. Please check it." },
};
let calls;

async function mount({ enabled = true, design = 'false', fail = false, theme = '' } = {}) {
  document.head.innerHTML = '';
  if (theme) document.head.appendChild(document.createElement('style')).textContent = theme;
  document.body.innerHTML = `<div class="ccf-pin" data-ccf-pin data-label="When will it come?" data-design-mode="${design}"></div>`;
  calls = [];
  global.fetch = jest.fn((url, o) => {
    calls.push({ url: String(url), body: o && o.body ? JSON.parse(o.body) : null });
    if (String(url).endsWith('/config')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, enabled }) });
    if (fail) return Promise.resolve({ ok: false, json: () => Promise.resolve({ ok: false }) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(ANSWERS[JSON.parse(o.body).pincode]) });
  });
  jest.isolateModules(() => { require(SCRIPT); });
  await flush();
}
const input = () => document.querySelector('.ccf-pin-input');
async function type(v) {
  input().value = v;
  input().dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
}
const lines = () => [...document.querySelectorAll('.ccf-pin-row')].map((r) => r.textContent);
const checks = () => calls.filter((c) => c.url.endsWith('/check'));

beforeEach(() => localStorage.clear());

it('off in the app: nothing on the page', async () => {
  await mount({ enabled: false });
  expect(document.querySelector('[data-ccf-pin]').innerHTML).toBe('');
});

it('answers at the sixth digit: city, estimated date and COD', async () => {
  await mount();
  expect(document.querySelector('label').textContent).toBe('When will it come?');
  expect(document.querySelector('label').htmlFor).toBe(input().id);
  await type('39501');
  expect(checks()).toHaveLength(0);
  await type('395 010');
  expect(checks()).toEqual([{ url: '/apps/cartncodform/pincode-checker/check', body: { pincode: '395010' } }]);
  expect(document.querySelector('.ccf-pin-city').textContent).toBe('Surat, Gujarat');
  expect(lines()).toEqual(['Estimated delivery by Thu, 24 Dec', 'Cash on Delivery available']);
});

it('no COD there, COD not on the store, not delivered, unknown pincode', async () => {
  await mount();
  await type('781001');
  expect(lines()).toEqual(['Estimated delivery by Thu, 31 Dec', 'Cash on Delivery not available']);
  await type('400001');
  expect(lines()).toEqual(['Estimated delivery by Mon, 28 Dec']);
  await type('744101');
  expect(lines()).toEqual(['We don’t deliver to 744101 yet.']);
  await type('999999');
  expect(lines()).toEqual(["We couldn't find this pincode. Please check it."]);
  expect(input().getAttribute('aria-invalid')).toBe('true');
  await type('99999'); // typing on clears it
  expect(lines()).toEqual([]);
  expect(input().hasAttribute('aria-invalid')).toBe(false);
});

it('remembers a real pincode in this browser for the next product', async () => {
  await mount();
  await type('999999');
  expect(localStorage.getItem('ccf_pincode')).toBeNull();
  await type('395010');
  await mount();
  expect(input().value).toBe('395010');
  expect(lines()[0]).toBe('Estimated delivery by Thu, 24 Dec');
});

it('letters are dropped; a failed check says so and can be tried again', async () => {
  await mount({ fail: true });
  await type('39a5010');
  expect(input().value).toBe('395010');
  expect(lines()).toEqual(['We couldn’t check this pincode right now. Please try again.']);
  await type('395010');
  expect(checks()).toHaveLength(2);
});

it('theme editor: the real box with a sample, even while it is off; nothing is remembered', async () => {
  await mount({ enabled: false, design: 'true' });
  expect(checks()[0].body).toEqual({ pincode: '395010', sample: true });
  expect(lines()[0]).toBe('Estimated delivery by Thu, 24 Dec');
  expect(localStorage.getItem('ccf_pincode')).toBeNull();
});

it('theme editor: comes back when the section is redrawn', async () => {
  await mount({ design: 'true' });
  document.body.innerHTML = '<div class="ccf-pin" data-ccf-pin data-label="" data-design-mode="true"></div>';
  document.dispatchEvent(new Event('shopify:section:load'));
  await waitFor(() => expect(lines()).toHaveLength(2));
  expect(document.querySelector('label').textContent).toBe('Check delivery date');
});

it('text from the server goes in as text, never as HTML', async () => {
  ANSWERS['110001'] = { ok: true, found: true, city: '<img src=x>', state: 'Delhi', deliver: false, message: '<b>no</b>' };
  await mount();
  await type('110001');
  expect(document.querySelector('.ccf-pin img, .ccf-pin-row b')).toBeNull();
});

it('a theme that stretches every svg does not stretch the icons', async () => {
  await mount({ theme: 'svg{width:100%;height:auto;fill:red}' });
  await type('395010');
  const icons = [...document.querySelectorAll('.ccf-pin-box svg')];
  expect(icons).toHaveLength(3);
  icons.forEach((s) => expect(getComputedStyle(s)).toMatchObject({ width: '20px', height: '20px' }));
});

// Under 16px, an iPhone zooms the page in as soon as the shopper taps the field.
// (jsdom ignores !important, so the rule itself is checked too: a stronger theme rule must not win.)
it('the pincode field stays 16px whatever the theme says', async () => {
  await mount({ theme: 'input{font-size:13px}' });
  expect(getComputedStyle(input()).fontSize).toBe('16px');
  expect(document.getElementById('ccf-pin-styles').textContent).toMatch(/\.ccf-pin-input\{[^}]*font-size:16px!important/);
});

it('the block: product pages only, editor flag, valid schema', () => {
  const schema = JSON.parse(LIQUID.match(/\{% schema %\}([\s\S]*)\{% endschema %\}/)[1]);
  expect(schema).toMatchObject({ name: 'Pincode checker', target: 'section', enabled_on: { templates: ['product'] } });
  expect(LIQUID).toContain('data-design-mode="{{ request.design_mode }}"');
  expect(LIQUID).toContain("{{ 'ccf-pincode.js' | asset_url }}");
});
