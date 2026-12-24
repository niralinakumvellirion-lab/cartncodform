'use strict';

const { cleanPlaceholders } = require('../utils/copyPlaceholders');

test.each([
  ['Pick up where you left off → [Return to Cart]', 'Pick up where you left off'],
  ['Head back now:\n[Return to Cart]\n\nTeam Asha', 'Head back now\n\nTeam Asha'],
  ['Hi [Name], your cart waits.', 'Hi, your cart waits.'],
  ['Hi {{first_name}}!\n\nBye', 'Hi!\n\nBye'],
  ['Shop [here](https://x.co/a) today', 'Shop today'],
  ['[Return to Cart]', ''],
])('%j → %j', (raw, clean) => expect(cleanPlaceholders(raw)).toBe(clean));

test('ordinary copy is left exactly as it is', () => {
  const s = 'Hi there! 👋\n\n\nTwo  spaces, an arrow → and a colon:\n  ok ';
  expect(cleanPlaceholders(s)).toBe(s);
  expect(cleanPlaceholders(undefined)).toBe('');
});
