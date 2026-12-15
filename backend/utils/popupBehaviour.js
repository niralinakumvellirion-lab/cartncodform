'use strict';

// Phase 109c: when the popup shows. The seller picks the moments; the
// storefront (ccf-push.js, ccfMomentsSettings) applies the same defaults.
const DELAYS = [0, 3, 5, 10];
const REPEATS = ['never', 'next', '30s'];
const MAXES = [1, 2, 3, 5];

const DEFAULT_BEHAVIOUR = Object.freeze({
  land: true, landDelay: 3,
  product: true, productDelay: 3,
  scroll: false,
  cart: true,
  exit: false,
  repeat: 'next',
  maxPerVisit: 3,
});

function pick(val, allowed, fallback) {
  const n = typeof fallback === 'number' ? Number(val) : val;
  return allowed.indexOf(n) !== -1 ? n : fallback;
}

function normalizeBehaviour(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_BEHAVIOUR;
  const bool = (k) => (typeof b[k] === 'boolean' ? b[k] : d[k]);
  return {
    land: bool('land'),
    landDelay: pick(b.landDelay, DELAYS, d.landDelay),
    product: bool('product'),
    productDelay: pick(b.productDelay, DELAYS, d.productDelay),
    scroll: bool('scroll'),
    cart: bool('cart'),
    exit: bool('exit'),
    repeat: pick(b.repeat, REPEATS, d.repeat),
    maxPerVisit: pick(b.maxPerVisit, MAXES, d.maxPerVisit),
  };
}

module.exports = { normalizeBehaviour, DEFAULT_BEHAVIOUR, DELAYS, REPEATS, MAXES };
