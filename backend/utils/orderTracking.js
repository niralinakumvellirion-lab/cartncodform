'use strict';

/**
 * Phase 144 — Order tracking: pure rules, no Shopify or database calls.
 *   - settings: defaults and checks for the admin screen
 *   - what the shopper typed -> a number and phone that can be compared exactly
 *   - a Shopify order -> what the shopper may see (never a name, address, email or phone) and the seller's list row
 * services/orderTracking.js does the reading; utils/trackingPage.js draws the page.
 */
const { codTotal } = require('./codMoney');
const { resolveTz } = require('./timezone');

const DEFAULTS = { enabled: false, look: 'store', button: '#0F766E', buttonText: '#FFFFFF', corners: 10 };
const CORNERS = [0, 10, 26];
const HEX = /^#[0-9A-F]{6}$/;
// services/codShopifyOrder.ADVANCE_TITLE: the Partial COD line that is swapped for the product.
const ADVANCE_TITLE = 'Advance payment for your cash on delivery order';

/* ---------- settings ---------- */

function withDefaults(doc) {
  const s = { ...DEFAULTS, ...((doc && doc.settings) || {}) };
  return {
    enabled: !!(doc && doc.enabled),
    look: s.look === 'own' ? 'own' : 'store',
    button: HEX.test(s.button) ? s.button : DEFAULTS.button,
    buttonText: HEX.test(s.buttonText) ? s.buttonText : DEFAULTS.buttonText,
    corners: CORNERS.includes(s.corners) ? s.corners : DEFAULTS.corners,
  };
}

function sanitizeSettings(raw) {
  const fail = (message, field) => { throw Object.assign(new Error(message), { isValidation: true, field }); };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Settings are missing.', 'settings');
  if (typeof raw.enabled !== 'boolean') fail('Choose on or off.', 'enabled');
  if (!['store', 'own'].includes(raw.look)) fail('Choose a look.', 'look');
  const colour = (v, field, name) => {
    const c = String(v || '').trim().toUpperCase();
    if (!HEX.test(c)) fail(`Choose a ${name} colour.`, field);
    return c;
  };
  const corners = Number(raw.corners);
  if (!CORNERS.includes(corners)) fail('Choose the corners.', 'corners');
  return {
    enabled: raw.enabled,
    look: raw.look,
    button: colour(raw.button, 'button', 'button'),
    buttonText: colour(raw.buttonText, 'buttonText', 'button text'),
    corners,
  };
}

/* ---------- what the shopper typed ---------- */

const cleanName = (v) => String(v || '').normalize('NFKC').toUpperCase().replace(/[\s#]/g, '');

/**
 * "#1042", " en 1042 " -> "1042", "EN1042"; null when it can't be an order number. Only letters, digits and
 * - _ . / get through, so the result is safe inside a Shopify search.
 */
function parseOrderNumber(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const s = cleanName(raw);
  return s.length <= 30 && /\d/.test(s) && /^[\p{L}\p{N}][\p{L}\p{N}\-_./]*$/u.test(s) ? s : null;
}

/** The last 10 digits, or null when there are fewer (or far too many). */
function lastTen(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const d = String(raw).normalize('NFKC').replace(/\D/g, '');
  return d.length >= 10 && d.length <= 15 ? d.slice(-10) : null;
}

/** The names a typed number can have at this store. format = { prefix, suffix } from Shopify. */
function nameForms(typed, format) {
  const forms = [`#${typed}`, typed];
  if (/^\d+$/.test(typed)) forms.unshift(`${(format && format.prefix) || '#'}${typed}${(format && format.suffix) || ''}`);
  return [...new Set(forms)];
}

/** Exactly this order? The full name, or for digits alone the number inside the store's prefix and suffix. */
function isSameNumber(order, typed, format) {
  const name = cleanName(order && order.name);
  if (!typed || !name) return false;
  if (name === typed) return true;
  if (!/^\d+$/.test(typed)) return false;
  return String(order.number) === typed
    || name === `${cleanName(format && format.prefix)}${typed}${cleanName(format && format.suffix)}`;
}

/** Does this phone (last 10 digits) belong to the order? cod = our own COD order record, or null. */
function phoneMatches(order, cod, ten) {
  if (!ten || !order) return false;
  const at = (a) => a && a.phone;
  return [order.phone, at(order.shippingAddress), at(order.billingAddress), at(cod)].some((p) => lastTen(p) === ten);
}

/* ---------- words, dates, money ---------- */

function parts(date, tz) {
  const out = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: resolveTz(tz), weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).forEach((p) => { out[p.type] = p.value; });
  out.month = out.month.slice(0, 3); // "Sept" -> "Sep"
  const h = Number(out.hour) % 24;
  out.time = `${h % 12 || 12}:${out.minute} ${h < 12 ? 'am' : 'pm'}`;
  return out;
}
const asDate = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
/** "Tue, 22 Dec" */
function dayText(v, tz) { const d = asDate(v); if (!d) return ''; const p = parts(d, tz); return `${p.weekday}, ${p.day} ${p.month}`; }
/** "Tue, 22 Dec, 8:45 am" */
function whenText(v, tz) { const d = asDate(v); return d ? `${dayText(d, tz)}, ${parts(d, tz).time}` : ''; }
/** "22 Dec, 8:45 am" */
function shortWhen(v, tz) { const d = asDate(v); if (!d) return ''; const p = parts(d, tz); return `${p.day} ${p.month}, ${p.time}`; }
const dayKey = (v, tz) => { const p = parts(asDate(v), tz); return Number(new Date(`${p.day} ${p.month} ${p.year} UTC`)); };

/** "₹2,698"; decimals only when there are any. */
function money(amount, currency) {
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  const code = /^[A-Z]{3}$/.test(currency || '') ? currency : 'INR';
  const digits = Number.isInteger(n) ? 0 : 2;
  try {
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency: code, minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(n);
  } catch (_) {
    return `${code} ${n}`;
  }
}

/** A courier link we may print: a plain http(s) address without a login in it. Otherwise ''. */
function safeLink(raw) {
  const s = String(raw || '').trim();
  if (!s || s.length > 2000) return '';
  try {
    const u = new URL(s);
    return ['https:', 'http:'].includes(u.protocol) && u.hostname && !u.username && !u.password ? u.href : '';
  } catch (_) {
    return '';
  }
}
const line = (v, max) => String(v || '').replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/* ---------- parcels ---------- */

const TITLE = {
  placed: 'Order placed', shipped: 'Shipped', ofd: 'Out for delivery', attempted: 'Delivery attempted',
  notdelivered: 'Not delivered', delivered: 'Delivered', pickup: 'Ready for pickup', pickedup: 'Picked up', cancelled: 'Cancelled',
};
// Everything else (FULFILLED, IN_TRANSIT, LABEL_PRINTED, CONFIRMED, FAILURE, ...) is "Shipped". FAILURE means the
// tracking request failed, not the delivery.
const STATE = {
  OUT_FOR_DELIVERY: 'ofd', ATTEMPTED_DELIVERY: 'attempted', NOT_DELIVERED: 'notdelivered', DELIVERED: 'delivered',
  READY_FOR_PICKUP: 'pickup', PICKED_UP: 'pickedup',
};
const MOVING = ['IN_TRANSIT', 'CARRIER_PICKED_UP', 'DELAYED'];
const EVENT_TITLE = {
  CARRIER_PICKED_UP: 'Picked up by courier', IN_TRANSIT: 'In transit', DELAYED: 'Delayed', OUT_FOR_DELIVERY: 'Out for delivery',
  ATTEMPTED_DELIVERY: 'Delivery attempted', DELIVERED: 'Delivered', READY_FOR_PICKUP: 'Ready for pickup',
};
const DONE = ['delivered', 'pickedup'];

/** Parcels that are really on their way: cancelled and failed fulfillments and voided labels are left out. */
function activeFulfillments(order) {
  return ((order && order.fulfillments) || [])
    .filter((f) => f && !['CANCELLED', 'ERROR', 'FAILURE'].includes(f.status) && !['CANCELED', 'LABEL_VOIDED'].includes(f.displayStatus))
    .sort((a, b) => (asDate(a.createdAt) || 0) - (asDate(b.createdAt) || 0));
}
const eventsOf = (f) => ((f.events && f.events.nodes) || []).filter((e) => e && asDate(e.happenedAt))
  .sort((a, b) => new Date(b.happenedAt) - new Date(a.happenedAt));
function stateOf(f) {
  const latest = eventsOf(f)[0];
  return STATE[f.displayStatus || (latest && latest.status)] || 'shipped';
}

function tracksOf(f) {
  return (f.trackingInfo || []).slice(0, 5).map((t) => {
    const company = /^other$/i.test(line(t && t.company, 60)) ? '' : line(t && t.company, 60);
    return { company, number: line(t && t.number, 60), url: safeLink(t && t.url), button: company ? `Track on ${company}` : 'Track parcel' };
  }).filter((t) => t.company || t.number || t.url);
}

/** Still ahead of us? A date that has passed is not shown as an estimate. */
function estimateOf(f, state, now, tz) {
  const d = asDate(f.estimatedDeliveryAt);
  if (!d || !['shipped', 'ofd'].includes(state)) return '';
  return dayKey(d, tz) >= dayKey(now, tz) ? dayText(d, tz) : '';
}

function parcelView(f, order, now, tz) {
  const state = stateOf(f);
  const events = eventsOf(f);
  const at = (status) => { const e = events.find((x) => x.status === status); return e ? e.happenedAt : null; };
  const tracks = tracksOf(f);
  const history = events.filter((e) => EVENT_TITLE[e.status])
    .map((e) => ({ title: EVENT_TITLE[e.status], place: line(e.city, 60), when: shortWhen(e.happenedAt, tz) }));
  const linkOnly = state === 'shipped' && !history.length && tracks.length > 0 && tracks.every((t) => !t.company && !t.number);

  const done = [['placed', order.createdAt]];
  const next = [];
  if (state === 'pickup') { done.push(['pickup', at('READY_FOR_PICKUP')]); next.push('pickedup'); }
  else if (state === 'pickedup') done.push(['pickedup', f.deliveredAt]);
  else {
    done.push(['shipped', f.createdAt]);
    const out = at('OUT_FOR_DELIVERY');
    if (state === 'ofd' || (state !== 'shipped' && out)) done.push(['ofd', out]);
    if (state === 'attempted') done.push(['attempted', at('ATTEMPTED_DELIVERY')]);
    if (state === 'notdelivered') done.push(['notdelivered', null]);
    if (state === 'delivered') done.push(['delivered', f.deliveredAt || at('DELIVERED')]);
    // Steps still to come only where a courier can report them.
    if (state === 'shipped' && !linkOnly && (tracks.length || history.length)) next.push('ofd', 'delivered');
    if (['ofd', 'attempted'].includes(state)) next.push('delivered');
  }
  return { state, title: TITLE[state], estimate: estimateOf(f, state, now, tz), steps: stepList(done, next, tz), linkOnly, tracks, history, items: [] };
}
function stepList(done, next, tz) {
  return done.map(([key, when]) => ({ key, title: TITLE[key], when: whenText(when, tz), done: true }))
    .concat(next.map((key) => ({ key, title: TITLE[key], when: '', done: false })));
}

/* ---------- money still owed ---------- */

/** Cash on delivery: our own COD order, our tag, or a payment method that says so. */
function isCod(order, cod) {
  return !!cod || (order.tags || []).some((t) => /^(cod|cartncodform)$/i.test(t))
    || (order.paymentGatewayNames || []).some((g) => /\bcash\b(?! app)|\bcod\b/i.test(g));
}
/** A Partial COD order whose product is not on the Shopify order yet (the poller swaps it in within a minute). */
const waitingForEdit = (cod) => !!(cod && cod.shopify && cod.shopify.mode === 'edit' && cod.shopify.status !== 'created');

/** What the shopper still has to pay, as Shopify knows it: the total less any advance. */
function owed(order, cod, set = 'presentmentMoney') {
  if (waitingForEdit(cod)) return Math.max(0, codTotal(cod) - (Number(cod.advance && cod.advance.amount) || 0));
  const m = order.totalOutstandingSet && order.totalOutstandingSet[set];
  return Math.max(0, Number(m && m.amount) || 0);
}

/* ---------- the shopper's view ---------- */

function itemList(order, cod, currency) {
  if (waitingForEdit(cod)) {
    const qty = Math.max(1, Number(cod.quantity) || 1);
    return [{ title: line(cod.productName, 200) || 'Your item', meta: `Qty ${qty}`, price: money(codTotal(cod), currency), image: '' }];
  }
  const cancelled = !!order.cancelledAt;
  const qtyOf = (l) => (cancelled ? l.quantity : l.currentQuantity);
  const all = ((order.lineItems && order.lineItems.nodes) || []).filter((l) => l && qtyOf(l) > 0);
  const real = all.filter((l) => l.title !== ADVANCE_TITLE);
  return (real.length ? real : all).map((l) => {
    const unit = l.discountedUnitPriceAfterAllDiscountsSet && l.discountedUnitPriceAfterAllDiscountsSet.presentmentMoney;
    const sum = Number(unit && unit.amount) * qtyOf(l);
    const option = line(l.variantTitle, 100);
    return {
      title: line(l.title, 200),
      meta: `${option && option !== 'Default Title' ? `${option} · ` : ''}Qty ${qtyOf(l)}`,
      // Shopify's unit price after discounts is rounded: 333.33 × 3 is 1,000.
      price: money(Math.abs(sum - Math.round(sum)) <= 0.01 * qtyOf(l) ? Math.round(sum) : sum, currency),
      image: safeLink(l.image && l.image.url),
    };
  });
}

/**
 * Everything the tracking page shows. parcelItems: { [fulfillmentId]: [{ title, qty }] }, asked only when an
 * order ships in parts. The order's customer, address, email and phone are never read here.
 */
function toShopperView(order, { cod = null, parcelItems = {}, now = new Date(), tz } = {}) {
  const total = (order.cancelledAt && order.totalPriceSet) || order.currentTotalPriceSet || order.totalPriceSet;
  const currency = total && total.presentmentMoney && total.presentmentMoney.currencyCode;
  const cancelled = !!order.cancelledAt;
  // Nothing to ship (a gift card, a download): no parcels, even though Shopify marks it fulfilled.
  const active = cancelled || order.requiresShipping === false ? [] : activeFulfillments(order);
  const parcels = active.map((f) => ({ ...parcelView(f, order, now, tz), items: parcelItems[f.id] || [] }));
  const waiting = !parcels.length ? [] : ((order.lineItems && order.lineItems.nodes) || [])
    .filter((l) => l && l.requiresShipping && l.currentQuantity > 0 && l.unfulfilledQuantity > 0)
    .map((l) => ({ title: line(l.title, 200), qty: l.unfulfilledQuantity }));
  // One parcel, and more to come: what has left is in it.
  if (parcels.length === 1 && waiting.length && !parcels[0].items.length) {
    parcels[0].items = order.lineItems.nodes.map((l) => ({ title: line(l.title, 200), qty: l.currentQuantity - (l.unfulfilledQuantity || 0) }))
      .filter((l) => l.qty > 0 && l.title !== ADVANCE_TITLE);
  }

  let state = 'placed';
  let title = TITLE.placed;
  let steps = [];
  const arrived = parcels.filter((p) => DONE.includes(p.state)).length;
  if (cancelled) {
    state = 'cancelled';
    title = TITLE.cancelled;
    steps = stepList([['placed', order.createdAt], ['cancelled', order.cancelledAt]], [], tz);
  } else if (!parcels.length) {
    steps = stepList([['placed', order.createdAt]], order.requiresShipping === false ? [] : ['shipped', 'ofd', 'delivered'], tz);
  } else {
    const same = parcels.every((p) => p.state === parcels[0].state);
    state = same ? parcels[0].state : 'shipped';
    title = same ? parcels[0].title : arrived ? `${arrived} of ${parcels.length} parcels delivered` : TITLE.shipped;
    if (waiting.length) {
      state = 'shipped';
      title = arrived === parcels.length ? 'Partly delivered' : 'Partly shipped';
    }
    if (parcels.length === 1 && !waiting.length) steps = parcels[0].steps;
  }

  const due = isCod(order, cod) ? owed(order, cod) : 0;
  let cash = null;
  if (cancelled) cash = isCod(order, cod) ? { title: 'Nothing to pay', amount: '' } : null;
  else if (due > 0 && !(DONE.includes(state) || state === 'notdelivered')) cash = { title: 'Keep ready in cash', amount: money(due, currency) };

  const shipping = order.totalShippingPriceSet && order.totalShippingPriceSet.presentmentMoney;
  return {
    name: line(order.name, 40),
    state,
    title,
    estimate: parcels.length === 1 && !waiting.length ? parcels[0].estimate : '',
    cash,
    steps,
    parcels,
    waiting,
    items: itemList(order, cod, currency),
    shipping: !waitingForEdit(cod) && Number(shipping && shipping.amount) > 0 ? money(shipping.amount, currency) : '',
    total: money(waitingForEdit(cod) ? codTotal(cod) : total && total.presentmentMoney && total.presentmentMoney.amount, currency),
  };
}

/* ---------- the seller's list ---------- */

// Most urgent first: an order with several parcels shows the one the seller should look at.
const URGENT = ['notdelivered', 'attempted', 'ofd', 'pickup', 'shipped', 'way', 'pickedup', 'delivered'];
const BADGE = { ...TITLE, way: 'In transit' };

/** One line of the seller's list, or null when nothing is on its way. No customer details. */
function toSellerRow(order, cod, { now = new Date(), tz } = {}) {
  if (order.cancelledAt) return null;
  const active = activeFulfillments(order);
  if (!active.length) return null;
  const states = active.map((f) => {
    const s = stateOf(f);
    return s === 'shipped' && MOVING.includes(f.displayStatus) ? 'way' : s;
  });
  const i = states.reduce((best, s, x) => (URGENT.indexOf(s) < URGENT.indexOf(states[best]) ? x : best), 0);
  const f = active[i];
  const track = tracksOf(f)[0] || null;
  const when = DONE.includes(states[i]) ? f.deliveredAt : f.estimatedDeliveryAt;
  const lines = ((order.lineItems && order.lineItems.nodes) || []).filter((l) => l && l.currentQuantity > 0 && l.title !== ADVANCE_TITLE);
  const m = order.totalOutstandingSet && order.totalOutstandingSet.shopMoney;
  const due = owed(order, cod, 'shopMoney');
  const first = lines[0];
  return {
    id: String(order.legacyResourceId || ''),
    name: line(order.name, 40),
    items: first ? `${line(first.title, 120)}${first.currentQuantity > 1 ? ` × ${first.currentQuantity}` : ''}${lines.length > 1 ? ` + ${lines.length - 1}` : ''}` : '',
    courier: track ? track.company || (track.url ? 'Courier link' : track.number) : '',
    url: track ? track.url : '',
    state: states[i],
    status: BADGE[states[i]],
    date: when ? (dayKey(when, tz) === dayKey(now, tz) ? 'Today' : dayText(when, tz)) : '',
    collect: due <= 0 ? 'Paid' : isCod(order, cod) ? money(due, m && m.currencyCode) : 'Payment pending',
  };
}

/* ---------- a made-up order for the admin's live preview ---------- */

function sampleOrder(now = new Date()) {
  const midnight = dayKey(now, 'Asia/Kolkata') - 5.5 * 3600e3;
  const at = (daysAgo, h, m) => new Date(midnight + ((h - 24 * daysAgo) * 60 + m) * 60e3).toISOString();
  const inr = (n) => ({ presentmentMoney: { amount: String(n), currencyCode: 'INR' } });
  return {
    name: '#1042', number: 1042, createdAt: at(4, 16, 10), cancelledAt: null, requiresShipping: true, tags: ['COD'],
    currentTotalPriceSet: inr(1499), totalOutstandingSet: inr(1499), totalShippingPriceSet: inr(0),
    lineItems: { nodes: [{ title: 'Blue cotton kurta', variantTitle: 'M', quantity: 1, currentQuantity: 1, unfulfilledQuantity: 0, requiresShipping: true, discountedUnitPriceAfterAllDiscountsSet: inr(1499) }] },
    fulfillments: [{
      id: 'sample', status: 'SUCCESS', displayStatus: 'OUT_FOR_DELIVERY', createdAt: at(3, 11, 30), estimatedDeliveryAt: at(0, 18, 0),
      trackingInfo: [{ company: 'Delhivery', number: '1490812355671', url: 'https://www.delhivery.com/' }],
      events: { nodes: [
        { status: 'OUT_FOR_DELIVERY', happenedAt: at(0, 8, 45), city: 'Surat' },
        { status: 'IN_TRANSIT', happenedAt: at(1, 19, 30), city: 'Ahmedabad' },
        { status: 'CARRIER_PICKED_UP', happenedAt: at(3, 18, 5), city: 'Jaipur' },
      ] },
    }],
  };
}

module.exports = {
  DEFAULTS, CORNERS, ADVANCE_TITLE,
  withDefaults, sanitizeSettings,
  parseOrderNumber, lastTen, nameForms, isSameNumber, phoneMatches,
  dayText, whenText, money, safeLink, line,
  activeFulfillments, stateOf, isCod, owed, toShopperView, toSellerRow, sampleOrder,
};
