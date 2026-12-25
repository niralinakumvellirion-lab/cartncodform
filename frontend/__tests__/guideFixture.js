/** GET /api/onboarding/:shop/guide of a new store in India (backend/services/setupGuide.js). */
export const NEW_GUIDE = (over = {}) => ({
  goals: [], other: '', picked: false, done: [], closed: false,
  values: { flag: true, otp: true, adv: false, advance: 99, note: true, join: true, pct: 5, max: 100, two: 10, three: 15, order: true, cart: true, stars: true, pin: true, size: false, sizeType: '' },
  can: { otp: true, adv: true, prepaid: true, pin: true }, own: { prepaid: false, more: false },
  ranges: { pct: { min: 1, max: 20, step: 1 }, two: { min: 5, max: 40, step: 1 }, three: { min: 6, max: 50, step: 1 }, advance: { min: 49, max: 499, step: 10 }, max: { min: 20, max: 300, step: 10 } },
  currency: 'INR', joinPct: 10, sizeTypes: ['clothing', 'baby', 'shoes', 'rings', 'bangles'], codSeen: false,
  whatsapp: { connected: false, waiting: false }, status: { fake: true, automation: true, popup: true, reviews: true }, ...over,
});
