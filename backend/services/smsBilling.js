'use strict';

/**
 * Phase 179 — extra SMS on the store's Shopify bill. The All-in-one plan has a usage charge whose event handle is
 * METER ($0.0065 a unit, set in the Partner Dashboard); one App Event with value 1 is one SMS.
 * https://shopify.dev/docs/api/app-events
 * - Each SMS that went out leaves a SmsCharge row; the poller sends the rows. The row's key is Shopify's idempotency
 *   key, kept for ever for billing events, so sending a row again never bills twice.
 * - Shopify answers 202 even when it can't bill (no such charge in the plan): "keep sending" asks for the charge first.
 * Never logs tokens or secrets.
 */
const crypto = require('crypto');
const SmsCharge = require('../models/SmsCharge');
const Store = require('../models/Store');
const { mainApp } = require('../utils/appCredentials');
const { getPartnerActiveSubscription } = require('../utils/partnerApi');

const METER = 'extra_sms';
const TOKEN_URL = 'https://api.shopify.com/auth/access_token';
const EVENTS_URL = 'https://api.shopify.com/app/2026-10/events';
const TOKEN_MS = 50 * 60 * 1000; // Shopify's last 60 minutes
const BATCH = 40;
const GIVE_UP_MS = 48 * 60 * 60 * 1000;
const HEADERS = { 'Content-Type': 'application/json', 'User-Agent': 'ShopiReachBoost' };

let token = null;
let tokenAt = 0;

/** Does the plan the store is on have our usage charge? Throws when Shopify can't be asked. */
async function hasMeter(shopGid) {
  const sub = await getPartnerActiveSubscription(shopGid);
  return !!(sub && sub.handles.includes(METER));
}

/** After an extra SMS went out. A row that can't be saved is an SMS we don't bill, never an error for the shopper. */
async function recordCharge(shopDomain, at = new Date()) {
  await SmsCharge.create({ shopDomain, key: crypto.randomUUID(), at, nextTryAt: at })
    .catch((err) => console.warn('[sms-billing] charge not saved:', err.message));
}

async function appToken(now) {
  if (token && now - tokenAt < TOKEN_MS) return token;
  const { clientId, secret } = mainApp();
  const res = await fetch(TOKEN_URL, {
    method: 'POST', headers: HEADERS, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ client_id: clientId, client_secret: secret, grant_type: 'client_credentials' }),
  });
  const body = res.ok ? await res.json().catch(() => ({})) : {};
  if (!body.access_token) throw new Error(`no app token (${res.status})`);
  token = body.access_token;
  tokenAt = now;
  return token;
}

/** Sends the waiting rows to Shopify (poller, every 30 s). -> how many were sent */
async function processSmsCharges(now = new Date()) {
  const rows = await SmsCharge.find({ status: 'pending', nextTryAt: { $lte: now } }).sort({ at: 1 }).limit(BATCH).lean();
  if (!rows.length) return 0;
  const later = (row, reason) => {
    const minutes = Math.min(60, 2 ** Math.min(row.tries, 6));
    return SmsCharge.updateOne({ _id: row._id }, { $set: { nextTryAt: new Date(now.getTime() + minutes * 60 * 1000), reason }, $inc: { tries: 1 } });
  };
  const fail = (row, reason) => {
    console.warn(`[sms-billing] an extra SMS was not billed (${reason}) for ${row.shopDomain}`);
    return SmsCharge.updateOne({ _id: row._id }, { $set: { status: 'failed', reason } });
  };

  const shops = [...new Set(rows.map((r) => r.shopDomain))];
  const stores = await Store.find({ shopDomain: { $in: shops } }).select('shopDomain shopGid').lean();
  const gids = new Map(stores.map((s) => [s.shopDomain, s.shopGid]));
  let sent = 0;
  for (const row of rows) {
    if (now - row.at > GIVE_UP_MS) { await fail(row, 'too old'); continue; }
    const gid = gids.get(row.shopDomain);
    if (!gid) { await fail(row, 'no shop id'); continue; }
    let status;
    try {
      const bearer = await appToken(now.getTime());
      const res = await fetch(EVENTS_URL, {
        method: 'POST', headers: { ...HEADERS, Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          shop_id: gid, event_handle: METER, timestamp: row.at.toISOString(), idempotency_key: row.key, attributes: { value: 1 },
        }),
      });
      status = res.status;
    } catch (err) {
      console.warn('[sms-billing] Shopify not reachable:', err.message);
      await later(row, 'network');
      break; // the others wait for the next tick
    }
    if (status >= 200 && status < 300) {
      await SmsCharge.updateOne({ _id: row._id }, { $set: { status: 'sent', reason: '' } });
      sent += 1;
    } else if (status === 409) await later(row, '409');
    else if (status === 401) { token = null; await later(row, '401'); break; }
    else if (status === 429 || status >= 500) { await later(row, String(status)); break; }
    else await fail(row, String(status));
  }
  return sent;
}

module.exports = { METER, hasMeter, recordCharge, processSmsCharges, _resetToken: () => { token = null; tokenAt = 0; } };
