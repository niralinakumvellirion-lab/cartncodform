'use strict';

/**
 * Phase 186 — offers after an order. The seller sets one up on the Automation page (services/offersPage); from then on
 *
 *   start(shop, order)            orders/create: the customer is promised the offer (an OfferGrant)
 *   reached(shop, id, stage)      services/shippingUpdates: the parcel moved, so the offer may open now
 *   processOffers()               poller: opens what is due, reminds halfway, says "ends tomorrow", tidies up
 *   used(shop, order)             orders/create: the code was used. stop(): the order was cancelled or refunded.
 *
 * The code is made in Shopify only when the offer opens: one use, one customer, with its last day. What was promised
 * is kept on the grant, so a later change of the offer never takes it back. One message at a time: WhatsApp when it can
 * go there, else a notification, else an email; the order's own news keeps going out as it always does.
 * Rules and words: utils/orderOffers. Never logs names, phones, codes or order numbers.
 */
const crypto = require('crypto');
const OfferGrant = require('../models/OfferGrant');
const OrderOffer = require('../models/OrderOffer');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const Store = require('../models/Store');
const auto = require('./automaticMessages');
const orderLink = require('../utils/orderLink');
const O = require('../utils/orderOffers');
const T = require('../utils/whatsappTemplates');
const { hasActivePlan } = require('../utils/planAccess');
const { PLAN_FIELDS } = require('../utils/plans');
const { paidByCod } = require('../utils/prepaidOffer');
const { fetchProductImageWithTimeout } = require('../utils/productImage');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { isQuietNow, resolveTz, zonedParts, zonedTimeToUtc } = require('../utils/timezone');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const WAIT_MS = 60 * DAY; // an order that never moves: the promise is dropped after this
const NEWS_MS = 36 * HOUR; // "your order is confirmed" is told at most this long after the order
const AFTER_SHIPPED = { ship: 12 * HOUR, done: 7 * DAY }; // opens by itself this long after shipping, when no courier tells
const MORNING = 11; // the reminder and the last call go out at 11 in the store's time zone
const LIVE = ['waiting', 'opening', 'open'];
const BATCH = 50;
const CLEAN = 10;
// Read by services/hideCodCustomization's function on the discount: it hides Cash on Delivery at checkout.
const PAY_ONLINE = { namespace: 'cartncodform', key: 'pay-online' };

const STORE_FIELDS = `shopDomain shopName currencyCode timezone quietHours caps subscriptionStatus uninstalledAt suspended ${PLAN_FIELDS} `
  + 'accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt';

const ORDER_STATE = 'query CcfOfferOrder($id: ID!) { order(id: $id) { cancelledAt displayFinancialStatus } }';
const CREATE = `mutation CcfOffer($d: DiscountCodeBasicInput!) {
  discountCodeBasicCreate(basicCodeDiscount: $d) { codeDiscountNode { id } userErrors { field message } }
}`;
const CREATE_FREE = `mutation CcfOfferDelivery($d: DiscountCodeFreeShippingInput!) {
  discountCodeFreeShippingCreate(freeShippingCodeDiscount: $d) { codeDiscountNode { id } userErrors { field message } }
}`;
const MARK = `mutation CcfOfferOnline($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message } } }`;
const DELETE = 'mutation CcfOfferOver($id: ID!) { discountCodeDelete(id: $id) { deletedCodeDiscountId userErrors { message } } }';

const lower = (v) => String(v || '').trim().toLowerCase();
const idOf = (order) => (order && /^\d{1,20}$/.test(String(order.id)) ? String(order.id) : null);
const isCod = (order) => paidByCod(order) || require('./codShopifyOrder').isCodFormOrder(order);
const codesOf = (order) => (Array.isArray(order && order.discount_codes) ? order.discount_codes : [])
  .map((d) => String((d && d.code) || '').trim().toUpperCase()).filter(Boolean);
const stepAt = (terms) => O.OPENS[terms.opens];

/* ---------- a new order ---------- */

/** Who gets it: -> 'new' or why not. Never throws. */
async function start(shopDomain, order, now = new Date()) {
  try {
    const shop = lower(shopDomain);
    const orderId = idOf(order);
    if (!shop || !orderId || order.cancelled_at) return 'none';
    const offers = await OrderOffer.find({ shopDomain: shop, enabled: true }).sort({ createdAt: -1 }).lean();
    const offer = offers.length ? O.pickOffer(offers, order, isCod(order)) : null;
    if (!offer) return 'none';
    const [store, sends] = await Promise.all([
      Store.findOne({ shopDomain: shop }).select(STORE_FIELDS).lean(), auto.sendsAutomatically(shop),
    ]);
    if (!sends || !store || store.suspended || !hasActivePlan(store)) return 'off';

    const whatsapp = require('./whatsappAutomation');
    const [phone, profile] = await Promise.all([
      whatsapp.shopperPhone(shop, order), require('./shippingUpdates')._internals.findProfile(shop, order),
    ]);
    const who = [];
    if (profile) who.push({ profileId: profile._id });
    if (phone) who.push({ phone });
    if (!who.length) return 'nobody'; // they asked for no messages, or left nothing to reach them on
    const [same, week] = await Promise.all([
      OfferGrant.exists({ shopDomain: shop, offerId: offer._id, state: { $in: LIVE }, $or: who }),
      OfferGrant.countDocuments({ shopDomain: shop, state: { $ne: 'stopped' }, createdAt: { $gt: new Date(now - 7 * DAY) }, $or: who }),
    ]);
    if (same) return 'has_it';
    if (week >= auto.capsOf(store).offersPerWeek) return 'enough';

    const items = (Array.isArray(order.line_items) ? order.line_items : []).filter((i) => i && i.current_quantity !== 0);
    const shown = { ...order, line_items: items };
    const { give, target, opens, days } = offer;
    await OfferGrant.create({
      shopDomain: shop, offerId: offer._id, orderId, profileId: profile ? profile._id : null, phone: phone || null,
      values: T.orderValues(shown, store, shop), productId: T.cartProductId(shown),
      terms: { give, target, opens, days, text: O.offerText(offer, store.currencyCode), big: O.giveText(give, store.currencyCode), on: O.targetText(target) },
      opensAt: opens === 'now' ? now : null, nextAt: now, createdAt: now,
    });
    return 'new';
  } catch (err) {
    if (err && err.code === 11000) return 'has_it'; // Shopify sent the order again
    console.error(`[offers] start failed for ${shopDomain}: ${err.message}`);
    return 'error';
  }
}

/* ---------- opening ---------- */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const random = (n) => Array.from(crypto.randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join('');

const newCode = (terms, name) => O.codeOf(terms.give, name, random(4));

/** The days of an offer opened now, on the store's own calendar. */
function datesOf(terms, now, timezone) {
  const tz = resolveTz(timezone);
  const p = zonedParts(now, tz);
  const at = (days, h, m = 0) => zonedTimeToUtc(p.y, p.mo, p.d + days, h, m, tz);
  const endsAt = new Date(at(terms.days + 1, 0).getTime() - 1000);
  return {
    endsAt, reminderAt: at(O.halfway(terms.days), MORNING), lastAt: at(terms.days - 1, MORNING),
    lastDay: new Intl.DateTimeFormat('en-IN', { timeZone: tz, day: 'numeric', month: 'long' }).format(endsAt),
  };
}

function discountInput(terms, code, endsAt, now) {
  const base = {
    title: `Offer after an order: ${code}`, code, startsAt: new Date(now.getTime() - MIN).toISOString(), endsAt: endsAt.toISOString(),
    usageLimit: 1, appliesOncePerCustomer: true, context: { all: 'ALL' },
  };
  if (terms.give.kind === 'free') {
    return { ...base, destination: { all: true }, combinesWith: { orderDiscounts: true, productDiscounts: true, shippingDiscounts: false } };
  }
  const { target, give } = terms;
  const one = target.kind === 'product';
  return {
    ...base,
    combinesWith: { orderDiscounts: false, productDiscounts: !one, shippingDiscounts: true },
    customerGets: {
      value: give.kind === 'percent' ? { percentage: give.value / 100 } : { discountAmount: { amount: Number(give.value).toFixed(2), appliesOnEachItem: false } },
      items: one ? { products: { productsToAdd: [`gid://shopify/Product/${target.productId}`] } } : { all: true },
    },
  };
}

/** Makes the code and opens the offer. -> the open grant, or null (stopped, taken by another run, or Shopify said no). */
async function open(grant, store, now, deps) {
  const shop = grant.shopDomain;
  const taken = await OfferGrant.findOneAndUpdate(
    { _id: grant._id, state: 'waiting' }, { $set: { state: 'opening', opensAt: grant.opensAt || now, nextAt: new Date(Number(now) + 10 * MIN) } }, { new: true }
  ).lean();
  if (!taken) return null;
  try {
    const token = await deps.token(store);
    if (!token) throw new Error('no usable access token');
    const { order } = await deps.graphql(shop, token, ORDER_STATE, { id: `gid://shopify/Order/${grant.orderId}` }) || {};
    if (!order || order.cancelledAt || ['REFUNDED', 'VOIDED'].includes(order.displayFinancialStatus)) {
      await finish(taken, 'stopped', 'order_cancelled');
      return null;
    }
    const code = newCode(taken.terms, taken.values && taken.values.customer_name);
    const dates = datesOf(taken.terms, now, store.timezone);
    const free = taken.terms.give.kind === 'free';
    const data = await deps.graphql(shop, token, free ? CREATE_FREE : CREATE, { d: discountInput(taken.terms, code, dates.endsAt, now) });
    const res = (data && (free ? data.discountCodeFreeShippingCreate : data.discountCodeBasicCreate)) || {};
    if ((res.userErrors || []).length || !res.codeDiscountNode) throw new Error((res.userErrors || []).map((e) => e.message).join('; ').slice(0, 200) || 'no discount');
    const discountId = res.codeDiscountNode.id;
    if (taken.terms.target.kind === 'online') {
      await deps.graphql(shop, token, MARK, { m: [{ ownerId: discountId, ...PAY_ONLINE, type: 'boolean', value: 'true' }] })
        .catch((e) => console.warn(`[offers] ${shop}: pay online mark not saved (${String(e.message).slice(0, 120)})`));
    }
    return await OfferGrant.findOneAndUpdate(
      { _id: grant._id, state: 'opening' },
      { $set: { state: 'open', code, discountId, openedAt: now, tries: 0, ...dates, nextAt: dates.reminderAt } }, { new: true }
    ).lean() || (await dropCode(shop, token, discountId, deps), null); // it was stopped meanwhile
  } catch (err) {
    const wait = Math.min(24 * HOUR, 10 * MIN * 2 ** Math.min(8, taken.tries || 0));
    await OfferGrant.updateOne({ _id: grant._id, state: 'opening' }, { $set: { state: 'waiting', nextAt: new Date(Number(now) + wait) }, $inc: { tries: 1 } });
    console.warn(`[offers] ${shop}: an offer could not open yet (${String(err.message).slice(0, 160)})`);
    return null;
  }
}

/**
 * The order got to `stage` (shippingUpdates). Opens the offer when this is its moment. news: the customer is about to
 * be told, so the answer { grant, step, words } makes that message carry the offer; null = the plain message.
 */
async function reached(shopDomain, orderId, stage, { store, now = new Date(), news = true, deps = {} } = {}) {
  const shop = lower(shopDomain);
  let grant = await OfferGrant.findOne({ shopDomain: shop, orderId, state: { $in: LIVE } }).lean();
  if (!grant) return null;
  const at = stepAt(grant.terms);
  if (!grant.shippedAt) {
    const opensAt = AFTER_SHIPPED[grant.terms.opens] ? new Date(Number(now) + AFTER_SHIPPED[grant.terms.opens]) : grant.opensAt;
    grant = { ...grant, shippedAt: now, opensAt: grant.opensAt || opensAt };
    await OfferGrant.updateOne({ _id: grant._id }, { $set: { shippedAt: now, opensAt: grant.opensAt, ...(grant.state === 'waiting' && grant.nextAt > grant.opensAt ? { nextAt: grant.opensAt } : {}) } });
  }
  const opens = grant.state === 'waiting' && O.KEYS.indexOf(stage) >= O.KEYS.indexOf(at);
  if (opens) {
    grant = await open({ ...grant, opensAt: now }, store, now, { ...DEPS, ...deps });
    if (!grant) return null; // the poller tries again; this message goes out without it
  }
  if (!news) {
    if (opens) await say(grant, at, store, now, { late: true });
    return null;
  }
  return (await claim(grant, stage, now)) ? { grant, step: stage, whatsapp: opens && stage === 'delivered' ? 'offer_open' : null } : null;
}

/* ---------- messages ---------- */

/** Takes a step of a grant, once. false: told before, or the seller switched it off. */
async function claim(grant, step, now) {
  const offer = await OrderOffer.findOne({ _id: grant.offerId, shopDomain: grant.shopDomain }).select('off').lean();
  if (offer && (offer.off || []).includes(step)) return false;
  const res = await OfferGrant.updateOne({ _id: grant._id, 'told.step': { $ne: step } }, { $push: { told: { step, way: null, at: now } } });
  return res.modifiedCount === 1;
}
const toldBy = (grant, step, way) => OfferGrant.updateOne({ _id: grant._id, 'told.step': step }, { $set: { 'told.$.way': way } });

const linkOf = (grant) => {
  const code = orderLink.sign({ shop: grant.shopDomain, orderId: grant.orderId, productId: grant.productId });
  return `https://${grant.shopDomain}/apps/cartncodform/${grant.state === 'open' ? 'offer' : 'track'}${code ? `?k=${code}` : ''}`;
};

/** The offer on WhatsApp. -> true when it is on its way. */
async function byWhatsapp(grant, kind, late = false) {
  if (!grant.phone || !grant.values) return false;
  const res = await require('./whatsappAutomation').queueOrderUpdate(grant.shopDomain, kind, {
    orderId: late ? `${grant.orderId}-late` : grant.orderId, phone: grant.phone, // the reminder halfway uses the same words
    productId: (grant.terms.target && grant.terms.target.productId) || grant.productId,
    // The last call starts a line with the offer: "Free delivery on …".
    values: { ...grant.values, offer: kind === 'offer_last' ? grant.terms.text.replace(/^./, (c) => c.toUpperCase()) : grant.terms.text, code: grant.code, last_day: grant.lastDay },
  });
  return res.queued;
}

/** A notification, else an email, with the offer's words (resolved when it goes out). -> the way, or null. */
async function byPushOrEmail(grant, step, now, { late = false } = {}) {
  if (!grant.profileId) return null;
  const shop = grant.shopDomain;
  const profile = await Profile.findOne({ _id: grant.profileId, shopDomain: shop }).select('channels identifiers suppressed').lean();
  if (!profile || profile.suppressed) return null;
  const ids = profile.identifiers || {};
  const channels = profile.channels || {};
  const cartToken = (ids.cartTokens || []).slice(-1)[0] || null;
  const push = channels.push && channels.push.subscribed === true && (cartToken || (ids.pushTokens || []).length);
  const email = (channels.email && channels.email.address) || (ids.emails || []).length;
  if (!push && !email) return null;
  const { target } = grant.terms;
  const productId = (grant.state === 'open' && target.productId) || grant.productId;
  const imageUrl = push && productId ? await fetchProductImageWithTimeout(shop, productId, 3000).catch(() => null) : null;
  const { type, name } = O.STEPS.find((s) => s.key === step);
  await ScheduledJob.create({
    shopDomain: shop, profileId: grant.profileId, signalType: type, channel: push ? 'push' : 'email', cartToken,
    payload: { title: '', body: '', url: linkOf(grant), imageUrl: imageUrl || '', grantId: String(grant._id), late },
    reason: `Offer: ${name}`, status: 'pending', runAt: now, origin: 'automated', stepIndex: 0, ruleId: null,
  }).catch((err) => { if (!err || err.code !== 11000) throw err; }); // the same step of another offer is waiting
  return push ? 'push' : 'email';
}

/** Does the order's own WhatsApp message for this step go out by itself? Only for the numbers on the page. */
async function plainWhatsapp(grant, step) {
  const kind = { placed: 'order_confirmation', shipped: 'order_shipped', arriving: 'order_arriving', delivered: 'order_delivered' }[step];
  return !!(grant.phone && kind && await require('./whatsappAutomation').readyFor(grant.shopDomain, kind).catch(() => null));
}

/** One step from the poller: claimed, then sent on one way. */
async function say(grant, step, store, now, { late = false } = {}) {
  if (!(await claim(grant, step, now))) return null;
  const kind = late ? 'offer_reminder' : { reminder: 'offer_reminder', last: 'offer_last' }[step];
  let way = null;
  if (kind && await byWhatsapp(grant, kind, late)) way = 'whatsapp';
  if (!way) way = await byPushOrEmail(grant, step, now, { late });
  if (!way && !kind && await plainWhatsapp(grant, step)) way = 'whatsapp';
  await toldBy(grant, step, way);
  return way;
}

/** The parcel news with the offer in it (shippingUpdates.tell). -> true when WhatsApp's own shipping message must stay away. */
async function tellWithNews({ grant, step, whatsapp }, now) {
  if (whatsapp && await byWhatsapp(grant, whatsapp)) {
    await toldBy(grant, step, 'whatsapp');
    return true;
  }
  const way = await byPushOrEmail(grant, step, now) || (await plainWhatsapp(grant, step) ? 'whatsapp' : null);
  await toldBy(grant, step, way);
  return false;
}

const grantOf = (job) => (job.payload && job.payload.grantId ? OfferGrant.findOne({ _id: job.payload.grantId, shopDomain: job.shopDomain }).lean() : null);

/** Why a due offer message must not go out: 'offer_over', or null. A last call after the last day says something false. */
async function overReason(job, now = new Date()) {
  const grant = await grantOf(job);
  if (!grant || !LIVE.includes(grant.state)) return 'offer_over';
  return grant.endsAt && grant.endsAt <= now ? 'offer_over' : null;
}
/** The poller skipped or could not send it: the page must not count it as sent. */
const notSent = (job) => (job.payload && job.payload.grantId
  ? OfferGrant.updateOne({ _id: job.payload.grantId, 'told.step': O.stepOf(job.signalType) }, { $set: { 'told.$.way': null } })
  : null);

/** The same for one that waited in the WhatsApp queue. */
const notOnWhatsapp = (row) => {
  const [orderId, late] = row.refId.split('-');
  const steps = { offer_open: ['delivered'], offer_reminder: late ? ['placed', 'shipped', 'delivered'] : ['reminder'], offer_last: ['last'] }[row.kind];
  return OfferGrant.updateOne({ shopDomain: row.shopDomain, orderId, told: { $elemMatch: { step: { $in: steps }, way: 'whatsapp' } } }, { $set: { 'told.$.way': null } });
};

/** The words of an offer message as it goes out: the seller's for this step and way, else ours, filled in. */
async function wordsFor(job, way) {
  const grant = await grantOf(job);
  const step = O.stepOf(job.signalType);
  if (!grant || !step) return { title: '', subject: '', body: '' };
  const offer = await OrderOffer.findOne({ _id: grant.offerId, shopDomain: grant.shopDomain }).select('words opens').lean();
  const late = !!(job.payload && job.payload.late);
  const mine = !late && offer && offer.opens === grant.terms.opens && offer.words && offer.words[step] && offer.words[step][way];
  const w = mine || O.wordsAt(grant.terms.opens, step, way, { late });
  const values = { ...(grant.values || {}), offer: grant.terms.text, code: grant.code, last_day: grant.lastDay };
  const title = O.fill(w.title, values);
  return { title: way === 'push' ? title : '', subject: way === 'email' ? title : '', body: O.fill(w.body, values) };
}

/* ---------- used, stopped, over ---------- */

const dropJobs = (grant) => Promise.all([
  ScheduledJob.updateMany({ shopDomain: grant.shopDomain, status: 'pending', 'payload.grantId': String(grant._id) }, { status: 'cancelled', error: 'offer over' }),
  require('../models/WhatsAppOutbox').updateMany(
    { shopDomain: grant.shopDomain, refId: { $in: [grant.orderId, `${grant.orderId}-late`] }, kind: { $in: ['offer_open', 'offer_reminder', 'offer_last'] }, status: 'queued' },
    { $set: { status: 'skipped', reason: 'offer_over', updatedAt: new Date() } }
  ),
]);

async function finish(grant, state, why, extra = {}) {
  await OfferGrant.updateOne({ _id: grant._id, state: { $in: LIVE } }, { $set: { state, why, nextAt: null, phone: null, values: null, ...extra } });
  await dropJobs(grant);
}

/** orders/create: a code of ours was used. -> number of offers used. Never throws. */
async function used(shopDomain, order, now = new Date()) {
  try {
    const codes = codesOf(order);
    if (!codes.length) return 0;
    const grants = await OfferGrant.find({ shopDomain: lower(shopDomain), code: { $in: codes }, state: { $ne: 'used' } }).lean();
    for (const g of grants) {
      const total = Number(order.current_total_price || order.total_price);
      await OfferGrant.updateOne({ _id: g._id }, {
        $set: {
          state: 'used', usedAt: now, usedOrderId: idOf(order), orderTotal: Number.isFinite(total) ? total : null, paidOnline: !isCod(order),
          nextAt: null, phone: null, values: null, cleanedAt: now, // Shopify counts the use itself
        },
      });
      await dropJobs(g);
    }
    return grants.length;
  } catch (err) {
    console.error(`[offers] use not saved for ${shopDomain}: ${err.message}`);
    return 0;
  }
}

/** The COD form placed an order with the code: Shopify doesn't know, so the poller takes the code out. Never throws. */
async function usedOnCodForm(shopDomain, code, total, now = new Date()) {
  try {
    const grant = await OfferGrant.findOneAndUpdate(
      { shopDomain: lower(shopDomain), code: String(code || '').toUpperCase(), state: 'open' },
      { $set: { state: 'used', usedAt: now, orderTotal: Number(total) || null, paidOnline: false, nextAt: null, phone: null, values: null } }
    ).lean();
    if (grant) await dropJobs(grant);
    return !!grant;
  } catch (err) {
    console.error(`[offers] COD form use not saved for ${shopDomain}: ${err.message}`);
    return false;
  }
}

/** The order was cancelled or refunded, so its offer stops. Never throws. */
async function stop(shopDomain, orderId, why = 'order_cancelled') {
  try {
    const grant = orderId ? await OfferGrant.findOne({ shopDomain: lower(shopDomain), orderId: String(orderId), state: { $in: LIVE } }).lean() : null;
    if (grant) await finish(grant, 'stopped', why);
    return !!grant;
  } catch (err) {
    console.error(`[offers] stop failed for ${shopDomain}: ${err.message}`);
    return false;
  }
}

/** customers/redact: nothing that points to this person stays; a code they still had is taken out by the poller. */
async function redactCustomer(shopDomain, { phones = [], profileIds = [] } = {}) {
  const or = [...(phones.length ? [{ phone: { $in: phones } }] : []), ...(profileIds.length ? [{ profileId: { $in: profileIds } }] : [])];
  if (!or.length) return 0;
  const rows = await OfferGrant.find({ shopDomain: lower(shopDomain), $or: or }).select('state orderId shopDomain').lean();
  for (const g of rows) {
    if (LIVE.includes(g.state)) await finish(g, 'stopped', 'redacted');
    await OfferGrant.updateOne({ _id: g._id }, { $set: { orderId: `redacted-${g._id}`, usedOrderId: null, profileId: null, phone: null, values: null, code: null } });
  }
  return rows.length;
}

async function dropCode(shop, token, discountId, deps) {
  const res = ((await deps.graphql(shop, token, DELETE, { id: discountId })) || {}).discountCodeDelete || {};
  const errs = (res.userErrors || []).map((e) => e.message).join('; ');
  if (errs && !/not (exist|found)|could not find/i.test(errs)) throw new Error(errs.slice(0, 160));
}

/** Codes nobody can use any more are taken out of the seller's Shopify discounts. One try each. */
async function tidyUp(now, deps) {
  const rows = await OfferGrant.find({ state: { $in: ['used', 'ended', 'stopped'] }, discountId: { $ne: null }, cleanedAt: null }).limit(CLEAN).lean();
  for (const g of rows) {
    await OfferGrant.updateOne({ _id: g._id }, { $set: { cleanedAt: now } });
    try {
      const store = await Store.findOne({ shopDomain: g.shopDomain });
      const token = store && store.subscriptionStatus !== 'uninstalled' && store.accessToken ? await deps.token(store) : null;
      if (token) await dropCode(g.shopDomain, token, g.discountId, deps);
    } catch (err) {
      console.warn(`[offers] ${g.shopDomain}: an old code is still there (${String(err.message).slice(0, 160)})`);
    }
  }
}

/* ---------- the poller ---------- */

const DEPS = { graphql: shopifyGraphQL, token: refreshAccessTokenIfNeeded, isQuietNow };
const nextOf = (g, now) => [g.reminderAt, g.lastAt, g.endsAt].filter((d) => d && d > now).sort((a, b) => a - b)[0] || g.endsAt;

async function step(grant, store, now, deps) {
  let g = grant;
  if (g.state === 'waiting') {
    if (now - g.createdAt > WAIT_MS) return finish(g, 'ended', 'never_arrived');
    if (g.opensAt && g.opensAt <= now) {
      g = await open(g, store, now, deps);
      if (!g) return null;
      return say(g, stepAt(g.terms), store, now, { late: g.terms.opens !== 'now' });
    }
    await OfferGrant.updateOne({ _id: g._id, state: 'waiting' }, { $set: { nextAt: g.opensAt || new Date(Number(g.createdAt) + WAIT_MS + HOUR) } });
    return now - g.createdAt < NEWS_MS ? say(g, 'placed', store, now) : null;
  }
  if (g.endsAt <= now) return finish(g, 'ended', 'last_day_over');
  await OfferGrant.updateOne({ _id: g._id, state: 'open' }, { $set: { nextAt: nextOf(g, now) } });
  if (g.lastAt <= now) return say(g, 'last', store, now);
  return g.reminderAt <= now ? say(g, 'reminder', store, now) : null;
}

async function processOffers(now = new Date(), overrides = {}) {
  const deps = { ...DEPS, ...overrides };
  // A run that died while making a code: try again.
  await OfferGrant.updateMany({ state: 'opening', nextAt: { $lte: now } }, { $set: { state: 'waiting' } });
  const due = await OfferGrant.find({ state: { $in: ['waiting', 'open'] }, nextAt: { $lte: now } }).sort({ nextAt: 1 }).limit(BATCH).lean();
  const later = (rows, ms) => OfferGrant.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { nextAt: new Date(Number(now) + ms) } });
  let done = 0;
  for (const shop of new Set(due.map((g) => g.shopDomain))) {
    const rows = due.filter((g) => g.shopDomain === shop);
    const store = await Store.findOne({ shopDomain: shop }).select(STORE_FIELDS).lean();
    if (!store || store.suspended || !hasActivePlan(store) || !(await auto.sendsAutomatically(shop))) { await later(rows, 6 * HOUR); continue; }
    const [over, live] = [rows.filter((g) => g.endsAt && g.endsAt <= now), rows.filter((g) => !(g.endsAt && g.endsAt <= now))];
    for (const g of over) await finish(g, 'ended', 'last_day_over');
    // At night nothing opens or reminds. An offer that opens with the order does, and its message waits in the queue.
    const quiet = live.length > 0 && deps.isQuietNow(store, now);
    const awake = quiet ? live.filter((g) => g.state === 'waiting' && g.terms.opens === 'now') : live;
    if (quiet) await later(live.filter((g) => !awake.includes(g)), 15 * MIN);
    for (const g of awake) {
      try {
        if (await step(g, store, now, deps)) done += 1;
      } catch (err) {
        await later([g], HOUR);
        console.error(`[offers] ${shop}: ${err.message}`);
      }
    }
  }
  await tidyUp(now, deps);
  return done;
}

/* ---------- what the customer sees ---------- */

/** The ticket on the tracking page, or null. */
async function cardFor(shopDomain, orderId, now = new Date()) {
  const g = orderId ? await OfferGrant.findOne({ shopDomain: lower(shopDomain), orderId: String(orderId).split('/').pop(), state: { $in: LIVE } }).lean() : null;
  if (!g || (g.endsAt && g.endsAt <= now)) return null;
  const { give, target, opens, big, on } = g.terms;
  const isOpen = g.state === 'open';
  return {
    open: isOpen, big, on: give.kind === 'free' || target.kind === 'product' ? `on ${on}` : on,
    ...(isOpen ? { code: g.code, lastDay: g.lastDay, url: linkOf(g) } : { opens: opens === 'done' ? 'Opens when this arrives' : opens === 'ship' ? 'Opens when we ship it' : 'Opens in a moment' }),
  };
}

/** "Use my offer": where the button goes. -> { claim, to } or { to } when it is not open. */
async function linkFor(shopDomain, orderId, code, query = '') {
  const g = orderId ? await OfferGrant.findOne({ shopDomain: lower(shopDomain), orderId: String(orderId) }).lean() : null;
  if (g && LIVE.includes(g.state) && g.state !== 'open') return { to: `/apps/cartncodform/track?k=${encodeURIComponent(code)}${query ? `&${query}` : ''}` };
  if (!g || g.state !== 'open' || g.endsAt <= new Date()) return { to: '/' };
  const { give, target } = g.terms;
  const page = target.kind === 'product' && target.handle ? `/products/${encodeURIComponent(target.handle)}` : '/';
  const to = `/discount/${encodeURIComponent(g.code)}?redirect=${encodeURIComponent(page + (query ? `?${query}` : ''))}`;
  // The COD form reads this: it takes the code itself, because Shopify's own checkout isn't used there.
  const onForm = give.kind !== 'free' && target.kind !== 'online';
  return {
    to,
    ...(onForm ? { claim: { code: g.code, ...(give.kind === 'percent' ? { pct: give.value } : { amt: give.value }), ...(target.productId ? { pid: target.productId } : {}), exp: g.endsAt.getTime() } } : {}),
  };
}

/** For the COD form. -> null (not our code), { refused: true }, or { percent } / { amount } in store money. */
async function codeOnCodForm(shopDomain, code, productId, now = new Date()) {
  const g = await OfferGrant.findOne({ shopDomain: lower(shopDomain), code: String(code || '').toUpperCase() }).lean();
  if (!g) return null;
  const { give, target } = g.terms;
  const fits = target.kind === 'next' || (target.kind === 'product' && target.productId === String(productId || '').split('/').pop());
  if (g.state !== 'open' || g.endsAt <= now || !fits || give.kind === 'free') return { refused: true };
  return give.kind === 'percent' ? { percent: give.value } : { amount: give.value };
}

module.exports = {
  start, reached, tellWithNews, used, usedOnCodForm, stop, processOffers, overReason, notSent, notOnWhatsapp, wordsFor,
  redactCustomer, cardFor, linkFor, codeOnCodForm, PAY_ONLINE, LIVE,
  _internals: { newCode, datesOf, discountInput, open, say },
};
