// Phase 160: a search bar that stays at the top while its list scrolls.
// The bar only sticks when no box around it has overflow hidden or auto (use overflow: clip instead).
export const STICKY_BAR = { position: 'sticky', top: 0, zIndex: 20 };

/** Typing far down a list: go back to where the list starts. mark is an empty element right above the bar. */
export function backToListStart(mark) {
  if (mark && mark.getBoundingClientRect().top < 0) mark.scrollIntoView({ block: 'start' });
}
