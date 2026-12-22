/**
 * Phase 144 — the shopper's tracking page in a browser: the script from backend/utils/trackingPage.js, run as the
 * store serves it. What it sends, what it shows, and that nothing from an order can run as code.
 */
const { trackingLiquid } = require('../../backend/utils/trackingPage');

const page = trackingLiquid({ base: '/apps/cartncodform', settings: { look: 'store' } })
  .replace(/{%-? assign[^%]*%}/, '').replace(/{% (end)?raw %}/g, '')
  .replace('{{ shop.name | escape }}', 'Rangoli').replace(/data-contact="[^"]*"/, 'data-contact="/pages/contact"')
  .replace(/<style>[\s\S]*?<\/style>/, '');
const step = (key, title, done, when = '') => ({ key, title, done, when });
const PARCEL = { state: 'shipped', title: 'Shipped', estimate: '', steps: [step('placed', 'Order placed', true), step('shipped', 'Shipped', true)], linkOnly: false, tracks: [], history: [], items: [] };
const ORDER = { name: '#1042', state: 'shipped', title: 'Shipped', estimate: '', cash: null, steps: PARCEL.steps, parcels: [PARCEL], waiting: [], items: [{ title: 'Kurta', meta: 'Qty 1', price: '₹1,499', image: '' }], shipping: '', total: '₹1,499' };

const $ = (s) => document.querySelector(s);
const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };
let reply;
async function track(order = '#1042', phone = '98765 43210') {
  $('#ccft-order').value = order;
  $('#ccft-phone').value = phone;
  $('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
}
beforeEach(() => {
  const [, code] = /<script>([\s\S]*)<\/script>/.exec(page);
  document.body.innerHTML = page.replace(/<script>[\s\S]*<\/script>/, '');
  reply = { ok: true, found: true, order: ORDER };
  global.fetch = jest.fn(async () => ({ json: async () => reply }));
  window.scrollTo = jest.fn();
  window.eval(code);
});

test('sends the number and phone by POST, never in the address', async () => {
  await track();
  const [url, opts] = fetch.mock.calls[0];
  expect(url).toBe('/apps/cartncodform/track/lookup');
  expect(opts).toMatchObject({ method: 'POST', cache: 'no-store', body: JSON.stringify({ order: '#1042', phone: '98765 43210' }) });
  expect($('h1[tabindex]').textContent).toBe('Shipped');
  expect($('form').hidden).toBe(true);
  expect(document.title).toBe('Track your order – Rangoli');
});

test('checks both boxes before asking', async () => {
  await track('', '');
  expect($('.ccft-err').textContent).toBe('Enter your order number.');
  await track('1042', '98765');
  expect($('.ccft-err').textContent).toBe('Enter your 10-digit phone number.');
  expect($('#ccft-phone').getAttribute('aria-invalid')).toBe('true');
  expect($('#ccft-order').hasAttribute('aria-invalid')).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test('not found marks both boxes, so it does not say which one is wrong; a network error marks none', async () => {
  reply = { ok: true, found: false, message: 'No order from the last 60 days matches this number and phone.' };
  await track();
  expect($('.ccft-err').textContent).toBe(reply.message);
  expect(document.querySelectorAll('.is-bad')).toHaveLength(2);
  fetch.mockRejectedValueOnce(new Error('offline'));
  await track();
  expect($('.ccft-err').textContent).toBe('Could not check your order right now. Please try again in a minute.');
  expect(document.querySelectorAll('.is-bad')).toHaveLength(0);
  expect($('form button').disabled).toBe(false);
});

test('text from an order is text, and only web addresses become links', async () => {
  const evil = '<img src=x onerror=alert(1)>"\'';
  const track1 = { company: evil, number: evil, url: 'javascript:alert(1)', button: evil };
  const p = { ...PARCEL, state: 'attempted', title: evil, tracks: [track1, { company: 'DTDC', number: 'D1', url: 'https://dtdc.in/?a="><b>', button: 'Track on DTDC' }], history: [{ title: evil, place: evil, when: evil }], items: [{ title: evil, qty: evil }], steps: [step('placed', evil, true, evil)] };
  for (const parcels of [[p], [p, p]]) {
    reply.order = { ...ORDER, name: evil, title: evil, estimate: evil, cash: { title: evil, amount: evil }, parcels, waiting: parcels.length > 1 ? [{ title: evil, qty: 2 }] : [], steps: p.steps, items: [{ title: evil, meta: evil, price: evil, image: 'javascript:alert(1)' }], shipping: evil, total: evil };
    await track();
    expect($('.ccft-out').querySelectorAll('img, script, b b, [onerror]')).toHaveLength(0);
    const links = [...$('.ccft-out').querySelectorAll('a[target]')];
    expect(links).toHaveLength(parcels.length);
    links.forEach((a) => { expect(a.protocol).toBe('https:'); expect(a.rel).toBe('noopener noreferrer'); });
    expect($('.ccft-out a.is-2').textContent).toBe('Contact Rangoli');
    $('.ccft-again').click();
  }
});

test('Track another order clears the result and the boxes', async () => {
  await track();
  $('.ccft-again').click();
  expect($('.ccft-out').innerHTML).toBe('');
  expect($('form').hidden).toBe(false);
  expect($('#ccft-phone').value).toBe('');
});
