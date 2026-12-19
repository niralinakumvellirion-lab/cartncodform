/**
 * @jest-environment jsdom
 *
 * Phase 50 — the COD order button opens the Cash on Delivery form in a popup over the product page
 * (an iframe of the same form with embed=1), instead of leaving the page.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-cod-button.js'), 'utf8');

function load({ available = true, label } = {}) {
  document.head.innerHTML = '';
  document.documentElement.className = '';
  document.body.innerHTML = `
    <form action="/cart/add"><input name="id" value="11"><input name="quantity" value="2"></form>
    <div class="ccf-cod" data-ccf-cod data-product-id="99" data-product-title="Lehenga Choli" data-label="Order with Cash on Delivery" data-sold-out-label="Sold out">
      <a class="ccf-cod__btn" data-ccf-cod-link href="/apps/cartncodform/cod-form?x=1">Order with Cash on Delivery</a>
      <script type="application/json" data-ccf-cod-variants>[{"id":11,"price":207900,"available":${available}${label ? `,"label":${JSON.stringify(label)}` : ''}}]</script>
    </div>`;
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
}
const link = () => document.querySelector('[data-ccf-cod-link]');
const popup = () => document.querySelector('[data-ccf-cod-popup]');
const click = (el, opts = {}) => {
  const e = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...opts });
  el.dispatchEvent(e);
  return e;
};

afterEach(() => {
  if (window.__ccfCodButton) window.__ccfCodButton.closePopup();
});

describe('COD form popup', () => {
  test('click opens the form over the product page, with the picked option and quantity', () => {
    load();
    const e = click(link());
    expect(e.defaultPrevented).toBe(true); // the page stays
    const dialog = popup().querySelector('[role="dialog"]');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Cash on Delivery order');
    const src = popup().querySelector('iframe').getAttribute('src');
    expect(src).toContain('/apps/cartncodform/cod-form?');
    expect(src).toContain('variantId=11');
    expect(src).toContain('quantity=2');
    expect(src).toContain('price=2079.00');
    expect(src.endsWith('&embed=1')).toBe(true);
    expect(document.documentElement.classList.contains('ccf-codm-lock')).toBe(true); // page behind does not scroll
    expect(document.activeElement).toBe(popup().querySelector('button[aria-label="Close"]'));
  });

  test('Phase 109h: opening the form tells the store popup (ccf:cod-open)', () => {
    load();
    const heard = jest.fn();
    document.addEventListener('ccf:cod-open', heard);
    click(link());
    document.removeEventListener('ccf:cod-open', heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(popup()).not.toBeNull();
  });

  test('closes with ✕, with Esc and by tapping outside; focus goes back to the button', () => {
    jest.useFakeTimers();
    load();
    click(link());
    click(popup().querySelector('button[aria-label="Close"]'));
    jest.advanceTimersByTime(250);
    expect(popup()).toBeNull();
    expect(document.documentElement.classList.contains('ccf-codm-lock')).toBe(false);
    expect(document.activeElement).toBe(link());

    click(link());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    jest.advanceTimersByTime(250);
    expect(popup()).toBeNull();

    click(link());
    popup().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    jest.advanceTimersByTime(250);
    expect(popup()).toBeNull();
    jest.useRealTimers();
  });

  test('phase 77: the chosen size goes to the form as variantLabel', () => {
    load({ label: 'Size: S' });
    click(link());
    expect(popup().querySelector('iframe').getAttribute('src')).toContain('variantLabel=Size%3A%20S');
  });

  test('Ctrl / ⌘ click still opens the form as its own page', () => {
    load();
    const e = click(link(), { ctrlKey: true });
    expect(e.defaultPrevented).toBe(false);
    expect(popup()).toBeNull();
  });

  test('sold-out option: no popup', () => {
    load({ available: false });
    click(link());
    expect(popup()).toBeNull();
  });

  test('embed link helper', () => {
    load();
    expect(window.__ccfCodButton.embedUrl('/a?x=1')).toBe('/a?x=1&embed=1');
    expect(window.__ccfCodButton.embedUrl('/a')).toBe('/a?embed=1');
  });
});
