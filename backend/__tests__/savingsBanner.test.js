'use strict';

/** Phase 99 — "You saved ₹N" banner settings: defaults, saving rules, storefront config. */
const { sanitizeOffer, publicOffer, toApi, savingsBannerOf } = require('../utils/offers');

const base = () => ({ name: 'Mix', enabled: true, discountType: 'bundle', tiers: [{ minQty: 2, price: 999 }] });

test('defaults: on, green, white text, popper', () => {
  expect(savingsBannerOf(undefined)).toEqual({ enabled: true, text: 'You saved {amount}', style: 'solid', bgColor: '#16A34A', textColor: '#FFFFFF', popper: true });
});

test('saving keeps the seller choices', () => {
  const o = sanitizeOffer({ ...base(), savingsBanner: { enabled: true, text: ' Yay! {amount} off ', style: 'gradient', bgColor: '#0A7D3B', textColor: '#FFFFEE', popper: false } });
  expect(o.volume.savingsBanner).toEqual({ enabled: true, text: 'Yay! {amount} off', style: 'gradient', bgColor: '#0A7D3B', textColor: '#FFFFEE', popper: false });
});

test.each([
  [{ text: '' }, /text must not be empty/],
  [{ text: 'x'.repeat(61) }, /60 characters/],
  [{ text: 'ok', style: 'wavy' }, /style/],
  [{ text: 'ok', bgColor: 'green' }, /bgColor/],
])('refuses bad banner %#', (bad, re) => {
  expect(() => sanitizeOffer({ ...base(), savingsBanner: bad })).toThrow(re);
});

test('storefront and admin get the banner', () => {
  const offer = { _id: 'o1', enabled: true, target: { mode: 'all' }, volume: { discountType: 'bundle', tiers: [{ minQty: 2, percent: 0, price: 999 }], savingsBanner: { style: 'pill' } } };
  expect(publicOffer(offer, [offer]).savingsBanner.style).toBe('pill');
  expect(toApi(offer).savingsBanner.bgColor).toBe('#16A34A');
});
