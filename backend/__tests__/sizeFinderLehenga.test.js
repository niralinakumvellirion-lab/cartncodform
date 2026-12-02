'use strict';

/**
 * Phase 41 — Find my size for lehenga / chaniya choli: the seller's chart (blouse bust, waist range, hips,
 * chaniya length, flare, semi-stitched) and the size + reasons for a shopper (incl. whether the chaniya
 * touches the floor at their height). Free Size = one row.
 */
jest.mock('../middleware/requireOwner', () => ({ requireAuth: jest.fn(), requireStoreOwner: jest.fn() }));

const sf = require('../utils/sizeFinder');

const FREE = { size: 'Free Size', bust: 102, waistMin: 71, waistMax: 107, hips: 0, length: 107, flare: 4, semiStitched: true };
const SML = [
  { size: 'S', bust: 86, waistMin: 66, waistMax: 76, hips: 94, length: 102, flare: 3, semiStitched: false },
  { size: 'M', bust: 91, waistMin: 71, waistMax: 81, hips: 99, length: 104, flare: 3, semiStitched: false },
  { size: 'L', bust: 97, waistMin: 76, waistMax: 86, hips: 104, length: 106, flare: 3, semiStitched: false },
];

describe('which products are lehengas', () => {
  test.each(['Muslin Cotton Navratri Lehenga Choli', 'Purple Georgette Navratri Chaniya Choli', 'Bridal Ghagra Choli', 'Silk Lehnga'])('%s', (t) => {
    expect(sf.productKind(t)).toBe('lehenga');
  });
  test('kurtas stay clothing', () => {
    expect(sf.productKind('Cotton Kurta')).toBe('clothing');
  });
  test('no lehenga chart yet → lehenga products keep the clothing chart (nothing changes for sellers)', () => {
    const s = sf.withDefaults({ storeType: 'clothing', enabled: true });
    expect(s.lehengaChart).toEqual([]);
    expect(sf.typeForProduct(s, 'Lehenga Choli')).toBe('clothing');
  });
  test('with a lehenga chart → lehenga products get the lehenga finder', () => {
    const s = sf.withDefaults({ storeType: 'clothing', enabled: true, lehengaChart: [FREE] });
    expect(sf.typeForProduct(s, 'Lehenga Choli')).toBe('lehenga');
    expect(sf.typeForProduct(s, 'Cotton Kurta')).toBe('clothing');
    const pub = sf.publicSettings({ storeType: 'clothing', enabled: true, lehengaChart: [FREE] }, 'Lehenga Choli');
    expect(pub.storeType).toBe('lehenga');
    expect(pub.lehenga.chart).toEqual([FREE]);
    expect(pub.lehenga.title).toBe('Find your lehenga size');
  });
  test('a shoe store with a lehenga chart: lehengas get it too', () => {
    const s = sf.withDefaults({ storeType: 'shoes', enabled: true, lehengaChart: [FREE] });
    expect(sf.typeForProduct(s, 'Chaniya Choli')).toBe('lehenga');
  });
});

describe('the seller’s chart', () => {
  test('Free Size and sized rows are saved; optional hips and flare may be empty', () => {
    expect(sf.sanitizeLehengaChart([FREE])).toEqual([FREE]);
    expect(sf.sanitizeLehengaChart([{ ...FREE, hips: '', flare: '' }])[0]).toMatchObject({ hips: 0, flare: 0 });
    expect(sf.sanitizeLehengaChart(SML)).toHaveLength(3);
  });
  test.each([
    [{ ...FREE, size: '' }, /size name/],
    [{ ...FREE, bust: 30 }, /Blouse bust 30 cm is too small. Did you enter inches?/],
    [{ ...FREE, waistMin: 90, waistMax: 80 }, /waist "to" must be at least waist "from"/],
    [{ ...FREE, length: 200 }, /chaniya length must be 60–130 cm/],
    [{ ...FREE, flare: 50 }, /flare \(m\) must be 1–30 m/],
    [{ ...FREE, hips: 20 }, /hips must be 60–200 cm/],
  ])('rejects %p', (row, msg) => {
    expect(() => sf.sanitizeLehengaChart([row])).toThrow(msg);
  });
  test('inches typed while on cm: says so and how to fix it', () => {
    expect(() => sf.sanitizeLehengaChart([{ ...FREE, waistMin: 28, waistMax: 42 }]))
      .toThrow('Row 1: Waist from 28 cm is too small. Did you enter inches? Switch to inches at the top of the card.');
    expect(() => sf.sanitizeLehengaChart([{ ...FREE, length: 42 }])).toThrow(/Chaniya length 42 cm is too small. Did you enter inches?/);
    expect(() => sf.sanitizeLehengaChart([{ ...FREE, bust: 10 }])).toThrow(/blouse bust must be 60–160 cm/); // not inches either
  });

  test('duplicate sizes and too many rows', () => {
    expect(() => sf.sanitizeLehengaChart([FREE, { ...FREE }])).toThrow(/listed twice/);
    expect(() => sf.sanitizeLehengaChart(Array.from({ length: 13 }, (_, i) => ({ ...FREE, size: `S${i}` })))).toThrow(/at most 12/);
  });
  test('settings: saved with the rest; a bad row says which chart', () => {
    const s = sf.sanitizeSettings({ storeType: 'clothing', enabled: true, charts: { women: sf.DEFAULT_CHARTS.women }, lehengaChart: [FREE] });
    expect(s.lehengaChart).toEqual([FREE]);
    expect(() => sf.sanitizeSettings({ storeType: 'clothing', lehengaChart: [{ ...FREE, bust: 1 }] })).toThrow(/^Lehenga \/ Chaniya choli chart · Row 1/);
  });
});

describe('the shopper', () => {
  test('measured bust / waist / hips, or weight + build', () => {
    expect(sf.sanitizeLehengaAnswers({ heightCm: 163, bustCm: 91, waistCm: 76, hipsCm: 99 })).toEqual({ heightCm: 163, bust: 91, waist: 76, hips: 99, measured: true });
    const est = sf.sanitizeLehengaAnswers({ heightCm: 163, weightKg: 58, shape: 'average' });
    expect(est.measured).toBe(false);
    expect(est.bust).toBeGreaterThan(70);
    expect(sf.sanitizeLehengaAnswers({ heightCm: 100, weightKg: 58 })).toBeNull();
    expect(sf.sanitizeLehengaAnswers({ heightCm: 163, bustCm: 91 })).toBeNull(); // waist missing
  });
});

describe('the size and the reasons', () => {
  const ans = (o) => ({ heightCm: 163, bust: 91, waist: 76, hips: 99, measured: true, ...o });
  test('smallest size whose bust, waist range and hips fit', () => {
    expect(sf.recommendLehenga(SML, ans()).size).toBe('M');
    expect(sf.recommendLehenga(SML, ans({ bust: 85, waist: 70, hips: 93 })).size).toBe('S');
    const big = sf.recommendLehenga(SML, ans({ bust: 120, waist: 100, hips: 120 }));
    expect(big).toMatchObject({ size: 'L', outOfRange: true });
    expect(big.reasons.find((r) => r.area === 'bust').status).toBe('snug');
  });
  test('Free Size: the drawstring range and the semi-stitched blouse', () => {
    const r = sf.recommendLehenga([FREE], ans({ bust: 91, waist: 76, hips: null }));
    expect(r.size).toBe('Free Size');
    expect(r.reasons.find((x) => x.area === 'bust').status).toBe('alter');
    expect(r.reasons.find((x) => x.area === 'waist')).toEqual({ area: 'waist', status: 'right', min: 71, max: 107 });
    expect(r.reasons.find((x) => x.area === 'flare')).toEqual({ area: 'flare', status: 'info', value: 4 });
    expect(r.reasons.some((x) => x.area === 'hips')).toBe(false);
    expect(sf.recommendLehenga([FREE], ans({ waist: 60 })).reasons.find((x) => x.area === 'waist').status).toBe('roomy');
    expect(sf.recommendLehenga([FREE], ans({ waist: 115 })).reasons.find((x) => x.area === 'waist').status).toBe('snug');
  });
  test.each([
    [178, 'floor'],  // 107 vs 0.6 × 178 = 107
    [170, 'heels'],  // 107 vs 102: +5
    [158, 'long'],   // 107 vs 95: +12
    [185, 'ankle'],  // 107 vs 111: −4
    [200, 'short'],  // 107 vs 120: −13
  ])('chaniya length 107 cm at %i cm tall → %s', (h, status) => {
    const r = sf.recommendLehenga([FREE], ans({ heightCm: h }));
    expect(r.reasons.find((x) => x.area === 'length')).toMatchObject({ status, value: 107 });
  });
});

describe('admin preview route', () => {
  const router = require('../routes/sizeFinder');
  const handler = router.stack.find((l) => l.route && l.route.path === '/:shopDomain/preview').route.stack.slice(-1)[0].handle;
  const res = () => { const r = { code: 200 }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
  test('works out a lehenga size from an unsaved chart', () => {
    const r = res();
    handler({ body: { storeType: 'lehenga', chart: [FREE], answers: { heightCm: 163, bustCm: 91, waistCm: 76 } } }, r);
    expect(r.code).toBe(200);
    expect(r.body.size).toBe('Free Size');
  });
  test('bad chart or answers → 400', () => {
    const a = res();
    handler({ body: { storeType: 'lehenga', chart: [{ ...FREE, bust: 1 }], answers: { heightCm: 163, bustCm: 91, waistCm: 76 } } }, a);
    expect(a.code).toBe(400);
    const b = res();
    handler({ body: { storeType: 'lehenga', chart: [FREE], answers: { heightCm: 10 } } }, b);
    expect(b.code).toBe(400);
  });
});
