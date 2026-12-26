/**
 * Phase 32 — the Automation page as one list: one row per event.
 *
 * Sending is gated twice (services/brain.js): SignalConfig.enabled (per signal) and
 * AutomationConfig.enabledSignals[type]. The old admin showed them on two pages, so an event could be
 * "on" in one and off in the other. Here a row's on/off writes both, so they always agree.
 *
 * When:
 *   'after' → send soon after it happens, once `minutes` have passed (realtimeTriggers[type] = true)
 *   'best'  → planned in the daily run at the best hour for each customer (realtimeTriggers[type] = false;
 *             for cart/checkout/browse the delay is still the earliest it can go)
 * Only cart, checkout and browse can be sent soon after (routes/events.js schedules those three).
 *
 * The old "Website visit" switch (page_visit) is not read by any sending code, so it is not listed and its
 * stored values are left as they are.
 */
const AutomationConfig = require('../models/AutomationConfig');
const SignalConfig = require('../models/SignalConfig');
const Signal = require('../models/Signal');
const { waysOn } = require('./signalChannels');

const EMAIL_FIRST = new Set(['lapsing', 'winback', 'post_purchase_d3', 'email_capture', 'cod_to_prepaid']);

// Display order = the order customers usually meet them.
const EVENTS = [
  { key: 'cart_abandon', label: 'Cart left behind', desc: 'Added to cart, did not check out.', delayField: 'cartAbandonDelay' },
  { key: 'checkout_abandon', label: 'Checkout left behind', desc: 'Reached checkout, did not order.', delayField: 'checkoutAbandonDelay' },
  { key: 'browse_abandon', label: "Looked, didn't add", desc: 'Viewed a product, added nothing.', delayField: 'browseAbandonDelay' },
  { key: 'high_intent', label: 'Viewed 3 times', desc: 'Same product viewed 3+ times in 7 days, never carted.' },
  { key: 'price_hesitation', label: 'Stopped at the price', desc: 'Stayed on the price, then left without adding.' },
  { key: 'price_drop', label: 'Price dropped', desc: 'A product they viewed got cheaper.' },
  { key: 'back_in_stock', label: 'Back in stock', desc: 'A product they viewed is available again.' },
  { key: 'cod_to_prepaid', label: 'Ordered with COD', desc: 'Nudge a COD buyer to pay online.' },
  { key: 'post_purchase_d3', label: '3 days after buying', desc: 'Care tips and a thank you, no selling.' },
  { key: 'email_capture', label: 'No email yet', desc: 'Push-only visitor at a high-value moment.' },
  { key: 'lapsing', label: 'Away for 21 days', desc: "A buyer who hasn't visited in 21 days." },
  { key: 'winback', label: 'Away for 60 days', desc: "A buyer who hasn't visited in 60 days." },
];
const KEYS = EVENTS.map((e) => e.key);
const BY_KEY = Object.fromEntries(EVENTS.map((e) => [e.key, e]));

const MIN_MINUTES = 1;
const MAX_MINUTES = 7 * 24 * 60;
const DEFAULT_DELAY = { cartAbandonDelay: 60, checkoutAbandonDelay: 60, browseAbandonDelay: 30 };

function channelNote(key, override) {
  const first = override === 'push' || override === 'email' ? override : EMAIL_FIRST.has(key) ? 'email' : 'push';
  return first === 'email' ? 'Email first, push if no email' : 'Push first, email if not subscribed';
}

/** Saved settings → rows. `cfg` may be null (never saved), `signalConfigs` the shop's SignalConfig rows. */
function toRows(cfg, signalConfigs = [], waiting = {}) {
  const sc = Object.fromEntries((signalConfigs || []).map((c) => [c.signalType, c]));
  return EVENTS.map((e) => {
    const on = (cfg?.enabledSignals?.[e.key] !== false) && waysOn(sc[e.key]).length > 0;
    const row = {
      key: e.key,
      label: e.label,
      desc: e.desc,
      on,
      canSendSoon: !!e.delayField,
      when: e.delayField && cfg?.realtimeTriggers?.[e.key] === true ? 'after' : 'best',
      minutes: e.delayField ? (Number(cfg?.[e.delayField]) > 0 ? Number(cfg[e.delayField]) : DEFAULT_DELAY[e.delayField]) : null,
      channel: channelNote(e.key, sc[e.key]?.channelOverride),
      waiting: Number(waiting[e.key]) || 0,
    };
    return row;
  });
}

/**
 * Validate rows from the admin. Unknown keys are ignored; bad values → an error message.
 * @returns {{ rows: object[] } | { error: string }}
 */
function cleanRows(input) {
  if (!Array.isArray(input)) return { error: 'rows must be a list' };
  const rows = [];
  for (const r of input) {
    if (!r || !BY_KEY[r.key]) continue;
    if (typeof r.on !== 'boolean') return { error: `on/off missing for ${r.key}` };
    const e = BY_KEY[r.key];
    const row = { key: r.key, on: r.on };
    if (e.delayField) {
      if (r.when !== 'after' && r.when !== 'best') return { error: `Choose when to send ${e.label}` };
      row.when = r.when;
      if (r.minutes !== undefined && r.minutes !== null) {
        const m = Number(r.minutes);
        if (!Number.isFinite(m) || m < MIN_MINUTES || m > MAX_MINUTES) {
          return { error: `${e.label}: wait between 1 minute and 7 days` };
        }
        row.minutes = Math.round(m);
      }
    }
    rows.push(row);
  }
  return { rows };
}

/** Rows → the AutomationConfig $set (dot paths, so other stored keys such as page_visit are untouched). */
function toAutomationSet(rows, enabled) {
  const set = {};
  if (typeof enabled === 'boolean') set.enabled = enabled;
  for (const r of rows) {
    const e = BY_KEY[r.key];
    set[`enabledSignals.${r.key}`] = r.on;
    if (e.delayField) {
      set[`realtimeTriggers.${r.key}`] = r.when === 'after';
      if (r.minutes) set[e.delayField] = r.minutes;
    }
  }
  return set;
}

async function waitingCounts(shop) {
  const now = new Date();
  const agg = await Signal.aggregate([
    { $match: { shopDomain: shop, expiresAt: { $gt: now } } },
    { $group: { _id: '$type', n: { $sum: 1 } } },
  ]);
  return Object.fromEntries(agg.map((a) => [a._id, a.n]));
}

async function loadEvents(shop) {
  const [cfg, signalConfigs, waiting] = await Promise.all([
    AutomationConfig.findOne({ shopDomain: shop }).lean(),
    SignalConfig.find({ shopDomain: shop }).lean(),
    waitingCounts(shop),
  ]);
  return { enabled: cfg ? cfg.enabled !== false : true, rows: toRows(cfg, signalConfigs, waiting) };
}

async function saveEvents(shop, rows, enabled) {
  const set = toAutomationSet(rows, enabled);
  if (Object.keys(set).length) {
    await AutomationConfig.updateOne({ shopDomain: shop }, { $set: set, $setOnInsert: { shopDomain: shop } }, { upsert: true, runValidators: true });
  }
  if (rows.length) {
    const now = new Date();
    // Phase 184: a message switched on again with every way off would still send nothing: all ways come back.
    const silent = new Set((await SignalConfig.find({ shopDomain: shop, 'offChannels.1': { $exists: true } }).select('signalType').lean()).map((c) => c.signalType));
    await SignalConfig.bulkWrite(rows.map((r) => ({
      updateOne: {
        filter: { shopDomain: shop, signalType: r.key },
        update: { $set: { enabled: r.on, updatedAt: now, ...(r.on && silent.has(r.key) ? { offChannels: [] } : {}) }, $setOnInsert: { shopDomain: shop, signalType: r.key } },
        upsert: true,
      },
    })));
  }
  return loadEvents(shop);
}

module.exports = { EVENTS, KEYS, MIN_MINUTES, MAX_MINUTES, toRows, cleanRows, toAutomationSet, loadEvents, saveEvents, channelNote };
