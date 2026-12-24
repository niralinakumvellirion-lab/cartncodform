'use strict';
/** Phase 161 — ready-made festival words: every festival, short enough for a push, no offer unless picked. */
const festivals = require('../data/festivals.json');
const { festivalMessages } = require('../utils/festivalMessages');

const SELLING = /offer|deal|sale|discount|% off|shop now/i;

it.each(festivals.map((f) => [f.name, f]))('%s', (_name, f) => {
  const m = festivalMessages(f);
  expect(Object.keys(m)).toEqual(f.quiet ? ['wishes'] : ['wishes', 'offer', 'gifts', 'collection', 'thanks']);
  for (const [kind, w] of Object.entries(m)) {
    expect(w.title && w.body).toBeTruthy();
    expect(`${w.title} ${w.body}`).not.toMatch(/undefined|\{/);
    expect(w.title.length).toBeLessThanOrEqual(50);
    expect(w.body.length).toBeLessThanOrEqual(120);
    if (kind !== 'offer') expect(`${w.title} ${w.body}`).not.toMatch(SELLING);
  }
});

it('Muharram, Good Friday and Gandhi Jayanti are only a greeting', () => {
  expect(festivals.filter((f) => f.quiet).map((f) => f.name).sort()).toEqual(['Gandhi Jayanti', 'Good Friday', 'Muharram']);
});
