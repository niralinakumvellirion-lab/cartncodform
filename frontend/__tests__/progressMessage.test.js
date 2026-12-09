/**
 * Cart progress text (Phase 91): "same product free" offers count every item, free ones included,
 * so the text says "Add 1 more to get 1 Free"; Buy X get Y (pick) keeps "unlock Buy 2, Get 1 Free".
 */
import { progressMessage } from '../app/admin/screens/QuantityTiersPreview';

const TIERS = [{ minQty: 3, freeQty: 1 }, { minQty: 5, freeQty: 2 }];

test('same product free', () => {
  expect(progressMessage(TIERS, 2, true)).toBe('Add 1 more to get 1 Free');
  expect(progressMessage(TIERS, 3, true)).toBe('Add 2 more to get 2 Free');
  expect(progressMessage(TIERS, 5, true)).toBe('Unlocked: 2 Free');
});

test('buy X, pick Y free keeps its text', () => {
  expect(progressMessage(TIERS, 2)).toBe('Add 1 more to unlock Buy 3, Get 1 Free');
});
