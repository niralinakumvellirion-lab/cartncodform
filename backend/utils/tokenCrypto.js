'use strict';

// Shopify store tokens at rest (models/Store.js: accessToken, onlineAccessToken, refreshToken).
// Saved as "enc1:" + AES-256-GCM (utils/appCredentials, APP_CREDENTIALS_KEY). Plain values from before
// phase 125 still read as they are, and are sealed once at start (encryptStoredTokens).
// Never log a token.

const { encryptSecret, decryptSecret, hasEncryptionKey } = require('./appCredentials');

const PREFIX = 'enc1:';
const TOKEN_PATHS = ['accessToken', 'onlineAccessToken', 'refreshToken'];

let warnedNoKey = false;
let warnedBadToken = false;

function isSealed(v) {
  return typeof v === 'string' && v.startsWith(PREFIX);
}

/** Encrypts a token for saving. Non-strings, empty strings and sealed values pass through. */
function sealToken(v) {
  if (typeof v !== 'string' || !v || isSealed(v)) return v;
  if (!hasEncryptionKey()) {
    if (!warnedNoKey) {
      warnedNoKey = true;
      console.warn('[tokens] APP_CREDENTIALS_KEY missing: Shopify store tokens are saved unencrypted');
    }
    return v;
  }
  return PREFIX + encryptSecret(v);
}

/** The plain token for use. Plain (legacy) values pass through; an unreadable sealed value gives null. */
function openToken(v) {
  if (!isSealed(v)) return v;
  const plain = decryptSecret(v.slice(PREFIX.length));
  if (plain === null && !warnedBadToken) {
    warnedBadToken = true;
    console.warn('[tokens] a saved Shopify store token could not be decrypted (APP_CREDENTIALS_KEY changed?)');
  }
  return plain;
}

/** Opens the token fields of a plain object in place (.lean() results). */
function openTokenFields(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  for (const p of TOKEN_PATHS) {
    if (isSealed(doc[p])) doc[p] = openToken(doc[p]);
  }
  return doc;
}

/**
 * Seals every token still saved in plain text. Raw collection, so no getters or setters run;
 * each update only applies if the value is still the one read (a new OAuth token in between wins).
 * Returns the number of stores updated.
 */
async function encryptStoredTokens(Store) {
  if (!hasEncryptionKey()) return 0;
  const plain = { $type: 'string', $not: /^enc1:/, $ne: '' };
  const cursor = Store.collection.find(
    { $or: TOKEN_PATHS.map((p) => ({ [p]: plain })) },
    { projection: Object.fromEntries(TOKEN_PATHS.map((p) => [p, 1])) },
  );
  let updated = 0;
  for await (const d of cursor) {
    const filter = { _id: d._id };
    const $set = {};
    for (const p of TOKEN_PATHS) {
      if (typeof d[p] === 'string' && d[p] && !isSealed(d[p])) {
        filter[p] = d[p];
        $set[p] = sealToken(d[p]);
      }
    }
    if (!Object.keys($set).length) continue;
    const r = await Store.collection.updateOne(filter, { $set });
    updated += r.modifiedCount || 0;
  }
  return updated;
}

module.exports = { PREFIX, TOKEN_PATHS, isSealed, sealToken, openToken, openTokenFields, encryptStoredTokens };
