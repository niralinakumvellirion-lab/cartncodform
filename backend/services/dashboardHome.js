'use strict';

/**
 * The Dashboard's one summary (phase 157): GET /api/dashboard/:shopDomain/home?month=YYYY-MM.
 *
 * Built on services/moneySummary.js, so the sales here and there are always the same: only orders tracked to a
 * message count, nothing is estimated. Adds the day-by-day totals for the chart, new subscribers, what each
 * message type sent, the latest orders, and what a new store needs for its first visit. Months are UTC, like
 * moneySummary.
 */

const AbandonedCustomer = require('../models/AbandonedCustomer');
const AttributedEvent = require('../models/AttributedEvent');
const CodOrder = require('../models/CodOrder');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const Signal = require('../models/Signal');
const Store = require('../models/Store');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const { loadEvents } = require('../utils/automationEvents');
const { moneySummary, monthRange, featureOf } = require('./moneySummary');
const { onboardingState, picksOf } = require('../utils/onboarding');

const DAY = 24 * 60 * 60 * 1000;
const RECENT = 5;
const round2 = (n) => Math.round(n * 100) / 100;
const pct = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** [{ ts, n }] -> running total at the end of each day of [start, end). */
function runningTotals(rows, start, end) {
  const days = Math.round((end - start) / DAY);
  const perDay = new Array(days).fill(0);
  for (const r of rows) {
    const i = Math.floor((new Date(r.ts) - start) / DAY);
    if (i >= 0 && i < days) perDay[i] += r.n;
  }
  let sum = 0;
  return perDay.map((n) => { sum += n; return round2(sum); });
}

/** When a shopper first said yes to messages, on any channel (null: never). */
function subscribedAt(profile) {
  const c = profile.channels || {};
  const dates = [c.push && c.push.subscribedAt, c.email && c.email.consentedAt, c.whatsapp && c.whatsapp.consentedAt]
    .filter(Boolean).map((d) => new Date(d).getTime());
  return dates.length ? new Date(Math.min(...dates)) : null;
}

async function newSubscribers(shop, from, to) {
  const inRange = { $gte: from, $lt: to };
  const profiles = await Profile.find({
    shopDomain: shop,
    $or: [
      { 'channels.push.subscribedAt': inRange },
      { 'channels.email.consentedAt': inRange },
      { 'channels.whatsapp.consentedAt': inRange },
    ],
  }).select('channels.push.subscribedAt channels.email.consentedAt channels.whatsapp.consentedAt').lean();
  return profiles.map((p) => ({ ts: subscribedAt(p), n: 1 })).filter((r) => r.ts >= from && r.ts < to);
}

/** Messages sent per day: our push/email/hand-sent WhatsApp jobs, plus automatic WhatsApp messages (not the
 *  seller's tests or COD phone codes). */
async function sentPerDay(shop, from, to) {
  const day = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: field } });
  const [jobs, wa] = await Promise.all([
    ScheduledJob.aggregate([
      { $match: { shopDomain: shop, status: 'sent', sentAt: { $gte: from, $lt: to } } },
      { $group: { _id: { d: day('$sentAt'), t: '$signalType' }, n: { $sum: 1 } } },
    ]),
    WhatsAppMessage.aggregate([
      { $match: { shopDomain: shop, kind: { $nin: ['test', 'cod_otp'] }, status: { $in: ['sent', 'delivered', 'read'] }, createdAt: { $gte: from, $lt: to } } },
      { $group: { _id: { d: day('$createdAt'), k: '$kind' }, n: { $sum: 1 } } },
    ]),
  ]);
  const row = (r, type) => ({ ts: new Date(`${r._id.d}T00:00:00Z`), n: r.n, type });
  return [
    ...jobs.map((r) => row(r, r._id.t || 'other')),
    // An order confirmation is a sent message, but it is not there to sell: type null keeps it out of the table.
    ...wa.map((r) => row(r, { abandoned_cart: 'cart_abandon', back_in_stock: 'back_in_stock' }[r._id.k] || null)),
  ];
}

/** The latest orders our messages brought back: who, what, which message. */
async function recentOrders(shop, start, end) {
  const events = await AttributedEvent.find(
    { shopDomain: shop, eventType: 'purchase', ts: { $gte: start, $lt: end } }, 'profileId jobId meta ts'
  ).sort({ ts: -1 }).limit(RECENT).lean();
  if (!events.length) return [];
  const ids = (k) => events.map((e) => e[k]).filter(Boolean);
  const orderIds = events.map((e) => e.meta && e.meta.orderId).filter(Boolean);
  const [profiles, jobs, carts] = await Promise.all([
    Profile.find({ shopDomain: shop, _id: { $in: ids('profileId') } }, 'name').lean(),
    ScheduledJob.find({ shopDomain: shop, _id: { $in: ids('jobId') } }, 'signalType').lean(),
    AbandonedCustomer.find({ shopDomain: shop, recoveredOrderId: { $in: orderIds } }, 'recoveredOrderId recoveredOrderName cartItems.title').lean(),
  ]);
  const byId = (rows, key = '_id') => new Map(rows.map((r) => [String(r[key]), r]));
  const [pMap, jMap, cMap] = [byId(profiles), byId(jobs), byId(carts, 'recoveredOrderId')];
  return events.map((e) => {
    const meta = e.meta || {};
    const p = pMap.get(String(e.profileId));
    const j = jMap.get(String(e.jobId));
    const c = cMap.get(String(meta.orderId));
    return {
      id: String(e._id),
      shopper: (p && p.name) || null,
      order: meta.orderName || (c && c.recoveredOrderName) || null,
      product: meta.product || (c && c.cartItems && c.cartItems[0] && c.cartItems[0].title) || null,
      feature: featureOf(j && j.signalType).key,
      amount: Number(meta.orderTotal) || 0,
      ts: e.ts,
    };
  });
}

/** Opted-in WhatsApp shoppers the seller has not messaged yet (same rule as the channel card). */
async function whatsappWaiting(shop) {
  const optedIn = await Profile.find({
    shopDomain: shop, 'channels.whatsapp.consentedAt': { $exists: true, $ne: null }, 'channels.whatsapp.optedOutAt': null,
  }).select('_id').lean();
  if (!optedIn.length) return 0;
  const ids = optedIn.map((p) => p._id);
  const contacted = await ScheduledJob.distinct('profileId', { shopDomain: shop, channel: 'whatsapp', profileId: { $in: ids } });
  return Math.max(0, ids.length - contacted.length);
}

/** Phase 195: the visitors of the last 30 days, and how many of them have a name to us: an email, a phone, or signed in. */
async function visitorsKnown(shop, now = new Date()) {
  const has = (path) => ({ $gt: [{ $size: { $ifNull: [path, []] } }, 0] });
  const [row] = await Profile.aggregate([
    { $match: { shopDomain: shop, lastSeenAt: { $gte: new Date(now - 30 * DAY), $lte: now }, 'identifiers.sessionIds.0': { $exists: true } } },
    { $group: { _id: null, total: { $sum: 1 }, known: { $sum: { $cond: [{ $or: [has('$identifiers.emails'), has('$identifiers.phones'), { $ne: [{ $ifNull: ['$identifiers.customerId', null] }, null] }] }, 1, 0] } } } },
  ]);
  return { total: row ? row.total : 0, known: row ? row.known : 0 };
}

async function dashboardHome(shop, { month, now = new Date() } = {}) {
  const r = monthRange(month, now);
  const [money, purchases, subs, sent, recent, signals, waiting, everSent, everSold, store, automation, codOrders, visitors] = await Promise.all([
    moneySummary(shop, { month, now }),
    AttributedEvent.find({ shopDomain: shop, eventType: 'purchase', ts: { $gte: r.prevStart, $lt: r.end } }, 'ts meta.orderTotal').lean(),
    newSubscribers(shop, r.prevStart, r.end),
    sentPerDay(shop, r.prevStart, r.end),
    recentOrders(shop, r.start, r.end),
    Signal.aggregate([{ $match: { shopDomain: shop, expiresAt: { $gt: now } } }, { $group: { _id: '$type', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
    whatsappWaiting(shop),
    ScheduledJob.exists({ shopDomain: shop, status: 'sent' }),
    AttributedEvent.exists({ shopDomain: shop, eventType: 'purchase' }),
    Store.findOne({ shopDomain: shop }).select('codFormSeenAt codFormOff popup.enabled onboarding installedAt').lean(),
    loadEvents(shop),
    CodOrder.countDocuments({ shopDomain: shop, status: { $ne: 'cancelled' }, createdAt: { $gte: r.start, $lt: r.end } }),
    visitorsKnown(shop, now),
  ]);

  // This month's line stops today; a finished month and last month are whole.
  const isCurrent = now >= r.start && now < r.end;
  const today = isCurrent ? Math.floor((now - r.start) / DAY) + 1 : Math.round((r.end - r.start) / DAY);
  const metric = (rows) => {
    const days = runningTotals(rows, r.start, r.end).slice(0, today);
    const prevDays = runningTotals(rows, r.prevStart, r.start);
    const total = days[days.length - 1] || 0;
    // The same days of last month, so the 5th is never compared with a whole month.
    const prevTotal = prevDays[(isCurrent ? Math.min(today, prevDays.length) : prevDays.length) - 1] || 0;
    return { total, prevTotal, changePct: pct(total, prevTotal), days, prevDays };
  };

  const byKey = new Map(money.byFeature.map((f) => [f.key, { ...f, sent: 0 }]));
  for (const s of sent) {
    if (s.ts < r.start || s.type === null) continue;
    const f = featureOf(s.type);
    const row = byKey.get(f.key) || { key: f.key, label: f.label, revenue: 0, orders: 0, sent: 0 };
    row.sent += s.n;
    byKey.set(f.key, row);
  }

  const starters = {
    cart: automation.enabled !== false && automation.rows.some((x) => x.key === 'cart_abandon' && x.on),
    popup: !(store && store.popup && store.popup.enabled === false),
    cod: { on: !!(store && store.codFormSeenAt && !store.codFormOff), seen: !!(store && store.codFormSeenAt) },
  };

  const hasActivity = !!(everSent || everSold);
  // The setup steps are done (switched on in the theme, one feature on): the normal Dashboard opens, at zero.
  const setupDone = onboardingState(store).steps.embed && (starters.cart || starters.popup || starters.cod.on);
  const picks = picksOf(store);

  return {
    month: r.key,
    currency: money.currency,
    daysInMonth: Math.round((r.end - r.start) / DAY),
    isCurrent,
    metrics: {
      sales: metric(purchases.map((p) => ({ ts: p.ts, n: Number(p.meta && p.meta.orderTotal) || 0 }))),
      orders: metric(purchases.map((p) => ({ ts: p.ts, n: 1 }))),
      sent: metric(sent),
      subscribers: metric(subs),
    },
    byFeature: [...byKey.values()].sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || b.sent - a.sent),
    recentOrders: recent,
    signals: signals.map((s) => ({ type: s._id, count: s.count })),
    whatsappWaiting: waiting,
    codOrders, // this month, not counting cancelled ones
    visitors, // the last 30 days, whichever month is shown
    hasActivity,
    setupDone,
    // Phase 180: open the setup guide by itself. Never for a store that sent or sold something, or was set up before it.
    showGuide: !picks.closed && !hasActivity && (picks.picked || !setupDone),
    starters,
  };
}

module.exports = { dashboardHome, runningTotals, subscribedAt };
