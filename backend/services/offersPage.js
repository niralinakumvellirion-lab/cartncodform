'use strict';

/**
 * Phase 186 — the Offers tab of the Automation page (frontend/app/admin/automation).
 *
 *   list(store, { month })   the seller's offers with this or last month's numbers, ideas from the store's own orders,
 *                            and our words for every message
 *   save(store, id, body)    a new offer (id null), or changes to one. Customers who already have it keep what they got.
 *   test(store, body)        one of its emails to the store's own address
 *
 * Numbers go by the day the customer was promised the offer: got it = it opened for them, waiting = not yet,
 * used = they ordered with the code, earned = those orders. What an offer does: services/orderOffers.
 */

const mongoose = require('mongoose');
const OfferGrant = require('../models/OfferGrant');
const OrderOffer = require('../models/OrderOffer');
const Profile = require('../models/Profile');
const PurchaseRecord = require('../models/PurchaseRecord');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const O = require('../utils/orderOffers');
const T = require('../utils/whatsappTemplates');
const { sendMarketingEmail } = require('../utils/email');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { plainEmailHtml } = require('../utils/signalCopy');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { monthRange } = require('./moneySummary');
const { ensureHideCod } = require('./hideCodCustomization');
const whatsapp = require('./whatsappAutomation');

const DAY = 24 * 60 * 60 * 1000;
const MAX_OFFERS = 50;
const LOOK_BACK = 60 * DAY; // ideas: orders of the last 60 days
const IDEAS_TTL = 60 * 60 * 1000;
const ENOUGH = 5; // fewer customers than this say nothing yet
const bad = (error, status = 400) => ({ status, error });
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/* ---------- the list ---------- */

const shown = (o, n = {}) => ({
  id: String(o._id), buy: o.buy, give: o.give, target: o.target, opens: o.opens, days: o.days, off: o.off || [], words: o.words || {}, enabled: o.enabled,
  numbers: { got: n.got || 0, waiting: n.waiting || 0, used: n.used || 0, earned: round2(n.earned) },
  sent: n.sent || {}, isNew: !n.ever,
});

async function numbersOf(shop, start, end) {
  const [totals, sent, ever, days] = await Promise.all([
    OfferGrant.aggregate([
      { $match: { shopDomain: shop, createdAt: { $gte: start, $lt: end } } },
      { $group: {
        _id: '$offerId',
        got: { $sum: { $cond: [{ $ne: [{ $ifNull: ['$openedAt', null] }, null] }, 1, 0] } },
        waiting: { $sum: { $cond: [{ $in: ['$state', ['waiting', 'opening']] }, 1, 0] } },
        used: { $sum: { $cond: [{ $eq: ['$state', 'used'] }, 1, 0] } },
        earned: { $sum: { $ifNull: ['$orderTotal', 0] } },
      } },
    ]),
    OfferGrant.aggregate([
      { $match: { shopDomain: shop, createdAt: { $gte: start, $lt: end } } }, { $unwind: '$told' }, { $match: { 'told.way': { $ne: null } } },
      { $group: { _id: { offer: '$offerId', step: '$told.step' }, n: { $sum: 1 } } },
    ]),
    OfferGrant.distinct('offerId', { shopDomain: shop }),
    OfferGrant.aggregate([
      { $match: { shopDomain: shop, usedAt: { $gte: start, $lt: end } } },
      { $group: { _id: { $dayOfMonth: '$usedAt' }, earned: { $sum: { $ifNull: ['$orderTotal', 0] } }, used: { $sum: 1 } } },
    ]),
  ]);
  const of = {};
  ever.forEach((id) => { of[String(id)] = { ever: true, sent: {} }; });
  totals.forEach((t) => Object.assign(of[String(t._id)], t));
  sent.forEach((s) => { of[String(s._id.offer)].sent[s._id.step] = s.n; });
  return { of, days: days.map((d) => ({ day: d._id, used: d.used, earned: round2(d.earned) })).sort((a, b) => a.day - b.day) };
}

// Our words for every step by when the offer opens, and the three WhatsApp messages of its own.
const WORDS = Object.fromEntries(Object.keys(O.OPENS).map((opens) => [opens, Object.fromEntries(
  O.KEYS.map((step) => [step, { push: O.wordsAt(opens, step, 'push'), email: O.wordsAt(opens, step, 'email') }])
)]));
const ON_WHATSAPP = { delivered: 'offer_open', reminder: 'offer_reminder', last: 'offer_last' };
const WHATSAPP_WORDS = Object.fromEntries(Object.entries(ON_WHATSAPP).map(([step, kind]) => [step, T.readyMadeText(kind)]));

/** Meta has not said yes to them yet: until then these steps go out as notifications or emails. */
async function metaChecks(shop) {
  const account = await WhatsAppAccount.findOne({ shopDomain: shop, status: 'connected', 'messages.offers': true }).select('_id').lean();
  if (!account) return false;
  const rows = await WhatsAppTemplate.find({ shopDomain: shop, key: { $in: Object.values(ON_WHATSAPP) } }).select('status').lean();
  return rows.length < 3 || rows.some((r) => ['PENDING', 'IN_APPEAL'].includes(r.status));
}

async function list(storeDoc, { month = 'now', now = new Date() } = {}) {
  const shop = storeDoc.shopDomain;
  const current = monthRange(null, now);
  const range = month === 'last' ? { start: current.prevStart, end: current.start } : current;
  const [offers, counted, ideas, checking] = await Promise.all([
    OrderOffer.find({ shopDomain: shop }).sort({ createdAt: -1 }).limit(MAX_OFFERS).lean(),
    numbersOf(shop, range.start, range.end),
    ideasFor(storeDoc, now), metaChecks(shop),
  ]);
  return {
    month: month === 'last' ? 'last' : 'now', currency: storeDoc.currencyCode || 'INR',
    offers: offers.map((o) => shown(o, counted.of[String(o._id)])), ideas, days: counted.days,
    words: WORDS, whatsapp: { words: WHATSAPP_WORDS, checking },
  };
}

/* ---------- ideas ---------- */

const cache = new Map(); // shop -> { at, ideas }

/** The product most people buy, and what they buy with it or after it. -> { first, second, of, both } or null. */
async function pairOf(shop, since) {
  const rows = await PurchaseRecord.find({ shopDomain: shop, createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(3000)
    .select('customerId emailHash orderId productIds').lean();
  const carts = new Map();
  for (const r of rows) {
    const who = r.customerId || r.emailHash || r.orderId;
    const set = carts.get(who) || new Set();
    (r.productIds || []).forEach((p) => set.add(String(p)));
    carts.set(who, set);
  }
  const buyers = new Map();
  for (const set of carts.values()) for (const p of set) buyers.set(p, (buyers.get(p) || 0) + 1);
  let best = null;
  for (const [first, of] of [...buyers].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
    const withIt = new Map();
    for (const set of carts.values()) if (set.has(first)) for (const p of set) if (p !== first) withIt.set(p, (withIt.get(p) || 0) + 1);
    const top = [...withIt].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= ENOUGH && top[1] < of && (!best || top[1] / of > best.both / best.of)) best = { first, second: top[0], of, both: top[1] };
  }
  return best;
}

async function productsOf(storeDoc, ids) {
  const token = await refreshAccessTokenIfNeeded(storeDoc);
  const data = await shopifyGraphQL(storeDoc.shopDomain, token,
    'query CcfOfferProducts($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { legacyResourceId title handle status featuredMedia { preview { image { url } } } } } }',
    { ids: ids.map((i) => `gid://shopify/Product/${i}`) }, { timeout: 5000 });
  const out = {};
  for (const n of (data && data.nodes) || []) {
    if (!n || n.status !== 'ACTIVE') continue;
    const image = n.featuredMedia && n.featuredMedia.preview && n.featuredMedia.preview.image;
    out[String(n.legacyResourceId)] = { productId: String(n.legacyResourceId), title: n.title, handle: n.handle, image: (image && image.url) || null };
  }
  return out;
}

async function ideasFor(storeDoc, now = new Date()) {
  const shop = storeDoc.shopDomain;
  const kept = cache.get(shop);
  if (kept && now - kept.at < IDEAS_TTL) return kept.ideas;
  const since = new Date(now - LOOK_BACK);
  const [once, pay, pair] = await Promise.all([
    Profile.countDocuments({ shopDomain: shop, 'orders.count': 1, 'orders.lastOrderAt': { $gte: since } }),
    Profile.aggregate([
      { $match: { shopDomain: shop, 'orders.lastOrderAt': { $gte: since } } },
      { $group: { _id: null, cod: { $sum: '$orders.codCount' }, online: { $sum: '$orders.prepaidCount' } } },
    ]),
    pairOf(shop, since).catch(() => null),
  ]);
  const { cod = 0, online = 0 } = pay[0] || {};
  const products = pair ? await productsOf(storeDoc, [pair.first, pair.second]).catch(() => ({})) : {};
  const money = (n) => ((storeDoc.currencyCode || 'INR') === 'INR' ? { kind: 'amount', value: n } : { kind: 'percent', value: 10 });
  const ideas = [{
    id: 'again', why: once >= ENOUGH ? { kind: 'once', n: once } : null,
    offer: { buy: { kind: 'any' }, give: money(200), target: { kind: 'next' }, opens: 'done', days: 10 },
  }];
  if (pair && products[pair.first] && products[pair.second]) {
    ideas.push({
      id: 'pair', why: { kind: 'pair', n: pair.both, of: pair.of },
      offer: { buy: { kind: 'product', ...products[pair.first] }, give: { kind: 'percent', value: 15 }, target: { kind: 'product', ...products[pair.second] }, opens: 'done', days: 7 },
    });
  }
  const tenths = Math.round((cod / (cod + online || 1)) * 10);
  ideas.push({
    id: 'online', why: cod + online >= ENOUGH && tenths > 0 ? { kind: 'cod', n: tenths } : null,
    offer: { buy: { kind: 'cod' }, give: money(100), target: { kind: 'online' }, opens: 'done', days: 15 },
  }, {
    id: 'own', why: null, offer: { buy: { kind: 'any' }, give: { kind: 'percent', value: 10 }, target: { kind: 'next' }, opens: 'done', days: 10 },
  });
  cache.set(shop, { at: now, ideas });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return ideas;
}

/* ---------- saving ---------- */

const same = (a, b) => !!(a && b && a.kind === b.kind && (a.productId || null) === (b.productId || null));

/** WhatsApp messages of offers are made in the seller's account with the first offer; cash on delivery is hidden for online ones. */
function getReady(storeDoc, offer) {
  if (!offer.enabled) return;
  whatsapp.setMessages(storeDoc.shopDomain, { offers: true }).catch((e) => console.error(`[offers] WhatsApp messages not ready: ${e.message}`));
  if (offer.target.kind === 'online') ensureHideCod(storeDoc).catch(() => {});
}

async function save(storeDoc, id, body) {
  const shop = storeDoc.shopDomain;
  const b = body && typeof body === 'object' ? body : {};
  const old = id ? (mongoose.isValidObjectId(id) ? await OrderOffer.findOne({ _id: id, shopDomain: shop }).lean() : null) : null;
  if (id && !old) return bad('This offer does not exist any more.', 404);
  if (b.enabled !== undefined && typeof b.enabled !== 'boolean') return bad('Choose on or off.');
  const onlySwitch = old && Object.keys(b).every((k) => k === 'enabled');
  let set = {};
  if (!onlySwitch) {
    const cleaned = O.cleanOffer({ ...(old || {}), ...b });
    if (cleaned.error) return bad(cleaned.error);
    set = cleaned.offer;
  }
  const enabled = b.enabled !== undefined ? b.enabled : old ? old.enabled : true;
  if (!old && await OrderOffer.countDocuments({ shopDomain: shop }) >= MAX_OFFERS) return bad(`You have ${MAX_OFFERS} offers. Change one of those.`);
  if (enabled && !(old && onlySwitch && old.enabled)) {
    // Two running offers for the same buyers: only one of them would ever go out.
    const buy = set.buy || old.buy;
    const others = await OrderOffer.find({ shopDomain: shop, enabled: true, ...(old ? { _id: { $ne: old._id } } : {}) }).select('buy').lean();
    if (others.some((o) => same(o.buy, buy))) return bad(`Another offer is running for ${buy.kind === 'any' ? 'every order' : buy.kind === 'cod' ? 'orders with COD' : buy.title}. Switch it off first.`, 409);
  }
  const doc = { ...set, enabled, updatedAt: new Date() };
  const saved = old
    ? await OrderOffer.findOneAndUpdate({ _id: old._id }, { $set: doc }, { new: true }).lean()
    : (await OrderOffer.create({ ...doc, shopDomain: shop })).toObject();
  getReady(storeDoc, saved);
  const now = monthRange(null, new Date());
  return { status: old ? 200 : 201, offer: shown(saved, (await numbersOf(shop, now.start, now.end)).of[String(saved._id)]) };
}

/* ---------- a test ---------- */

/** One of the offer's emails, with made-up values, to the store's own address. */
async function test(storeDoc, body) {
  const b = body && typeof body === 'object' ? body : {};
  const cleaned = O.cleanOffer(b.offer);
  if (cleaned.error) return bad(cleaned.error);
  if (!O.KEYS.includes(b.step)) return bad('Choose a message.');
  const to = String(storeDoc.ownerEmail || '').trim();
  if (!to.includes('@')) return bad('Your store has no email address in Shopify yet.', 409);
  const { offer } = cleaned;
  const own = offer.words[b.step] && offer.words[b.step].email;
  const w = own || O.wordsAt(offer.opens, b.step, 'email');
  const last = new Date(Date.now() + offer.days * DAY);
  const values = {
    customer_name: 'Priya', items: offer.buy.title || 'Blue Cotton Kurta', offer: O.offerText(offer, storeDoc.currencyCode), code: O.codeOf(offer.give, 'Priya', 'K7QD'),
    last_day: new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long' }).format(last),
  };
  const open = O.isOpenAt(offer.opens, b.step);
  const res = await sendMarketingEmail(to, O.fill(w.title, values), plainEmailHtml(O.fill(w.body, values), `https://${storeDoc.shopDomain}/${open ? '' : 'apps/cartncodform/track'}`, open ? 'Use my offer' : 'Track your order'),
    storeDoc.shopDomain, null, { about: 'order' });
  return res && res.success ? { status: 200, sent: true } : bad('The email could not go out. Please try again.', 502);
}

module.exports = { list, save, test, _internals: { cache, pairOf } };
