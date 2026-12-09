'use strict';

/**
 * Phase 95 — Sticky add to cart: settings checks, admin routes, storefront (App Proxy) route.
 */

jest.mock('../models/StickyCartConfig', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn() }));
jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (req, _res, next) => next(),
  requireStoreOwner: (req, _res, next) => { req.store = { shopDomain: 'demo.myshopify.com', themeColor: '#AA3300' }; next(); },
}));
jest.mock('../utils/shopify', () => ({ verifyProxySignature: jest.fn(() => true) }));

const S = require('../utils/stickyCart');
const StickyCartConfig = require('../models/StickyCartConfig');
const { verifyProxySignature } = require('../utils/shopify');
const adminRouter = require('../routes/stickyCart');
const proxyRouter = require('../routes/stickyCartProxy');

function handler(router, path, method) {
  const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
  return layer.route.stack.map((s) => s.handle);
}
async function run(router, path, method, req) {
  const res = { statusCode: 200, body: null, headers: {} };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  const chain = handler(router, path, method);
  let i = 0;
  const next = async () => { const h = chain[i++]; if (h) await h(req, res, next); };
  await next();
  return res;
}
const lean = (v) => ({ lean: () => Promise.resolve(v) });

beforeEach(() => { jest.clearAllMocks(); verifyProxySignature.mockReturnValue(true); });

describe('sanitizeSettings', () => {
  test('defaults: off, solid pill button with shine, shown on scroll on both devices', () => {
    const d = S.defaults();
    expect(d).toMatchObject({ enabled: false, devices: 'both', showWhen: 'scroll', buttonStyle: 'solid', buttonShape: 'pill', shine: true, attention: 'none', buttonText: 'Add to cart' });
  });

  test('keeps allowed values and cleans text', () => {
    const s = S.sanitizeSettings({ enabled: true, buttonStyle: 'gradient', attention: 'pulse', buttonText: '  Buy <b>now</b> ', attentionEvery: 8, buttonColor: '#1a73e8', gradientTo: '' });
    expect(s).toMatchObject({ enabled: true, buttonStyle: 'gradient', attention: 'pulse', buttonText: 'Buy bnow/b', attentionEvery: 8, buttonColor: '#1A73E8', gradientTo: '' });
  });

  test.each([
    [{ buttonStyle: 'neon' }, 'buttonStyle'],
    [{ devices: 'tv' }, 'devices'],
    [{ buttonText: '' }, 'buttonText'],
    [{ buttonText: 'x'.repeat(31) }, 'buttonText'],
    [{ subtext: 'x'.repeat(61) }, 'subtext'],
    [{ attentionEvery: 2 }, 'attentionEvery'],
    [{ attentionEvery: 4.5 }, 'attentionEvery'],
    [{ buttonColor: 'red' }, 'buttonColor'],
  ])('rejects %j', (input, field) => {
    expect(() => S.sanitizeSettings(input)).toThrow(expect.objectContaining({ isValidation: true, field }));
  });

  test('rejects a missing body', () => {
    expect(() => S.sanitizeSettings(null)).toThrow(expect.objectContaining({ isValidation: true }));
  });

  test('withDefaults fills missing fields and falls back on a broken saved value', () => {
    expect(S.withDefaults(null).enabled).toBe(false);
    expect(S.withDefaults({ enabled: true, settings: { buttonStyle: 'glow' } })).toMatchObject({ enabled: true, buttonStyle: 'glow', shine: true });
    expect(S.withDefaults({ enabled: true, settings: { buttonStyle: 'gone' } })).toMatchObject({ enabled: true, buttonStyle: 'solid' });
  });
});

describe('admin routes', () => {
  test('GET returns defaults and the store colour, scoped to the verified shop', async () => {
    StickyCartConfig.findOne.mockReturnValue(lean(null));
    const res = await run(adminRouter, '/:shopDomain/config', 'get', { params: { shopDomain: 'other.myshopify.com' } });
    expect(StickyCartConfig.findOne).toHaveBeenCalledWith({ shopDomain: 'demo.myshopify.com' });
    expect(res.body.settings.enabled).toBe(false);
    expect(res.body.themeColor).toBe('#AA3300');
  });

  test('PUT saves clean settings with enabled kept apart', async () => {
    StickyCartConfig.findOneAndUpdate.mockImplementation((q, u) => lean({ shopDomain: q.shopDomain, enabled: u.$set.enabled, settings: u.$set.settings }));
    const res = await run(adminRouter, '/:shopDomain/config', 'put', { params: {}, body: { settings: { enabled: true, buttonStyle: 'raised' } } });
    const [q, u] = StickyCartConfig.findOneAndUpdate.mock.calls[0];
    expect(q).toEqual({ shopDomain: 'demo.myshopify.com' });
    expect(u.$set.enabled).toBe(true);
    expect(u.$set.settings.enabled).toBeUndefined();
    expect(res.body.settings).toMatchObject({ enabled: true, buttonStyle: 'raised' });
  });

  test('PUT answers 400 with the field on a bad value', async () => {
    const res = await run(adminRouter, '/:shopDomain/config', 'put', { params: {}, body: { settings: { buttonShape: 'star' } } });
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('buttonShape');
    expect(StickyCartConfig.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('storefront route', () => {
  test('rejects a bad signature', async () => {
    verifyProxySignature.mockReturnValue(false);
    const res = await run(proxyRouter, '/config', 'get', { query: { shop: 'demo.myshopify.com' } });
    expect(res.statusCode).toBe(403);
  });

  test('off: only says so', async () => {
    StickyCartConfig.findOne.mockReturnValue(lean(null));
    const res = await run(proxyRouter, '/config', 'get', { query: { shop: 'demo.myshopify.com' } });
    expect(res.body).toEqual({ ok: true, enabled: false });
  });

  test('on: settings for that shop, cached a minute', async () => {
    StickyCartConfig.findOne.mockReturnValue(lean({ enabled: true, settings: { buttonStyle: 'glow' } }));
    const res = await run(proxyRouter, '/config', 'get', { query: { shop: 'Demo.myshopify.com' } });
    expect(StickyCartConfig.findOne).toHaveBeenCalledWith({ shopDomain: 'demo.myshopify.com' });
    expect(res.body.enabled).toBe(true);
    expect(res.body.settings.buttonStyle).toBe('glow');
    expect(res.headers['Cache-Control']).toBe('public, max-age=60');
  });
});
