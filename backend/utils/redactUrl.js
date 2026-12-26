// Make a request URL safe to log: secrets, one-time codes, signatures and shopper PII in the query
// string (and the token in /api/unsubscribe/<token> or /go/track/<code>) become [redacted]. Everything else, such as
// shop, product_id or timestamp, stays readable for debugging.
const SENSITIVE_KEYS = new Set([
  // Meta webhook verification
  'hub.verify_token',
  'hub_verify_token',
  'verify_token',
  // Shopify OAuth / app proxy
  'code',
  'hmac',
  'signature',
  'state',
  'nonce',
  // generic credentials
  'token',
  'access_token',
  'id_token',
  'session',
  'secret',
  'key',
  'password',
  // shopper / owner PII
  'email',
  'owner_email',
  'phone',
  'q',
  'search',
  // the signed code of a message's button (utils/orderLink.js): it opens the shopper's order
  'k',
  // whose message was opened (utils/visitLink.js)
  'ccf_me',
]);

// Paths whose segment after the prefix is itself a secret.
const TOKEN_PATHS = [/^(\/api\/unsubscribe\/)[^/?#]+/i, /^(\/go\/[a-z]+\/)[^/?#]+/i];

function keyOf(rawKey) {
  let key;
  try {
    key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
  } catch {
    key = rawKey;
  }
  // qs bracket syntax: state[$ne] -> state
  return key.toLowerCase().replace(/\[.*$/, '');
}

function redactUrl(url) {
  const s = String(url || '');
  const qi = s.indexOf('?');
  let path = qi === -1 ? s : s.slice(0, qi);
  for (const re of TOKEN_PATHS) path = path.replace(re, '$1[redacted]');
  if (qi === -1) return path;

  const query = s.slice(qi + 1);
  if (!query) return `${path}?`;
  const parts = query.split('&').map((pair) => {
    const eq = pair.indexOf('=');
    if (eq === -1) return pair;
    const rawKey = pair.slice(0, eq);
    return SENSITIVE_KEYS.has(keyOf(rawKey)) ? `${rawKey}=[redacted]` : pair;
  });
  return `${path}?${parts.join('&')}`;
}

module.exports = { redactUrl, SENSITIVE_KEYS };
