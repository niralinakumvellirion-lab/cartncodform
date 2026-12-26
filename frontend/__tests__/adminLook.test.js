/**
 * Phase 30 — one Shopify-style look in the admin. The old purple accent (buttons, toggles, title underlines,
 * selected tabs) must not come back. Seller-chosen colours (popup / birthday / Buy more defaults, swatches,
 * placeholders) and the storefront previews are allowed to stay purple — they are the seller's store, not our UI.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'app', 'admin');
// Files that draw the seller's store / emails, or were already in the Shopify style.
const EXCLUDE = [
  /featureVisuals\.js$/, // the drawn pictures of each feature (Instagram's gradient, sample photos), not our buttons
  /[\\/]lib[\\/]/, /emailStudio[\\/]/, /Preview\.jsx$/, /SizeFinder\.jsx$/, /StoreTypePicker\.jsx$/,
  /admin[\\/]look[\\/]/, // phase 191: the look every page shares
  /guide[\\/]/, // phase 180: the setup guide has the website's colours
  /automation[\\/]styles\.js$/, /navStyles\.js$/, // phase 184: so do the Automation page and the page list
  /Prepaid(Tour|Locked|Offer)\.jsx$/, /Plans\.jsx$/, /EmailPreviewFrame\.jsx$/,
];
// A line that holds a seller's colour (fallbacks, defaults, swatches, previews).
const SELLER_LINE = new RegExp([
  "\\|\\|\\s*['\"]#", '\\.test\\(', "name:\\s*['\"]", "hex:\\s*['\"]", 'SWATCH', 'placeholder=', 'rawHex',
  'useState\\(\\{\\s*accentColor', "accentColor:\\s*['\"]#4F46E5['\"]\\s*\\}", 'bgColor', 'buttonColor',
  'previewColors', 'previewAccent', 'poColors', 'ppColors', 'pvAccent', 'COLORS', 'DEFAULT_', 'defaultColors',
  'defaultValue', '\\$\\{accent', 'accent\\s*:', 'chip(Border|CodeColor|LabelColor)',
].join('|'), 'i');
const PURPLE = /#(4F46E5|4338CA|6366F1|5B5BD6|818CF8|A5B4FC|C7D2FE|E0E7FF|EEF2FF|EEF0FF|3730A3|312E81|F5F3FF|EDE9FE|F3E8FF|7C3AED|8B5CF6|6D28D9|5B21B6|DDD6FE|C4B5FD|D9D8FF)\b/i;

function files(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) files(p, out);
    else if (/\.(jsx|js)$/.test(p) && !EXCLUDE.some((r) => r.test(p))) out.push(p);
  }
  return out;
}

describe('admin look (phase 30)', () => {
  const all = files(ROOT);

  it('scans the admin screens', () => {
    expect(all.length).toBeGreaterThan(20);
  });

  it('no purple accent in admin buttons, toggles, tabs or links (seller colours excepted)', () => {
    const hits = [];
    all.forEach((f) => fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (PURPLE.test(line) && !SELLER_LINE.test(line)) hits.push(path.relative(ROOT, f) + ':' + (i + 1) + '  ' + line.trim().slice(0, 100));
    }));
    expect(hits).toEqual([]);
  });

  it('no gradient bar under page titles', () => {
    // The old bar had fixed colours; the popup preview's top bar uses the seller's accent and stays.
    const hits = all.filter((f) => /<div style=\{\{\s*height: 3, background: 'linear-gradient\(90deg, #/.test(fs.readFileSync(f, 'utf8')));
    expect(hits.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it('switches are dark when on, not green or purple', () => {
    const hits = [];
    all.forEach((f) => fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/(enabled|checked|isEnabled|!== false)\s*\?\s*'#(16a34a|22c55e|10b981|4f46e5)'\s*:\s*'#d1d5db'/i.test(line)) hits.push(path.relative(ROOT, f) + ':' + (i + 1));
    }));
    expect(hits).toEqual([]);
  });

  it('seller colours are untouched: the Buy more default accent and popup swatches keep their purple', () => {
    const qt = fs.readFileSync(path.join(ROOT, 'screens', 'QuantityTiers.jsx'), 'utf8');
    expect(qt).toMatch(/DEFAULT_ACCENT = '#4F46E5'/);
    const disc = fs.readFileSync(path.join(ROOT, 'screens', 'Discounts.jsx'), 'utf8');
    expect(disc).toMatch(/ACCENT_SWATCHES = \['#4F46E5'/);
    const set = fs.readFileSync(path.join(ROOT, 'screens', 'Settings.jsx'), 'utf8');
    expect(set).toMatch(/const accent = cfg\.accentColor \|\| '#4f46e5'/);
  });
});

describe('switches (phase 69)', () => {
  it('every admin switch is green when on (no black or purple switches)', () => {
    const SWITCH_FILES = [
      'screens/BackInStock.jsx', 'screens/Discounts.jsx', 'screens/Reviews.jsx',
      'screens/Settings.jsx', 'screens/SizeFinder.jsx', 'screens/QuantityTiers.jsx', 'screens/PrepaidOffer.jsx',
      'screens/emailStudio/ColourCard.jsx',
    ];
    const OLD_ON = /background: [^?;]{1,80}? '#(303030|111827|4f46e5)' : '#(B5B5B5|d1d5db|9CA3AF)'/i;
    for (const rel of SWITCH_FILES) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      // Since phase 191 most pages use the shared switch, which is green in look/styles.js (checked below).
      if (!/\b(Switch|TabSwitch|OnStore)\b[^;]*from '((\.\.\/)+look|\.\/widgetParts|\.\/CodParts)'/.test(src)) expect(src).toContain("'#29845A'");
      expect(src).not.toMatch(OLD_ON);
    }
    expect(fs.readFileSync(path.join(ROOT, 'automation/styles.js'), 'utf8')).toContain('.au-sw.on{background:#29845A}');
    expect(fs.readFileSync(path.join(ROOT, 'look/styles.js'), 'utf8')).toMatch(/\.lo-sw\.on\{background:#29845A/);
    expect(fs.readFileSync(path.join(ROOT, 'screens/PrepaidOffer.jsx'), 'utf8')).not.toMatch(/form.enabled ? { background: ACCENT }/);
  });
});

// Phase 192: Shopify's "Work with Sidekick" bar floats over the bottom 62 px of the app on a computer and hid Save.
test('on a computer, Save and the windows stand above the Sidekick bar', () => {
  const css = fs.readFileSync(path.join(__dirname, '../app/admin/look/styles.js'), 'utf8');
  const big = css.split('@media (min-width:760px){')[1].split('\n}')[0];
  expect(Number(/\.lo-foot\.is-stick\{bottom:(\d+)px\}/.exec(big)[1])).toBeGreaterThanOrEqual(66);
  expect(Number(/\.lo-mb\{padding-bottom:(\d+)px\}/.exec(big)[1])).toBeGreaterThanOrEqual(66);
});
