'use strict';

/** Phase 144 — made-up Shopify orders and a small stand-in for the Admin API, for the order tracking tests. */

const inr = (n) => ({ presentmentMoney: { amount: Number(n).toFixed(2), currencyCode: 'INR' }, shopMoney: { amount: Number(n).toFixed(2), currencyCode: 'INR' } });
const ago = (days, hours = 0) => new Date(Date.now() - (days * 24 + hours) * 3600e3).toISOString();

const line = (title, price, more = {}) => ({
  title, variantTitle: 'Default Title', quantity: 1, currentQuantity: 1, unfulfilledQuantity: 0, requiresShipping: true,
  discountedUnitPriceAfterAllDiscountsSet: inr(price), image: null, ...more,
});
const parcel = (id, displayStatus, more = {}) => ({
  id: `gid://shopify/Fulfillment/${id}`, status: 'SUCCESS', displayStatus, createdAt: ago(2), deliveredAt: null, estimatedDeliveryAt: null,
  trackingInfo: [{ company: 'Delhivery', number: `14908123${id}`, url: `https://www.delhivery.com/track-v2/package/14908123${id}` }],
  events: { nodes: [] }, fulfillmentLineItems: { nodes: [] }, ...more,
});
const event = (status, happenedAt, city = 'Surat') => ({ status, happenedAt, city, message: 'left with Priya Sharma at gate' });

/** n: the order's number. Every order carries customer details, to prove they never reach the page. */
function order(n, more = {}) {
  const total = more.total === undefined ? 1499 : more.total;
  const owed = more.owed === undefined ? 0 : more.owed;
  const { total: _t, owed: _o, ...rest } = more;
  return {
    id: `gid://shopify/Order/${9000 + n}`, legacyResourceId: String(9000 + n), name: `#${n}`, number: n,
    createdAt: ago(4), cancelledAt: null, requiresShipping: true, tags: [], paymentGatewayNames: ['razorpay'],
    phone: null, email: 'priya@example.com', customer: { displayName: 'Priya Sharma', phone: '+919811111111' },
    shippingAddress: { name: 'Priya Sharma', address1: '12 MG Road', city: 'Pune', zip: '411001', phone: '+91 98765 43210' },
    billingAddress: { name: 'Priya Sharma', address1: '12 MG Road', phone: null },
    currentTotalPriceSet: inr(total), totalPriceSet: inr(total), totalOutstandingSet: inr(owed), totalShippingPriceSet: inr(0),
    lineItems: { nodes: [line('Blue cotton kurta', total, { variantTitle: 'M' })] },
    fulfillments: [], ...rest,
  };
}
const PRIVATE = /Priya|Sharma|MG Road|411001|98765|43210|98111|example\.com|left with/i;

/**
 * axios.post for the Admin API. orders: what the store has. denied: field names Shopify refuses (null + error);
 * deniedAll: refuse the whole query while it asks for a protected field. calls: every query name, in order.
 */
function fakeShopify({ orders = [], prefix = '#', suffix = '', denied = [], deniedAll = false, fail = '', pageSize = 0 } = {}) {
  const calls = [];
  const asked = [];
  const post = async (url, { query, variables }, config) => {
    const name = (/query (\w+)/.exec(query) || [])[1];
    calls.push(name);
    asked.push({ url, name, variables, token: config && config.headers && config.headers['X-Shopify-Access-Token'] });
    if (fail) throw Object.assign(new Error(`Request failed for ${JSON.stringify(variables)}`), { response: { status: 502 } });
    const isAsked = denied.filter((f) => new RegExp(`\\b${f}\\b`).test(query));
    const errors = isAsked.map((f) => ({ message: `This app is not approved to use the ${f} field.`, path: [f] }));
    if (deniedAll && isAsked.length) return { data: { data: null, errors } };
    const strip = (v) => {
      if (Array.isArray(v)) return v.map(strip);
      if (!v || typeof v !== 'object') return v;
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, denied.includes(k) ? null : strip(x)]));
    };
    let data;
    if (name === 'CcfTrackFormat') data = { shop: { orderNumberFormatPrefix: prefix, orderNumberFormatSuffix: suffix } };
    else if (name.startsWith('CcfTrackFind')) {
      // Like the real search: loose. It also returns names that only contain what was asked for.
      const terms = [...variables.q.matchAll(/name:"([^"]*)"/g)].map((m) => m[1].replace(/\W/g, ''));
      data = { orders: { nodes: orders.filter((o) => terms.some((t) => o.name.replace(/\W/g, '').includes(t))) } };
    } else if (name === 'CcfTrackList') {
      const list = orders.filter((o) => o.fulfillments.length);
      const from = Number(variables.after || 0);
      const size = pageSize || variables.first;
      data = { orders: { nodes: list.slice(from, from + size), pageInfo: { hasNextPage: from + size < list.length, endCursor: String(from + size) } } };
    } else data = { order: orders.find((o) => o.id === variables.id) || null };
    return { data: errors.length ? { data: strip(data), errors } : { data: strip(data) } };
  };
  return { post, calls, asked };
}

module.exports = { inr, ago, line, parcel, event, order, fakeShopify, PRIVATE };
