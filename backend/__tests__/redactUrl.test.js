const fs = require('fs');
const path = require('path');
const { redactUrl } = require('../utils/redactUrl');

describe('redactUrl', () => {
  test("hides Meta's verify token in both spellings, keeps the challenge", () => {
    const out = redactUrl(
      '/api/meta/whatsapp/webhook?hub.mode=subscribe&hub.challenge=1653216019&hub.verify_token=abc123&hub_verify_token=abc123'
    );
    expect(out).toBe(
      '/api/meta/whatsapp/webhook?hub.mode=subscribe&hub.challenge=1653216019&hub.verify_token=[redacted]&hub_verify_token=[redacted]'
    );
    expect(out).not.toContain('abc123');
  });

  test('hides the Shopify OAuth code, hmac and state, keeps shop and timestamp', () => {
    expect(redactUrl('/api/auth/callback?code=c0de&hmac=h4c&host=aG9zdA&shop=s.myshopify.com&state=n0nce&timestamp=1'))
      .toBe('/api/auth/callback?code=[redacted]&hmac=[redacted]&host=aG9zdA&shop=s.myshopify.com&state=[redacted]&timestamp=1');
  });

  test('hides app proxy signatures', () => {
    expect(redactUrl('/apps/cartncodform/popup-config?shop=s.myshopify.com&timestamp=1&signature=0818ab'))
      .toBe('/apps/cartncodform/popup-config?shop=s.myshopify.com&timestamp=1&signature=[redacted]');
  });

  test('hides bracketed keys (state[$ne]=x) and is case-insensitive', () => {
    expect(redactUrl('/x?state[$ne]=x&Code=1&TOKEN=t')).toBe('/x?state[$ne]=[redacted]&Code=[redacted]&TOKEN=[redacted]');
    expect(redactUrl('/x?state%5B%24ne%5D=x')).toBe('/x?state%5B%24ne%5D=[redacted]');
  });

  test('hides shopper / owner PII', () => {
    expect(redactUrl('/api/x?owner_email=a%40b.com&email=a@b.com&phone=%2B91987&q=priya&search=987&page=2'))
      .toBe('/api/x?owner_email=[redacted]&email=[redacted]&phone=[redacted]&q=[redacted]&search=[redacted]&page=2');
  });

  test('hides the unsubscribe token in the path', () => {
    expect(redactUrl('/api/unsubscribe/eyJhbGciOi.secret?x=1')).toBe('/api/unsubscribe/[redacted]?x=1');
    expect(redactUrl('/api/unsubscribe/eyJhbGciOi.secret')).toBe('/api/unsubscribe/[redacted]');
  });

  test("hides the signed code of a message's button, in the path and as ?k= (phase 194)", () => {
    expect(redactUrl('/go/track/c2hvcA.sig_1')).toBe('/go/track/[redacted]');
    expect(redactUrl('/go/item/c2hvcA.sig_1?x=1')).toBe('/go/item/[redacted]?x=1');
    expect(redactUrl('/go/offer/c2hvcA.sig_1')).toBe('/go/offer/[redacted]');
    expect(redactUrl('/apps/cartncodform/track?k=c2hvcA.sig_1&shop=s.myshopify.com')).toBe('/apps/cartncodform/track?k=[redacted]&shop=s.myshopify.com');
  });

  test('hides whose message was opened (phase 195)', () => {
    expect(redactUrl('/apps/cartncodform/track?ccf_me=c2hvcA.sig_1&shop=s.myshopify.com')).toBe('/apps/cartncodform/track?ccf_me=[redacted]&shop=s.myshopify.com');
  });

  test('leaves harmless URLs alone', () => {
    expect(redactUrl('/')).toBe('/');
    expect(redactUrl('/api/events')).toBe('/api/events');
    expect(redactUrl('/x?flag&shop=s.myshopify.com&product_id=8412858646597')).toBe('/x?flag&shop=s.myshopify.com&product_id=8412858646597');
    expect(redactUrl('/x?')).toBe('/x?');
  });

  test('survives bad encoding and odd input', () => {
    expect(redactUrl('/x?%E0%A4%A=1&code=2')).toBe('/x?%E0%A4%A=1&code=[redacted]');
    expect(redactUrl(undefined)).toBe('');
    expect(redactUrl(null)).toBe('');
  });
});

test("no email address in the log (phase 194)", () => {
  const src = fs.readFileSync(path.join(__dirname, '../utils/email.js'), 'utf8');
  expect(src).not.toMatch(/console\.\w+\([^\n]*\$\{(ownerEmail|to|email|[\w.]+\.email)\}/);
});

test('server.js logs only the redacted URL', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  expect(src).toContain('console.log(`[http] ${req.method} ${redactUrl(req.originalUrl)}`)');
  expect(src).not.toMatch(/console\.log\([^)]*\$\{req\.originalUrl\}/);
});
