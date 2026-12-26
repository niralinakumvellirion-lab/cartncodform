/** Phase 193: "Tabs should never wrap onto multiple lines" (Shopify's navigation guide). On a phone they scroll sideways. */
const fs = require('fs');
const path = require('path');

const css = (p) => fs.readFileSync(path.join(__dirname, '../app/admin', p), 'utf8');

test.each([['look/styles.js', /(?:^|\})\s*\.lo-tabs\{([^}]*)\}/gm], ['automation/styles.js', /(?:^|\})\s*(?:\.is-ph )?\.wk-t\{([^}]*)\}/gm]])('%s: the row of tabs stays on one line', (file, rule) => {
  const rules = [...css(file).matchAll(rule)].map((m) => m[1]);
  expect(rules.length).toBeGreaterThan(1);
  for (const r of rules) expect(r).not.toMatch(/flex-wrap:wrap/);
  expect(rules.some((r) => /overflow-x:auto/.test(r))).toBe(true);
});
