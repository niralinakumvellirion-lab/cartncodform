'use strict';

/**
 * Builds the useState values for the Discounts screen by NAME, in the order the screen declares them
 * (read from Discounts.jsx), so tests that mock useState by call order don't break when a state is added.
 * A name left out (undefined) keeps the screen's own starting value.
 */
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.resolve(__dirname, '../../frontend/app/admin/screens/Discounts.jsx'), 'utf8');

function stateNames() {
  const start = SRC.indexOf('export default function Discounts(');
  const end = SRC.indexOf('\n}\n', start);
  const body = SRC.slice(start, end > start ? end : undefined);
  return [...body.matchAll(/const \[(\w+), set\w+\] = useState\(/g)].map((m) => m[1]);
}

const STATE_NAMES = stateNames();

/** { config, previewColors, tab, ... } -> the array the mocked useState hands out in order. */
function discountsStates(values) {
  return STATE_NAMES.map((n) => values[n]);
}

module.exports = { STATE_NAMES, discountsStates };
