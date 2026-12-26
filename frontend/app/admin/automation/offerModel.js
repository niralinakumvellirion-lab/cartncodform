// The Offers tab's words and sums (phase 186). The data comes from GET /api/automation/:shop/offers
// (backend/services/offersPage.js); what an offer may be is decided there (backend/utils/orderOffers.js).

// The six messages in order: name, icon, and the order message that goes out on WhatsApp at that step.
export const STEPS = [
  { key: 'placed', name: 'Order placed', icon: 'done', order: 'order_placed' },
  { key: 'shipped', name: 'Shipped', icon: 'truck', order: 'order_shipped' },
  { key: 'arriving', name: 'Out for delivery', icon: 'near', order: 'order_arriving' },
  { key: 'delivered', name: 'Delivered', icon: 'home', order: 'order_delivered' },
  { key: 'reminder', name: 'Reminder', icon: 'push' },
  { key: 'last', name: 'Ends tomorrow', icon: 'sand' },
];
const OPENS_AT = { now: 0, ship: 1, done: 3 };
const LASTS = { now: 0, ship: 1, done: 3 }; // about how many days pass before it opens
export const openStep = (o) => OPENS_AT[o.opens];
const half = (o) => Math.round(o.days / 2);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** [short, long]: when each message goes out. */
export function goesOut(o) {
  return [
    ['Right after the order'], ['When you ship it'], ['Courier update'],
    o.opens === 'done' ? ['Courier update, or after 7 days', 'Courier update, or 7 days after shipping'] : ['Courier update'],
    [`${half(o)} days later`, `${half(o)} days after it opens`], ['1 day before', '1 day before it ends'],
  ].map(([short, long]) => [short, long || short]);
}

/* ---------- the sentence ---------- */

const PICK = '__pick'; // opens Shopify's product list
const whole = (g) => (g.kind === 'free' ? 'free' : `${g.kind}:${g.value}`);
const AMOUNTS = { INR: [50, 100, 200, 300, 500, 1000] };
const productOf = (p) => (p.kind === 'product' ? [[`p:${p.productId}`, p.title]] : []);

/** What each part of the sentence can be: { key: { value, list } }. */
export function sentenceOf(o, money, currency) {
  const amounts = [...new Set([...(AMOUNTS[currency] || [5, 10, 15, 20, 50, 100]), ...(o.give.kind === 'amount' ? [o.give.value] : [])])].sort((a, b) => a - b);
  const percents = [...new Set([5, 10, 15, 20, 25, 30, 50, ...(o.give.kind === 'percent' ? [o.give.value] : [])])].sort((a, b) => a - b);
  const what = (p) => (p.kind === 'product' ? `p:${p.productId}` : p.kind);
  return {
    buy: { value: what(o.buy), list: [['any', 'anything'], ['cod', 'anything with COD'], ...productOf(o.buy), [PICK, 'Choose a product…']] },
    give: { value: whole(o.give), list: [...amounts.map((n) => [`amount:${n}`, `${money(n)} off`]), ...percents.map((n) => [`percent:${n}`, `${n}% off`]), ['free', 'free delivery on']] },
    // A free delivery code is for a whole order: Shopify has none for one product.
    target: { value: what(o.target), list: [['next', 'their next order'], ['online', 'their next order paid online'], ...(o.give.kind === 'free' ? [] : [...productOf(o.target), [PICK, 'Choose a product…']])] },
    opens: { value: o.opens, list: [['now', 'right away'], ['ship', 'when it ships'], ['done', 'on delivery']] },
    days: { value: String(o.days), list: [5, 7, 10, 15, 30].map((n) => [String(n), `${n} days`]) },
  };
}

/** One part changed. `picked`: the product from Shopify's list. */
export function change(o, key, value, picked) {
  if (key === 'days') return { ...o, days: Number(value) };
  if (key === 'opens') return { ...o, opens: value, words: {} }; // other messages carry the code now, so own words no longer fit
  if (key === 'give') {
    const [kind, n] = value.split(':');
    const give = { kind, value: n ? Number(n) : null };
    return { ...o, give, target: kind === 'free' && o.target.kind === 'product' ? { kind: 'next' } : o.target };
  }
  if (picked) return { ...o, [key]: { kind: 'product', ...picked } };
  return value.startsWith('p:') ? o : { ...o, [key]: { kind: value } };
}
export const isPick = (value) => value === PICK;

/** Shopify's product list (App Bridge). -> the product, or null when nothing was chosen. */
export async function pickProduct() {
  const bridge = typeof window !== 'undefined' ? window.shopify : null;
  if (!bridge || !bridge.resourcePicker) throw new Error('Products can be chosen inside Shopify only.');
  const [p] = (await bridge.resourcePicker({ type: 'product', action: 'select', multiple: false, filter: { variants: false, draft: false, archived: false } })) || [];
  if (!p) return null;
  const image = (p.images || [])[0] || {};
  return { productId: String(p.id).split('/').pop(), title: p.title, handle: p.handle || null, image: image.originalSrc || image.url || image.src || null };
}

/* ---------- names ---------- */

const giveText = (g, money) => (g.kind === 'free' ? 'Free delivery' : g.kind === 'percent' ? `${g.value}% off` : `${money(g.value)} off`);
const after = (o) => (o.buy.kind === 'product' ? o.buy.title : o.buy.kind === 'cod' ? 'a COD order' : 'any order');
/** { big: "₹200 off", after: "Blue Cotton Kurta" } -> "₹200 off after Blue Cotton Kurta" */
export function nameOf(o, money) {
  const on = o.target.kind === 'product' ? ` ${o.target.title}` : o.target.kind === 'online' ? ' online' : '';
  return { big: `${giveText(o.give, money)}${on}`, after: after(o) };
}
export const fullName = (o, money) => { const n = nameOf(o, money); return `${n.big} after ${n.after}`; };
const onText = (o) => (o.target.kind === 'product' ? o.target.title : o.target.kind === 'online' ? 'your next order, paid online' : 'your next order');

export const LOOK = { again: ['again', 'c-look'], pair: ['gift', 'c-offer'], online: ['cod', 'c-done'], own: ['price', 'c-cart'] };
export function ideaName(i) {
  if (i.id === 'pair') return `${i.offer.target.title} with ${i.offer.buy.title}`;
  return { again: 'Second order', online: 'Pay online next time', own: 'Your own offer' }[i.id];
}
export function whyOf({ why }) {
  if (!why) return '';
  if (why.kind === 'once') return `${why.n} bought only once`;
  if (why.kind === 'pair') return `${why.n} of ${why.of} added one`;
  return why.n === 10 ? 'Nearly every order is COD' : `${why.n} in 10 orders are COD`;
}
/** An idea whose buyers already get an offer is done. */
export const openIdeas = (ideas, offers) => ideas.filter((i) => i.id === 'own' || !offers.some((o) => o.enabled && o.buy.kind === i.offer.buy.kind && (o.buy.productId || '') === (i.offer.buy.productId || '')));
export const startsWith = (o) => `Starts with the next order${o.buy.kind === 'product' ? ` of ${o.buy.title}` : o.buy.kind === 'cod' ? ' with COD' : ''}`;

/* ---------- what the customer sees ---------- */

const WAYS = [['whatsapp', 'WhatsApp'], ['track', 'Tracking page'], ['push', 'Notification'], ['email', 'Email']];
export const placesOf = (step, whatsapp) => WAYS.filter(([w]) => (w !== 'track' || step < 4) && (w !== 'whatsapp' || whatsapp));

/** The last day, when the offer opens today (or after about 3 days, on delivery). */
function lastDay(o) {
  const d = new Date(Date.now() + (LASTS[o.opens] + o.days) * 86400000);
  return `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'long' })}`;
}
const codeFor = (g) => `PRIYA${g.kind === 'free' ? 'FREE' : Math.round(g.value)}-K7QD`;

/** Fills the fields; a sentence never starts with a small letter ("Free delivery on …"). */
export function fillOffer(text, samples) {
  return String(text || '').replace(/\{([^{}]+)\}/g, (all, name, at, whole) => {
    const v = samples[name.trim().toLowerCase()];
    if (!v) return all;
    return /(^|[.!?]\s+|\n)$/.test(whole.slice(0, at)) ? v.charAt(0).toUpperCase() + v.slice(1) : v;
  });
}
export function samplesOf(o, { money, product }) {
  const text = o.give.kind === 'free' ? `free delivery on ${onText(o)}` : `${giveText(o.give, money)} ${onText(o)}`;
  return { 'customer name': 'Priya', items: product.title, offer: text, code: codeFor(o.give), 'last day': lastDay(o) };
}

/** The product in the preview: the one they buy, else one of the store's. */
export function shownProduct(o, product) {
  if (o.buy.kind === 'product') return { title: o.buy.title, imageUrl: o.buy.image, price: product && product.title === o.buy.title ? product.price : null };
  return product || { title: 'Blue Cotton Kurta', imageUrl: null, price: null };
}

export const isOpenAt = (o, step) => step >= openStep(o);
/** The words of one step on one way: the seller's, else ours. WhatsApp carries the order's own message until the offer has one. */
export function wordsOf(o, step, way, { texts, messages }) {
  const { key, order } = STEPS[step];
  if (way === 'whatsapp') {
    if (step > 3 || (step === 3 && openStep(o) === 3)) return { title: '', body: texts.whatsapp.words[key] };
    const m = messages.find((x) => x.id === order);
    return { title: '', body: m && m.ways.whatsapp ? m.ways.whatsapp.body : '', order: m };
  }
  return ((o.words || {})[key] || {})[way] || texts.words[o.opens][key][way];
}
export const buttonsOf = (o, step, words) => (words.order ? words.order.ways.whatsapp.buttons || [] : ['Use my offer']);
export const FIELDS = (o, step) => ['Customer name', 'Items', 'Offer', ...(isOpenAt(o, step) ? ['Code', 'Last day'] : [])].map((name) => ({ name, token: `{${name}}` }));

/** The tracking page at this step: its heading, how far the bar is, and the offer as a ticket. */
export function ticketOf(o, step, money) {
  const open = isOpenAt(o, step);
  return {
    at: Math.min(step, 3), head: ['Order confirmed', 'On its way', 'Arriving today', 'Delivered'][Math.min(step, 3)], open,
    big: giveText(o.give, money), on: `${o.give.kind === 'free' || o.target.kind === 'product' ? 'on ' : ''}${onText(o)}`,
    code: codeFor(o.give), last: lastDay(o), when: o.opens === 'done' ? 'Opens when this arrives' : 'Opens when we ship it',
  };
}

/* ---------- what it takes ---------- */

// India, before GST: an order update, and a message Meta counts as marketing.
const UPDATE = 0.115;
const MARKETING = 0.8631;
/** The line under the steps. cost: null when nothing goes on WhatsApp, or Meta's price here isn't known. */
export function summaryOf(o, { messages, linked, currency }) {
  const live = STEPS.map((s, i) => i).filter((i) => !(o.off || []).includes(STEPS[i].key));
  const onWhatsApp = (i) => { const m = messages.find((x) => x.id === STEPS[i].order); return !!(m && m.ways.whatsapp && m.ways.whatsapp.on); };
  const cost = live.reduce((sum, i) => sum + (i > 3 || (i === 3 && openStep(o) === 3) ? MARKETING : onWhatsApp(i) ? UPDATE : 0), 0);
  return {
    count: plural(live.length, 'message'), span: `over ${plural(LASTS[o.opens] + o.days, 'day')}, one at a time`,
    cost: linked && currency === 'INR' && cost ? `₹${cost.toFixed(2)}` : null,
  };
}

/** Same offer, as far as the seller can change it? */
export const same = (a, b) => ['buy', 'give', 'target', 'opens', 'days', 'off', 'words'].every((k) => JSON.stringify(k === 'off' ? [...(a.off || [])].sort() : a[k] || null) === JSON.stringify(k === 'off' ? [...(b.off || [])].sort() : b[k] || null));
export const bare = ({ buy, give, target, opens, days, off, words }) => ({ buy, give, target, opens, days, off: off || [], words: words || {} });
