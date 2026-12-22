// The marketing site's fonts come from the project, never from Google during a build: Google Fonts sometimes
// answers with links Next 14 cannot read, and the build (and a Vercel deploy) failed at random (phase 147).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LANDING = path.join(ROOT, 'app/components/landing');
const fontJs = fs.readFileSync(path.join(LANDING, 'font.js'), 'utf8');

const sources = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return sources(p);
  return /\.(js|jsx|ts|tsx)$/.test(e.name) ? [p] : [];
});

describe('landing fonts', () => {
  test('nothing imports next/font/google', () => {
    const offenders = [...sources(path.join(ROOT, 'app')), ...sources(path.join(ROOT, 'lib'))]
      .filter((p) => /from\s+['"]next\/font\/google['"]|require\(['"]next\/font\/google['"]\)/.test(fs.readFileSync(p, 'utf8')))
      .map((p) => path.relative(ROOT, p));
    expect(offenders).toEqual([]);
  });

  test('every font file is a real woff2 in the project, with its licence', () => {
    const files = [...fontJs.matchAll(/src: '(\.\/fonts\/[^']+)'/g)].map((m) => m[1]);
    expect(files).toHaveLength(3);
    for (const f of files) {
      expect(fs.readFileSync(path.join(LANDING, f)).subarray(0, 4).toString('latin1')).toBe('wOF2');
      const licence = path.join(LANDING, 'fonts', `OFL-${path.basename(f).split('-')[0]}.txt`);
      expect(fs.readFileSync(licence, 'utf8')).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
    }
  });

  test('the ₹ in headline prices has its own Inter Tight file', () => {
    expect(fontJs).toMatch(/InterTight-latin-ext\.woff2[\s\S]*?U\+20A0-20AB/);
    expect(fs.readFileSync(path.join(LANDING, 'font.module.css'), 'utf8'))
      .toContain('--font-display: var(--font-inter-tight), var(--font-inter-tight-ext);');
  });
});
