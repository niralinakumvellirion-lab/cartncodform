'use strict';

/**
 * Phase 184 — the Automation page: every automatic message in one place, whichever part of the app sends it.
 *
 *   page(store, { month })      everything the page shows: switches, timing, the real words, limits, this or last
 *                               month's numbers per message and way, and the same per day for the chart
 *   words(store, id)            the words the AI writes on the first send, written now because the seller opened it
 *   saveMessage(store, id, body)  switches, timing, words of one message
 *   savePage(store, body)       "Send automatically" and the limits
 *
 * Nothing is kept twice: push and email live in SignalConfig + AutomationConfig, Price drop and Back in stock in
 * their own pages' settings, WhatsApp in WhatsAppAccount.messages and services/whatsappCustom.
 * Numbers count only what happened: sent, tapped (read on WhatsApp), and orders tracked to that message.
 */

const AttributedEvent = require('../models/AttributedEvent');
const AutomationConfig = require('../models/AutomationConfig');
const PriceDropConfig = require('../models/PriceDropConfig');
const RestockConfig = require('../models/RestockConfig');
const ScheduledJob = require('../models/ScheduledJob');
const SignalConfig = require('../models/SignalConfig');
const Store = require('../models/Store');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const priceDrop = require('../utils/priceDrop');
const restock = require('../utils/restock');
const { EVENTS, toRows, MIN_MINUTES, MAX_MINUTES } = require('../utils/automationEvents');
const { waysOn, waysPatch, offAtFirst } = require('../utils/signalChannels');
const { UPDATES, KEYS: SHIPPING } = require('../utils/orderUpdates');
const { widgetSeenAt } = require('../utils/widgetSeen');
const { resolveQuietWindow } = require('../utils/timezone');
const { storeLook } = require('../utils/emailSender');
const { isAvailable } = require('../utils/whatsappBeta');
const { peekCopies } = require('./aiService');
const auto = require('./automaticMessages');
const { monthRange } = require('./moneySummary');
const whatsapp = require('./whatsappAutomation');
const whatsappCustom = require('./whatsappCustom');

const DAY = 24 * 60 * 60 * 1000;
const round2 = (n) => Math.round(n * 100) / 100;
const BOTH = ['push', 'email'];

// In the order customers meet them. `says` ends the sentence "Goes out when …". `whatsapp`: its switch there.
const MESSAGES = [
  { id: 'browse_abandon', group: 'look', says: 'a customer looks at a product and leaves', ways: BOTH },
  { id: 'high_intent', group: 'look', says: 'a customer views the same product 3 times in a week', ways: BOTH },
  { id: 'price_hesitation', group: 'look', says: 'a customer stops at the price, then leaves', ways: BOTH },
  { id: 'email_capture', group: 'look', says: 'a customer gets your notifications but left no email', ways: ['push'] },
  { id: 'cart_abandon', group: 'cart', says: 'a customer fills a cart but doesn’t order', ways: BOTH, cart: true },
  { id: 'checkout_abandon', group: 'cart', says: 'a customer reaches checkout and leaves', ways: BOTH, cart: true, whatsapp: 'abandonedCart' },
  { id: 'order_placed', group: 'done', name: 'Order placed', says: 'a customer places an order', ways: [], whatsapp: 'orderConfirmation' },
  { id: 'order_shipped', group: 'done', says: 'you ship an order', ways: BOTH, whatsapp: 'orderShipped' },
  { id: 'order_arriving', group: 'done', says: 'the courier takes it out for delivery', ways: BOTH, whatsapp: 'orderArriving' },
  { id: 'order_delivered', group: 'done', says: 'the courier delivers the order', ways: BOTH, whatsapp: 'orderDelivered' },
  { id: 'cod_to_prepaid', group: 'done', says: 'a customer orders with cash on delivery', ways: BOTH },
  { id: 'post_purchase_d3', group: 'done', says: '3 days have passed since an order', ways: BOTH },
  { id: 'price_drop', group: 'back', says: 'a product they asked about gets cheaper', ways: BOTH, alert: 'price_drop' },
  { id: 'back_in_stock', group: 'back', says: 'a product they asked about is back in stock', ways: BOTH, alert: 'back_in_stock' },
  { id: 'lapsing', group: 'back', says: 'a buyer hasn’t visited for 21 days', ways: BOTH },
  { id: 'winback', group: 'back', says: 'a buyer hasn’t visited for 60 days', ways: BOTH },
];
const BY_ID = Object.fromEntries(MESSAGES.map((m) => [m.id, m]));
const EVENT = Object.fromEntries([...EVENTS, ...UPDATES].map((e) => [e.key, e]));

// Price drop and Back in stock: sent to shoppers who pressed "Notify me", with settings on their own pages.
const ALERTS = {
  price_drop: {
    Config: PriceDropConfig, utils: priceDrop, widget: 'priceDrop', page: '/admin/price-drop',
    fields: { product: 'Product', price: 'New price', oldPrice: 'Old price' },
  },
  back_in_stock: {
    Config: RestockConfig, utils: restock, widget: 'restock', page: '/admin/back-in-stock',
    fields: { product: 'Product', size: 'Size' },
  },
};
const ALERT_TEXT = { push: ['pushTitle', 'pushBody'], email: ['emailSubject', 'emailBody'] };

const WA_KIND = { order_confirmation: 'order_placed', abandoned_cart: 'checkout_abandon', ...Object.fromEntries(SHIPPING.map((k) => [k, k])) };
const MAX = { push: { title: 65, body: 160 }, email: { title: 90, body: 1200 } };
const LIMIT_MAX = 10;
const OFFERS_MAX = 3;

const plain = (store) => (store && typeof store.toObject === 'function' ? store.toObject() : store);
const token = (key) => `{${key}}`;

// ---------------------------------------------------------------------------
// What each message is set to
// ---------------------------------------------------------------------------

/** One way of a message for the page. `title` is the notification's title or the email's subject. */
function wayOf(on, words, more = {}) {
  return { on, title: words ? words.title || words.subject || '' : '', body: words ? words.body : '', ready: !!words, ...more };
}

function alertView(m, doc, signalOn, store) {
  const a = ALERTS[m.alert];
  const s = a.utils.withDefaults(doc);
  const live = s.enabled && signalOn;
  const fields = Object.entries(a.fields).map(([key, name]) => ({ name, token: token(key) }));
  const ways = Object.fromEntries(m.ways.map((w) => {
    const [title, body] = ALERT_TEXT[w];
    return [w, wayOf(live && s.channels[w], { title: s.texts[title], body: s.texts[body] }, { fields })];
  }));
  // Never set up: its button isn't on the product page yet, so a switch here would do nothing.
  const setup = !s.enabled && !widgetSeenAt(store, a.widget) ? a.page : null;
  return { ways, setup };
}

// Phase 185: our own words were refused, or filed as an ad (seven times the price, so they don't go out).
const stopped = (t, m) => SHIPPING.includes(m.id) && (['REJECTED', 'DISABLED'].includes(t.status) || (t.status === 'APPROVED' && t.category === 'MARKETING'));

function whatsappView(m, account, custom, templates, linked) {
  const c = custom[m.whatsapp];
  const t = templates[m.whatsapp] || {};
  const now = c.sending || { text: c.readyMade, header: m.whatsapp === 'abandonedCart' ? 'product' : c.readyMadeHeader };
  const waiting = c.latest;
  const on = linked && !!(account.messages && account.messages[m.whatsapp]);
  return {
    on,
    title: '',
    body: now.text,
    ready: true,
    fields: c.fields.map((name) => ({ name, token: token(name) })),
    examples: c.examples,
    photo: now.header === 'product',
    imageUrl: now.header === 'offer' ? now.offerImageUrl : null,
    buttons: c.buttons,
    mine: !!c.sending,
    latest: waiting && ['PENDING', 'IN_APPEAL', 'REJECTED', 'CREATE_FAILED'].includes(waiting.status) ? waiting.text : null,
    // Meta has to approve the words before they go out: the first ones, and every change after that.
    checking: !!(waiting && ['PENDING', 'IN_APPEAL'].includes(waiting.status)),
    refused: waiting && ['REJECTED', 'CREATE_FAILED'].includes(waiting.status) ? waiting.reason || 'Meta did not approve these words.'
      : on && !c.sending && stopped(t, m) ? 'Meta did not approve this message. Write it in your own words to send it again.' : null,
    waiting: on && !c.sending && ['PENDING', 'IN_APPEAL', 'NOT_CREATED'].includes(t.status),
  };
}

async function messagesOf(storeDoc, only = null) {
  const store = plain(storeDoc);
  const shop = store.shopDomain;
  const [cfg, signalConfigs, drop, stock, account, custom, templates] = await Promise.all([
    AutomationConfig.findOne({ shopDomain: shop }).lean(),
    SignalConfig.find({ shopDomain: shop }).lean(),
    PriceDropConfig.findOne({ shopDomain: shop }).lean(),
    RestockConfig.findOne({ shopDomain: shop }).lean(),
    WhatsAppAccount.findOne({ shopDomain: shop }).select('status messages').lean(),
    whatsappCustom.customSummary(shop),
    whatsapp.templateSummary(shop),
  ]);
  const linked = !!account && account.status === 'connected';
  const alertDocs = { price_drop: drop, back_in_stock: stock };
  const rowOf = Object.fromEntries(toRows(cfg, signalConfigs).map((r) => [r.key, r]));
  const configOf = Object.fromEntries(signalConfigs.map((c) => [c.signalType, c]));
  const list = MESSAGES.filter((m) => !only || m.id === only);

  const pairs = list.filter((m) => !m.alert).flatMap((m) => m.ways.map((w) => ({ signalType: m.id, channel: w })));
  const missing = pairs.filter((p) => !auto.ownWords(configOf[p.signalType], p.channel));
  const peeked = await peekCopies(store, missing);
  const wordsNow = (id, w) => auto.ownWords(configOf[id], w)
    || peeked[missing.findIndex((p) => p.signalType === id && p.channel === w)] || null;

  const messages = list.map((m) => {
    const event = EVENT[m.id];
    const row = rowOf[m.id];
    const signalOn = cfg?.enabledSignals?.[m.id] !== false;
    let ways = {};
    let setup = null;
    if (m.alert) {
      ({ ways, setup } = alertView(m, alertDocs[m.alert], signalOn, storeDoc));
    } else if (m.ways.length) {
      const on = signalOn ? waysOn(configOf[m.id], m.id) : [];
      ways = Object.fromEntries(m.ways.map((w) => [w, wayOf(on.includes(w), wordsNow(m.id, w), { mine: !!auto.ownWords(configOf[m.id], w) })]));
    }
    if (m.whatsapp) ways = { whatsapp: whatsappView(m, account, custom, templates, linked), ...ways };
    return {
      id: m.id,
      group: m.group,
      name: (m.name || event.label).replace("'", '’'),
      says: m.says,
      cart: !!m.cart,
      timing: event && event.delayField ? { when: row.when, minutes: row.minutes } : null,
      setup,
      ways,
    };
  });
  return { messages, enabled: !cfg || cfg.enabled !== false, linked };
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

async function numbersOf(shop, start, end) {
  const inMonth = { $gte: start, $lt: end };
  const ids = MESSAGES.filter((m) => m.ways.length).map((m) => m.id);
  const day = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: field } });
  const byHand = { $nin: ['manual', 'scheduled'] };
  const [jobs, wa, sales] = await Promise.all([
    ScheduledJob.aggregate([
      { $match: { shopDomain: shop, status: 'sent', sentAt: inMonth, channel: { $in: BOTH }, signalType: { $in: ids }, origin: byHand } },
      {
        $group: {
          _id: { d: day('$sentAt'), id: '$signalType', way: '$channel' },
          sent: { $sum: 1 },
          tapped: { $sum: { $cond: [{ $or: [{ $gt: ['$clickedAt', null] }, { $in: ['$outcome', ['clicked', 'converted']] }] }, 1, 0] } },
        },
      },
    ]),
    WhatsAppMessage.aggregate([
      { $match: { shopDomain: shop, kind: { $in: Object.keys(WA_KIND) }, status: { $in: ['sent', 'delivered', 'read'] }, createdAt: inMonth } },
      { $group: { _id: { d: day('$createdAt'), kind: '$kind' }, sent: { $sum: 1 }, tapped: { $sum: { $cond: [{ $eq: ['$status', 'read'] }, 1, 0] } } } },
    ]),
    AttributedEvent.find({ shopDomain: shop, eventType: 'purchase', ts: inMonth, jobId: { $ne: null } }, 'jobId meta.orderTotal ts').lean(),
  ]);
  const soldBy = sales.length
    ? await ScheduledJob.find({ _id: { $in: sales.map((s) => s.jobId) }, signalType: { $in: ids }, channel: { $in: BOTH }, origin: byHand }, 'signalType channel').lean()
    : [];
  const jobOf = new Map(soldBy.map((j) => [String(j._id), j]));

  const numbers = {};
  const days = new Map();
  const add = (at, id, way, x) => {
    const total = ((numbers[id] = numbers[id] || {})[way] = numbers[id][way] || { sent: 0, tapped: 0, orders: 0, earned: 0 });
    const key = `${at}|${id}|${way}`;
    const d = days.get(key) || { day: Number(at.slice(8, 10)), id, way, sent: 0, earned: 0 };
    for (const k of Object.keys(x)) {
      total[k] = round2(total[k] + x[k]);
      if (k in d) d[k] = round2(d[k] + x[k]);
    }
    days.set(key, d);
  };
  for (const j of jobs) add(j._id.d, j._id.id, j._id.way, { sent: j.sent, tapped: j.tapped });
  for (const w of wa) add(w._id.d, WA_KIND[w._id.kind], 'whatsapp', { sent: w.sent, tapped: w.tapped });
  for (const s of sales) {
    const j = jobOf.get(String(s.jobId));
    if (j) add(new Date(s.ts).toISOString().slice(0, 10), j.signalType, j.channel, { orders: 1, earned: Number(s.meta && s.meta.orderTotal) || 0 });
  }
  return { numbers, days: [...days.values()].filter((d) => d.sent || d.earned) };
}

/** No automatic message ever went out: the page explains instead of showing zeros. */
async function nothingSentYet(shop) {
  const [job, wa] = await Promise.all([
    ScheduledJob.exists({ shopDomain: shop, status: 'sent', signalType: { $in: MESSAGES.map((m) => m.id) } }),
    WhatsAppMessage.exists({ shopDomain: shop, kind: { $in: Object.keys(WA_KIND) } }),
  ]);
  return !job && !wa;
}

function limitsOf(store) {
  const { start, end } = resolveQuietWindow(store.quietHours);
  return {
    perDay: auto.capsOf(store).perDay,
    offers: auto.capsOf(store).offersPerWeek, // phase 186: a week
    quiet: { start, end },
    orderUpdates: store.caps && store.caps.countOrderUpdates === true ? 'count' : 'always',
  };
}

async function page(storeDoc, { month = 'now', now = new Date() } = {}) {
  const store = plain(storeDoc);
  const shop = store.shopDomain;
  const current = monthRange(null, now);
  const range = month === 'last' ? { start: current.prevStart, end: current.start } : current;
  const [set, counted, isNew, look] = await Promise.all([
    messagesOf(storeDoc), numbersOf(shop, range.start, range.end), nothingSentYet(shop), storeLook(shop),
  ]);
  const last = new Date(Math.min(range.end - 1, now));
  return {
    month: month === 'last' ? 'last' : 'now',
    monthStart: range.start,
    dayCount: last.getUTCDate(),
    enabled: set.enabled,
    isNew,
    store: { name: look.name, logoUrl: look.logoUrl },
    whatsapp: { available: isAvailable(shop), connected: set.linked },
    limits: limitsOf(store),
    messages: set.messages.map((m) => ({ ...m, numbers: counted.numbers[m.id] || {} })),
    days: counted.days,
  };
}

/** Push and email words of one message, written now when the AI has not written them yet. */
async function words(storeDoc, id) {
  const m = BY_ID[id];
  if (!m) return null;
  const store = plain(storeDoc);
  const written = m.alert ? [] : await Promise.all(m.ways.map((w) => auto.wordsFor(store, id, w)));
  const message = (await messagesOf(storeDoc, id)).messages[0];
  // The AI did not answer: our own words go out, so show those.
  written.forEach((x, i) => {
    const way = message.ways[m.ways[i]];
    if (!way.ready) Object.assign(way, wayOf(way.on, x));
  });
  return message;
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

const bad = (error, status = 400) => ({ status, error });
const clean = (v) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();

/** The seller's words for a notification or an email -> { title, body } or { error }. */
function readWords(way, input) {
  const title = clean(input.title).replace(/\n+/g, ' ');
  const body = way === 'push' ? clean(input.body).replace(/\s*\n\s*/g, ' ') : clean(input.body);
  const name = way === 'push' ? 'title' : 'subject';
  if (!title) return { error: `Add a ${name}.` };
  if (!body) return { error: 'Add a message.' };
  if (title.length > MAX[way].title) return { error: `Keep the ${name} under ${MAX[way].title} letters.` };
  if (body.length > MAX[way].body) return { error: `Keep the message under ${MAX[way].body} letters.` };
  return { title, body };
}

async function saveAlert(store, m, { ways, words: w }) {
  const a = ALERTS[m.alert];
  const shop = store.shopDomain;
  const doc = await a.Config.findOne({ shopDomain: shop }).lean();
  const s = a.utils.withDefaults(doc);
  const set = { updatedAt: new Date() };
  if (ways) {
    const cfg = await AutomationConfig.findOne({ shopDomain: shop }).select(`enabledSignals.${m.id}`).lean();
    const live = s.enabled && cfg?.enabledSignals?.[m.id] !== false;
    const next = Object.fromEntries(m.ways.map((x) => [x, x in ways ? ways[x] : live && s.channels[x]]));
    const any = m.ways.some((x) => next[x]);
    // All off: the alert stops, and its ways stay as they were for the day it is switched on again.
    set.enabled = any || (live && s.channels.whatsapp);
    if (any || s.channels.whatsapp) for (const x of m.ways) set[`channels.${x}`] = next[x];
    if (any) await AutomationConfig.updateOne({ shopDomain: shop }, { $set: { [`enabledSignals.${m.id}`]: true } }, { upsert: true });
  }
  if (w) {
    const [title, body] = ALERT_TEXT[w.way];
    if (w.title.length > a.utils.TEXT_MAX[title]) return bad(`Keep the ${w.way === 'push' ? 'title' : 'subject'} under ${a.utils.TEXT_MAX[title]} letters.`);
    if (w.body.length > a.utils.TEXT_MAX[body]) return bad(`Keep the message under ${a.utils.TEXT_MAX[body]} letters.`);
    set[`texts.${title}`] = w.title;
    set[`texts.${body}`] = w.body;
  }
  await a.Config.updateOne({ shopDomain: shop }, { $set: set, $setOnInsert: { shopDomain: shop } }, { upsert: true, setDefaultsOnInsert: true });
  return null;
}

async function saveSignal(store, m, { ways, timing, words: w }) {
  const shop = store.shopDomain;
  const cfgSet = {};
  const signalSet = {};
  if (ways) {
    const [cfg, config] = await Promise.all([
      AutomationConfig.findOne({ shopDomain: shop }).select(`enabledSignals.${m.id}`).lean(), auto.configOf(shop, m.id),
    ]);
    const now = cfg?.enabledSignals?.[m.id] === false ? [] : waysOn(config, m.id);
    const next = m.ways.filter((x) => (x in ways ? ways[x] : now.includes(x)));
    Object.assign(signalSet, waysPatch(next));
    cfgSet[`enabledSignals.${m.id}`] = next.length > 0;
  }
  if (timing) {
    cfgSet[`realtimeTriggers.${m.id}`] = timing.when === 'after';
    if (timing.when === 'after') cfgSet[EVENT[m.id].delayField] = timing.minutes;
  }
  if (w) signalSet[`words.${w.way}`] = w.way === 'push' ? { title: w.title, body: w.body } : { subject: w.title, body: w.body };
  if (Object.keys(cfgSet).length) {
    await AutomationConfig.updateOne({ shopDomain: shop }, { $set: cfgSet, $setOnInsert: { shopDomain: shop } }, { upsert: true, runValidators: true });
  }
  if (Object.keys(signalSet).length) {
    // A first row for new words only: the ways that start off stay off (phase 185).
    const start = 'offChannels' in signalSet ? {} : { offChannels: offAtFirst(m.id) };
    await SignalConfig.updateOne(
      { shopDomain: shop, signalType: m.id },
      { $set: { ...signalSet, updatedAt: new Date() }, $setOnInsert: { shopDomain: shop, signalType: m.id, ...start } },
      { upsert: true, runValidators: true }
    );
  }
  return null;
}

/** Body: { ways?: { push?, email?, whatsapp? }, timing?: { when, minutes }, words?: { way, title, body } } */
async function saveMessage(storeDoc, id, body) {
  const m = BY_ID[id];
  if (!m) return bad('This message does not exist.', 404);
  const store = plain(storeDoc);
  const b = body && typeof body === 'object' ? body : {};
  const allowed = [...m.ways, ...(m.whatsapp ? ['whatsapp'] : [])];

  let ways = null;
  if (b.ways !== undefined) {
    const list = b.ways && typeof b.ways === 'object' ? Object.entries(b.ways) : [];
    if (!list.length || list.some(([w, on]) => !allowed.includes(w) || typeof on !== 'boolean')) return bad('Choose where this message goes.');
    ways = Object.fromEntries(list);
  }
  let timing = null;
  if (b.timing !== undefined) {
    const t = b.timing || {};
    const minutes = Math.round(Number(t.minutes));
    if (!EVENT[id] || !EVENT[id].delayField || !['best', 'after'].includes(t.when)) return bad('Choose when this message goes out.');
    if (t.when === 'after' && !(minutes >= MIN_MINUTES && minutes <= MAX_MINUTES)) return bad('Wait between 1 minute and 7 days.');
    timing = { when: t.when, minutes };
  }
  let w = null;
  if (b.words !== undefined) {
    const x = b.words && typeof b.words === 'object' ? b.words : {};
    if (!allowed.includes(x.way)) return bad('Choose where this message goes.');
    if (x.way === 'whatsapp') {
      const custom = (await whatsappCustom.customSummary(store.shopDomain))[m.whatsapp];
      const from = custom.sending || { header: m.whatsapp === 'abandonedCart' ? 'product' : custom.readyMadeHeader };
      const r = await whatsappCustom.submitCustom(store.shopDomain, m.whatsapp, { text: x.body, header: from.header, offerImageUrl: from.offerImageUrl });
      if (r.error) return bad(r.error, r.status);
    } else {
      const words2 = readWords(x.way, x);
      if (words2.error) return bad(words2.error);
      w = { way: x.way, ...words2 };
    }
  }

  if (ways && 'whatsapp' in ways) {
    const saved = await whatsapp.setMessages(store.shopDomain, { [m.whatsapp]: ways.whatsapp });
    if (!saved) return bad('Connect WhatsApp first.', 409);
    delete ways.whatsapp;
    if (!Object.keys(ways).length) ways = null;
  }
  if (ways || timing || w) {
    const failed = await (m.alert ? saveAlert : saveSignal)(store, m, { ways, timing, words: w });
    if (failed) return failed;
  }
  return { status: 200, message: (await messagesOf(storeDoc, id)).messages[0] };
}

/** Body: { enabled?, perDay?, quiet?: { start, end }, orderUpdates?: 'always' | 'count' } */
async function savePage(storeDoc, body) {
  const shop = storeDoc.shopDomain;
  const b = body && typeof body === 'object' ? body : {};
  const set = {};
  if (b.perDay !== undefined) {
    if (!Number.isInteger(b.perDay) || b.perDay < 1 || b.perDay > LIMIT_MAX) return bad(`Choose between 1 and ${LIMIT_MAX} messages a day.`);
    set['caps.perDay'] = b.perDay;
  }
  if (b.offers !== undefined) {
    if (!Number.isInteger(b.offers) || b.offers < 1 || b.offers > OFFERS_MAX) return bad(`Choose between 1 and ${OFFERS_MAX} offers a week.`);
    set['caps.offersPerWeek'] = b.offers;
  }
  if (b.quiet !== undefined) {
    const ok = (h) => Number.isInteger(h) && h >= 0 && h <= 23;
    if (!b.quiet || !ok(b.quiet.start) || !ok(b.quiet.end)) return bad('Choose quiet time from the list.');
    set['quietHours.start'] = b.quiet.start;
    set['quietHours.end'] = b.quiet.end;
  }
  if (b.orderUpdates !== undefined) {
    if (!['always', 'count'].includes(b.orderUpdates)) return bad('Choose how order updates go out.');
    set['caps.countOrderUpdates'] = b.orderUpdates === 'count';
  }
  if (b.enabled !== undefined) {
    if (typeof b.enabled !== 'boolean') return bad('Choose on or off.');
    await AutomationConfig.updateOne({ shopDomain: shop }, { $set: { enabled: b.enabled }, $setOnInsert: { shopDomain: shop } }, { upsert: true });
  }
  const store = Object.keys(set).length
    ? await Store.findOneAndUpdate({ shopDomain: shop }, { $set: set }, { new: true }).select('caps quietHours').lean()
    : plain(storeDoc);
  return { status: 200, enabled: await auto.sendsAutomatically(shop), limits: limitsOf(store) };
}

module.exports = { page, words, saveMessage, savePage, messagesOf, numbersOf, MESSAGES };
