/**
 * Phase 77 — theme blocks pass stock and the chosen option to the storefront scripts.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const block = (n) => fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/blocks', n), 'utf8');

describe('theme blocks', () => {
  test('Find my size gets the sizes that are in stock', () => {
    const s = block('size-finder.liquid');
    expect(s).toContain('data-size-instock="{{ size_instock | escape }}"');
    expect(s).toMatch(/if v\.available/);
  });
  test('COD button variants carry an option label ("Size: S"), none for a single-variant product', () => {
    const s = block('cod-button.liquid');
    expect(s).toContain('"label":{{ ccf_lbl | strip | json }}');
    expect(s).toContain('unless product.has_only_default_variant');
  });
});
