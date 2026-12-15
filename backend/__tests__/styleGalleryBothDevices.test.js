'use strict';
// Phase 109e/109f — one gallery of every style (just the popup, no device
// frame); a click opens the editor straight away; Desktop/Mobile tabs use
// SVG icons; each style's own details shown apart from the shared ones.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const SRC = fs.readFileSync(path.join(ROOT, 'frontend/app/admin/screens/Settings.jsx'), 'utf8');
const LIB = fs.readFileSync(path.join(ROOT, 'frontend/app/admin/lib/popupStyles.js'), 'utf8');
const gallery = SRC.slice(SRC.indexOf('const popupGalleryView'), SRC.indexOf('// --- STEP 2: editor'));

test('gallery lists every style with no device toggle, filter or frame', () => {
  expect(gallery).not.toContain('{deviceToggle}');
  expect(gallery).not.toMatch(/\.filter\(\(c\) => popupDevice/);
  expect(gallery).not.toContain('<FramedStyleThumb');
  expect(gallery).toContain('data-plain-thumb="1"');
});

test('a click opens the editor straight away (no "Where should it show?" box)', () => {
  expect(SRC).not.toContain('Where should');
  expect(gallery).toMatch(/setActiveStyle\(\(p\) => \(\{ \.\.\.p, styleId: c\.styleId \}\)\)[\s\S]*setPopupEditorOpen\(true\)/);
  expect(gallery).toMatch(/MOBILE_ONLY_STYLE_IDS\.includes\(c\.styleId\)[\s\S]*setPopupDevice\('mobile'\)/);
});

test('Desktop and Mobile tabs use SVG icons, not emoji', () => {
  const tog = SRC.slice(SRC.indexOf('const deviceToggle'), SRC.indexOf('// --- STEP 1: style gallery'));
  expect(tog).not.toMatch(/🖥|📱/);
  expect((tog.match(/<svg aria-hidden="true"/g) || []).length).toBe(2);
});

test('Phase 109g: Mobile tab on the left and open first', () => {
  expect(SRC).toContain("[{ key: 'mobile', label: 'Mobile' }, { key: 'desktop', label: 'Desktop' }]");
  expect(SRC).toContain("const [popupDevice, setPopupDevice] = useState('mobile');");
});

test("editor shows the style's own details under its name, shared rows grouped", () => {
  expect(SRC).toContain('{POPUP_STYLES[activeStyleId].name} details');
  expect(SRC).toContain("['border', 'Discount border']");
  const m = LIB.match(/export function offerFieldGroup[\s\S]*?\n\}/)[0];
  // eslint-disable-next-line no-new-func
  const group = new Function('OFFER_SHARED_KEYS', m.replace('export ', '') + '; return offerFieldGroup;')(
    ['ofBorder', 'ofBorderColor', 'ofBgEffect', 'ofRaysColor', 'ofButtonText', 'buttonEffect', 'cornerRadius', 'ofEmailLabel', 'ofTitleBar']);
  expect(group('cleanShadow')).toBe('own');
  expect(group('ofRaysColor')).toBe('background');
  expect(group('ofEmailLabel')).toBe('form');
});
