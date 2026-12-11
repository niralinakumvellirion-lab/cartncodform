/**
 * Phase 100 — "Unlock your price": single-use stacking codes, push-only
 * profile link, rate limit, public unlock settings, first-touch ad source,
 * and the "From ads" dashboard query.
 */

jest.mock('../models/Store', () => ({ findOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/DiscountConfig', () => ({ findOne: jest.fn() }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn().mockResolvedValue(null) }));

const Store = require('../models/Store');
const DiscountConfig = require('../models/DiscountConfig');
const { upsertProfile } = require('../services/profileService');
const { generateDiscount, unlockCombinesWith, publicUnlock } = require('../routes/discounts');
const { sanitizeFirstTouch } = require('../utils/firstTouch');
const { adVisitorQueries } = require('../routes/dashboard');

const SHOP = 'unlock-demo.myshopify.com';
const ON = { enabled: true, percentage: 15, maxUses: 100, expiryDays: 7, prefix: 'EMAIL' };

function okNode() {
  return Promise.resolve({
    json: () => Promise.resolve({ data: { discountCodeBasicCreate: { userErrors: [], codeDiscountNode: { id: 'gid://shopify/DiscountCodeNode/1' } } } }),
  });
}
function sentInput() {
  const body = JSON.parse(global.fetch.mock.calls[0][1].body);
  return body.variables.basicCodeDiscount;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  global.fetch = jest.fn().mockImplementation(okNode);
  DiscountConfig.findOne.mockResolvedValue({ emailDiscount: ON, pushDiscount: { ...ON, prefix: 'PUSH', percentage: 10 } });
  Store.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ accessToken: 'shpat_test' }) });
});
afterEach(() => jest.restoreAllMocks());

describe('unlock codes', () => {
  test('every capture code is single use, whatever Max uses says', async () => {
    const r = await generateDiscount(SHOP, { action: 'email', email: 'a@b.co' });
    expect(r.code).toMatch(/^EMAIL_/);
    expect(sentInput().usageLimit).toBe(1);
    expect(sentInput().appliesOncePerCustomer).toBe(true);
  });

  test('codes stack with product offers by default, never with order discounts', async () => {
    await generateDiscount(SHOP, { action: 'push', sessionId: 's1' });
    expect(sentInput().combinesWith).toEqual({ productDiscounts: true, orderDiscounts: false, shippingDiscounts: true });
  });

  test('seller can turn stacking off', async () => {
    DiscountConfig.findOne.mockResolvedValue({ pushDiscount: ON, unlock: { stackWithOffers: false } });
    await generateDiscount(SHOP, { action: 'push', sessionId: 's1' });
    expect(sentInput().combinesWith.productDiscounts).toBe(false);
  });

  test('unlockCombinesWith handles a missing config', () => {
    expect(unlockCombinesWith(null).productDiscounts).toBe(true);
  });

  test('a push-only unlock links the code to the browser profile', async () => {
    const r = await generateDiscount(SHOP, { action: 'push', sessionId: 'sess-1', cartToken: 'c1' });
    expect(upsertProfile).toHaveBeenCalledTimes(1);
    const [shop, ids, updates] = upsertProfile.mock.calls[0];
    expect(shop).toBe(SHOP);
    expect(ids).toMatchObject({ sessionId: 'sess-1', cartToken: 'c1', email: null });
    expect(updates['unlock.code']).toBe(r.code);
    expect(updates['unlock.action']).toBe('push');
    expect(updates['channels.email.address']).toBeUndefined();
  });

  test('no identifier at all -> no profile write', async () => {
    await generateDiscount(SHOP, { action: 'push' });
    expect(upsertProfile).not.toHaveBeenCalled();
  });

  test('push/email minting is rate limited per ip + session', async () => {
    // No store -> each allowed call returns fast; the limiter runs before any lookup.
    Store.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    const opts = { ip: '10.0.0.9', sessionId: 'rate-1' };
    for (let i = 0; i < 30; i++) {
      const ok = await generateDiscount(SHOP, { action: 'push' }, opts);
      expect(ok.error).toBe('Store not connected');
    }
    const blocked = await generateDiscount(SHOP, { action: 'push' }, opts);
    expect(blocked).toEqual({ code: null, error: 'Too many requests' });
    // another visitor on the same IP is not blocked
    const other = await generateDiscount(SHOP, { action: 'push' }, { ip: '10.0.0.9', sessionId: 'rate-2' });
    expect(other.error).toBe('Store not connected');
  });
});

// Phase 103 — contact number + WhatsApp from the unlock sheet.
describe('unlock contact number', () => {
  test('the contact number is saved as E.164 on the profile', async () => {
    await generateDiscount(SHOP, { action: 'email', email: 'a@b.co', phone: '98765 43210', source: 'unlock' });
    const [, ids, updates] = upsertProfile.mock.calls[0];
    expect(ids.phone).toBe('+919876543210');
    expect(updates['unlock.phone']).toBe('+919876543210');
  });

  test('an invalid contact number is dropped, not stored raw', async () => {
    await generateDiscount(SHOP, { action: 'email', email: 'a@b.co', phone: '12', source: 'unlock' });
    const [, ids, updates] = upsertProfile.mock.calls[0];
    expect(ids.phone).toBeNull();
    expect(updates['unlock.phone']).toBeUndefined();
  });

  test('WhatsApp given on the sheet is saved even with the popup WhatsApp flag off', async () => {
    await generateDiscount(SHOP, {
      action: 'email', email: 'a@b.co', phone: '9876543210',
      whatsappPhone: '9876543210', whatsappConsent: true, source: 'unlock',
    });
    expect(upsertProfile).toHaveBeenCalledTimes(2);
    const [, , wa] = upsertProfile.mock.calls[1];
    expect(wa['channels.whatsapp.phone']).toBe('+919876543210');
    expect(wa['channels.whatsapp.source']).toBe('unlock');
  });

  test('outside the unlock sheet the WhatsApp flag still decides', async () => {
    await generateDiscount(SHOP, { action: 'email', email: 'a@b.co', whatsappPhone: '9876543210', whatsappConsent: true });
    expect(upsertProfile).toHaveBeenCalledTimes(1);
  });
});

describe('publicUnlock', () => {
  test('on by default when a capture discount is on', () => {
    expect(publicUnlock({ emailDiscount: ON })).toEqual({ enabled: true, headline: '', stackWithOffers: true });
  });
  test('off when no capture discount is on (no price to promise)', () => {
    expect(publicUnlock({ emailDiscount: { enabled: false, percentage: 15 } }).enabled).toBe(false);
    expect(publicUnlock({}).enabled).toBe(false);
  });
  test('seller switch off wins; headline is cleaned and capped', () => {
    const u = publicUnlock({ pushDiscount: ON, unlock: { enabled: false, headline: '  Hi\u0007 ' + 'x'.repeat(100) } });
    expect(u.enabled).toBe(false);
    expect(u.headline.length).toBe(80);
    expect(u.headline.startsWith('Hi x')).toBe(true);
  });
});

describe('sanitizeFirstTouch', () => {
  test('utm cpc is paid; values are lowercased', () => {
    const ft = sanitizeFirstTouch({ source: 'Facebook', medium: 'CPC', campaign: 'Diwali', landingType: 'product', ts: Date.now() - 1000 });
    expect(ft).toMatchObject({ source: 'facebook', medium: 'cpc', campaign: 'diwali', paid: true, landingType: 'product', clickType: null });
  });
  test('a click id alone marks paid and names the source, value not stored', () => {
    const ft = sanitizeFirstTouch({ clickType: 'gclid', clickId: 'SECRET' });
    expect(ft).toMatchObject({ source: 'google', paid: true, clickType: 'gclid' });
    expect(JSON.stringify(ft)).not.toContain('SECRET');
  });
  test('organic utm is not paid', () => {
    expect(sanitizeFirstTouch({ source: 'newsletter', medium: 'email' }).paid).toBe(false);
  });
  test('nothing useful -> null; unknown click type ignored', () => {
    expect(sanitizeFirstTouch(null)).toBeNull();
    expect(sanitizeFirstTouch({ landingType: 'home' })).toBeNull();
    expect(sanitizeFirstTouch({ clickType: 'xyz' })).toBeNull();
  });
  test('old or future timestamps fall back to now', () => {
    const before = Date.now();
    const old = sanitizeFirstTouch({ source: 'ig', ts: Date.now() - 40 * 24 * 3600 * 1000 });
    const future = sanitizeFirstTouch({ source: 'ig', ts: Date.now() + 60000 });
    expect(old.at.getTime()).toBeGreaterThanOrEqual(before);
    expect(future.at.getTime()).toBeGreaterThanOrEqual(before);
  });
});

describe('adVisitorQueries', () => {
  test('scopes by shop, paid first touch and date range', () => {
    const from = new Date('2026-12-01');
    const to = new Date('2026-12-08');
    const q = adVisitorQueries(SHOP, from, to);
    expect(q.visitors).toEqual({ shopDomain: SHOP, 'firstTouch.paid': true, 'firstTouch.at': { $gte: from, $lte: to } });
    expect(q.reachable.$or).toHaveLength(3);
    expect(q.unlocked['unlock.code']).toEqual({ $nin: [null, ''] });
  });
});
