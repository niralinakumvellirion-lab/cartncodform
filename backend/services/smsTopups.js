'use strict';

/**
 * Phase 179 — SMS packs that early access sellers buy by UPI. The seller says "I have paid"; the owner sees it in
 * /platform (and gets an email), checks the money came, and the SMS are added. One open request per store.
 */
const BetaApp = require('../models/BetaApp');
const CodOtpSettings = require('../models/CodOtpSettings');
const Staff = require('../models/Staff');
const { PACKS, amountOf, extraWay, getUpiId, packsFor } = require('../utils/smsExtra');
const { sendSmsTopupEmail } = require('../utils/email');

const noteOf = (code) => `SMS ${code}`;
const openOf = (app) => ((app && app.smsTopups) || []).find((t) => t.status === 'pending') || null;

/** For the seller's screen: { packs, upiId, note, pending }. */
async function topupInfo(shopDomain) {
  const [app, upiId] = await Promise.all([
    BetaApp.findOne({ shopDomain, active: true }).select('code smsTopups').lean(), getUpiId(),
  ]);
  if (!app) return { packs: [], upiId: '', note: '', pending: null };
  const open = openOf(app);
  const note = noteOf(app.code);
  return {
    packs: open ? [] : await packsFor(upiId, note),
    upiId, note,
    pending: open ? { sms: open.sms, amount: open.amount, at: open.at } : null,
  };
}

/** The seller paid for a pack. -> { ok } | { ok: false, status, error } */
async function requestTopup(store, sms, now = new Date()) {
  if (extraWay(store) !== 'upi') return { ok: false, status: 400, error: 'Extra SMS are not sold this way for your store.' };
  if (!PACKS.includes(sms)) return { ok: false, status: 400, error: 'Choose a pack.' };
  if (!(await getUpiId())) return { ok: false, status: 409, error: 'Extra SMS are not on sale right now.' };
  const amount = amountOf(sms);
  const app = await BetaApp.findOneAndUpdate(
    { shopDomain: store.shopDomain, active: true, smsTopups: { $not: { $elemMatch: { status: 'pending' } } } },
    { $push: { smsTopups: { sms, amount, status: 'pending', at: now } } },
    { projection: 'code' },
  ).lean();
  if (!app) return { ok: false, status: 409, error: 'We are still checking your last payment.' };
  const owners = await Staff.find({ role: 'owner', active: true }).select('email').lean().catch(() => []);
  const to = owners.map((o) => o.email).filter(Boolean);
  if (to.length) await sendSmsTopupEmail(to, { code: app.code, shopName: store.shopName || store.shopDomain, sms, amount });
  return { ok: true };
}

/** The owner's answer. add: the SMS go to the store, once. -> 'added' | 'declined' | null (no open request) */
async function decideTopup(app, topupId, add, by, now = new Date()) {
  const row = ((app && app.smsTopups) || []).find((t) => String(t._id) === String(topupId));
  if (!row) return null;
  const status = add ? 'added' : 'declined';
  const r = await BetaApp.updateOne(
    { _id: app._id, smsTopups: { $elemMatch: { _id: row._id, status: 'pending' } } },
    { $set: { 'smsTopups.$.status': status, 'smsTopups.$.decidedAt': now, 'smsTopups.$.by': by || '' } },
  );
  if (r.modifiedCount !== 1) return null;
  if (add) {
    try {
      await CodOtpSettings.updateOne(
        { shopDomain: app.shopDomain },
        { $inc: { extraLeft: row.sms }, $setOnInsert: { shopDomain: app.shopDomain } },
        { upsert: true },
      );
    } catch (err) { // not added: open again, so the owner can try once more
      await BetaApp.updateOne({ _id: app._id, 'smsTopups._id': row._id }, { $set: { 'smsTopups.$.status': 'pending', 'smsTopups.$.decidedAt': null } });
      throw err;
    }
  }
  return status;
}

module.exports = { topupInfo, requestTopup, decideTopup, openOf, noteOf };
