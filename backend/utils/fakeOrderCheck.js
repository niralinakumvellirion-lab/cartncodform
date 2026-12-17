const CodOrder = require('../models/CodOrder');
const FakeOrderSettings = require('../models/FakeOrderSettings');

/**
 * Phase 117 — Fake order check. The seller marks a COD order "Parcel refused" or "Fake order"; a later
 * order from the same phone (last 10 digits) or the same address (cleaned text + pincode) is risky.
 */
const ACTIONS = ['warn', 'online', 'block'];
const FLAGS = ['refused', 'fake'];

const BLOCK_TEXT = 'Cash on delivery is not available for this order. Please pay online.';

function phoneKey(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}

/** "Flat 4, Shanti Nagar," + "380001" -> "flat4shantinagar|380001". Short or redacted addresses give ''. */
function addressKey(address, pincode) {
  const a = String(address || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (a.length < 8 || a === 'redacted') return '';
  const pin = String(pincode || '').replace(/\D/g, '');
  return pin ? `${a}|${pin}` : a;
}

async function getSettings(shopDomain) {
  const s = await FakeOrderSettings.findOne({ shopDomain }).lean();
  return {
    enabled: s ? s.enabled !== false : true,
    action: s && ACTIONS.includes(s.action) ? s.action : 'warn',
  };
}

function sanitizeSettings(input = {}) {
  if (input.action != null && !ACTIONS.includes(input.action)) return { ok: false, error: 'Choose what happens to a risky order.' };
  return { ok: true, settings: { enabled: input.enabled !== false, action: input.action || 'warn' } };
}

async function saveSettings(shopDomain, settings) {
  await FakeOrderSettings.updateOne(
    { shopDomain },
    { $set: { ...settings, updatedAt: new Date() }, $setOnInsert: { shopDomain } },
    { upsert: true },
  );
  return getSettings(shopDomain);
}

/** The flagged orders of a shop, newest first (a seller marks a few, so this stays small). */
function flaggedOrders(shopDomain) {
  return CodOrder.find({ shopDomain, flag: { $in: FLAGS } })
    .select('_id name phone city flag flaggedAt riskPhone riskAddress')
    .sort({ flaggedAt: -1 })
    .limit(2000)
    .lean();
}

/**
 * How many flagged orders match this phone / address, leaving out `excludeId` (the order itself).
 * -> { count, by: 'phone' | 'address' | '' }
 */
function matchRisk(flagged, { phone, address, pincode, excludeId }) {
  const pk = phoneKey(phone);
  const ak = addressKey(address, pincode);
  let byPhone = 0;
  let byAddress = 0;
  for (const f of flagged) {
    if (excludeId && String(f._id) === String(excludeId)) continue;
    if (pk && f.riskPhone === pk) byPhone += 1;
    else if (ak && f.riskAddress === ak) byAddress += 1;
  }
  const count = byPhone + byAddress;
  return { count, by: count ? (byPhone ? 'phone' : 'address') : '' };
}

/** For the COD form: { count, by, action } — action is '' when the check is off or nothing matches. */
async function riskForNewOrder(shopDomain, { phone, address, pincode }) {
  const settings = await getSettings(shopDomain);
  if (!settings.enabled) return { count: 0, by: '', action: '' };
  const flagged = await flaggedOrders(shopDomain);
  const r = matchRisk(flagged, { phone, address, pincode });
  return { ...r, action: r.count ? settings.action : '' };
}

/** Adds `risk: { count, by }` to each order for the admin list (none when the check is off). */
async function withRisk(shopDomain, orders) {
  const settings = await getSettings(shopDomain);
  if (!settings.enabled || !orders.length) return orders;
  const flagged = await flaggedOrders(shopDomain);
  if (!flagged.length) return orders;
  return orders.map((o) => {
    const r = matchRisk(flagged, { phone: o.phone, address: o.address, pincode: o.pincode, excludeId: o._id });
    return r.count ? { ...o, risk: r } : o;
  });
}

/** flag: 'refused' | 'fake' | '' (undo). -> the updated order, or null when it isn't this shop's. */
async function setFlag(shopDomain, orderId, flag) {
  const order = await CodOrder.findOne({ _id: orderId, shopDomain });
  if (!order) return null;
  if (flag) {
    order.flag = flag;
    order.flaggedAt = new Date();
    order.riskPhone = phoneKey(order.phone);
    order.riskAddress = addressKey(order.address, order.pincode);
  } else {
    order.flag = '';
    order.flaggedAt = null;
    order.riskPhone = '';
    order.riskAddress = '';
  }
  await order.save();
  return order.toObject();
}

/** Unblock: `key` is an order id from the flagged list; clears every flag with that order's phone. */
async function unblockPhone(shopDomain, key) {
  if (!/^[a-f0-9]{24}$/.test(String(key))) return 0;
  const one = await CodOrder.findOne({ _id: key, shopDomain, flag: { $in: FLAGS } }).select('riskPhone').lean();
  if (!one) return 0;
  const r = await CodOrder.updateMany(
    one.riskPhone ? { shopDomain, flag: { $in: FLAGS }, riskPhone: one.riskPhone } : { _id: one._id, shopDomain },
    { $set: { flag: '', flaggedAt: null, riskPhone: '', riskAddress: '' } },
  );
  return r.modifiedCount || 0;
}

function maskPhone(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 4 ? `•••••${d.slice(-4)}` : '';
}

/** The flagged list for the admin, one row per phone: { key (an order id), name, phone (masked), city, refused, fake, lastAt }. */
async function flaggedList(shopDomain) {
  const flagged = await flaggedOrders(shopDomain);
  const byKey = new Map();
  for (const f of flagged) {
    const group = f.riskPhone || String(f._id);
    if (!byKey.has(group)) byKey.set(group, { key: String(f._id), name: f.name, phone: maskPhone(f.phone), city: f.city || '', refused: 0, fake: 0, lastAt: f.flaggedAt });
    byKey.get(group)[f.flag] += 1;
  }
  return [...byKey.values()];
}

module.exports = {
  ACTIONS, FLAGS, BLOCK_TEXT,
  phoneKey, addressKey, getSettings, sanitizeSettings, saveSettings,
  matchRisk, riskForNewOrder, withRisk, setFlag, unblockPhone, flaggedList,
};
