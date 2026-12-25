'use strict';

/**
 * Phase 113 — phone OTP on the COD form + the shopper's saved address on the same store.
 * - The seller turns it on (all COD orders, or orders of ₹X and above). SMS are paid by the app: each paid
 *   plan includes `otpPerMonth` codes (utils/plans.js).
 * - A correct code gives a token; the order sends it back so the order is marked "phone verified".
 * - The OTP never blocks an order: no SMS, no code or Skip -> the order goes through as "phone not verified".
 * - The saved address comes back only after a correct code for that phone on that store.
 * Phase W6a — the code goes on WhatsApp, from the seller's own number, when the store's WhatsApp is connected
 *   and its OTP template (AUTHENTICATION, copy-code button) is approved. Meta bills the seller per OTP, so it
 *   does not use the plan's SMS quota; a per-store daily cap protects the seller's bill.
 * Phase W6d — or the shopper sends the code: the form opens WhatsApp (wa.me) to the store's connected number with
 *   "Verify my number: 123456" typed in; the Meta webhook (matchInbound) verifies the row when the message comes
 *   from the typed number, and the form collects the token by polling. We send nothing, so no template, no
 *   messaging limit and no Meta charge. Meta may leave out the sender's number (WhatsApp usernames): no proof then.
 * Phase 178 — SMS comes first; the two WhatsApp ways are the backup: MSG91 not set up or refusing, or the store's
 *   SMS for the month used up.
 * Phase 179 — above the plan's month quota: SMS the store bought (early access), or "keep sending" on the Shopify bill
 *   up to the seller's own limit (utils/smsExtra.js). Then the WhatsApp ways, as before.
 * Never logs phones, codes or addresses.
 */
const crypto = require('crypto');
const QRCode = require('qrcode');
const Store = require('../models/Store');
const CodOtp = require('../models/CodOtp');
const CodOtpInbox = require('../models/CodOtpInbox');
const CodOtpSettings = require('../models/CodOtpSettings');
const SavedAddress = require('../models/SavedAddress');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const { PLANS, tierOf } = require('./plans');
const { checkCodPhone } = require('./codChecks');
const { smsUp, sendOtpSms } = require('./sms');
const { extraWay, smsFor } = require('./smsExtra');
const { recordCharge } = require('../services/smsBilling');
const { COD_OTP, otpComponents } = require('./whatsappTemplates');
const { sendWhatsAppTemplate } = require('../services/whatsappSender');

const CODE_MINUTES = 10;
const RESEND_SECONDS = 30;
const MAX_PER_PHONE_HOUR = 5;
const MAX_TRIES = 5;
const TOKEN_MINUTES = 60;
const IP_LIMIT = 10; // sends per shop + browser IP per hour (stops one visitor using up the plan's SMS)
const WA_DAY_LIMIT = 500; // W6a: WhatsApp OTPs per store per 24 h (Meta bills the seller for each)
// W6d: the shopper sends the code. Receiving is free; these only bound the rows a bot could make.
const IN_OPEN_LIMIT = 200; // open codes per store at once
const IN_DAY_LIMIT = 2000; // codes per store per 24 h
const IN_MAX_MISMATCH = 3; // messages from another number before the code closes
const IN_TEXT = 'Verify my number:';
// W6g: a code message that comes before the form tied its code to a number is held this long, at most this many per
// store (only real WhatsApp messages write it). It also counts when sent up to this long before the row.
const IN_HOLD_MINUTES = 15;
const IN_HOLD_LIMIT = 300;

const DEFAULTS = Object.freeze({ enabled: false, mode: 'above', above: 500 });

function monthKey(now = new Date()) {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function quotaOf(store) {
  return (store && PLANS[tierOf(store)].otpPerMonth) || 0;
}

/** Form body -> { ok, settings } | { ok: false, error }. */
function sanitizeSettings(input = {}) {
  const enabled = input.enabled === true;
  const mode = input.mode === 'all' ? 'all' : 'above';
  const above = Number(input.above);
  if (mode === 'above' && (!Number.isInteger(above) || above < 1 || above > 1000000)) {
    return { ok: false, error: 'Enter an order amount from ₹1 to ₹10,00,000, in whole rupees.' };
  }
  return { ok: true, settings: { enabled, mode, above: mode === 'above' ? above : (Number.isInteger(above) && above > 0 ? above : 500) } };
}

async function getSettings(shopDomain) {
  const s = await CodOtpSettings.findOne({ shopDomain }).lean();
  const thisMonth = !!s && s.usageMonth === monthKey();
  return {
    enabled: !!(s && s.enabled),
    mode: (s && s.mode) || DEFAULTS.mode,
    above: (s && s.above) || DEFAULTS.above,
    used: thisMonth ? s.usageSent || 0 : 0,
    // Phase 179
    extraLeft: (s && s.extraLeft) || 0,
    overOn: !!(s && s.overOn),
    overLimit: (s && s.overLimit) || 300,
    usedOver: thisMonth ? s.usageOver || 0 : 0,
  };
}

async function saveSettings(shopDomain, settings) {
  await CodOtpSettings.updateOne(
    { shopDomain },
    { $set: { ...settings, updatedAt: new Date() }, $setOnInsert: { shopDomain } },
    { upsert: true },
  );
  return getSettings(shopDomain);
}

/** W6a: the store's WhatsApp is connected and Meta approved its OTP template. */
async function whatsappOtpReady(shopDomain) {
  const [account, template] = await Promise.all([
    WhatsAppAccount.exists({ shopDomain, status: 'connected' }),
    WhatsAppTemplate.exists({ shopDomain, key: COD_OTP.key, status: 'APPROVED' }),
  ]);
  return !!(account && template);
}

/** Phase 179: may this store send one more SMS? The plan's, then bought ones, then the Shopify bill. */
function smsLeft(s, store) {
  const quota = quotaOf(store);
  if (!quota) return false;
  if (s.used < quota || s.extraLeft > 0) return true;
  return s.overOn && extraWay(store) === 'shopify' && s.usedOver < smsFor(s.overLimit);
}

/** The way the code would go, switch aside (W6f: the admin shows it while off too). -> channel | null */
async function otpWay(shopDomain, s, store) {
  if (smsUp() && smsLeft(s, store)) return 'sms';
  if (await whatsappOtpReady(shopDomain)) return 'whatsapp';
  if (await inboundNumber(shopDomain)) return 'whatsapp_in';
  return null;
}

/**
 * For the COD form: { mode, above, channel: 'whatsapp' | 'whatsapp_in' | 'sms' } when OTP is on and can be done,
 * else null. The seller's switch and a plan that includes OTP are needed either way; the month quota counts SMS
 * only. The app picks the way, in this order (phase 178): SMS (MSG91 set up, some left this month), the code on
 * WhatsApp (OTP template approved), the shopper sends the code to the store's WhatsApp (connected, number known), none.
 * Phase 179: "some left" counts the extra SMS too.
 */
async function formBoot(shopDomain) {
  try {
    const s = await getSettings(shopDomain);
    if (!s.enabled) return null;
    const store = await Store.findOne({ shopDomain }).lean();
    if (!quotaOf(store)) return null;
    const channel = await otpWay(shopDomain, s, store);
    if (!channel) return null;
    return { mode: s.mode, above: s.mode === 'above' ? s.above : 0, channel };
  } catch (err) {
    console.warn('[otp] form settings skipped:', err.message);
    return null;
  }
}

/**
 * Takes one SMS. -> the counter it came from: 'usageSent' (this month's plan quota), 'extraLeft' (bought, phase 179),
 * 'usageOver' (goes on the Shopify bill, within the seller's limit), or null when none is left.
 */
async function reserveOne(shopDomain, store, now = new Date()) {
  const quota = quotaOf(store);
  if (!quota) return null;
  const month = monthKey(now);
  const take = async (where, change) => (await CodOtpSettings.updateOne({ shopDomain, enabled: true, ...where }, change)).modifiedCount === 1;
  const fromPlan = () => take({ usageMonth: month, usageSent: { $lt: quota } }, { $inc: { usageSent: 1 } });
  if (await fromPlan()) return 'usageSent';
  if (await take({ usageMonth: { $ne: month } }, { $set: { usageMonth: month, usageSent: 1, usageOver: 0 } })) return 'usageSent';
  if (await fromPlan()) return 'usageSent'; // two codes at once in a new month: the other one started the count
  if (await take({ extraLeft: { $gt: 0 } }, { $inc: { extraLeft: -1 } })) return 'extraLeft';
  if (extraWay(store) !== 'shopify') return null;
  const s = await CodOtpSettings.findOne({ shopDomain }).select('overOn overLimit').lean();
  if (!s || !s.overOn) return null;
  const max = smsFor(s.overLimit);
  return await take({ overOn: true, usageMonth: month, usageOver: { $lt: max } }, { $inc: { usageOver: 1 } }) ? 'usageOver' : null;
}

/** The SMS didn't go out: back to the counter it came from. */
async function giveBack(shopDomain, from) {
  const change = from === 'extraLeft' ? { filter: {}, inc: 1 } : { filter: { [from]: { $gt: 0 } }, inc: -1 };
  await CodOtpSettings.updateOne({ shopDomain, ...change.filter }, { $inc: { [from]: change.inc } }).catch(() => {});
}

function hashCode(shopDomain, phone, code) {
  const secret = process.env.SHOPIFY_API_SECRET || process.env.APP_CREDENTIALS_KEY || 'ccf-otp';
  return crypto.createHmac('sha256', secret).update(`${shopDomain}|${phone}|${code}`).digest('hex');
}

// In-memory per (shop, IP) limit. Good enough for one backend instance; the plan quota is the hard cap.
const ipHits = new Map();
function ipAllowed(shopDomain, ip, now = Date.now()) {
  const key = `${shopDomain}|${ip || '-'}`;
  const list = (ipHits.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (list.length >= IP_LIMIT) { ipHits.set(key, list); return false; }
  list.push(now);
  ipHits.set(key, list);
  if (ipHits.size > 5000) ipHits.clear();
  return true;
}

/** W6a: the code as an authentication template from the seller's number (connection, token and STOP gates). */
async function sendOtpWhatsApp(shopDomain, phone, code) {
  try {
    const r = await sendWhatsAppTemplate({
      shopDomain, to: phone, kind: 'cod_otp',
      template: { name: COD_OTP.name, language: COD_OTP.language, components: otpComponents(code) },
    });
    return !!(r && r.sent);
  } catch (err) {
    console.warn('[otp] WhatsApp send error:', err.message);
    return false;
  }
}

/**
 * W6a: create the OTP template in the seller's WhatsApp Business Account when OTP is on and WhatsApp is
 * connected (Meta then reviews it). `sync` also refreshes template statuses from Meta (at most once a
 * minute). Never throws. -> the template row or null.
 */
async function ensureOtpTemplate(shopDomain, { sync = false } = {}) {
  try {
    const s = await CodOtpSettings.findOne({ shopDomain }).select('enabled').lean();
    if (!s || !s.enabled) return null;
    if (!(await WhatsAppAccount.exists({ shopDomain, status: 'connected' }))) return null;
    const automation = require('../services/whatsappAutomation');
    const row = await automation.ensureTemplate(shopDomain, COD_OTP.key);
    if (sync && row && row.status !== 'APPROVED') await automation.syncTemplates(shopDomain);
    return await WhatsAppTemplate.findOne({ shopDomain, key: COD_OTP.key }).lean();
  } catch (err) {
    console.warn('[otp] WhatsApp OTP template not ready:', err.message);
    return null;
  }
}

/**
 * W6c: the WhatsApp side of the OTP for the admin screen:
 * { connected, number, template: Meta status | NOT_CREATED | CREATE_FAILED, reason }. No PII beyond the
 * seller's own business number.
 */
async function whatsappStatus(shopDomain) {
  const [account, template] = await Promise.all([
    WhatsAppAccount.findOne({ shopDomain, status: 'connected' }).select('displayPhoneNumber').lean(),
    WhatsAppTemplate.findOne({ shopDomain, key: COD_OTP.key }).select('status reason').lean(),
  ]);
  return {
    connected: !!account,
    number: (account && account.displayPhoneNumber) || null,
    template: (template && template.status) || 'NOT_CREATED',
    reason: (template && template.reason) || null,
  };
}

/** Indian mobile only (the SMS route). -> '+91XXXXXXXXXX' or ''. */
function otpPhone(raw) {
  const p = checkCodPhone(raw);
  return p.ok && /^\+91[6-9]\d{9}$/.test(p.phone) ? p.phone : '';
}

/**
 * Sends a code. -> { ok: true, resendIn, channel } | { ok: false, code, error, wait?, channel? }
 * codes: OFF, PHONE, TOO_SOON, TOO_MANY, SMS_FAILED, SEND_FAILED (WhatsApp)
 */
async function sendCode({ shopDomain, phone: rawPhone, ip, now = new Date() }) {
  const phone = otpPhone(rawPhone);
  if (!phone) return { ok: false, code: 'PHONE', error: 'Enter a valid 10-digit Indian mobile number.' };
  const boot = await formBoot(shopDomain);
  if (!boot) return { ok: false, code: 'OFF', error: 'OTP is not available right now. You can place your order without it.' };
  const { channel } = boot;
  // W6e: here the shopper sends the code (startInbound); nothing is sent, and never an SMS.
  if (channel === 'whatsapp_in') return { ok: false, code: 'OFF', channel, error: 'OTP is not available right now. You can place your order without it.' };

  const last = await CodOtp.findOne({ shopDomain, phone }).sort({ createdAt: -1 }).lean();
  if (last) {
    const wait = Math.ceil((last.createdAt.getTime() + RESEND_SECONDS * 1000 - now.getTime()) / 1000);
    if (wait > 0) return { ok: false, code: 'TOO_SOON', wait, error: `Please wait ${wait} seconds to get a new code.` };
  }
  const lastHour = await CodOtp.countDocuments({ shopDomain, phone, createdAt: { $gt: new Date(now.getTime() - 60 * 60 * 1000) } });
  if (lastHour >= MAX_PER_PHONE_HOUR || !ipAllowed(shopDomain, ip, now.getTime())) {
    return { ok: false, code: 'TOO_MANY', error: 'Too many codes asked. You can place your order without the OTP.' };
  }

  let from = null; // phase 179: the counter the SMS came from
  if (channel === 'whatsapp') {
    // Meta bills the seller for each code: cap a store's day so a bot can't run up the bill.
    const today = await CodOtp.countDocuments({ shopDomain, channel: 'whatsapp', createdAt: { $gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } });
    if (today >= WA_DAY_LIMIT) return { ok: false, code: 'TOO_MANY', channel, error: 'Too many codes asked. You can place your order without the OTP.' };
  } else {
    const store = await Store.findOne({ shopDomain }).lean();
    from = await reserveOne(shopDomain, store, now);
    if (!from) {
      return { ok: false, code: 'OFF', error: 'OTP is not available right now. You can place your order without it.' };
    }
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await CodOtp.create({
    shopDomain, phone, channel, codeHash: hashCode(shopDomain, phone, code),
    expiresAt: new Date(now.getTime() + CODE_MINUTES * 60 * 1000), createdAt: now,
  });
  const sent = channel === 'whatsapp' ? await sendOtpWhatsApp(shopDomain, phone, code) : await sendOtpSms(phone, code);
  if (!sent) {
    if (from) await giveBack(shopDomain, from);
    await CodOtp.deleteMany({ shopDomain, phone, createdAt: now }).catch(() => {});
    if (channel === 'whatsapp') return { ok: false, code: 'SEND_FAILED', channel, error: 'We could not send the code on WhatsApp. You can place your order without it.' };
    return { ok: false, code: 'SMS_FAILED', error: 'We could not send the code. You can place your order without it.' };
  }
  if (from === 'usageOver') await recordCharge(shopDomain, now);
  return { ok: true, resendIn: RESEND_SECONDS, channel };
}

/**
 * Checks a code. -> { ok: true, token, saved: {name,email,address,city,pincode}|null } | { ok: false, code, error }
 * codes: PHONE, EXPIRED, WRONG, TOO_MANY
 */
async function verifyCode({ shopDomain, phone: rawPhone, code, now = new Date() }) {
  const phone = otpPhone(rawPhone);
  if (!phone) return { ok: false, code: 'PHONE', error: 'Enter a valid 10-digit Indian mobile number.' };
  const row = await CodOtp.findOne({ shopDomain, phone, verifiedAt: null, channel: { $ne: 'whatsapp_in' } }).sort({ createdAt: -1 });
  if (!row || row.expiresAt < now) return { ok: false, code: 'EXPIRED', error: 'This code has expired. Tap Resend code.' };
  if (row.attempts >= MAX_TRIES) return { ok: false, code: 'TOO_MANY', error: 'Too many wrong codes. Tap Resend code, or place your order without it.' };

  const given = hashCode(shopDomain, phone, String(code || '').replace(/\D/g, ''));
  const same = given.length === row.codeHash.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(row.codeHash));
  if (!same) {
    row.attempts += 1;
    await row.save();
    const left = MAX_TRIES - row.attempts;
    const where = row.channel === 'whatsapp' ? 'WhatsApp' : 'the SMS';
    return { ok: false, code: left > 0 ? 'WRONG' : 'TOO_MANY', error: left > 0 ? `Wrong code. Please check ${where} and try again.` : 'Too many wrong codes. Tap Resend code, or place your order without it.' };
  }

  row.verifiedAt = now;
  row.token = crypto.randomBytes(24).toString('hex');
  await row.save();
  const s = await SavedAddress.findOne({ shopDomain, phone }).lean();
  const saved = s ? { name: s.name, email: s.email, address: s.address, city: s.city, pincode: s.pincode } : null;
  return { ok: true, token: row.token, saved };
}

/** Order time: was this phone verified on this store in the last hour? */
async function phoneVerifiedFor({ shopDomain, phone: rawPhone, token, now = new Date() }) {
  const phone = otpPhone(rawPhone);
  if (!phone || !token || typeof token !== 'string' || token.length !== 48) return false;
  const row = await CodOtp.findOne({ shopDomain, phone, token, verifiedAt: { $gt: new Date(now.getTime() - TOKEN_MINUTES * 60 * 1000) } }).lean();
  return !!row;
}

/** Was the OTP due for this order (so a missing check is shown to the seller)? */
async function otpDue(shopDomain, total) {
  const boot = await formBoot(shopDomain);
  if (!boot) return false;
  return boot.mode === 'all' || Number(total) >= boot.above;
}

/** After an order with a verified phone: keep the details for next time (same store only). */
async function saveAddress({ shopDomain, phone: rawPhone, name, email, address, city, pincode }) {
  const phone = otpPhone(rawPhone);
  if (!phone) return;
  const clip = (v, n) => String(v || '').trim().slice(0, n);
  await SavedAddress.updateOne(
    { shopDomain, phone },
    { $set: { name: clip(name, 120), email: clip(email, 200), address: clip(address, 600), city: clip(city, 80), pincode: clip(pincode, 10), updatedAt: new Date() } },
    { upsert: true },
  ).catch((err) => console.warn('[otp] address not saved:', err.message));
}

// ---------------------------------------------------------------- W6d: the shopper sends the code

function inKeyOf(shopDomain, code) {
  const secret = process.env.SHOPIFY_API_SECRET || process.env.APP_CREDENTIALS_KEY || 'ccf-otp';
  return crypto.createHmac('sha256', secret).update(`in|${shopDomain}|${code}`).digest('hex');
}
const refHashOf = (ref) => crypto.createHash('sha256').update(String(ref)).digest('hex');

/** W6d: the store's connected WhatsApp number as wa.me digits ("919825031847"), or null. */
async function inboundNumber(shopDomain) {
  const account = await WhatsAppAccount.findOne({ shopDomain, status: 'connected' }).select('displayPhoneNumber').lean();
  const digits = String((account && account.displayPhoneNumber) || '').replace(/\D/g, '');
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

/**
 * W6d: start a code the shopper sends to the store's WhatsApp.
 * -> { ok: true, channel: 'whatsapp_in', ref, code, text, waLink, expiresIn }
 *  | { ok: false, code: PHONE | OFF | TOO_MANY, error }
 * The code alone proves nothing (the message must come from the typed number); `ref` is the form's secret for
 * collecting the token.
 */
async function startInbound({ shopDomain, phone: rawPhone, ip, code: formCode, ref: formRef, now = new Date() }) {
  const phone = otpPhone(rawPhone);
  if (!phone) return { ok: false, code: 'PHONE', error: 'Enter a valid 10-digit Indian mobile number.' };
  const off = { ok: false, code: 'OFF', error: 'OTP is not available right now. You can place your order without it.' };
  const boot = await formBoot(shopDomain); // W6e: the same pick as the form (switch, plan, way)
  // Phase 178: 'sms' too: SMS can take over (new month, MSG91 back) while a form with the WhatsApp button is open.
  if (!boot || !['whatsapp_in', 'sms'].includes(boot.channel)) return off;
  const number = await inboundNumber(shopDomain);
  if (!number) return off;
  const answer = (c, r, expiresAt) => {
    const text = `${IN_TEXT} ${c}`;
    return {
      ok: true, channel: 'whatsapp_in', ref: r, code: c, text, expiresIn: Math.max(0, Math.round((expiresAt.getTime() - now.getTime()) / 1000)),
      waLink: `https://wa.me/${number}?text=${encodeURIComponent(text)}`,
    };
  };

  // W6g: on a phone the form makes the code and ref itself, so the tap opens WhatsApp at once and this call only ties
  // them to the number (it may land after the message, or come again when the shopper is back).
  const preRef = typeof formRef === 'string' && /^[0-9a-f]{48}$/.test(formRef) ? formRef : null;
  const preCode = preRef && typeof formCode === 'string' && /^[0-9]{6}$/.test(formCode) ? formCode : null;
  if (preRef) {
    const had = await CodOtp.findOne({ shopDomain, channel: 'whatsapp_in', refHash: refHashOf(preRef) }).lean();
    if (had) { // the same start again (its first answer was lost): the same row, no limit counted twice
      if (had.phone === phone && preCode && had.inKey === inKeyOf(shopDomain, preCode)) return answer(preCode, preRef, had.expiresAt);
      return { ok: false, code: 'REF', error: 'Please tap Verify on WhatsApp again.' };
    }
  }

  // W6f: no 30 s wait here (nothing is sent to the shopper): a form that lost its open code (reload, new tab)
  // gets a new one instead of "Please wait". The hourly, IP and store limits below still apply.
  const tooMany = { ok: false, code: 'TOO_MANY', error: 'Too many tries. You can place your order without the OTP.' };
  const lastHour = await CodOtp.countDocuments({ shopDomain, phone, createdAt: { $gt: new Date(now.getTime() - 60 * 60 * 1000) } });
  if (lastHour >= MAX_PER_PHONE_HOUR || !ipAllowed(shopDomain, ip, now.getTime())) return tooMany;
  const [open, today] = await Promise.all([
    CodOtp.countDocuments({ shopDomain, channel: 'whatsapp_in', verifiedAt: null, expiresAt: { $gt: now } }),
    CodOtp.countDocuments({ shopDomain, channel: 'whatsapp_in', createdAt: { $gt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } }),
  ]);
  if (open >= IN_OPEN_LIMIT || today >= IN_DAY_LIMIT) return tooMany;

  // Unique among the store's open codes, so a message finds one row. W6g: the form's own code when it is free.
  const openWith = (k) => ({ shopDomain, inKey: k, verifiedAt: null, expiresAt: { $gt: now }, ...(preRef ? { refHash: { $ne: refHashOf(preRef) } } : {}) });
  let code = null;
  let inKey = null;
  if (preCode && !(await CodOtp.exists(openWith(inKeyOf(shopDomain, preCode))))) { code = preCode; inKey = inKeyOf(shopDomain, preCode); }
  for (let i = 0; i < 5 && !code; i += 1) {
    const c = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const k = inKeyOf(shopDomain, c);
    if (!(await CodOtp.exists(openWith(k)))) { code = c; inKey = k; }
  }
  if (!code) return tooMany;
  const ref = preRef || crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(now.getTime() + CODE_MINUTES * 60 * 1000);
  const row = await CodOtp.create({
    shopDomain, phone, channel: 'whatsapp_in', codeHash: hashCode(shopDomain, phone, code), inKey, refHash: refHashOf(ref),
    expiresAt, createdAt: now,
  });
  if (preRef) { // two starts with one ref at once (a retry while the first was on its way): the first row stays
    const twins = await CodOtp.find({ shopDomain, refHash: refHashOf(ref) }).sort({ _id: 1 }).lean();
    if (twins.length > 1 && String(twins[0]._id) !== String(row._id)) {
      await CodOtp.deleteOne({ _id: row._id });
      return twins[0].inKey === inKey ? answer(code, ref, twins[0].expiresAt) : { ok: false, code: 'REF', error: 'Please tap Verify on WhatsApp again.' };
    }
  }
  await applyHeld({ shopDomain, inKey, rowId: row._id, phone, now });
  return answer(code, ref, expiresAt);
}

/** W6g: a code message the webhook held because no form had tied that code to a number yet. -> held? */
async function holdInbound({ shopDomain, inKey, from, msgId, at, now }) {
  const since = new Date(now.getTime() - IN_HOLD_MINUTES * 60 * 1000);
  if (await CodOtpInbox.countDocuments({ shopDomain, createdAt: { $gt: since } }) >= IN_HOLD_LIMIT) return false;
  try {
    await CodOtpInbox.create({ shopDomain, inKey, from: from || null, msgId, at, createdAt: now });
  } catch (err) {
    if (err.code !== 11000) throw err; // the same message delivered twice: held once
  }
  return true;
}

/** W6g: when the start lands, a held message from the typed number verifies it; others' messages are dropped. */
async function applyHeld({ shopDomain, inKey, rowId, phone, now }) {
  const since = now.getTime() - IN_HOLD_MINUTES * 60 * 1000;
  const all = await CodOtpInbox.find({ shopDomain, inKey }).sort({ at: -1 }).lean();
  if (!all.length) return null;
  const held = all.filter((h) => h.at.getTime() > since); // older ones are cleared, never counted
  const mine = held.find((h) => h.from === phone);
  let result = null;
  if (mine) {
    const r = await CodOtp.updateOne({ _id: rowId, verifiedAt: null }, { $set: { verifiedAt: now, token: crypto.randomBytes(24).toString('hex'), lastMsgId: mine.msgId } });
    if (r.modifiedCount === 1) result = 'verified';
  } else if (held.some((h) => !h.from)) {
    await CodOtp.updateOne({ _id: rowId, verifiedAt: null }, { $set: { noPhoneAt: now } });
    result = 'no_phone';
  }
  await CodOtpInbox.deleteMany({ shopDomain, inKey });
  return result;
}

/**
 * W6d: the form asks where its code is. -> { ok: true, state, token?, saved? }
 * state: waiting | verified (with token and the saved address) | other_number | no_phone | expired
 */
async function inboundStatus({ shopDomain, ref, now = new Date() }) {
  if (typeof ref !== 'string' || !/^[0-9a-f]{48}$/.test(ref)) return { ok: true, state: 'expired' };
  const row = await CodOtp.findOne({ shopDomain, channel: 'whatsapp_in', refHash: refHashOf(ref) }).lean();
  if (!row) return { ok: true, state: 'expired' };
  if (row.verifiedAt) {
    if (row.verifiedAt.getTime() < now.getTime() - TOKEN_MINUTES * 60 * 1000) return { ok: true, state: 'expired' };
    const a = await SavedAddress.findOne({ shopDomain, phone: row.phone }).lean();
    const saved = a ? { name: a.name, email: a.email, address: a.address, city: a.city, pincode: a.pincode } : null;
    return { ok: true, state: 'verified', token: row.token, saved };
  }
  if (row.expiresAt <= now) return { ok: true, state: 'expired' };
  if (row.noPhoneAt) return { ok: true, state: 'no_phone' };
  if (row.mismatches > 0) return { ok: true, state: 'other_number' };
  return { ok: true, state: 'waiting' };
}

/** W6e: the wa.me link as a QR for desktop (scan with the phone): an SVG data URI, made here (qrcode, pinned). */
async function inboundQr(waLink) {
  const svg = await QRCode.toString(String(waLink), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#18181b', light: '#ffffff' } });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** The 6-digit code in a message that reads like ours ("Verify my number: 123456"), or null. */
function inboundCode(text) {
  if (typeof text !== 'string' || text.length > 200 || !/verify/i.test(text)) return null;
  const m = text.match(/(?:^|\D)(\d{6})(?!\d)/);
  return m ? m[1] : null;
}

/**
 * W6d, Meta webhook: a text message reached the store's number. -> { handled, result? }
 * handled is true when the message carried an open code of this store (then it is nothing else, e.g. not STOP).
 * `from` is the sender as E.164, or null when Meta left it out (usernames). Nothing is logged; what is kept is the
 * outcome on the code's row, or (W6g) a held message's code key, sender and id for at most IN_HOLD_MINUTES.
 */
async function matchInbound({ shopDomain, from, text, msgId, msgTime, now = new Date() }) {
  const code = inboundCode(text);
  if (!code) return { handled: false };
  const at = msgTime instanceof Date && !Number.isNaN(msgTime.getTime()) ? msgTime : now;
  const inKey = inKeyOf(shopDomain, code);
  const msg = msgId ? String(msgId).slice(0, 200) : null;
  const find = () => CodOtp.findOne({ shopDomain, channel: 'whatsapp_in', inKey, verifiedAt: null, expiresAt: { $gt: at } }).lean();
  let row = await find();
  if (!row) {
    // W6g: no form has tied this code to a number yet (the tap opened WhatsApp first): hold it, then look again in
    // case the start landed meanwhile. The start applies what is held.
    if (!msg || !(await holdInbound({ shopDomain, inKey, from, msgId: msg, at, now }))) return { handled: false };
    row = await find();
    if (!row) return { handled: true, result: 'held' };
    await CodOtpInbox.deleteOne({ shopDomain, msgId: msg });
  }
  // Sent long before the code existed: an old message that happens to hold the same digits. W6g: up to the hold
  // time is fine (the form's code exists from the tap, the row only once the start lands).
  if (at.getTime() < row.createdAt.getTime() - IN_HOLD_MINUTES * 60 * 1000) return { handled: false };

  // Atomic on the row: Meta may deliver the same message twice at once; it counts once.
  const open = { _id: row._id, verifiedAt: null, ...(msg ? { lastMsgId: { $ne: msg } } : {}) };
  const seen = msg ? { lastMsgId: msg } : {};
  let result;
  let changed;
  if (!from) {
    result = 'no_phone';
    changed = await CodOtp.updateOne(open, { $set: { noPhoneAt: now, ...seen } });
  } else if (from !== row.phone) {
    result = 'other_number';
    changed = await CodOtp.findOneAndUpdate(open, { $inc: { mismatches: 1 }, $set: seen }, { new: true }).lean();
    // Closed for good: no message time (Meta's are whole seconds, so can look earlier) can be before this.
    if (changed && changed.mismatches >= IN_MAX_MISMATCH) await CodOtp.updateOne({ _id: row._id }, { $set: { expiresAt: new Date(0) } });
  } else {
    result = 'verified';
    changed = await CodOtp.updateOne(open, { $set: { verifiedAt: now, token: crypto.randomBytes(24).toString('hex'), ...seen } });
  }
  const applied = changed && (changed.modifiedCount === undefined || changed.modifiedCount === 1);
  return { handled: true, result: applied ? result : 'duplicate' };
}

module.exports = {
  sanitizeSettings, getSettings, saveSettings, formBoot, sendCode, verifyCode, phoneVerifiedFor, otpDue, saveAddress,
  quotaOf, monthKey, otpPhone, DEFAULTS, _ipHits: ipHits,
  whatsappOtpReady, otpWay, ensureOtpTemplate, whatsappStatus, WA_DAY_LIMIT,
  // W6d
  startInbound, inboundStatus, matchInbound, inboundCode, inboundNumber, inboundQr, IN_OPEN_LIMIT, IN_DAY_LIMIT, IN_MAX_MISMATCH,
  IN_TEXT, IN_HOLD_MINUTES, IN_HOLD_LIMIT, // W6g
};
