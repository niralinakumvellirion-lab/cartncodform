'use strict';

/**
 * Phase 186 — offers after an order: "When a customer buys X, give Y on Z. It opens on delivery and ends 10 days
 * later." The rules and the words, without a database (services/orderOffers sends, services/offersPage is the screen).
 *
 * Six messages, in order. Until the offer opens they are the order's own news with a line about what is coming; from
 * the opening on they carry the code. `type` names the message in ScheduledJob.
 */
const { isOrderUpdate } = require('./orderUpdates');

const STEPS = [
  { key: 'placed', type: 'offer_placed', name: 'Order placed' },
  { key: 'shipped', type: 'offer_shipped', name: 'Shipped' },
  { key: 'arriving', type: 'offer_arriving', name: 'Out for delivery' },
  { key: 'delivered', type: 'offer_delivered', name: 'Delivered' },
  { key: 'reminder', type: 'offer_reminder', name: 'Reminder' },
  { key: 'last', type: 'offer_last', name: 'Ends tomorrow' },
];
const KEYS = STEPS.map((s) => s.key);
const TYPES = STEPS.map((s) => s.type);
const NEWS_TYPES = TYPES.slice(0, 4); // about the order: not counted as marketing, like the shipping messages
const isOfferMessage = (type) => TYPES.includes(type);
const isOrderNews = (type) => isOrderUpdate(type) || NEWS_TYPES.includes(type); // with an offer in it or not
const stepOf = (type) => (STEPS.find((s) => s.type === type) || {}).key || null;

const OPENS = { now: 'placed', ship: 'shipped', done: 'delivered' }; // the step an offer opens at
const isOpenAt = (opens, step) => KEYS.indexOf(step) >= KEYS.indexOf(OPENS[opens]);
const halfway = (days) => Math.round(days / 2); // the reminder goes out this many days after the opening

const BUYS = ['any', 'cod', 'product'];
const TARGETS = ['next', 'online', 'product'];
const GIVES = ['amount', 'percent', 'free'];
const DAYS = [5, 7, 10, 15, 30];
const MAX_AMOUNT = 100000;

const ID = /^\d{1,20}$/;
const HANDLE = /^[a-z0-9\u0080-\uffff][a-z0-9\u0080-\uffff_-]{0,254}$/i;
const plain = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const https = (v) => (/^https:\/\/[^\s"'<>]{4,900}$/.test(String(v || '')) ? String(v) : null);

function cleanProduct(p, what) {
  const id = String((p && p.productId) || '').split('/').pop();
  const title = plain(p && p.title, 120);
  if (!ID.test(id) || !title) return { error: `Choose the product ${what}.` };
  return { productId: id, title, handle: HANDLE.test(String(p.handle || '')) ? String(p.handle) : null, image: https(p.image) };
}

const TEXT_MAX = { push: { title: 65, body: 160 }, email: { title: 90, body: 1200 } };

/** The seller's words for the notification and email of a step. -> { words } or { error } */
function cleanWords(input) {
  const out = {};
  for (const step of KEYS) {
    const from = input && typeof input === 'object' ? input[step] : null;
    if (!from || typeof from !== 'object') continue;
    for (const way of ['push', 'email']) {
      if (!from[way]) continue;
      const title = plain(from[way].title, 400);
      const body = String(from[way].body == null ? '' : from[way].body).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
      const name = way === 'push' ? 'title' : 'subject';
      if (!title) return { error: `Add a ${name}.` };
      if (!body) return { error: 'Add a message.' };
      if (title.length > TEXT_MAX[way].title) return { error: `Keep the ${name} under ${TEXT_MAX[way].title} letters.` };
      if (body.length > TEXT_MAX[way].body) return { error: `Keep the message under ${TEXT_MAX[way].body} letters.` };
      out[step] = { ...(out[step] || {}), [way]: { title, body: way === 'push' ? body.replace(/\s*\n\s*/g, ' ') : body } };
    }
  }
  return { words: out };
}

/** What the seller chose -> { offer } ready to save, or { error } in plain words. */
function cleanOffer(input) {
  const b = input && typeof input === 'object' ? input : {};
  const buy = b.buy || {};
  const give = b.give || {};
  const target = b.target || {};
  if (!BUYS.includes(buy.kind)) return { error: 'Choose what the customer buys.' };
  if (!GIVES.includes(give.kind)) return { error: 'Choose what the customer gets.' };
  if (!TARGETS.includes(target.kind)) return { error: 'Choose what the offer is for.' };
  if (!OPENS[b.opens]) return { error: 'Choose when the offer opens.' };
  if (!DAYS.includes(Number(b.days))) return { error: 'Choose when the offer ends.' };
  const value = Math.round(Number(give.value) * 100) / 100;
  if (give.kind === 'percent' && !(Number.isInteger(value) && value >= 1 && value <= 90)) return { error: 'Choose between 1% and 90% off.' };
  if (give.kind === 'amount' && !(value >= 1 && value <= MAX_AMOUNT)) return { error: 'Choose an amount of 1 or more.' };
  // A free delivery code is for the whole order: Shopify has none for a single product.
  if (give.kind === 'free' && target.kind === 'product') return { error: 'Free delivery works on the whole next order. Choose “their next order”.' };
  const out = {
    buy: { kind: buy.kind }, give: { kind: give.kind, value: give.kind === 'free' ? null : value }, target: { kind: target.kind },
    opens: b.opens, days: Number(b.days), off: KEYS.filter((k) => Array.isArray(b.off) && b.off.includes(k)),
  };
  for (const [k, what] of [['buy', 'the customer buys'], ['target', 'the offer is for']]) {
    if (b[k].kind !== 'product') continue;
    const p = cleanProduct(b[k], what);
    if (p.error) return p;
    Object.assign(out[k], p);
  }
  const w = cleanWords(b.words);
  if (w.error) return w;
  return { offer: { ...out, words: w.words } };
}

function money(value, currency) {
  const code = /^[A-Z]{3}$/.test(currency || '') ? currency : 'INR';
  const whole = Number.isInteger(Number(value));
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: code, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(Number(value));
}

/** "₹200 off", "15% off", "Free delivery" */
const giveText = (give, currency) => (give.kind === 'free' ? 'Free delivery' : give.kind === 'percent' ? `${give.value}% off` : `${money(give.value, currency)} off`);
/** "your next order", "your next order, paid online", "Potli Bag" */
const targetText = (target) => (target.kind === 'product' ? target.title : target.kind === 'online' ? 'your next order, paid online' : 'your next order');
/** "₹200 off your next order", "free delivery on your next order", "15% off Potli Bag" */
const offerText = ({ give, target }, currency) => (give.kind === 'free' ? `free delivery on ${targetText(target)}` : `${giveText(give, currency)} ${targetText(target)}`);

/** PRIYA200-K7QD: easy to read out, and nobody can guess another customer's. */
function codeOf(give, name, tail) {
  const first = String(name || '').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 8);
  return `${first.length > 1 ? first : 'GIFT'}${give.kind === 'free' ? 'FREE' : Math.round(give.value)}-${tail}`;
}

/** Our words for a step. late: the offer opened on its own time, not with news about the order. */
function wordsAt(opens, step, way, { late = false } = {}) {
  const open = isOpenAt(opens, step);
  const heads = {
    placed: 'Your order is confirmed', shipped: 'Your order is on its way', arriving: 'Arriving today',
    delivered: opens === 'done' ? 'It’s here, and so is your offer' : 'Your order has arrived',
    reminder: 'Your offer is waiting', last: 'Your offer ends tomorrow',
  };
  const title = late ? heads.reminder : heads[step];
  const text = step === 'last' ? 'Use {Code} for {Offer}.'
    : open ? 'Use {Code} for {Offer} by {Last day}.'
      : `{Offer} opens when ${opens === 'done' ? 'it arrives' : 'we ship it'}.`;
  return way === 'email' ? { title, body: `Hi {Customer name},\n\n${text}\n\nThanks` } : { title, body: text };
}

/** Fills {Customer name}, {Items}, {Offer}, {Code} and {Last day}; a sentence never starts with a small letter. */
function fill(text, v) {
  const map = { 'customer name': v.customer_name || 'there', items: v.items || 'your items', offer: v.offer || 'your offer', code: v.code || '', 'last day': v.last_day || '' };
  return String(text || '').replace(/\{([^{}\n]{1,40})\}/g, (all, name, at, whole) => {
    const value = map[name.trim().toLowerCase()];
    if (value === undefined) return all;
    return /(^|[.!?]\s+|\n)$/.test(whole.slice(0, at)) ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  });
}

/** Does this order start the offer? `order`: Shopify's webhook, `isCod`: paid on delivery. */
function matches(offer, order, isCod) {
  if (offer.buy.kind === 'any') return true;
  if (offer.buy.kind === 'cod') return isCod;
  return (Array.isArray(order.line_items) ? order.line_items : []).some((i) => i && i.current_quantity !== 0 && String(i.product_id || '') === offer.buy.productId);
}

/** One offer per order, the closest one: for a product in it, then for cash on delivery, then for any order. */
function pickOffer(offers, order, isCod) {
  const fit = offers.filter((o) => matches(o, order, isCod));
  return ['product', 'cod', 'any'].map((k) => fit.find((o) => o.buy.kind === k)).find(Boolean) || null;
}

module.exports = {
  STEPS, KEYS, TYPES, NEWS_TYPES, OPENS, DAYS, TEXT_MAX, isOfferMessage, isOrderNews, stepOf, isOpenAt, halfway,
  cleanOffer, codeOf, giveText, targetText, offerText, wordsAt, fill, pickOffer, money,
};
