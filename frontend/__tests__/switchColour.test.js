/** Phase 155: every On/Off switch in the admin is the same green when on. */
const fs = require('fs');
const path = require('path');

const GREEN = '#29845A';
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.name === 'automation') return []; // phase 184: its switch is in styles.js, checked in adminLook.test.js
  if (e.name === 'guide') return []; // phase 180: the setup guide is a full-screen page in the website's colours
  return e.isDirectory() ? files(p) : /\.jsx$/.test(e.name) ? [p] : [];
});

const switches = files(path.join(__dirname, '..', 'app', 'admin')).flatMap((file) => {
  const src = fs.readFileSync(file, 'utf8');
  return [...src.matchAll(/role="switch"/g)].map((m) => ({
    name: `${path.basename(file)}:${src.slice(0, m.index).split('\n').length}`, src, near: src.slice(m.index, m.index + 1400),
  }));
});

test('finds the switches', () => expect(switches.length).toBeGreaterThan(25));

test.each(switches.map((s) => [s.name, s]))('%s is green when on', (name, { src, near }) => {
  const inline = near.match(/background:\s*[^,;}]*?\?\s*'(#[0-9a-fA-F]{3,6})'/);
  const track = near.match(/enabled \? \{ background: '(#[0-9a-fA-F]{6})' \}/);
  const css = src.match(/(?:-switch\.is-on|-sw input:checked\+i)\{background:(#[0-9a-fA-F]{6})\}/);
  const alwaysOff = /aria-checked=(\{false\}|"false")/.test(near.slice(0, 200)); // a locked switch that never shows "on"
  if (alwaysOff) return;
  const colour = (track || inline || css || [])[1];
  expect(colour).toBe(GREEN);
});
