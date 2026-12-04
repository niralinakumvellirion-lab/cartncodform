/**
 * Phase 75 — the admin loads Inter (Shopify admin font), and our font stacks put Inter first,
 * so Polaris weights like 650 render semi-bold instead of falling back to Segoe UI bold.
 */
const fs = require('fs');
const path = require('path');

function walk(d, out = []) {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (/\.(jsx?|tsx?)$/.test(n)) out.push(p);
  }
  return out;
}

describe('admin font', () => {
  it('admin <head> loads the Inter stylesheet from Shopify', () => {
    const layout = fs.readFileSync(path.join(__dirname, '..', 'app/components/AdminHead.js'), 'utf8'); // phase 78: moved to <head>
    expect(layout).toContain('https://cdn.shopify.com/static/fonts/inter/v4/styles.css');
  });
  it('no admin font stack starts with a system font before Inter', () => {
    const bad = [];
    for (const f of walk(path.join(__dirname, '..', 'app/admin'))) {
      const s = fs.readFileSync(f, 'utf8');
      if (/['"](-apple-system|system-ui)/.test(s) || /font-family: *-apple-system/.test(s)) bad.push(path.basename(f));
    }
    expect(bad).toEqual([]);
  });
});
