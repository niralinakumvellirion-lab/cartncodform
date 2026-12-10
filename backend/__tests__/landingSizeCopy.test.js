/**
 * The landing page runs the real "Find my size" in a phone (frontend/components/landing/SizePlayground.jsx)
 * from copies in frontend/public. These must match the sources: run `npm run sync:size` in frontend/.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

describe('landing page size finder copies', () => {
  test('public/ccf-size.js matches the theme extension script', () => {
    expect(read('frontend/public/ccf-size.js')).toBe(read('extensions/cartncodform-embed/assets/ccf-size.js'));
  });

  test('public/ccf-size-math.js wraps the current backend size maths', () => {
    const copy = read('frontend/public/ccf-size-math.js');
    expect(copy).toContain(read('backend/utils/sizeFinder.js'));
    expect(copy).toContain('window.__ccfSizeMath = module.exports;');
  });

  test('the browser copy gives the same size as the server maths', () => {
    const sandbox = { window: {} };
    new Function('window', read('frontend/public/ccf-size-math.js'))(sandbox.window);
    const M = sandbox.window.__ccfSizeMath;
    const S = require('../utils/sizeFinder');
    const doc = { enabled: true, storeType: 'clothing' };
    const a = S.sanitizeAnswers({ gender: 'women', heightCm: 165, weightKg: 62, shape: 'average', fit: 'regular' });
    const server = S.recommendSize(S.withDefaults(doc).charts.women, S.estimateBody(a), a.fit);
    const browser = M.recommendSize(M.withDefaults(doc).charts.women, M.estimateBody(a), a.fit);
    expect(browser).toEqual(server);
    expect(M.publicSettings(doc, 'Cotton printed kurti · Kurti').storeType).toBe('clothing');
  });
});
