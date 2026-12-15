'use strict';
// Phase 109e — one gallery for both devices; Desktop/Mobile chosen after a
// click; each style's own details shown apart from the shared ones.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const SRC = fs.readFileSync(path.join(ROOT, 'frontend/app/admin/screens/Settings.jsx'), 'utf8');
const LIB = fs.readFileSync(path.join(ROOT, 'frontend/app/admin/lib/popupStyles.js'), 'utf8');

test('gallery lists every style, no device filter or toggle', () => {
  const gallery = SRC.slice(SRC.indexOf('const popupGalleryView'), SRC.indexOf('// --- STEP 2: editor'));
  expect(gallery).not.toContain('{deviceToggle}');
  expect(gallery).not.toMatch(/\.filter\(\(c\) => popupDevice/);
  expect(gallery).toContain('onClick={() => setStylePick(c.styleId)}');
});

test('after a click the seller chooses Desktop and mobile, Desktop only or Mobile only', () => {
  expect(SRC).toContain("[['both', 'Desktop and mobile'], ['desktop', 'Desktop only'], ['mobile', 'Mobile only']]");
  expect(SRC).toContain("? [['mobile', 'Mobile']]"); // phone-only styles
  const fn = SRC.slice(SRC.indexOf('function applyStyleOn'), SRC.indexOf('const deviceToggle'));
  expect(fn).toMatch(/where === 'mobile'[\s\S]*mobileStyleOverride: true/);
  expect(fn).toMatch(/styleId: id, mobileStyleOverride: false/); // both
  expect(fn).toContain('setPopupEditorOpen(true)');
});

test('editor shows the style\'s own details under its name, shared rows grouped', () => {
  expect(SRC).toContain("{POPUP_STYLES[activeStyleId].name} details");
  expect(SRC).toContain("['border', 'Discount border']");
  expect(SRC).not.toContain('<SectionHeading>Style options</SectionHeading>');
  // grouping helper: own rows are the style's, not the shared list
  const m = LIB.match(/export function offerFieldGroup[\s\S]*?\n\}/)[0];
  // eslint-disable-next-line no-new-func
  const group = new Function('OFFER_SHARED_KEYS', m.replace('export ', '') + '; return offerFieldGroup;')(
    ['ofBorder', 'ofBorderColor', 'ofBgEffect', 'ofRaysColor', 'ofButtonText', 'buttonEffect', 'cornerRadius', 'ofEmailLabel', 'ofTitleBar']);
  expect(group('cleanShadow')).toBe('own');
  expect(group('ofBorderColor')).toBe('border');
  expect(group('ofRaysColor')).toBe('background');
  expect(group('buttonEffect')).toBe('button');
  expect(group('ofEmailLabel')).toBe('form');
});
