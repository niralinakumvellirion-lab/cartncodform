/**
 * Phase 141: COD form design — normalize, landmark, must-fill fields, and the form page using the design.
 */
const { normalize, joinLandmark, missingField, DEFAULTS } = require('../utils/codFormDesign');

test('normalize fills defaults, trims, caps lengths and checks colours', () => {
  const d = normalize({ texts: { title: '  Pay  later \n', buttonText: 'x'.repeat(99) }, colors: { button: '#be185d', buttonText: 'white' },
    fields: { landmark: { show: true, required: true }, email: { show: false, required: true } },
    codButton: { label: '', color: '#000000' } });
  expect(d.texts.title).toBe('Pay later');
  expect(d.texts.buttonText).toHaveLength(40);
  expect(d.texts.subtitle).toBe(DEFAULTS.texts.subtitle);
  expect(d.colors).toEqual({ button: '#BE185D', buttonText: DEFAULTS.colors.buttonText });
  expect(d.fields).toEqual({ email: { show: false, required: false }, city: { show: true, required: false }, landmark: { show: true, required: true } });
  expect(d.codButton).toEqual({ ...DEFAULTS.codButton, color: '#000000' });
  expect(normalize(null)).toEqual(DEFAULTS);
});

test('landmark joins the address; must-fill fields are checked', () => {
  expect(joinLandmark('12 MG Road', ' Near temple ')).toBe('12 MG Road, Landmark: Near temple');
  expect(joinLandmark('12 MG Road', '')).toBe('12 MG Road');
  const d = normalize({ fields: { city: { show: true, required: true }, landmark: { show: true, required: true } } });
  expect(missingField(d, { city: 'Surat' })).toEqual({ field: 'ccf-landmark', error: 'Please enter a landmark.' });
  expect(missingField(d, { landmark: 'x' })).toEqual({ field: 'ccf-city', error: 'Please enter your city.' });
  expect(missingField(d, { city: 'Surat', landmark: 'x' })).toBeNull();
  expect(missingField(normalize(null), {})).toBeNull();
});
