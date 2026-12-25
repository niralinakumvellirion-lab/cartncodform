'use strict';

/**
 * Phase 180 — the setup guide. The seller says what they want from the app, and gets only the steps for that.
 * Every step saves through the feature's own code, so the feature's page always agrees with the guide. A switch or
 * an amount the seller did not change is not written, so settings made elsewhere stay.
 *
 * Kept in Store.onboarding.guide; picks and ticks from before the current install do not count (a reinstall asks
 * again). "theme" is the app embed: its tick is the older setup step `embed` (utils/onboarding.js).
 */
const Store = require('../models/Store');
const Offer = require('../models/Offer');
const CodOtpSettings = require('../models/CodOtpSettings');
const DiscountConfig = require('../models/DiscountConfig');
const PincodeCheckerConfig = require('../models/PincodeCheckerConfig');
const ReviewSettings = require('../models/ReviewSettings');
const SizeFinderConfig = require('../models/SizeFinderConfig');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const { GOALS, guideOf, picksOf } = require('../utils/onboarding');
const { loadEvents, saveEvents } = require('../utils/automationEvents');
const { isCodOff, setCodOn } = require('../utils/codSwitch');
const { getFeatureStatus } = require('../utils/featureStatus');
const { ensureStoreCurrency } = require('../utils/storeCurrency');
const { refreshAccessTokenIfNeeded } = require('../utils/shopify');
const { sanitizeOffer, findConflict } = require('../utils/offers');
const { toPublicSettings } = require('../utils/reviewSettings');
const fake = require('../utils/fakeOrderCheck');
const otp = require('../utils/codOtp');
const partial = require('../utils/partialCod');
const pincode = require('../utils/pincodeChecker');
const prepaid = require('../utils/prepaidOffer');
const size = require('../utils/sizeFinder');
const { loadOffers } = require('./offers');
const { syncOffers } = require('./offerSync');
const { ensureHideCod } = require('./hideCodCustomization');
const whatsapp = require('./whatsappAutomation');

const OTHER_MAX = 300;
const CART_KEYS = ['cart_abandon', 'checkout_abandon'];
const SIZE_TYPES = size.STORE_TYPES.filter((t) => t !== 'none');
const FIRST_ORDER_PCT = 10;

// Amounts are whole money: ₹99 is a small advance, $99 is not. These currencies use rupee-sized numbers.
const BIG_NUMBERS = ['INR', 'PKR', 'BDT', 'NPR', 'LKR', 'PHP', 'THB', 'JPY', 'KES', 'NGN', 'EGP', 'RUB'];
const MONEY = {
  big: { advance: { min: 49, max: 499, step: 10, first: 99 }, max: { min: 20, max: 300, step: 10, first: 100 } },
  small: { advance: { min: 1, max: 20, step: 1, first: 2 }, max: { min: 1, max: 20, step: 1, first: 5 } },
};
const PERCENT = {
  pct: { min: 1, max: 20, step: 1, first: 5 },
  two: { min: 5, max: 40, step: 1, first: 10 },
  three: { min: 6, max: 50, step: 1, first: 15 },
};

const bad = (message, status = 400) => Object.assign(new Error(message), { status });

/** Slider limits for a store, widened when the saved amount lies outside them. */
function rangesFor(currency, values = {}) {
  const money = BIG_NUMBERS.includes(currency) ? MONEY.big : MONEY.small;
  const out = {};
  for (const [k, r] of Object.entries({ ...PERCENT, ...money })) {
    const v = Number.isFinite(values[k]) ? values[k] : r.first;
    const min = Math.min(r.min, v);
    // A saved amount between two steps: go one by one, so the slider can show it.
    out[k] = { min, max: Math.max(r.max, v), step: (v - min) % r.step ? 1 : r.step };
  }
  return out;
}

// ------------------------------------------------------------------------------------------- picks and ticks
// (reading them: utils/onboarding.js picksOf)

async function writeGuide(store, set) {
  const $set = Object.fromEntries(Object.entries(set).map(([k, v]) => [`onboarding.guide.${k}`, v]));
  await Store.updateOne({ shopDomain: store.shopDomain }, { $set });
  const ob = store.onboarding && store.onboarding.toObject ? store.onboarding.toObject() : store.onboarding || {};
  store.onboarding = { ...ob, guide: { ...guideOf(store), ...set } };
}

const plainText = (v) => String(v == null ? '' : v).replace(/[<>\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, OTHER_MAX);

/** The seller's answer. Unknown goals -> 400. Something must be picked or written. */
async function saveGoals(store, input = {}, now = new Date()) {
  const list = Array.isArray(input.goals) ? input.goals : [];
  if (list.some((g) => !GOALS.includes(g))) throw bad('Pick from the list.');
  const goals = GOALS.filter((g) => list.includes(g));
  const other = plainText(input.other);
  if (!goals.length && !other && input.something !== true) throw bad('Pick at least one.');
  await writeGuide(store, { goals, other, pickedAt: now });
}

/** The guide was finished or skipped: it does not open by itself again. */
async function closeGuide(store, now = new Date()) {
  await writeGuide(store, { closedAt: now });
}

// ---------------------------------------------------------------------------------------- what is on right now

const firstValue = (k, currency) => ({ ...PERCENT, ...(BIG_NUMBERS.includes(currency) ? MONEY.big : MONEY.small) })[k].first;

/** The percent offer for every product with rows for 2 and 3 items: the one the guide edits. */
function guideOffer(offers) {
  const all = (offers || []).filter((o) => o.enabled && (!o.target || o.target.mode !== 'products'));
  const o = all[0] || null;
  if (!o) return { offer: null, own: false };
  const v = o.volume || {};
  const tier = (n) => (v.tiers || []).find((t) => t.minQty === n);
  const simple = (v.discountType || 'percent') === 'percent' && tier(2) && tier(3);
  return simple ? { offer: o, own: false, two: tier(2).percent, three: tier(3).percent } : { offer: o, own: true };
}

/** Everything the steps show and save, read from the features themselves. */
async function readNow(store) {
  const shop = store.shopDomain;
  const [flag, otpNow, otpSaved, adv, events, disc, pre, offers, wa, reviews, pin, sizeDoc] = await Promise.all([
    fake.getSettings(shop), otp.getSettings(shop), CodOtpSettings.exists({ shopDomain: shop }), partial.getSettings(shop),
    loadEvents(shop), DiscountConfig.findOne({ shopDomain: shop }).select('pushDiscount emailDiscount offersMigratedAt quantityTiers').lean(),
    prepaid.getSettings(shop), loadOffers(shop),
    WhatsAppAccount.findOne({ shopDomain: shop }).select('status messages').lean(),
    ReviewSettings.findOne({ shopDomain: shop }).select('enabled').lean(),
    pincode.loadSettings(shop), SizeFinderConfig.findOne({ shopDomain: shop }).lean(),
  ]);
  return { flag, otpNow, otpSaved: !!otpSaved, adv, events, disc, pre, offer: guideOffer(offers), offers, wa, reviews, pin, sizeDoc };
}

const joinOn = (disc) => !!(disc && ((disc.pushDiscount && disc.pushDiscount.enabled) || (disc.emailDiscount && disc.emailDiscount.enabled)));
const joinPct = (disc) => (disc ? Math.max((disc.emailDiscount && disc.emailDiscount.percentage) || 0, (disc.pushDiscount && disc.pushDiscount.percentage) || 0) : 0) || FIRST_ORDER_PCT;
const cartOn = (events) => events.enabled && events.rows.some((r) => r.key === 'cart_abandon' && r.on);

/** The real state as step values. A percent advance is the seller's own: the guide shows no amount for it. */
function realValues(n) {
  const messages = (n.wa && n.wa.status === 'connected' && n.wa.messages) || {};
  const sizes = size.withDefaults(n.sizeDoc);
  return {
    flag: n.flag.enabled, otp: n.otpNow.enabled, adv: n.adv.enabled, advance: n.adv.advanceType === 'percent' && n.adv.enabled ? null : n.adv.value,
    note: cartOn(n.events), join: joinOn(n.disc),
    pct: n.pre.value, max: n.pre.maxDiscount,
    two: n.offer.two, three: n.offer.three,
    order: !!messages.orderConfirmation, cart: !!messages.abandonedCart,
    stars: toPublicSettings(n.reviews).enabled, pin: n.pin.enabled, size: sizes.enabled, sizeType: SIZE_TYPES.includes(sizes.storeType) ? sizes.storeType : '',
  };
}

/** What each switch starts on in a step the seller has not finished: the good choice, or what is on already. */
const START_ON = { fake: ['flag', 'otp'], back: ['note', 'join'], wa: ['order', 'cart'], trust: ['stars', 'pin'] };

/** GET answer: the picks, plus every value the steps show. */
async function getGuide(store) {
  const shop = store.shopDomain;
  await ensureStoreCurrency(store, () => refreshAccessTokenIfNeeded(store));
  const currency = store.currencyCode || 'INR';
  const [n, way, templates, status] = await Promise.all([
    readNow(store),
    otp.quotaOf(store) > 0 ? otp.getSettings(shop).then((s) => otp.otpWay(shop, s, store)).catch(() => null) : null,
    whatsapp.templateSummary(shop), getFeatureStatus(shop),
  ]);
  const picks = picksOf(store);
  const values = realValues(n);
  const can = {
    otp: !!way || values.otp, // a code can really go out (or it is on already, so it can be switched off)
    adv: partial.partialAllowed(store),
    prepaid: prepaid.offerAllowed(store),
    pin: currency === 'INR' || values.pin, // Indian pincodes only
  };
  for (const [step, keys] of Object.entries(START_ON)) {
    if (!picks.done.includes(step)) for (const k of keys) values[k] = can[k] === false ? false : true;
  }
  if (!n.adv.enabled && !picks.done.includes('fake')) values.advance = firstValue('advance', currency);
  if (!n.pre.enabled && !picks.done.includes('prepaid')) { values.pct = firstValue('pct', currency); values.max = firstValue('max', currency); }
  if (values.two === undefined) { values.two = firstValue('two', currency); values.three = firstValue('three', currency); }
  const connected = !!(n.wa && n.wa.status === 'connected');
  const sending = ['orderConfirmation', 'abandonedCart'].filter((k) => connected && n.wa.messages && n.wa.messages[k]);
  return {
    ...picks,
    values,
    can,
    // Set up in a way the guide has no slider for: shown as done, left alone.
    own: { prepaid: n.pre.enabled && n.pre.discountType === 'fixed', more: n.offer.own },
    ranges: rangesFor(currency, values),
    currency,
    joinPct: joinPct(n.disc),
    sizeTypes: SIZE_TYPES,
    codSeen: !!store.codFormSeenAt,
    // Waiting for Meta: the number itself, or every message that is on.
    whatsapp: { connected, waiting: !!(n.wa && n.wa.status === 'in_review') || (sending.length > 0 && !sending.some((k) => templates[k] && templates[k].status === 'APPROVED')) },
    status,
  };
}

// ------------------------------------------------------------------------------------------------------ saving

const bool = (v, k) => { const x = v[k]; if (typeof x !== 'boolean') throw bad(`${k} must be on or off.`); return x; };
function whole(v, k, min, max) {
  const x = v[k];
  if (!Number.isInteger(x) || x < min || x > max) throw bad(`Choose an amount from ${min} to ${max}.`);
  return x;
}
/** A step's settings through the feature's own check: { ok, settings } | { ok: false, error }. */
function checked(r) {
  if (!r.ok) throw bad(r.error);
  return r.settings;
}

const SAVE = {
  async cod(store) {
    if (store.codFormOff && await isCodOff(store.shopDomain)) await setCodOn(store.shopDomain, true);
  },

  async fake(store, v, n) {
    const shop = store.shopDomain;
    const want = { flag: bool(v, 'flag'), otp: bool(v, 'otp'), adv: bool(v, 'adv') };
    if (want.adv && !n.adv.enabled && !partial.partialAllowed(store)) throw bad('Partial COD is not in your plan.', 402);
    if (want.otp && !n.otpNow.enabled && !otp.quotaOf(store)) throw bad('Phone codes are not in your plan.', 402);
    const own = n.adv.enabled && n.adv.advanceType === 'percent';
    const advance = own ? n.adv.value : want.adv ? whole(v, 'advance', 1, 100000) : n.adv.value;

    if (want.flag !== n.flag.enabled) await fake.saveSettings(shop, checked(fake.sanitizeSettings({ ...n.flag, enabled: want.flag })));
    if (want.otp !== n.otpNow.enabled) {
      // First time on: every order gets a code, as the switch says. A rule chosen earlier stays.
      await otp.saveSettings(shop, { enabled: want.otp, ...(n.otpSaved ? {} : { mode: 'all' }) });
      if (want.otp) await otp.ensureOtpTemplate(shop);
    }
    if (want.adv !== n.adv.enabled || (want.adv && !own && advance !== n.adv.value)) {
      const next = checked(partial.sanitizeSettings({ ...n.adv, enabled: want.adv, ...(own ? {} : { advanceType: 'fixed', value: advance }) }));
      await partial.saveSettings(shop, next);
      if (next.enabled) ensureHideCod(store).catch(() => {}); // hides Cash on Delivery on the advance checkout, not waited for
    }
  },

  async back(store, v, n) {
    const shop = store.shopDomain;
    const note = bool(v, 'note');
    const join = bool(v, 'join');
    if (note !== cartOn(n.events)) {
      // The rows keep the send time the store already has.
      const rows = n.events.rows.filter((r) => CART_KEYS.includes(r.key)).map(({ key, when, minutes }) => ({ key, on: note, when, minutes }));
      await saveEvents(shop, rows, note ? true : undefined);
    }
    if (join !== joinOn(n.disc)) {
      const set = { 'pushDiscount.enabled': join, 'emailDiscount.enabled': join, updatedAt: new Date() };
      if (!n.disc) { set['pushDiscount.percentage'] = FIRST_ORDER_PCT; set['emailDiscount.percentage'] = FIRST_ORDER_PCT; }
      await DiscountConfig.updateOne({ shopDomain: shop }, { $set: set, $setOnInsert: { shopDomain: shop } }, { upsert: true, setDefaultsOnInsert: true });
    }
    if (join) {
      const r = await Store.updateOne({ shopDomain: shop, 'popup.enabled': false }, { $set: { 'popup.enabled': true } });
      // Offers can wait for the popup (utils/tiersNeedDetails.js): the popup page syncs them after this change too.
      if (r.modifiedCount) syncOffers(shop).catch((err) => console.error('[setup-guide] offer sync failed:', err.message));
    }
  },

  async prepaid(store, v, n) {
    if (n.pre.enabled && n.pre.discountType === 'fixed') return; // the seller's own amount
    if (!prepaid.offerAllowed(store)) throw bad('The prepaid offer is not in your plan.', 402);
    const next = checked(prepaid.sanitizeSettings({ ...n.pre, enabled: true, discountType: 'percent', value: whole(v, 'pct', 1, 90), maxDiscount: whole(v, 'max', 1, 100000) }));
    if (!n.pre.enabled || next.value !== n.pre.value || next.maxDiscount !== n.pre.maxDiscount) await prepaid.saveSettings(store.shopDomain, next);
  },

  async more(store, v, n) {
    if (n.offer.own) return; // the seller's own kind of offer
    const shop = store.shopDomain;
    const two = whole(v, 'two', 1, 80);
    const three = whole(v, 'three', 1, 80);
    if (three <= two) throw bad('Buying 3 must save more than buying 2.');
    const cur = n.offer.offer;
    if (cur && n.offer.two === two && n.offer.three === three) return;
    let next;
    try {
      next = cur
        ? sanitizeOffer({ volume: { tiers: cur.volume.tiers.map((t) => (t.minQty === 2 ? { ...t, percent: two } : t.minQty === 3 ? { ...t, percent: three } : t)) } }, cur)
        : sanitizeOffer({ name: freeName(n.offers), enabled: true, volume: { discountType: 'percent', tiers: [{ minQty: 2, percent: two }, { minQty: 3, percent: three }] } }, null);
    } catch (err) {
      throw bad(cur ? 'Your 4th row must save more than this. Change it in Upsell offers.' : err.message);
    }
    if (cur) await Offer.updateOne({ _id: cur._id, shopDomain: shop }, { $set: next });
    else {
      const conflict = findConflict([...n.offers, { ...next, _id: 'new' }], 'new');
      if (conflict) throw bad(conflict);
      await Offer.create({ shopDomain: shop, type: 'volume', ...next });
    }
    // Same as the offers page: a failed sync never fails the save, it shows on that page.
    await syncOffers(shop).catch((err) => console.error('[setup-guide] offer sync failed:', err.message));
  },

  async wa(store, v) {
    const saved = await whatsapp.setMessages(store.shopDomain, { orderConfirmation: bool(v, 'order'), abandonedCart: bool(v, 'cart') });
    if (!saved) throw bad('Connect WhatsApp first.', 409);
  },

  async trust(store, v, n) {
    const shop = store.shopDomain;
    const want = { stars: bool(v, 'stars'), pin: bool(v, 'pin'), size: bool(v, 'size') };
    const now = realValues(n);
    if (want.size && !SIZE_TYPES.includes(v.sizeType)) throw bad('Choose what you sell.');
    const put = (Model, set) => Model.updateOne({ shopDomain: shop }, { $set: { ...set, updatedAt: new Date() }, $setOnInsert: { shopDomain: shop } }, { upsert: true, setDefaultsOnInsert: true });
    if (want.stars !== now.stars) await put(ReviewSettings, { enabled: want.stars });
    if (want.pin !== now.pin) {
      const { enabled, ...settings } = pincode.sanitizeSettings({ ...n.pin, enabled: want.pin }, { dropUnknown: true });
      await put(PincodeCheckerConfig, { enabled, settings });
    }
    if (want.size !== now.size || (want.size && v.sizeType !== now.sizeType)) {
      await put(SizeFinderConfig, size.sanitizeSettings({ ...size.withDefaults(n.sizeDoc), storeType: want.size ? v.sizeType : size.withDefaults(n.sizeDoc).storeType || 'none', enabled: want.size }));
    }
  },
};

/** "Buy more, save more", or with a number when an offer already has that name. */
function freeName(offers) {
  const used = new Set(offers.map((o) => String(o.name || '').trim().toLowerCase()));
  const base = 'Buy more, save more';
  for (let i = 1; ; i += 1) {
    const name = i === 1 ? base : `${base} ${i}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

/** Save one step's switches. finish: also tick the step. */
async function saveStep(store, id, values, { finish = true, now = new Date() } = {}) {
  if (!GOALS.includes(id)) throw bad('Unknown setup step');
  const v = values && typeof values === 'object' && !Array.isArray(values) ? values : {};
  await SAVE[id](store, v, id === 'cod' || id === 'wa' ? null : await readNow(store));
  if (!finish) return;
  const { goals, picked } = picksOf(store);
  const g = guideOf(store);
  const done = (g.done || []).filter((d) => d && d.id !== id && GOALS.includes(d.id)).map((d) => ({ id: d.id, at: d.at }));
  await writeGuide(store, {
    done: [...done, { id, at: now }],
    ...(goals.includes(id) ? {} : { goals: GOALS.filter((x) => x === id || goals.includes(x)), pickedAt: picked ? g.pickedAt : now }),
  });
}

module.exports = { OTHER_MAX, getGuide, saveGoals, saveStep, closeGuide, rangesFor, guideOffer };
