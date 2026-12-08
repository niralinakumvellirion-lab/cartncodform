process.env.SHOPIFY_API_SECRET = 'main-secret';
process.env.SHOPIFY_API_KEY = 'mainclientid0000000000000000000a';
process.env.APP_CREDENTIALS_KEY = 'a'.repeat(64);

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const creds = require('../utils/appCredentials');
const { requireAuth } = require('../middleware/requireOwner');
const { verifyWebhookHmac, verifyProxySignature, verifyHmac, buildAuthUrl } = require('../utils/shopify');

const MAIN_ID = process.env.SHOPIFY_API_KEY;
const BETA = {
  code: 'T001',
  clientId: 'betaclientid0000000000000000000b',
  secret: 'beta-secret',
  shopDomain: 'friend-store.myshopify.com',
  appHandle: 'shopireachboost-ai-t001',
};

function sessionToken({ aud, shop, secret }) {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    { iss: `https://${shop}/admin`, dest: `https://${shop}`, aud, exp: now + 300, nbf: now - 10 },
    secret,
    { algorithm: 'HS256' }
  );
}

function runAuth(token) {
  const req = { get: (h) => (h === 'Authorization' ? `Bearer ${token}` : undefined) };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
  const next = jest.fn();
  requireAuth(req, res, next);
  return { req, res, next };
}

function proxyQuery(shop, secret) {
  const q = { shop, path_prefix: '/apps/x', timestamp: '1700000000' };
  const msg = Object.keys(q).sort().map((k) => `${k}=${q[k]}`).join('');
  return { ...q, signature: crypto.createHmac('sha256', secret).update(msg).digest('hex') };
}

beforeEach(() => creds.setBetaApps([BETA]));
afterAll(() => creds.setBetaApps([]));

describe('appCredentials', () => {
  test('encrypts and decrypts a secret; tampered data gives null', () => {
    const enc = creds.encryptSecret('shh');
    expect(enc).not.toContain('shh');
    expect(creds.decryptSecret(enc)).toBe('shh');
    const [iv, tag, data] = enc.split('.');
    expect(creds.decryptSecret([iv, tag, Buffer.from('zz').toString('base64') + data].join('.'))).toBeNull();
  });

  test('looks apps up by client ID and by shop', () => {
    expect(creds.appForClientId(MAIN_ID).secret).toBe('main-secret');
    expect(creds.appForClientId(BETA.clientId).code).toBe('T001');
    expect(creds.appForClientId('unknown')).toBeNull();
    expect(creds.appForShop('Friend-Store.myshopify.com').clientId).toBe(BETA.clientId);
    expect(creds.appForShop('other.myshopify.com').clientId).toBe(MAIN_ID);
    expect(creds.secretsForShop('friend-store.myshopify.com')).toEqual(['beta-secret', 'main-secret']);
    expect(creds.secretsForShop('other.myshopify.com')).toEqual(['main-secret']);
  });

  test('a beta entry can never replace the main app', () => {
    creds.setBetaApps([{ ...BETA, clientId: MAIN_ID, secret: 'evil' }]);
    expect(creds.appForClientId(MAIN_ID).secret).toBe('main-secret');
  });
});

describe('requireAuth with several apps', () => {
  test('main app token still works', () => {
    const { req, next } = runAuth(sessionToken({ aud: MAIN_ID, shop: 'any.myshopify.com', secret: 'main-secret' }));
    expect(next).toHaveBeenCalled();
    expect(req.shopDomain).toBe('any.myshopify.com');
  });

  test('beta app token for its own store works', () => {
    const { next } = runAuth(sessionToken({ aud: BETA.clientId, shop: BETA.shopDomain, secret: 'beta-secret' }));
    expect(next).toHaveBeenCalled();
  });

  test('beta app token for another store is refused', () => {
    const { res, next } = runAuth(sessionToken({ aud: BETA.clientId, shop: 'other.myshopify.com', secret: 'beta-secret' }));
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  test('beta aud signed with the main secret is refused (and the reverse)', () => {
    expect(runAuth(sessionToken({ aud: BETA.clientId, shop: BETA.shopDomain, secret: 'main-secret' })).next).not.toHaveBeenCalled();
    expect(runAuth(sessionToken({ aud: MAIN_ID, shop: BETA.shopDomain, secret: 'beta-secret' })).next).not.toHaveBeenCalled();
  });

  test('unknown aud is refused', () => {
    const { res, next } = runAuth(sessionToken({ aud: 'nope', shop: BETA.shopDomain, secret: 'beta-secret' }));
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });
});

describe('signatures with several apps', () => {
  const body = '{"id":1}';
  const sign = (secret) => crypto.createHmac('sha256', secret).update(body, 'utf8').digest('base64');

  test('webhook: beta store accepts its own secret and the main secret', () => {
    expect(verifyWebhookHmac(body, sign('beta-secret'), BETA.shopDomain)).toBe(true);
    expect(verifyWebhookHmac(body, sign('main-secret'), BETA.shopDomain)).toBe(true);
  });

  test("webhook: another store never accepts a beta app's secret", () => {
    expect(verifyWebhookHmac(body, sign('beta-secret'), 'other.myshopify.com')).toBe(false);
    expect(verifyWebhookHmac(body, sign('beta-secret'))).toBe(false);
    expect(verifyWebhookHmac(body, sign('main-secret'))).toBe(true);
  });

  test('app proxy: signature checked with the shop app secret', () => {
    expect(verifyProxySignature(proxyQuery(BETA.shopDomain, 'beta-secret'))).toBe(true);
    expect(verifyProxySignature(proxyQuery('other.myshopify.com', 'beta-secret'))).toBe(false);
    expect(verifyProxySignature(proxyQuery('other.myshopify.com', 'main-secret'))).toBe(true);
  });

  test('OAuth HMAC and install URL use the shop app', () => {
    const q = { shop: BETA.shopDomain, code: 'c', state: 's', timestamp: '1' };
    const msg = Object.keys(q).sort().map((k) => `${k}=${q[k]}`).join('&');
    expect(verifyHmac({ ...q, hmac: crypto.createHmac('sha256', 'beta-secret').update(msg).digest('hex') })).toBe(true);
    expect(buildAuthUrl(BETA.shopDomain, 'https://x/cb', 's')).toContain(`client_id=${BETA.clientId}`);
    expect(buildAuthUrl('other.myshopify.com', 'https://x/cb', 's')).toContain(`client_id=${MAIN_ID}`);
  });
});

describe('GET /api/app-config', () => {
  const handler = require('../routes/appConfig').stack[0].route.stack[0].handle;
  function call(shop) {
    const res = { set: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    handler({ query: { shop } }, res);
    return res;
  }

  test('returns the beta client ID for its store, main otherwise, never a secret', () => {
    const beta = call(BETA.shopDomain);
    expect(beta.json).toHaveBeenCalledWith({ clientId: BETA.clientId });
    expect(call('other.myshopify.com').json).toHaveBeenCalledWith({ clientId: MAIN_ID });
    expect(JSON.stringify(beta.json.mock.calls)).not.toContain('secret');
  });

  test('rejects a bad shop', () => {
    expect(call('evil.com').status).toHaveBeenCalledWith(400);
  });
});
