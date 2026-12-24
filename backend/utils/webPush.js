'use strict';

/**
 * Phase 170: notifications on our own keys, straight to the browser's push service (Chrome, Firefox, Edge,
 * Safari). Sign-up used to go through a Google key that only worked from the demo store's address.
 *
 * A subscription is kept as one string wherever an FCM token was kept ("wp1." + base64url of
 * [endpoint, p256dh, auth]), so carts, profiles and alerts work as before and old FCM tokens keep working.
 * Answers use FCM's shape and stale code, so pruning dead devices is shared too. Never log a token.
 */
const webpush = require('web-push');
const PushKeys = require('../models/PushKeys');
const { encryptSecret, decryptSecret, hasEncryptionKey } = require('./appCredentials');

const PREFIX = 'wp1.';
const SUBJECT = 'https://www.shopireachboost.com';
const STALE = 'messaging/registration-token-not-registered';
const PARALLEL = 40;
const TIMEOUT_MS = 10000;
const MAX_BYTES = 3000; // push services take 4 KB after encryption

// The address comes from a public form and our server posts to it: browser push services only.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/,
];

const isWebPushToken = (token) => typeof token === 'string' && token.startsWith(PREFIX);

/** -> { endpoint, keys } or null when it is not a real browser subscription. */
function parseToken(token) {
  if (!isWebPushToken(token) || token.length > 3000) return null;
  try {
    const [endpoint, p256dh, auth] = JSON.parse(Buffer.from(token.slice(PREFIX.length), 'base64url').toString('utf8'));
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port || url.username || !PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
    if (Buffer.from(String(p256dh), 'base64url').length !== 65 || Buffer.from(String(auth), 'base64url').length < 16) return null;
    return { endpoint: url.href, keys: { p256dh, auth } };
  } catch (_) {
    return null;
  }
}

/** False only for a broken or made-up subscription; FCM tokens are not judged here. */
const isUsableToken = (token) => !isWebPushToken(token) || parseToken(token) !== null;

let cached = null;
let loading = null;

async function loadKeys() {
  let doc = await PushKeys.findById('vapid').lean();
  if (!doc) {
    if (!hasEncryptionKey()) {
      console.warn('[push] APP_CREDENTIALS_KEY missing: no push keys');
      return null;
    }
    const fresh = webpush.generateVAPIDKeys();
    // Two servers starting at once: the first one in wins, both read it back.
    await PushKeys.updateOne(
      { _id: 'vapid' },
      { $setOnInsert: { publicKey: fresh.publicKey, privateKeyEnc: encryptSecret(fresh.privateKey), createdAt: new Date() } },
      { upsert: true },
    ).catch((err) => { if (err.code !== 11000) throw err; });
    doc = await PushKeys.findById('vapid').lean();
  }
  const privateKey = doc && decryptSecret(doc.privateKeyEnc);
  if (!privateKey) {
    // Never replaced by a new pair: that would silently cut off every shopper who already said yes.
    console.error('[push] the push keys could not be read (APP_CREDENTIALS_KEY changed?)');
    return null;
  }
  return { publicKey: doc.publicKey, privateKey };
}

/** -> { publicKey, privateKey } or null. */
async function getPushKeys() {
  if (cached) return cached;
  if (!loading) loading = loadKeys().finally(() => { loading = null; });
  cached = await loading;
  return cached;
}

/** The service worker reads the same `data` object from old FCM messages. */
function buildPayload({ title, body, url, imageUrl, icon }) {
  const data = { title: String(title || ''), body: String(body || ''), url: url || '', imageUrl: imageUrl || '', icon: icon || '' };
  const size = () => Buffer.byteLength(JSON.stringify({ data }));
  if (size() > MAX_BYTES) { data.imageUrl = ''; data.icon = ''; }
  if (size() > MAX_BYTES) data.body = `${data.body.slice(0, 400)}…`;
  return JSON.stringify({ data });
}

function failure(code, message) {
  return { success: false, error: { code, message } };
}

async function sendOne(token, payload, keys) {
  const subscription = parseToken(token);
  if (!subscription) return failure(STALE, 'not a browser subscription');
  try {
    await webpush.sendNotification(subscription, payload, {
      vapidDetails: { subject: SUBJECT, ...keys }, urgency: 'high', timeout: TIMEOUT_MS,
    });
    return { success: true };
  } catch (err) {
    const status = err && err.statusCode;
    if (status === 404 || status === 410) return failure(STALE, `push service ${status}`);
    return failure(`webpush/${status || 'network'}`, status ? `push service ${status}` : 'push service not reached');
  }
}

/** Sends one message to many subscriptions -> results in the same order as `tokens`. */
async function sendWebPush(message, tokens) {
  const keys = await getPushKeys();
  if (!keys) return tokens.map(() => failure('webpush/no-keys', 'push keys missing'));
  const payload = buildPayload(message);
  const results = [];
  for (let i = 0; i < tokens.length; i += PARALLEL) {
    results.push(...await Promise.all(tokens.slice(i, i + PARALLEL).map((t) => sendOne(t, payload, keys))));
  }
  return results;
}

module.exports = { PREFIX, isWebPushToken, isUsableToken, parseToken, getPushKeys, buildPayload, sendWebPush };
