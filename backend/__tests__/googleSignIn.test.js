/**
 * Phase 104 — "Continue with Google" in the storefront popup: signed state,
 * start redirect, callback (token -> verified email -> profile + page result),
 * and the popup-config flag.
 */
jest.mock('../models/Store', () => ({ findOne: jest.fn() }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn().mockResolvedValue(null) }));

const Store = require('../models/Store');
const { upsertProfile } = require('../services/profileService');
const router = require('../routes/googleSignIn');
const { signState, readState, cleanOrigin } = router._test;
const SID = '00000000-0000-4000-8000-000000000001';

function handler(path) {
  const layer = router.stack.find((l) => l.route && l.route.path === path);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}
function mockRes() {
  const res = { statusCode: 200, headers: {} };
  res.status = jest.fn((c) => { res.statusCode = c; return res; });
  res.send = jest.fn((b) => { res.body = b; return res; });
  res.redirect = jest.fn((u) => { res.redirectUrl = u; return res; });
  res.set = jest.fn(() => res);
  res.type = jest.fn(() => res);
  return res;
}
const SHOP = 'demo-shop.myshopify.com';
const req = (query) => ({ query, protocol: 'https', headers: { host: 'api.example.com' } });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.SHOPPER_GOOGLE_CLIENT_ID = 'cid.apps.googleusercontent.com';
  process.env.SHOPPER_GOOGLE_CLIENT_SECRET = 'secret';
  process.env.BACKEND_URL = 'https://api.example.com';
  Store.findOne.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ shopDomain: SHOP }) }) });
});
afterEach(() => jest.restoreAllMocks());

describe('state', () => {
  test('signed state round-trips; tampering, bad origin and age are refused', () => {
    const st = signState({ shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12', ts: Date.now() });
    expect(readState(st)).toMatchObject({ shop: SHOP, origin: 'https://store.com' });
    expect(readState(st.slice(0, -2) + 'xx')).toBeNull();
    expect(readState(st, Date.now() + 11 * 60 * 1000)).toBeNull();
    const bad = signState({ shop: SHOP, origin: 'http://store.com', nonce: 'abcdefgh12', ts: Date.now() });
    expect(readState(bad)).toBeNull();
  });
  test('cleanOrigin keeps https origins only', () => {
    expect(cleanOrigin('https://a.com/x?y')).toBe('https://a.com');
    expect(cleanOrigin('http://a.com')).toBeNull();
    expect(cleanOrigin('javascript:alert(1)')).toBeNull();
  });
});

describe('GET /start', () => {
  const start = handler('/start');
  test('redirects to Google with our callback and a signed state', async () => {
    const res = mockRes();
    await start(req({ shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12' }), res);
    const u = new URL(res.redirectUrl);
    expect(u.host).toBe('accounts.google.com');
    expect(u.searchParams.get('redirect_uri')).toBe('https://api.example.com/auth/google/callback');
    expect(u.searchParams.get('scope')).toBe('openid email profile');
    expect(readState(u.searchParams.get('state'))).toMatchObject({ shop: SHOP, nonce: 'abcdefgh12' });
    expect(readState(u.searchParams.get('state')).sid).toBeUndefined();
  });
  test("phase 195: the visitor's id goes along, only when it looks like one", async () => {
    const sidOf = async (sid) => {
      const res = mockRes();
      await start(req({ shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12', sid }), res);
      return readState(new URL(res.redirectUrl).searchParams.get('state')).sid;
    };
    expect(await sidOf(SID)).toBe(SID);
    expect(await sidOf('x" onload="')).toBeUndefined();
  });
  test('bad shop, origin or nonce -> 400; unknown store -> 404; not set up -> 503', async () => {
    let res = mockRes();
    await start(req({ shop: 'evil.com', origin: 'https://store.com', nonce: 'abcdefgh12' }), res);
    expect(res.statusCode).toBe(400);
    res = mockRes();
    await start(req({ shop: SHOP, origin: 'http://store.com', nonce: 'abcdefgh12' }), res);
    expect(res.statusCode).toBe(400);
    Store.findOne.mockReturnValue({ select: () => ({ lean: () => Promise.resolve(null) }) });
    res = mockRes();
    await start(req({ shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12' }), res);
    expect(res.statusCode).toBe(404);
    delete process.env.SHOPPER_GOOGLE_CLIENT_ID;
    res = mockRes();
    await start(req({ shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12' }), res);
    expect(res.statusCode).toBe(503);
  });
});

describe('GET /callback', () => {
  const cb = handler('/callback');
  const state = () => signState({ shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12', ts: Date.now() });
  function googleReturns(info) {
    global.fetch = jest.fn((url) => Promise.resolve({
      json: () => Promise.resolve(String(url).indexOf('/token') !== -1 && String(url).indexOf('tokeninfo') === -1
        ? { id_token: 'idt' } : info),
    }));
  }

  test('verified email: profile saved with name + email, page posts them to the store origin', async () => {
    googleReturns({ aud: 'cid.apps.googleusercontent.com', email: 'Asha@Example.com', email_verified: 'true', name: 'Asha K' });
    const res = mockRes();
    await cb(req({ code: 'c1', state: state() }), res);
    const [shop, ids, updates] = upsertProfile.mock.calls[0];
    expect(shop).toBe(SHOP);
    expect(ids.email).toBe('asha@example.com');
    expect(updates).toMatchObject({ name: 'Asha K', 'channels.email.source': 'google' });
    expect(res.body).toContain('"https://store.com"');
    expect(res.body).toContain('"email":"asha@example.com"');
    expect(res.body).toContain('"ok":true');
  });

  test('phase 195: the visit is theirs at once, without the rest of the popup', async () => {
    googleReturns({ aud: 'cid.apps.googleusercontent.com', email: 'a@b.co', email_verified: 'true' });
    await cb(req({ code: 'c1', state: signState({ shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12', ts: Date.now(), sid: SID }) }), mockRes());
    expect(upsertProfile.mock.calls[0][1]).toMatchObject({ email: 'a@b.co', sessionId: SID });
  });

  test('token for another app, or unverified email -> no profile, ok:false', async () => {
    googleReturns({ aud: 'other', email: 'a@b.co', email_verified: 'true' });
    let res = mockRes();
    await cb(req({ code: 'c1', state: state() }), res);
    expect(res.body).toContain('"ok":false');
    googleReturns({ aud: 'cid.apps.googleusercontent.com', email: 'a@b.co', email_verified: 'false' });
    res = mockRes();
    await cb(req({ code: 'c1', state: state() }), res);
    expect(res.body).toContain('email_not_verified');
    expect(upsertProfile).not.toHaveBeenCalled();
  });

  test('cancelled at Google, or a bad state', async () => {
    let res = mockRes();
    await cb(req({ error: 'access_denied', state: state() }), res);
    expect(res.body).toContain('cancelled');
    res = mockRes();
    await cb(req({ code: 'c1', state: 'nope.nope' }), res);
    expect(res.statusCode).toBe(400);
  });

  test('a name with script tags cannot break out of the page script', async () => {
    googleReturns({ aud: 'cid.apps.googleusercontent.com', email: 'a@b.co', email_verified: 'true', name: '</script><script>x()</script>' });
    const res = mockRes();
    await cb(req({ code: 'c1', state: state() }), res);
    expect(res.body).not.toContain('</script><script>x()');
  });
});

test('googleConfigured follows the env', () => {
  expect(router.googleConfigured()).toBe(true);
  delete process.env.SHOPPER_GOOGLE_CLIENT_SECRET;
  expect(router.googleConfigured()).toBe(false);
});

test('the staff login client (GOOGLE_CLIENT_ID) alone does not turn the shopper button on', () => {
  delete process.env.SHOPPER_GOOGLE_CLIENT_ID;
  delete process.env.SHOPPER_GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_ID = 'staff-client';
  process.env.GOOGLE_CLIENT_SECRET = 'staff-secret';
  expect(router.googleConfigured()).toBe(false);
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
});

test('the callback goes back to the host the shopper used, over https, not BACKEND_URL', async () => {
  process.env.BACKEND_URL = 'https://cartncodform-backend.onrender.com';
  const res = mockRes();
  await handler('/start')({ query: { shop: SHOP, origin: 'https://store.com', nonce: 'abcdefgh12' }, protocol: 'http', headers: { host: 'api.shopireachboost.com' } }, res);
  expect(new URL(res.redirectUrl).searchParams.get('redirect_uri')).toBe('https://api.shopireachboost.com/auth/google/callback');
});
