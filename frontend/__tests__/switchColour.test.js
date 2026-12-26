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

// Phase 191: the shared switch (look/). A page that uses it has nothing of its own to check.
const SHARED = fs.readFileSync(path.join(__dirname, '..', 'app/admin/look/styles.js'), 'utf8');
test('the shared switch is the same green', () => expect(SHARED).toContain(`.lo-sw.on{background:${GREEN}}`));
const shared = files(path.join(__dirname, '..', 'app', 'admin')).filter((f) => /<(Switch|OnOffSwitch)\b/.test(fs.readFileSync(f, 'utf8')));

test('finds the switches', () => expect(switches.length + shared.length).toBeGreaterThan(12));

test.each(switches.map((s) => [s.name, s]))('%s is green when on', (name, { src, near }) => {
  const inline = near.match(/background:\s*[^,;}]*?\?\s*'(#[0-9a-fA-F]{3,6})'/);
  const track = near.match(/enabled \? \{ background: '(#[0-9a-fA-F]{6})' \}/);
  const css = src.match(/(?:-switch\.is-on|-sw input:checked\+i)\{background:(#[0-9a-fA-F]{6})\}/);
  const alwaysOff = /aria-checked=(\{false\}|"false")/.test(near.slice(0, 200)); // a locked switch that never shows "on"
  if (alwaysOff || /lo-sw/.test(near + src.slice(Math.max(0, src.indexOf(near) - 200), src.indexOf(near)))) return;
  const colour = (track || inline || css || [])[1];
  expect(colour).toBe(GREEN);
});
