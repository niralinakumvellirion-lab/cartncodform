/**
 * @jest-environment jsdom
 *
 * Phase 138 — a theme's own COD button (not our block, e.g. <cod-order-button> with a plain link to
 * /apps/cartncodform/cod-form) opens the form in the popup on the product page, not as a page of its own.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const EXT = path.resolve(__dirname, '../../extensions/cartncodform-embed');
const SCRIPT = fs.readFileSync(path.join(EXT, 'assets/ccf-cod-button.js'), 'utf8');

function load(html) {
  document.head.innerHTML = '';
  document.documentElement.className = '';
  document.body.innerHTML = html;
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
}
const popups = () => document.querySelectorAll('[data-ccf-cod-popup]');
const click = (el, opts = {}) => {
  const e = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...opts });
  el.dispatchEvent(e);
  return e;
};
const THEME_BTN = `<cod-order-button class="cod-order-button">
  <a href="/apps/cartncodform/cod-form?productName=Tee&price=999&variantId=5&quantity=1" class="button"><span>Order with Cash on Delivery</span></a>
</cod-order-button>`;

afterEach(() => {
  if (window.__ccfCodButton) window.__ccfCodButton.closePopup();
  document.querySelectorAll('[data-ccf-cod-popup]').forEach((n) => n.remove());
});

describe('any COD form link opens the popup', () => {
  test("a theme's own button (click on the inner span) opens the popup with embed=1", () => {
    load(THEME_BTN);
    const e = click(document.querySelector('cod-order-button span'));
    expect(e.defaultPrevented).toBe(true);
    expect(popups().length).toBe(1);
    const src = popups()[0].querySelector('iframe').getAttribute('src');
    expect(src).toContain('/apps/cartncodform/cod-form?productName=Tee');
    expect(src).toContain('variantId=5');
    expect(src.endsWith('&embed=1')).toBe(true);
  });

  test('the link the theme updated last (new option) is the one opened', () => {
    load(THEME_BTN);
    const a = document.querySelector('cod-order-button a');
    a.setAttribute('href', '/apps/cartncodform/cod-form?productName=Tee&price=999&variantId=6&quantity=1');
    click(a);
    expect(popups()[0].querySelector('iframe').getAttribute('src')).toContain('variantId=6');
  });

  test('script loaded twice (block + app embed): one popup only', () => {
    load(THEME_BTN);
    // eslint-disable-next-line no-new-func
    new Function(SCRIPT)();
    click(document.querySelector('cod-order-button a'));
    expect(popups().length).toBe(1);
  });

  test('our block button still opens exactly one popup with the embed script on the page', () => {
    load(`<div class="ccf-cod" data-ccf-cod data-product-id="9" data-product-title="Tee" data-label="COD">
      <a data-ccf-cod-link href="/apps/cartncodform/cod-form?x=1">COD</a>
      <script type="application/json" data-ccf-cod-variants>[{"id":11,"price":99900,"available":true}]</script></div>`);
    // eslint-disable-next-line no-new-func
    new Function(SCRIPT)();
    click(document.querySelector('[data-ccf-cod-link]'));
    expect(popups().length).toBe(1);
  });

  test('Ctrl-click, a new-tab link, another site and other app pages are left alone', () => {
    load(`${THEME_BTN}
      <a id="blank" target="_blank" href="/apps/cartncodform/cod-form?x=1">x</a>
      <a id="other" href="https://other.example/apps/cartncodform/cod-form?x=1">x</a>
      <a id="sub" href="/apps/cartncodform/cod-formx">x</a>
      <a id="seen" href="/apps/cartncodform/cod-seen">x</a>`);
    expect(click(document.querySelector('cod-order-button a'), { ctrlKey: true }).defaultPrevented).toBe(false);
    ['blank', 'other', 'sub', 'seen'].forEach((id) => {
      expect(click(document.getElementById(id)).defaultPrevented).toBe(false);
    });
    expect(popups().length).toBe(0);
  });

  test('the app embed loads the script on every page, without our block', () => {
    const liquid = fs.readFileSync(path.join(EXT, 'blocks/push-notifications.liquid'), 'utf8');
    const head = liquid.split('{% if block.settings.enable_push %}')[0];
    expect(head).toContain("<script src=\"{{ 'ccf-cod-button.js' | asset_url }}\" defer></script>");
  });
});
