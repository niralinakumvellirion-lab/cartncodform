'use strict';

/**
 * Phase 185 — tells customers their order was shipped, is out for delivery, or has arrived.
 *
 *   noteOrder(shop, order)   orders/updated webhook: remembers an order once it has a parcel, or looks again now
 *   processShipments()       poller: asks Shopify about the orders due for a look and sends what is new
 *
 * The webhook alone is not enough: the courier's progress reaches Shopify without the seller touching the order, so
 * every open order is also looked at every few hours until it has arrived.
 *
 * Each stage is told once per order, only the newest one, only while it is news (a store that switches the app on,
 * or edits an old order, must not send "on its way" for last week's parcels), and never in the store's quiet hours.
 * What goes out, on which way and in whose words: utils/orderUpdates, automaticMessages, whatsappAutomation.
 * Never logs names, phones or order numbers.
 */
const Profile = require('../models/Profile');
const Shipment = require('../models/Shipment');
const ScheduledJob = require('../models/ScheduledJob');
const Store = require('../models/Store');
const auto = require('./automaticMessages');
const orderLink = require('../utils/orderLink');
const tracking = require('../utils/orderTracking');
const T = require('../utils/whatsappTemplates');
const { UPDATES } = require('../utils/orderUpdates');
const { waysOn } = require('../utils/signalChannels');
const { hasActivePlan } = require('../utils/planAccess');
const { PLAN_FIELDS } = require('../utils/plans');
const { fetchProductImageWithTimeout } = require('../utils/productImage');
const { getNationalNumber, normalizePhone } = require('../utils/phone');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { shopifyGraphQLPartial } = require('../utils/shopifyGraphQL');
const { isQuietNow, resolveTz } = require('../utils/timezone');
const offers = require('./orderOffers');
const whatsapp = require('./whatsappAutomation');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const WATCH_MS = 21 * DAY; // a parcel that never arrives is given up after this
const NEWS_MS = 36 * HOUR; // "shipped" and "arrived" are told at most this long after they happened
const SHOPS = 10; // per poller tick
const BATCH = 10; // orders per Shopify call: one call stays well under Shopify's limit
const RANK = { shipped: 1, arriving: 2, delivered: 3 };
const TOKEN_FIELDS = `shopDomain shopName timezone quietHours caps subscriptionStatus uninstalledAt suspended ${PLAN_FIELDS} `
  + 'accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt';

const QUERY = `query CcfShipments($ids: [ID!]!) {
  nodes(ids: $ids) { ... on Order {
    id cancelledAt requiresShipping displayFulfillmentStatus
    fulfillments(first: 5) {
      id status displayStatus createdAt deliveredAt estimatedDeliveryAt
      trackingInfo(first: 1) { number url }
      events(first: 3, sortKey: HAPPENED_AT, reverse: true) { nodes { status happenedAt } }
    }
  } }
}`;

/* ---------- the webhook ---------- */

const time = (v) => { const t = v ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : t; };
const idOf = (order) => (order && /^\d{1,20}$/.test(String(order.id)) ? String(order.id) : null);
const parcelsOf = (order) => (Array.isArray(order.fulfillments) ? order.fulfillments : [])
  .filter((f) => f && !['cancelled', 'error', 'failure'].includes(f.status));

/** The customer's profile: one with notifications on first, else one with an email, else any. */
async function findProfile(shop, order) {
  const c = order.customer || {};
  const text = (list) => [...new Set(list.filter(Boolean).map((v) => String(v).trim()).filter(Boolean))];
  const emails = text([order.email, order.contact_email, c.email]).map((e) => e.toLowerCase());
  const country = (order.shipping_address && order.shipping_address.country_code) || 'IN';
  const e164 = text([order.phone, c.phone, order.shipping_address && order.shipping_address.phone, order.billing_address && order.billing_address.phone])
    .map((p) => normalizePhone(p, country)).filter(Boolean);
  const phones = text([...e164, ...e164.map((p) => getNationalNumber(p))]);
  const carts = text([order.cart_token, order.checkout_token]).map((t) => t.split('?')[0]);
  const or = [];
  if (c.id) or.push({ 'identifiers.customerId': String(c.id) });
  if (emails.length) or.push({ 'identifiers.emails': { $in: emails } });
  if (phones.length) or.push({ 'identifiers.phones': { $in: phones } }, { 'channels.whatsapp.phone': { $in: e164 } });
  if (carts.length) or.push({ 'identifiers.cartTokens': { $in: carts } });
  if (!or.length) return null;
  const list = await Profile.find({ shopDomain: shop, suppressed: { $ne: true }, $or: or }).select('channels identifiers.emails').limit(10).lean();
  const has = (p, way) => !!(p.channels && p.channels[way] && (way === 'push' ? p.channels.push.subscribed === true : p.channels.email.address));
  return list.find((p) => has(p, 'push')) || list.find((p) => has(p, 'email')) || list[0] || null;
}

/** Without lines taken off the order, and without the Partial COD advance line. */
function linesOf(order) {
  return (Array.isArray(order.line_items) ? order.line_items : [])
    .filter((i) => i && i.current_quantity !== 0 && (i.title || i.name) !== tracking.ADVANCE_TITLE);
}

/** orders/updated. Never throws; nothing is sent here. -> what was done, for the tests */
async function noteOrder(shopDomain, order, now = new Date()) {
  try {
    const shop = String(shopDomain || '').trim().toLowerCase();
    const orderId = idOf(order);
    if (!shop || !orderId) return 'none';
    if (order.cancelled_at) {
      await Shipment.updateOne({ shopDomain: shop, orderId }, { $set: { done: true, phone: null, values: null } });
      return 'cancelled';
    }
    const parcels = parcelsOf(order);
    if (!parcels.length) return 'none';
    const mark = parcels.map((f) => `${f.id}:${f.shipment_status || ''}`).sort().join(' ').slice(0, 400);
    const seen = await Shipment.findOne({ shopDomain: shop, orderId }).select('mark done').lean();
    if (seen) {
      if (seen.done || seen.mark === mark) return 'seen';
      await Shipment.updateOne({ _id: seen._id }, { $set: { mark, nextCheckAt: now } });
      return 'again';
    }
    const shippedAt = Math.min(...parcels.map((f) => time(f.created_at) || Number(now)));
    if (now - shippedAt > WATCH_MS) return 'old';
    const [phone, profile, store] = await Promise.all([
      whatsapp.shopperPhone(shop, order), findProfile(shop, order),
      Store.findOne({ shopDomain: shop }).select('shopName').lean(),
    ]);
    if (!phone && !profile) return 'nobody'; // no way to reach this customer
    const shown = { ...order, line_items: linesOf(order) };
    await Shipment.create({
      shopDomain: shop, orderId, phone: phone || null, profileId: profile ? profile._id : null,
      values: T.orderValues(shown, store, shop), productId: T.cartProductId(shown),
      mark, shippedAt: new Date(shippedAt), nextCheckAt: now, createdAt: now,
    });
    return 'new';
  } catch (err) {
    if (err && err.code === 11000) return 'seen';
    console.error(`[shipping] note order failed for ${shopDomain}: ${err.message}`);
    return 'error';
  }
}

/* ---------- where the order is ---------- */

const eventAt = (f, status) => {
  const e = ((f.events && f.events.nodes) || []).find((x) => x && x.status === status);
  return e ? time(e.happenedAt) : null;
};

/**
 * Shopify's order -> { stage, at, estimate, tracked } or null when there is nothing to tell (no parcel, a pickup).
 * Several parcels: shipped with the first, out for delivery with any, delivered when all have arrived.
 */
function stageOf(order) {
  if (!order || order.requiresShipping === false) return null;
  const parcels = tracking.activeFulfillments(order).map((f) => ({ f, state: tracking.stateOf(f) }));
  if (!parcels.length || parcels.every((p) => ['pickup', 'pickedup'].includes(p.state))) return null;
  const more = {
    estimate: parcels.length === 1 ? parcels[0].f.estimatedDeliveryAt || null : null,
    tracked: parcels.some((p) => (p.f.trackingInfo || []).some((t) => t && (t.number || t.url))),
  };
  if (order.displayFulfillmentStatus === 'FULFILLED' && parcels.every((p) => p.state === 'delivered')) {
    const at = parcels.map((p) => time(p.f.deliveredAt) || eventAt(p.f, 'DELIVERED'));
    return { stage: 'delivered', at: at.includes(null) ? null : Math.max(...at), ...more };
  }
  const out = parcels.filter((p) => p.state === 'ofd');
  if (out.length) return { stage: 'arriving', at: Math.max(...out.map((p) => eventAt(p.f, 'OUT_FOR_DELIVERY') || 0)) || null, ...more };
  return { stage: 'shipped', at: time(parcels[0].f.createdAt), ...more };
}

/** Did it just happen? "Arriving today" only on the day itself. No time from the courier: news if we saw the stage before it. */
function isNews({ stage, at }, seenBefore, now, tz) {
  if (at == null) return seenBefore;
  if (stage === 'arriving') return tracking.dayText(new Date(at), tz) === tracking.dayText(now, tz);
  return now - at < NEWS_MS;
}

/** When to look at this order again. */
function nextLook(found, now) {
  if (!found) return new Date(Number(now) + 6 * HOUR);
  if (found.stage === 'arriving') return new Date(Number(now) + HOUR);
  return new Date(Number(now) + (found.tracked ? 3 : 12) * HOUR); // without tracking only the seller can move it on
}

/** "Monday, 28 December"; "soon" when the courier gives no date that is still ahead. */
function arrivalText(estimate, now, tz) {
  const at = time(estimate);
  if (at == null || at < now - 12 * HOUR) return 'soon';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: resolveTz(tz), weekday: 'long', day: 'numeric', month: 'long' })
    .formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.day} ${p.month}`;
}

/* ---------- telling the customer ---------- */

async function tell(row, update, found, store, now, offer = null) {
  const shop = row.shopDomain;
  if (!(await auto.sendsAutomatically(shop))) return;
  // Phase 186: the customer has an offer coming with this order, so the notification or email says so.
  const instead = offer ? await offers.tellWithNews(offer, now) : false;
  if (instead) return; // the offer itself went out on WhatsApp
  if (row.phone && row.values) {
    await whatsapp.queueOrderUpdate(shop, update.key, {
      orderId: row.orderId, phone: row.phone, productId: row.productId,
      values: { ...row.values, arriving: arrivalText(found.estimate, now, store.timezone) },
    });
  }
  if (!row.profileId || offer) return;
  const [config, profile] = await Promise.all([
    auto.configOf(shop, update.key),
    Profile.findOne({ _id: row.profileId, shopDomain: shop }).select('channels identifiers suppressed').lean(),
  ]);
  if (!profile || profile.suppressed) return;
  const on = waysOn(config, update.key);
  const ids = profile.identifiers || {};
  const cartToken = (ids.cartTokens || []).slice(-1)[0] || null;
  const push = on.includes('push') && profile.channels && profile.channels.push && profile.channels.push.subscribed === true
    && (cartToken || (ids.pushTokens || []).length);
  const email = on.includes('email') && ((profile.channels && profile.channels.email && profile.channels.email.address) || (ids.emails || []).length);
  if (!push && !email) return;
  const code = orderLink.sign({ shop, orderId: row.orderId, productId: row.productId });
  const imageUrl = push && row.productId ? await fetchProductImageWithTimeout(shop, row.productId, 3000).catch(() => null) : null;
  await ScheduledJob.create({ // the notification first; the poller adds the email when that is on too
    shopDomain: shop, profileId: row.profileId, signalType: update.key, channel: push ? 'push' : 'email', cartToken,
    payload: { title: '', body: '', url: `https://${shop}/apps/cartncodform/track${code ? `?k=${code}` : ''}`, imageUrl: imageUrl || '' },
    reason: update.label, status: 'pending', runAt: now, origin: 'automated', stepIndex: 0, ruleId: null,
  }).catch((err) => { if (!err || err.code !== 11000) throw err; }); // the same news is already waiting
}

/** One order as Shopify has it now. -> the stage told, or null */
async function look(row, order, store, now, deps) {
  const found = order && !order.cancelledAt ? stageOf(order) : null;
  const gone = !order || order.cancelledAt || now - (row.shippedAt || row.createdAt) > WATCH_MS;
  const set = { nextCheckAt: nextLook(found, now) };
  const isNew = !gone && found && RANK[found.stage] > (RANK[row.stage] || 0);
  if (isNew) set.stage = found.stage;
  if (gone || (found && found.stage === 'delivered')) Object.assign(set, { done: true, phone: null, values: null });
  // The stage is taken first, so two runs at once can't both tell it.
  const res = await Shipment.updateOne({ _id: row._id, stage: row.stage || null }, { $set: set });
  if (!isNew || !res.modifiedCount) return null;
  const news = isNews(found, !!row.stage, now, store.timezone);
  const offer = await offers.reached(row.shopDomain, row.orderId, found.stage, { store, now, news, deps: deps.offers });
  if (!news) return null;
  await tell(row, UPDATES.find((u) => u.stage === found.stage), found, store, now, offer);
  return found.stage;
}

const later = (rows, ms, now) => Shipment.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { nextCheckAt: new Date(Number(now) + ms) } });

async function processShop(shop, now, deps) {
  const rows = await Shipment.find({ shopDomain: shop, done: false, nextCheckAt: { $lte: now } }).sort({ nextCheckAt: 1 }).limit(BATCH).lean();
  if (!rows.length) return 0;
  const store = await Store.findOne({ shopDomain: shop }).select(TOKEN_FIELDS).lean();
  if (!store || store.uninstalledAt || store.suspended || !hasActivePlan(store)) { await later(rows, 6 * HOUR, now); return 0; }
  if (deps.isQuietNow(store, now)) { await later(rows, 15 * MIN, now); return 0; }
  let nodes;
  try {
    const token = await deps.token(store);
    if (!token) throw Object.assign(new Error('no_token'), { code: 'token' });
    const { data } = await deps.graphql(shop, token, QUERY, { ids: rows.map((r) => `gid://shopify/Order/${r.orderId}`) }, { timeout: 15000 });
    nodes = data.nodes || [];
  } catch (err) {
    await later(rows, 15 * MIN, now);
    console.error(`[shipping] ${shop}: could not read orders (${err.code || 'error'})`);
    return 0;
  }
  let told = 0;
  for (const row of rows) {
    const order = nodes.find((n) => n && n.id === `gid://shopify/Order/${row.orderId}`) || null;
    try {
      if (await look(row, order, store, now, deps)) told += 1;
    } catch (err) {
      console.error(`[shipping] ${shop}: update failed: ${err.message}`);
    }
  }
  return told;
}

/** Poller step. -> how many customers were told something */
async function processShipments(now = new Date(), overrides = {}) {
  const deps = { graphql: shopifyGraphQLPartial, token: refreshAccessTokenIfNeeded, isQuietNow, ...overrides };
  const due = await Shipment.aggregate([
    { $match: { done: false, nextCheckAt: { $lte: now } } },
    { $group: { _id: '$shopDomain', first: { $min: '$nextCheckAt' } } },
    { $sort: { first: 1 } }, { $limit: SHOPS },
  ]);
  let told = 0;
  for (const { _id: shop } of due) {
    try {
      told += await processShop(shop, now, deps);
    } catch (err) {
      console.error(`[shipping] ${shop}: ${err.message}`);
    }
  }
  if (told) console.log(`[shipping] ${told} update(s) sent on`);
  return told;
}

module.exports = { noteOrder, processShipments, _internals: { stageOf, isNews, arrivalText, findProfile } };
