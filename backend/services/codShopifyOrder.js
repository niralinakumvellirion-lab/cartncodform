'use strict';

/**
 * Phase AR8 — COD form orders become real Shopify orders (App Store audit 4.4).
 *
 * The COD form saves a CodOrder with shopify.status 'pending'. The poller (server.js, every 30 s) calls
 * processCodShopifyOrders(), which creates a draft order and completes it as payment pending: the order
 * shows in the store's Shopify Orders, stock is committed, and Shopify sends orders/create (which queues
 * the WhatsApp order confirmation for shoppers who agreed to WhatsApp).
 *
 * Needs the write_draft_orders scope. Never logs the shopper's name, phone or address; only a short error
 * code is kept on the CodOrder, never Shopify's message text.
 */
const CodOrder = require('../models/CodOrder');
const Store = require('../models/Store');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { normalizePhone } = require('../utils/phone');
const { lookupPincode } = require('../utils/pincodes');
const { formatMoney, codTotal } = require('../utils/codMoney');

const TAGS = ['COD', 'CartnCodForm'];
// Wait after failed attempt 1..5; after the 5th the order stays 'failed' until the seller taps Try again.
const BACKOFF_MS = [60e3, 5 * 60e3, 30 * 60e3, 2 * 3600e3, 6 * 3600e3];
const MAX_ATTEMPTS = BACKOFF_MS.length;
const PER_TICK = 5;
const STALE_WORKING_MS = 10 * 60e3; // a 'working' row this old was cut off (restart): take it again

// Shopify's India state codes. The pincode list merges Dadra and Nagar Haveli with Daman and Diu, which
// Shopify keeps apart, so that one gets no code.
const STATE_CODES = {
  'Andaman and Nicobar Islands': 'AN', 'Andhra Pradesh': 'AP', 'Arunachal Pradesh': 'AR', Assam: 'AS',
  Bihar: 'BR', Chandigarh: 'CH', Chhattisgarh: 'CG', Delhi: 'DL', Goa: 'GA', Gujarat: 'GJ', Haryana: 'HR',
  'Himachal Pradesh': 'HP', 'Jammu and Kashmir': 'JK', Jharkhand: 'JH', Karnataka: 'KA', Kerala: 'KL',
  Ladakh: 'LA', Lakshadweep: 'LD', 'Madhya Pradesh': 'MP', Maharashtra: 'MH', Manipur: 'MN',
  Meghalaya: 'ML', Mizoram: 'MZ', Nagaland: 'NL', Odisha: 'OR', Puducherry: 'PY', Punjab: 'PB',
  Rajasthan: 'RJ', Sikkim: 'SK', 'Tamil Nadu': 'TN', Telangana: 'TS', Tripura: 'TR', 'Uttar Pradesh': 'UP',
  Uttarakhand: 'UK', 'West Bengal': 'WB',
};

const ORDER_FIELDS = 'id name legacyResourceId totalPriceSet { shopMoney { amount } }';
const DRAFT_CREATE = `mutation CcfCodDraftCreate($input: DraftOrderInput!) {
  draftOrderCreate(input: $input) { draftOrder { id } userErrors { field message } }
}`;
// paymentPending: the order stays unpaid (cash on delivery). Marked deprecated in 2026-10 but still
// served; its listed replacement (payment terms) needs a live test first (audits/phase-ar8-*).
const DRAFT_COMPLETE = `mutation CcfCodDraftComplete($id: ID!) {
  draftOrderComplete(id: $id, paymentPending: true) {
    draftOrder { id order { ${ORDER_FIELDS} } }
    userErrors { field message }
  }
}`;
const DRAFT_QUERY = `query CcfCodDraft($id: ID!) { draftOrder(id: $id) { id order { ${ORDER_FIELDS} } } }`;
const FIRST_VARIANT = `query CcfCodFirstVariant($id: ID!) { product(id: $id) { variants(first: 1) { nodes { id } } } }`;

const digits = (v) => (/^\d{1,20}$/.test(String(v || '')) ? String(v) : '');

function splitName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  // One word: Shopify asks for a last name on addresses, so it goes there.
  if (parts.length <= 1) return { firstName: '', lastName: parts[0] || '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function customLine(order, currency) {
  return {
    title: String(order.productName || 'Cash on delivery order').slice(0, 255),
    originalUnitPriceWithCurrency: { amount: String(Number(order.productPrice) || 0), currencyCode: currency },
    quantity: Math.max(1, Number(order.quantity) || 1),
    requiresShipping: true,
    taxable: true,
  };
}

/** The seller's note on the Shopify order: what to collect and what to check. No shopper details. */
function sellerNote(order, currency) {
  const advance = Number(order.advance && order.advance.amount) || 0;
  const due = Math.max(0, Math.round((codTotal(order) - advance) * 100) / 100);
  const lines = ['Cash on delivery order from the ShopiReachBoost COD form.'];
  lines.push(`Collect ${formatMoney(due, currency)} in cash on delivery.`);
  if (advance > 0) {
    const pay = order.advance.paymentId ? ` (Razorpay payment ${order.advance.paymentId})` : '';
    lines.push(`Advance paid online: ${formatMoney(advance, currency)}${pay}.`);
  }
  if (order.phoneVerified === true) lines.push('Phone verified by OTP.');
  if (order.phoneVerified === false) lines.push('Phone not verified: call before you ship.');
  const td = order.tierDiscount || {};
  if (td.freeGift) lines.push(`Free gift to add: ${td.freeGift}.`);
  if (td.freeShipping) lines.push('Free shipping.');
  return lines.join('\n');
}

/** DraftOrderInput for a CodOrder. variantGid null -> a custom line item with the form's title and price. */
function buildDraftInput(order, { variantGid, currency }) {
  const cur = /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR';
  const qty = Math.max(1, Number(order.quantity) || 1);
  const phone = normalizePhone(order.phone, 'IN');
  const place = lookupPincode(order.pincode) || { city: '', state: '' };
  const { firstName, lastName } = splitName(order.name);
  const street = String(order.address || '').trim();

  const address = { firstName, lastName, address1: street.slice(0, 255), countryCode: 'IN' };
  if (street.length > 255) address.address2 = street.slice(255, 510);
  const city = String(order.city || '').trim() || place.city;
  if (city) address.city = city;
  if (order.pincode) address.zip = String(order.pincode);
  if (STATE_CODES[place.state]) address.provinceCode = STATE_CODES[place.state];
  if (phone) address.phone = phone;
  if (!address.firstName) delete address.firstName;

  const advance = Number(order.advance && order.advance.amount) || 0;
  const input = {
    lineItems: [variantGid ? { variantId: variantGid, quantity: qty } : customLine(order, cur)],
    shippingAddress: address,
    billingAddress: { ...address },
    note: sellerNote(order, cur),
    tags: advance > 0 ? [...TAGS, 'Partial COD'] : [...TAGS],
    customAttributes: [{ key: '_ccf_cod_order', value: String(order._id) }],
  };
  if (phone) input.phone = phone;
  const email = String(order.email || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) input.email = email;

  const d = order.discount || {};
  const off = Math.round((Number(d.amount) || 0) * 100) / 100;
  if (off > 0) {
    input.appliedDiscount = {
      value: off,
      valueType: 'FIXED_AMOUNT',
      title: (d.source === 'code' && d.code ? String(d.code) : 'Quantity discount').slice(0, 255),
    };
  }
  return input;
}

const errorText = (userErrors) => userErrors
  .map((e) => `${Array.isArray(e.field) ? e.field.join('.') : String(e.field || '')} ${String(e.message || '')}`)
  .join(' ')
  .toLowerCase();

/**
 * Shopify refused the draft: drop or fix the fields it named and say so, or null when nothing can be
 * fixed. Phone, state and email are optional; a refused variant becomes a custom line item.
 */
function fixForRetry(input, userErrors, order, currency) {
  const text = errorText(userErrors);
  const next = JSON.parse(JSON.stringify(input));
  const addrs = [next.shippingAddress, next.billingAddress].filter(Boolean);
  let changed = false;
  if (/phone/.test(text)) {
    delete next.phone;
    addrs.forEach((a) => { delete a.phone; });
    changed = true;
  }
  if (/province/.test(text)) {
    addrs.forEach((a) => { delete a.provinceCode; });
    changed = true;
  }
  if (/email/.test(text) && next.email) {
    delete next.email;
    changed = true;
  }
  if (/(variant|lineitems|line item|product)/.test(text) && next.lineItems[0] && next.lineItems[0].variantId) {
    next.lineItems = [customLine(order, /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR')];
    changed = true;
  }
  return changed ? next : null;
}

/** A thrown error -> short code. permission and the like are retried with back-off like the rest. */
function classify(err) {
  const status = err && err.response && err.response.status;
  if (status === 401 || status === 403) return 'permission';
  if (status === 429 || (status >= 500 && status < 600)) return 'network';
  if (status) return 'shopify';
  const msg = String((err && err.message) || '');
  if (/access.?denied|required access|write_draft_orders|not approved to access/i.test(msg)) return 'permission';
  if (/GraphQL error/.test(msg)) return 'shopify';
  if (err && (err.code || /timeout|socket|network/i.test(msg))) return 'network';
  return 'shopify';
}

async function pickVariant(gql, order) {
  const vid = digits(order.variantId);
  if (vid) return `gid://shopify/ProductVariant/${vid}`;
  const pid = digits(order.productId);
  if (!pid) return null;
  try {
    const data = await gql(FIRST_VARIANT, { id: `gid://shopify/Product/${pid}` });
    const node = data && data.product && data.product.variants && data.product.variants.nodes && data.product.variants.nodes[0];
    return node && node.id ? node.id : null;
  } catch (_) {
    return null; // a custom line item still makes the order
  }
}

async function markCreated(order, o, now) {
  const total = o.totalPriceSet && o.totalPriceSet.shopMoney ? Number(o.totalPriceSet.shopMoney.amount) : null;
  await CodOrder.updateOne({ _id: order._id }, {
    $set: {
      'shopify.status': 'created',
      'shopify.orderId': String(o.id || ''),
      'shopify.orderNumber': String(o.legacyResourceId || ''),
      'shopify.orderName': String(o.name || ''),
      'shopify.total': Number.isFinite(total) ? total : null,
      'shopify.error': '',
      'shopify.nextTryAt': null,
      'shopify.updatedAt': now,
    },
  });
  console.log(`[cod-shopify] ${order.shopDomain} order ${order._id}: created ${o.name || ''}`.trim());
  return 'created';
}

async function markFailed(order, code, now) {
  const attempts = Number(order.shopify && order.shopify.attempts) || 1;
  const skipped = code === 'uninstalled';
  const last = skipped || attempts >= MAX_ATTEMPTS;
  await CodOrder.updateOne({ _id: order._id }, {
    $set: {
      'shopify.status': skipped ? 'skipped' : 'failed',
      'shopify.error': code,
      'shopify.nextTryAt': last ? null : new Date(now.getTime() + BACKOFF_MS[attempts - 1]),
      'shopify.updatedAt': now,
    },
  });
  console.warn(`[cod-shopify] ${order.shopDomain} order ${order._id}: ${skipped ? 'skipped' : 'failed'} (${code}), attempt ${attempts}${last ? ', no more tries' : ''}`);
  return skipped ? 'skipped' : 'failed';
}

/** One claimed CodOrder -> 'created' | 'failed' | 'skipped'. Never throws. */
async function pushOne(order, now = new Date()) {
  try {
    const shop = order.shopDomain;
    const store = await Store.findOne({ shopDomain: shop });
    if (!store || store.subscriptionStatus === 'uninstalled' || !store.accessToken) return markFailed(order, 'uninstalled', now);
    const currency = store.currencyCode || 'INR';
    const token = await refreshAccessTokenIfNeeded(store);
    if (!token) return markFailed(order, 'permission', now);
    const gql = (q, v) => shopifyGraphQL(shop, token, q, v);

    // A retry after the draft was made: never make a second one.
    let draftId = (order.shopify && order.shopify.draftOrderId) || '';
    if (draftId) {
      const data = await gql(DRAFT_QUERY, { id: draftId });
      const draft = data && data.draftOrder;
      if (draft && draft.order) return markCreated(order, draft.order, now);
      if (!draft) draftId = ''; // the seller deleted the draft: make a new one
    }

    if (!draftId) {
      const variantGid = await pickVariant(gql, order);
      let input = buildDraftInput(order, { variantGid, currency });
      let res = (await gql(DRAFT_CREATE, { input })).draftOrderCreate || {};
      if ((res.userErrors || []).length) {
        const fixed = fixForRetry(input, res.userErrors, order, currency);
        if (fixed) {
          input = fixed;
          res = (await gql(DRAFT_CREATE, { input })).draftOrderCreate || {};
        }
      }
      if ((res.userErrors || []).length || !res.draftOrder) return markFailed(order, 'invalid', now);
      draftId = res.draftOrder.id;
      await CodOrder.updateOne({ _id: order._id }, { $set: { 'shopify.draftOrderId': draftId } });
    }

    const done = (await gql(DRAFT_COMPLETE, { id: draftId })).draftOrderComplete || {};
    const o = done.draftOrder && done.draftOrder.order;
    if (!o) return markFailed(order, (done.userErrors || []).length ? 'invalid' : 'shopify', now);
    return markCreated(order, o, now);
  } catch (err) {
    return markFailed(order, classify(err), now);
  }
}

/** Take the next order that is due (pending, a failed one whose wait is over, or a stuck 'working'). */
function claimNext(now) {
  return CodOrder.findOneAndUpdate(
    {
      $or: [
        { 'shopify.status': { $in: ['pending', 'failed'] }, 'shopify.nextTryAt': { $lte: now } },
        { 'shopify.status': 'working', 'shopify.updatedAt': { $lte: new Date(now.getTime() - STALE_WORKING_MS) } },
      ],
    },
    { $set: { 'shopify.status': 'working', 'shopify.updatedAt': now }, $inc: { 'shopify.attempts': 1 } },
    { sort: { 'shopify.nextTryAt': 1 }, new: true }
  ).lean();
}

/** Poller: send up to PER_TICK due COD orders to Shopify. -> { created, failed, skipped } */
async function processCodShopifyOrders(now = new Date()) {
  const out = { created: 0, failed: 0, skipped: 0 };
  for (let i = 0; i < PER_TICK; i += 1) {
    const order = await claimNext(now);
    if (!order) break;
    out[await pushOne(order, now)] += 1;
  }
  return out;
}

/** The seller's Try again: this shop's failed orders go back in line. -> number put back */
async function retryFailed(shopDomain, now = new Date()) {
  const res = await CodOrder.updateMany(
    { shopDomain, 'shopify.status': 'failed' },
    { $set: { 'shopify.status': 'pending', 'shopify.attempts': 0, 'shopify.nextTryAt': now, 'shopify.error': '', 'shopify.updatedAt': now } }
  );
  return res.modifiedCount || 0;
}

/** orders/cancelled: the seller cancelled the Shopify order, so the COD order is cancelled too. */
async function markCancelledFromShopify(shopDomain, orderGid) {
  if (!shopDomain || !/^gid:\/\/shopify\/Order\/\d+$/.test(String(orderGid || ''))) return 0;
  const res = await CodOrder.updateOne(
    { shopDomain, 'shopify.orderId': String(orderGid), status: { $ne: 'cancelled' } },
    { $set: { status: 'cancelled' } }
  );
  return res.modifiedCount || 0;
}

/** orders/create: true for an order this app made from the COD form (tagged CartnCodForm). */
function isCodFormOrder(order) {
  const tags = Array.isArray(order && order.tags) ? order.tags.join(',') : String((order && order.tags) || '');
  return tags.split(',').some((t) => t.trim().toLowerCase() === 'cartncodform');
}

module.exports = {
  processCodShopifyOrders,
  pushOne,
  retryFailed,
  markCancelledFromShopify,
  isCodFormOrder,
  buildDraftInput,
  fixForRetry,
  classify,
  splitName,
  sellerNote,
  STATE_CODES,
  BACKOFF_MS,
  MAX_ATTEMPTS,
};
