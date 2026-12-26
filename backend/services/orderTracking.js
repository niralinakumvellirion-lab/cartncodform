'use strict';

/**
 * Phase 144 — Order tracking: reads orders from Shopify for the public tracking page and the seller's list.
 *
 * The tracking page is public, so lookup() is built against guessing:
 *   - an order is shown only when its number AND its phone match (utils/orderTracking)
 *   - every miss gives the same answer after the same steps and at least MISS_MS: a wrong number, a wrong phone
 *     and an order Shopify no longer gives us (older than 60 days) can't be told apart
 *   - misses are counted per order number, per phone and per visitor, and all lookups per shop
 * Nothing about the shopper or the order is logged; errors are short codes.
 */
const crypto = require('crypto');
const CodOrder = require('../models/CodOrder');
const OrderTrackingConfig = require('../models/OrderTrackingConfig');
const OrderTrackingLimit = require('../models/OrderTrackingLimit');
const Store = require('../models/Store');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { shopifyGraphQLPartial } = require('../utils/shopifyGraphQL');
const { PLAN_FIELDS } = require('../utils/plans');
const { hasActivePlan } = require('../utils/planAccess');
const T = require('../utils/orderTracking');

const WINDOW_MS = 15 * 60 * 1000;
// kind -> [most tries, window]. Order, phone and visitor count misses only; shop counts every lookup, so a flood
// can't use up the store's Shopify API allowance (COD orders need it too).
const LIMITS = { order: [5, WINDOW_MS], phone: [10, WINDOW_MS], visitor: [20, WINDOW_MS], shop: [60, 60 * 1000] };
const TOKEN_FIELDS = `shopDomain timezone subscriptionStatus uninstalledAt suspended ${PLAN_FIELDS} `
  + 'accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt';
const COD_FIELDS = 'phone productName productPrice quantity total tierDiscount advance shopify';
const LIST_PAGE = 40;
const FORMAT_TTL_MS = 10 * 60 * 1000;
const HANDLE_TTL_MS = 60 * 60 * 1000;
const settings = { missMs: 900 }; // tests set it to 0

const M = '{ presentmentMoney { amount currencyCode } }';
const HANDLE_QUERY = 'query CcfProductHandle($id: ID!) { product(id: $id) { handle status } }';
const FORMAT_QUERY = 'query CcfTrackFormat { shop { orderNumberFormatPrefix orderNumberFormatSuffix } }';
// No customer { phone }: it needs the read_customers scope, which this app doesn't have.
const FIND_QUERY = `query CcfTrackFind($q: String!) {
  orders(first: 25, reverse: true, sortKey: CREATED_AT, query: $q) {
    nodes { id name number phone shippingAddress { phone } billingAddress { phone } }
  }
}`;
const FIND_LEAN_QUERY = `query CcfTrackFindLean($q: String!) {
  orders(first: 25, reverse: true, sortKey: CREATED_AT, query: $q) { nodes { id name number } }
}`;
const orderQuery = (name, city) => `query ${name}($id: ID!) {
  order(id: $id) {
    id name createdAt cancelledAt requiresShipping tags paymentGatewayNames
    currentTotalPriceSet ${M} totalPriceSet ${M} totalOutstandingSet ${M} totalShippingPriceSet ${M}
    lineItems(first: 50) { nodes {
      title variantTitle quantity currentQuantity unfulfilledQuantity requiresShipping
      discountedUnitPriceAfterAllDiscountsSet ${M} image { url(transform: { maxWidth: 160 }) }
    } }
    fulfillments(first: 10) {
      id status displayStatus createdAt deliveredAt estimatedDeliveryAt
      trackingInfo(first: 5) { company number url }
      events(first: 15, sortKey: HAPPENED_AT, reverse: true) { nodes { status happenedAt${city ? ' city' : ''} } }
    }
  }
}`;
const ORDER_QUERY = orderQuery('CcfTrackOrder', true);
const ORDER_LEAN_QUERY = orderQuery('CcfTrackOrderLean', false);
const PARCELS_QUERY = `query CcfTrackParcels($id: ID!) {
  order(id: $id) { fulfillments(first: 10) { id fulfillmentLineItems(first: 20) { nodes { quantity lineItem { title } } } } }
}`;
const LIST_QUERY = `query CcfTrackList($first: Int!, $after: String, $q: String!) {
  orders(first: $first, after: $after, reverse: true, sortKey: PROCESSED_AT, query: $q) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id legacyResourceId name cancelledAt tags paymentGatewayNames
      totalOutstandingSet { shopMoney { amount currencyCode } }
      lineItems(first: 5) { nodes { title currentQuantity } }
      fulfillments(first: 4) { status displayStatus createdAt deliveredAt estimatedDeliveryAt trackingInfo(first: 1) { company number url } }
    }
  }
}`;
const SHIPPED_SEARCH = 'fulfillment_status:fulfilled OR fulfillment_status:shipped OR fulfillment_status:partial';

/* ---------- settings ---------- */

async function loadSettings(shop) {
  const doc = await OrderTrackingConfig.findOne({ shopDomain: shop }).lean();
  return { settings: T.withDefaults(doc), saved: !!doc };
}
async function saveSettings(shop, clean) {
  const { enabled, ...rest } = clean;
  const doc = await OrderTrackingConfig.findOneAndUpdate(
    { shopDomain: shop },
    { $set: { enabled, settings: rest, updatedAt: new Date() }, $setOnInsert: { shopDomain: shop } },
    { upsert: true, new: true },
  ).lean();
  return T.withDefaults(doc);
}

/** The store when tracking is on and the app may act for it, else null. */
/** evenIfOff: the page behind the button in the store's own order message (phase 182) works without the switch. */
async function liveStore(shop, { evenIfOff = false } = {}) {
  const [{ settings: s }, store] = await Promise.all([loadSettings(shop), Store.findOne({ shopDomain: shop }).select(TOKEN_FIELDS).lean()]);
  if ((!s.enabled && !evenIfOff) || !store || store.suspended || store.uninstalledAt || !hasActivePlan(store)) return null;
  return { store, settings: s };
}

/* ---------- limits ---------- */

function limitKey(shop, kind, value) {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) throw new Error('no_secret');
  return crypto.createHmac('sha256', secret).update(`tracking|${shop}|${kind}|${value}`).digest('hex');
}

/** Counts one try. true = still allowed. One atomic step, so tries sent at the same moment all count. */
async function take(shop, kind, value, now = Date.now()) {
  const [max, windowMs] = LIMITS[kind];
  const open = { $gt: ['$expiresAt', new Date(now)] };
  const update = [{ $set: {
    shopDomain: shop,
    count: { $cond: [open, { $add: ['$count', 1] }, 1] },
    expiresAt: { $cond: [open, '$expiresAt', new Date(now + windowMs)] },
  } }];
  const run = () => OrderTrackingLimit.findOneAndUpdate({ _id: limitKey(shop, kind, value) }, update, { upsert: true, new: true }).lean();
  let row;
  try {
    row = await run();
  } catch (e) {
    if (!e || e.code !== 11000) throw e;
    row = await run(); // two first tries at once: the row exists now
  }
  return row.count <= max;
}
/** The try was not a wrong guess: take it off again. */
function giveBack(shop, tries) {
  return Promise.all(tries.map(([kind, value]) => OrderTrackingLimit.updateOne(
    { _id: limitKey(shop, kind, value), count: { $gt: 0 } }, { $inc: { count: -1 } },
  ))).catch(() => {});
}

/* ---------- reading Shopify ---------- */

const formats = new Map(); // shop -> { at, prefix, suffix }
async function orderFormat(shop, token) {
  const hit = formats.get(shop);
  if (hit && Date.now() - hit.at < FORMAT_TTL_MS) return hit;
  let s;
  try {
    s = (await shopifyGraphQLPartial(shop, token, FORMAT_QUERY)).data.shop || {};
  } catch (_) {
    return { prefix: '#', suffix: '' }; // Shopify's default; asked again next time
  }
  const f = { at: Date.now(), prefix: String(s.orderNumberFormatPrefix || ''), suffix: String(s.orderNumberFormatSuffix || '') };
  if (formats.size > 2000) formats.clear();
  formats.set(shop, f);
  return f;
}

/** The full query, or the lean one when Shopify refuses it as a whole over a field we are not approved for. */
async function readWithFallback(shop, token, full, lean, vars) {
  try {
    return (await shopifyGraphQLPartial(shop, token, full, vars)).data;
  } catch (e) {
    if (e.code !== 'denied') throw e;
    return (await shopifyGraphQLPartial(shop, token, lean, vars)).data;
  }
}

/** Quotes and backslashes can only come from the store's own prefix; what the shopper types never has them. */
const quoted = (v) => `"${String(v).replace(/[\\"]/g, '\\$&')}"`;

/** The order whose number and phone both match, or null. The same calls run whether anything is found or not. */
async function findOrder(shop, token, typed, ten) {
  const format = await orderFormat(shop, token);
  const q = T.nameForms(typed, format).map((n) => `name:${quoted(n)}`).join(' OR ');
  const data = await readWithFallback(shop, token, FIND_QUERY, FIND_LEAN_QUERY, { q });
  const same = ((data.orders && data.orders.nodes) || []).filter((o) => o && T.isSameNumber(o, typed, format));
  const cods = await CodOrder.find({ shopDomain: shop, 'shopify.orderId': { $in: same.map((o) => o.id).concat('none') } }).select(COD_FIELDS).lean();
  for (const order of same) {
    const cod = cods.find((c) => c.shopify.orderId === order.id) || null;
    if (T.phoneMatches(order, cod, ten)) return { id: order.id, cod };
  }
  return null;
}

async function readOrder(shop, token, found, tz) {
  const data = await readWithFallback(shop, token, ORDER_QUERY, ORDER_LEAN_QUERY, { id: found.id });
  if (!data.order) return null;
  const parcelItems = {};
  if (T.activeFulfillments(data.order).length > 1) {
    const more = await shopifyGraphQLPartial(shop, token, PARCELS_QUERY, { id: found.id }).catch(() => null);
    const list = (more && more.data.order && more.data.order.fulfillments) || [];
    list.forEach((f) => {
      parcelItems[f.id] = ((f.fulfillmentLineItems && f.fulfillmentLineItems.nodes) || [])
        .filter((n) => n && n.lineItem && n.lineItem.title !== T.ADVANCE_TITLE)
        .map((n) => ({ title: T.line(n.lineItem.title, 200), qty: n.quantity }));
    });
  }
  return T.toShopperView(data.order, { cod: found.cod, parcelItems, tz });
}

/* ---------- the shopper's lookup ---------- */

const MISS = 'No order from the last 60 days matches this number and phone.';
const BUSY = 'Could not check your order right now. Please try again in a minute.';
const GONE = 'This order can\'t be shown here any more. Orders are shown for 60 days.';
const LOCKED = 'Too many tries. Please wait 15 minutes and try again.';
const wait = (ms) => (ms > 0 ? new Promise((r) => { setTimeout(r, ms); }) : null);

/** -> { status, body } for the page. */
/** Phase 186: the offer that came with this order (services/orderOffers), as a ticket on the page. */
async function withOffer(shop, id, view) {
  if (!view || view.state === 'cancelled') return view;
  const offer = await require('./orderOffers').cardFor(shop, id).catch(() => null);
  return offer ? { ...view, offer } : view;
}

async function lookup(shop, { order: rawOrder, phone: rawPhone }, visitor) {
  const started = Date.now();
  const live = await liveStore(shop);
  if (!live) return { status: 404, body: { ok: false, error: 'off', message: 'Order tracking is not available.' } };

  const typed = T.parseOrderNumber(rawOrder);
  if (!typed) return { status: 400, body: { ok: false, error: 'order', message: 'Enter your order number.' } };
  const ten = T.lastTen(rawPhone);
  if (!ten) return { status: 400, body: { ok: false, error: 'phone', message: 'Enter your 10-digit phone number.' } };

  if (!(await take(shop, 'shop', 'all'))) return { status: 429, body: { ok: false, error: 'busy', message: BUSY } };
  const tries = [['order', typed], ['phone', ten], ['visitor', visitor || 'unknown']];
  const allowed = await Promise.all(tries.map(([kind, value]) => take(shop, kind, value)));
  if (allowed.includes(false)) return { status: 429, body: { ok: false, error: 'locked', message: LOCKED } };

  let view = null;
  try {
    const token = await refreshAccessTokenIfNeeded(live.store);
    if (!token) throw Object.assign(new Error('no_token'), { code: 'token' });
    const found = await findOrder(shop, token, typed, ten);
    if (found) view = await withOffer(shop, found.id, await readOrder(shop, token, found, live.store.timezone));
  } catch (e) {
    await giveBack(shop, tries);
    console.error(`[order-tracking] ${shop}: lookup failed (${e.code || 'error'})`);
    return { status: 503, body: { ok: false, error: 'busy', message: BUSY } };
  }
  if (!view) {
    await wait(settings.missMs - (Date.now() - started));
    return { status: 200, body: { ok: true, found: false, message: MISS } };
  }
  await giveBack(shop, tries);
  return { status: 200, body: { ok: true, found: true, order: view } };
}

/**
 * Phase 182: the order behind "Track order" in the WhatsApp order message. The signed code (utils/orderLink) stands
 * for the number and phone, so nothing is typed. -> { status, body } like lookup.
 */
async function lookupByLink(shop, orderId) {
  const live = await liveStore(shop, { evenIfOff: true });
  if (!live) return { status: 404, body: { ok: false, error: 'off', message: 'Order tracking is not available.' } };
  if (!(await take(shop, 'shop', 'all'))) return { status: 429, body: { ok: false, error: 'busy', message: BUSY } };
  try {
    const token = await refreshAccessTokenIfNeeded(live.store);
    if (!token) throw Object.assign(new Error('no_token'), { code: 'token' });
    const id = `gid://shopify/Order/${orderId}`;
    const cod = await CodOrder.findOne({ shopDomain: shop, 'shopify.orderId': id }).select(COD_FIELDS).lean();
    const view = await withOffer(shop, id, await readOrder(shop, token, { id, cod }, live.store.timezone));
    if (view) return { status: 200, body: { ok: true, found: true, order: view } };
    return { status: 200, body: { ok: true, found: false, error: 'gone', message: GONE } };
  } catch (e) {
    console.error(`[order-tracking] ${shop}: link lookup failed (${e.code || 'error'})`);
    return { status: 503, body: { ok: false, error: 'busy', message: BUSY } };
  }
}

const handles = new Map(); // shop|product id -> { at, handle }
/** Phase 182: the handle of a product for its page address, or null (gone, or Shopify did not answer). */
async function productHandle(shop, productId) {
  const key = `${shop}|${productId}`;
  const hit = handles.get(key);
  if (hit && Date.now() - hit.at < HANDLE_TTL_MS) return hit.handle;
  try {
    const store = await Store.findOne({ shopDomain: shop }).select(TOKEN_FIELDS).lean();
    const token = store && !store.uninstalledAt ? await refreshAccessTokenIfNeeded(store) : null;
    if (!token) return null;
    const { data } = await shopifyGraphQLPartial(shop, token, HANDLE_QUERY, { id: `gid://shopify/Product/${productId}` }, { timeout: 5000 });
    const shown = data.product && !['DRAFT', 'ARCHIVED'].includes(data.product.status);
    const handle = (shown && data.product.handle) || null;
    if (handles.size > 2000) handles.clear();
    handles.set(key, { at: Date.now(), handle });
    return handle;
  } catch (e) {
    console.error(`[order-tracking] ${shop}: product lookup failed (${e.code || 'error'})`);
    return null;
  }
}

/* ---------- the seller's list ---------- */

/** One page of shipped orders, newest first: one Shopify call and one database read, however many rows. */
async function listPage(store, token, after) {
  const shop = store.shopDomain;
  const { data } = await shopifyGraphQLPartial(shop, token, LIST_QUERY, { first: LIST_PAGE, after: after || null, q: SHIPPED_SEARCH }, { timeout: 15000 });
  const nodes = (data.orders && data.orders.nodes) || [];
  const page = (data.orders && data.orders.pageInfo) || {};
  const cods = nodes.length
    ? await CodOrder.find({ shopDomain: shop, 'shopify.orderId': { $in: nodes.map((o) => o.id) } }).select(COD_FIELDS).lean() : [];
  const byId = new Map(cods.map((c) => [c.shopify.orderId, c]));
  return {
    orders: nodes.map((o) => T.toSellerRow(o, byId.get(o.id) || null, { tz: store.timezone })).filter(Boolean),
    next: page.hasNextPage ? page.endCursor : null,
  };
}

/** The seller's next page. A page with only cancelled orders has no rows: look a little further then. */
async function listShipped(store, after) {
  const token = await refreshAccessTokenIfNeeded(store);
  if (!token) throw Object.assign(new Error('no_token'), { code: 'token' });
  let page = await listPage(store, token, after);
  for (let i = 0; i < 2 && !page.orders.length && page.next; i += 1) page = await listPage(store, token, page.next);
  return page;
}

module.exports = { loadSettings, saveSettings, liveStore, lookup, lookupByLink, productHandle, listShipped, LIMITS, _settings: settings, _formats: formats };
