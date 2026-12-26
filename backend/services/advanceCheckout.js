'use strict';

/**
 * Phase AR9 — the Partial COD advance is paid at Shopify checkout (App Store audit 4.3, rule 1.1.2).
 *
 * start(): the COD form's "Pay advance" order -> a Shopify draft order -> its checkout link.
 *   - Shopify Plus: the product with a Shopify deposit (shop.plan.shopifyPlus, asked at most once a day).
 *   - Other plans, or when Shopify refuses the deposit: one "Advance payment" line. After payment the poller
 *     swaps it for the product (codShopifyOrder.runAdvanceEdit), so the order shows Partially paid and its
 *     balance is the cash to collect.
 *   Nothing is saved as a COD order yet: the details wait in an AdvanceCheckout row.
 * handleAdvanceOrder(): orders/create for that checkout -> the CodOrder, once; seller email and push.
 * cleanupAbandoned(): poller; a checkout left unpaid for a day has its draft order deleted.
 *
 * Phase AR9d: start() also makes sure the store hides Cash on Delivery on these checkouts
 * (services/hideCodCustomization.js, extensions/hide-cod-advance), without waiting for it.
 *
 * Needs write_draft_orders, write_order_edits and write_payment_customizations. Never logs the shopper's details.
 */
const AdvanceCheckout = require('../models/AdvanceCheckout');
const CodOrder = require('../models/CodOrder');
const Store = require('../models/Store');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { refreshStoreCurrency } = require('../utils/storeCurrency');
const cso = require('./codShopifyOrder');
const hideCod = require('./hideCodCustomization');

const ATTR = '_ccf_advance';
const PLAN_TTL_MS = 24 * 3600e3;
const ABANDON_MS = 24 * 3600e3;
const CLEANUP_PER_TICK = 5;
const CLEANUP_TRIES = 3;
const SHOPPER_TIMEOUT_MS = 8000;
// Phase AR9b: the store currency check before the checkout waits at most this long (usually skipped: the form
// asked Shopify a moment ago).
const CURRENCY_TIMEOUT_MS = 2500;
const UNAVAILABLE = 'Part payment is not available right now. Please choose Pay all on delivery.';
// The CodOrder fields kept on the row until the order arrives.
const ORDER_KEYS = ['name', 'phone', 'email', 'address', 'city', 'pincode', 'productName', 'productPrice', 'quantity',
  'tierDiscount', 'discount', 'total', 'phoneVerified', 'productId', 'variantId'];

const PLAN_QUERY = 'query CcfShopPlan { shop { plan { shopifyPlus } } }';
const DRAFT_CREATE = `mutation CcfAdvanceDraft($input: DraftOrderInput!) {
  draftOrderCreate(input: $input) { draftOrder { id invoiceUrl } userErrors { field message } }
}`;
const DRAFT_DELETE = `mutation CcfAdvanceDraftDelete($input: DraftOrderDeleteInput!) {
  draftOrderDelete(input: $input) { deletedId userErrors { field message } }
}`;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const currencyOf = (c) => (/^[A-Z]{3}$/.test(String(c || '')) ? c : 'INR');

/** Shopify Plus? Saved on the store for a day. Shopify not reachable -> the last answer (none = no). */
async function isPlus(store, gql, now = new Date()) {
  const checked = store.shopifyPlusCheckedAt ? new Date(store.shopifyPlusCheckedAt).getTime() : 0;
  if (checked && now.getTime() - checked < PLAN_TTL_MS) return store.shopifyPlus === true;
  try {
    const data = await gql(PLAN_QUERY, {});
    const plus = !!(data && data.shop && data.shop.plan && data.shop.plan.shopifyPlus === true);
    await Store.updateOne({ shopDomain: store.shopDomain }, { $set: { shopifyPlus: plus, shopifyPlusCheckedAt: now } });
    return plus;
  } catch (_) {
    return store.shopifyPlus === true;
  }
}

/** Shopify takes a deposit as 1-99 % of the order. null when the advance does not fit. */
function depositPercent(advance, total) {
  const t = Number(total);
  if (!(t > 0) || !(advance > 0)) return null;
  const pct = Math.round((advance / t) * 10000) / 100;
  return pct >= 1 && pct <= 99 ? pct : null;
}

/**
 * DraftOrderInput for an advance checkout: the AR8 draft (addresses, tags, note; no customer phone or email,
 * phase AR9c) with a free shipping line (the COD form charges no shipping) and the row id as an attribute for
 * orders/create.
 * deposit: the product with Shopify's deposit; otherwise one untaxed "Advance payment" line.
 */
function buildAdvanceInput(data, rowId, { advance, currency, variantGid = null, depositPct = null }) {
  const cur = currencyOf(currency);
  const order = { ...data, _id: rowId, advance: { amount: advance } };
  const input = cso.buildDraftInput(order, { variantGid: depositPct ? variantGid : null, currency: cur });
  input.note = cso.sellerNote(order, cur, { checkout: true });
  input.customAttributes = [{ key: ATTR, value: String(rowId) }];
  input.shippingLine = { title: 'Free shipping', priceWithCurrency: { amount: '0.00', currencyCode: cur } };
  // Phase AR9c: no customer on the draft. A phone or email here links a Shopify customer, and the checkout then
  // accepts only that customer's contact ("Contact info must match..."), so a shopper who left the email blank
  // could not pay. The phone stays on the shipping address; the shopper types their contact at checkout.
  delete input.phone;
  delete input.email;
  if (depositPct) {
    input.deposit = { percentage: depositPct };
  } else {
    input.lineItems = [{
      title: cso.ADVANCE_TITLE,
      originalUnitPriceWithCurrency: { amount: round2(advance).toFixed(2), currencyCode: cur },
      quantity: 1,
      requiresShipping: true,
      taxable: false,
    }];
    delete input.appliedDiscount;
  }
  return input;
}

/** draftOrderCreate, with one retry after dropping the fields Shopify named. -> { id, invoiceUrl } | null */
async function createDraft(gql, input, data, currency) {
  let res = (await gql(DRAFT_CREATE, { input })).draftOrderCreate || {};
  if ((res.userErrors || []).length) {
    const fixed = cso.fixForRetry(input, res.userErrors, data, currency);
    if (!fixed) return null;
    res = (await gql(DRAFT_CREATE, { input: fixed })).draftOrderCreate || {};
  }
  if ((res.userErrors || []).length || !res.draftOrder || !res.draftOrder.invoiceUrl) return null;
  return res.draftOrder;
}

/**
 * The COD form chose "Pay advance". data: the checked CodOrder fields (price from Shopify, discount and total
 * from codOrderMoney). -> { ok: true, url, mode } | { ok: false, status, error }
 */
async function start({ store, data, advance, now = new Date() }) {
  const shop = store.shopDomain;
  let token = null;
  try { token = await refreshAccessTokenIfNeeded(store); } catch (_) { token = null; }
  if (!token) return { ok: false, status: 503, error: UNAVAILABLE };
  // Phase AR9d: Cash on Delivery hidden on this checkout (at most one Shopify check a day; not waited for).
  hideCod.ensureHideCod(store, { now, getToken: async () => token }).catch(() => {});
  // Phase AR9b: the checkout must be in the store's current currency, even if it changed after install.
  const currency = currencyOf(await refreshStoreCurrency(store, async () => token, { timeout: CURRENCY_TIMEOUT_MS }));
  const gql = (q, v) => shopifyGraphQL(shop, token, q, v, { timeout: SHOPPER_TIMEOUT_MS });

  const order = {};
  for (const k of ORDER_KEYS) if (data[k] !== undefined) order[k] = data[k];
  const row = await AdvanceCheckout.create({
    shopDomain: shop, advance, total: data.total, order, phone: String(data.phone || ''), email: String(data.email || ''), createdAt: now,
  });
  try {
    let mode = 'edit';
    let draft = null;
    const pct = depositPercent(advance, data.total);
    const variantGid = /^\d{1,20}$/.test(String(data.variantId || '')) ? `gid://shopify/ProductVariant/${data.variantId}` : null;
    if (pct && variantGid && (await isPlus(store, gql, now))) {
      try {
        draft = await createDraft(gql, buildAdvanceInput(order, row._id, { advance, currency, variantGid, depositPct: pct }), order, currency);
      } catch (_) {
        draft = null; // Shopify refused the deposit: the advance line still works
      }
      if (draft) mode = 'deposit';
    }
    if (!draft) draft = await createDraft(gql, buildAdvanceInput(order, row._id, { advance, currency }), order, currency);
    if (!draft) throw new Error('draft refused');
    await AdvanceCheckout.updateOne({ _id: row._id }, { $set: { mode, draftOrderId: String(draft.id || '') } });
    console.log(`[advance] ${shop}: checkout ${row._id} ready (${mode})`);
    return { ok: true, url: draft.invoiceUrl, mode };
  } catch (err) {
    await AdvanceCheckout.deleteOne({ _id: row._id }).catch(() => {});
    console.error(`[advance] ${shop}: draft order failed (${cso.classify(err)})`);
    return { ok: false, status: 502, error: UNAVAILABLE };
  }
}

/** The AdvanceCheckout id on an orders/create payload, or ''. */
function advanceIdOf(order) {
  const attrs = Array.isArray(order && order.note_attributes) ? order.note_attributes : [];
  const a = attrs.find((x) => x && x.name === ATTR);
  const v = a ? String(a.value || '') : '';
  return /^[a-f0-9]{24}$/.test(v) ? v : '';
}

/**
 * What the shopper paid online: total − outstanding. Cash on Delivery (or another manual method) chosen at
 * checkout leaves it all outstanding -> 0.
 */
function advancePaid(order) {
  const total = Number(order && order.total_price);
  const outstanding = Number(order && order.total_outstanding);
  if (Number.isFinite(total) && order.total_outstanding != null && Number.isFinite(outstanding)) {
    return Math.max(0, round2(total - outstanding));
  }
  return ['paid', 'partially_paid'].includes(order && order.financial_status) && Number.isFinite(total) ? round2(total) : 0;
}

function notifySeller(order) {
  Store.findOne({ shopDomain: order.shopDomain }).select('ownerEmail currencyCode').lean()
    .then((store) => {
      const ownerEmail = (store && store.ownerEmail) || process.env.TEST_OWNER_EMAIL;
      if (ownerEmail) require('../utils/email').sendNewCodOrderEmail(order, ownerEmail, { currency: store && store.currencyCode });
      require('../utils/pushNotification').sendPushToStore(order.shopDomain, '📦 New COD Order', `${order.name} placed a COD order for ${order.productName}`);
    })
    .catch((err) => console.error(`[advance] seller notification failed: ${err.message}`));
}

/**
 * orders/create: an order from an advance checkout becomes its COD order (once, even when Shopify sends the
 * webhook again). -> { held }: true while the order still has to be edited, so orders/create does not send
 * the WhatsApp confirmation for the advance alone. Never throws.
 */
async function handleAdvanceOrder(shopDomain, order, now = new Date()) {
  const id = advanceIdOf(order);
  if (!id) return { held: false };
  const shop = String(shopDomain || '').trim().toLowerCase();
  let claimed = null;
  try {
    claimed = await AdvanceCheckout.findOneAndUpdate(
      { _id: id, shopDomain: shop, usedAt: null },
      { $set: { usedAt: now } },
      { new: false }
    ).lean();
    if (!claimed) {
      const seen = await AdvanceCheckout.findOne({ _id: id, shopDomain: shop }).select('mode').lean();
      return { held: !!seen && seen.mode === 'edit' };
    }
    if (!claimed.order) return { held: false };

    const edit = claimed.mode === 'edit';
    const paid = Math.min(advancePaid(order), Number(claimed.total) || 0);
    const total = Number(order.total_price);
    const doc = await CodOrder.create({
      ...claimed.order,
      shopDomain: shop,
      advance: { amount: paid },
      status: 'pending',
      shopify: {
        status: edit ? 'pending' : 'created',
        mode: claimed.mode,
        draftOrderId: claimed.draftOrderId || '',
        orderId: String(order.admin_graphql_api_id || (order.id != null ? `gid://shopify/Order/${order.id}` : '')),
        orderNumber: order.id != null ? String(order.id) : '',
        orderName: String(order.name || ''),
        total: !edit && Number.isFinite(total) ? total : null,
        attempts: 0,
        nextTryAt: edit ? now : null,
        updatedAt: now,
      },
      createdAt: now,
    });
    if (doc.discount && doc.discount.source === 'code') await require('./orderOffers').usedOnCodForm(shop, doc.discount.code, doc.total, now);
    await AdvanceCheckout.updateOne({ _id: claimed._id }, { $set: { codOrderId: doc._id, order: null, phone: '', email: '' } });
    console.log(`[advance] ${shop}: checkout ${claimed._id} -> COD order ${doc._id} (${claimed.mode}, advance ${paid > 0 ? 'paid' : 'not paid'})`);
    notifySeller(doc);
    return { held: edit };
  } catch (err) {
    // Put the row back so Shopify's retry of the webhook can save the order.
    if (claimed) await AdvanceCheckout.updateOne({ _id: claimed._id, codOrderId: null }, { $set: { usedAt: null } }).catch(() => {});
    console.error(`[advance] orders/create for checkout failed (${err && err.name})`);
    return { held: false };
  }
}

/** Poller: delete the draft orders of advance checkouts left unpaid for a day. -> { deleted, failed } */
async function cleanupAbandoned(now = new Date()) {
  const out = { deleted: 0, failed: 0 };
  const rows = await AdvanceCheckout.find({
    usedAt: null,
    createdAt: { $lte: new Date(now.getTime() - ABANDON_MS) },
    cleanupTries: { $lt: CLEANUP_TRIES },
  }).sort({ createdAt: 1 }).limit(CLEANUP_PER_TICK).lean();
  for (const row of rows) {
    try {
      const store = row.draftOrderId ? await Store.findOne({ shopDomain: row.shopDomain }) : null;
      if (store && store.subscriptionStatus !== 'uninstalled' && store.accessToken) {
        const token = await refreshAccessTokenIfNeeded(store);
        if (!token) throw new Error('no usable access token');
        const res = (await shopifyGraphQL(row.shopDomain, token, DRAFT_DELETE, { input: { id: row.draftOrderId } })).draftOrderDelete || {};
        if ((res.userErrors || []).length) throw new Error('draft not deleted');
      }
      await AdvanceCheckout.deleteOne({ _id: row._id, usedAt: null });
      out.deleted += 1;
    } catch (err) {
      await AdvanceCheckout.updateOne({ _id: row._id }, { $inc: { cleanupTries: 1 } }).catch(() => {});
      console.warn(`[advance] ${row.shopDomain}: unpaid checkout ${row._id} not cleaned up (${cso.classify(err)})`);
      out.failed += 1;
    }
  }
  return out;
}

/** customers/redact: unpaid advance checkouts of this shopper. -> number deleted */
async function redactCustomer(shopDomain, { phone, email } = {}) {
  const or = [];
  if (phone) or.push({ phone: String(phone) });
  if (email) or.push({ email: String(email) }, { email: String(email).toLowerCase() });
  if (!shopDomain || !or.length) return 0;
  const res = await AdvanceCheckout.deleteMany({ shopDomain, $or: or });
  return res.deletedCount || 0;
}

module.exports = {
  start,
  handleAdvanceOrder,
  cleanupAbandoned,
  redactCustomer,
  isPlus,
  depositPercent,
  buildAdvanceInput,
  advanceIdOf,
  advancePaid,
  ATTR,
  UNAVAILABLE,
};
