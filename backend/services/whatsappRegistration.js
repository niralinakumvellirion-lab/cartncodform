'use strict';

/**
 * Registering a seller's number for the Cloud API (phases W4, W4c, W4d). Shared by the settings routes
 * (routes/whatsappCloud.js), the poller (server.js) and Meta's webhook (routes/whatsappWebhook.js).
 *
 * Phase W4d: Meta can hold a new WhatsApp Business Account for review (account_review_status PENDING or
 * DEFERRED: it "cannot be used with our APIs"). Registering its number then fails with #100 "Unverified WABA".
 * Such a connection is saved as 'in_review' with the token and PIN kept encrypted. The poller looks at Meta's
 * review every hour and registers the number once Meta stops holding it: on the next tick after the
 * account_review_update webhook says APPROVED, otherwise at most every 8 hours and 6 times in 72 hours (Meta
 * allows 10 registrations per number in 72 hours; 4 stay for the seller's own reconnects).
 *
 * A /register call can take Meta a while (60 s timeout). While it runs the account is 'in_review' with
 * settingUpSince set ("Meta is still setting up your number"). Meta not answering in time is not a failure: the
 * number's own status is read, CONNECTED saves it as connected, anything else is retried by the poller shortly.
 *
 * Never logs tokens, PINs or phone numbers.
 */

const crypto = require('crypto');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const { encryptSecret, decryptSecret } = require('../utils/appCredentials');
const {
  registerPhone, subscribeApp, getWabaReviewStatus, getCodeVerificationStatus, getPhoneNumberStatus, WhatsAppApiError,
} = require('../utils/whatsappCloud');
const automation = require('./whatsappAutomation');
const OrderOffer = require('../models/OrderOffer');
const { TEMPLATES } = require('../utils/whatsappTemplates');

const HOUR_MS = 60 * 60 * 1000;
const REVIEW_CHECK_MS = HOUR_MS;
const REGISTER_GAP_MS = 8 * HOUR_MS;
const REGISTER_WINDOW_MS = 72 * HOUR_MS;
const AUTO_REGISTER_TRIES = 6;
const LIMIT_WAIT_MS = 24 * HOUR_MS;
// A register call Meta did not answer in time: the poller looks again after this.
const SLOW_RETRY_MS = 2 * 60 * 1000;
// Keeps the poller off an account while a register call runs (it ends within 60 s).
const SETUP_GUARD_MS = 10 * 60 * 1000;
const BATCH = 20;
// account_review_status values under which Meta refuses the account's numbers.
const HELD = ['PENDING', 'DEFERRED'];
// Settings keys that send automatically (phase W3) -> template key.
const AUTO_KEYS = Object.values(TEMPLATES).map((t) => [t.setting, t.key]);

const WEBHOOK_WARNING = 'Delivery updates and STOP replies may not arrive: webhook subscription failed.';
const REJECTED_TEXT =
  'Meta did not approve this WhatsApp account. Check it in Meta Business Support Home, or connect a different number.';
// registerError's text. Before W4d a number Meta held for review was saved as 'error' with it.
const REGISTER_FAILED_RE = /^Meta did not finish setting up this number/;
// #100 from /register whose reason is the WhatsApp account, not the number: "Phone not linked to WABA -
// Unverified WABA: ...". Meta writes it in the seller's Facebook language; "WABA" stays in English.
const HOLD_TEXT_RE = /\bWABA\b|unverified|not verified|under review|in review|business verification/i;

const HELD_FIELDS =
  'shopDomain status connectedVia wabaId phoneNumberId accessTokenEnc registrationPinEnc reviewStatus registerTries registerAsap settingUpSince';

function newPin() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

// Meta's own words for a failed call: error_user_msg, error_data.details, or a message that says more than
// "(#100) Invalid parameter". Already cleaned by metaText (numbers masked, 200 characters).
function metaReason(err) {
  const title = String((err && err.title) || '').replace(/^\(#\d+\)\s*/, '').trim();
  const usable = title && !/^(invalid parameter|request failed)$/i.test(title) ? title.slice(0, 200) : null;
  const reason = (err && err.userMsg) || (err && err.details) || usable;
  return reason ? String(reason).replace(/[.\s]+$/, '') : null;
}

// Registering the number failed: the number cannot send yet. 133005: a different two-step PIN is set.
// 133016: Meta's limit of 10 registrations per number in 72 hours.
function registerError(err) {
  const code = Number(err && err.code);
  if (code === 133005) {
    return 'This number already has a two-step verification PIN. Turn it off in WhatsApp Manager, then connect again.';
  }
  if (code === 133016) return 'Meta allows 10 setup tries for a number in 3 days. Connect again later.';
  const reason = metaReason(err);
  if (reason) return `Meta did not finish setting up this number: ${reason}. Connect again.`;
  return `Meta did not finish setting up this number${Number.isFinite(code) && code ? ` (error ${code})` : ''}. Connect again.`;
}

/** Meta refused /register because it holds the WhatsApp account (not because of the number or the PIN). */
function isReviewHold(err) {
  if (!(err instanceof WhatsAppApiError) || Number(err.code) !== 100) return false;
  return HOLD_TEXT_RE.test([err.details, err.userMsg].filter(Boolean).join(' '));
}

/** Meta's review status of the WhatsApp account; UNKNOWN when Meta does not answer. */
async function readReview(shop, wabaId, accessToken) {
  try {
    return (await getWabaReviewStatus({ wabaId, accessToken })) || 'UNKNOWN';
  } catch (err) {
    console.warn(`[whatsapp-cloud] account review check failed for ${shop}: ${String(err && err.message).slice(0, 300)}`);
    return 'UNKNOWN';
  }
}

// Webhooks (delivery status, STOP replies, account review) only arrive once our app is subscribed to the WABA.
async function trySubscribe(shop, wabaId, accessToken) {
  try {
    return await subscribeApp({ wabaId, accessToken });
  } catch (err) {
    console.warn(`[whatsapp-cloud] webhook subscribe failed for ${shop}: ${err.message}`);
    return false;
  }
}

/**
 * Templates live in one WhatsApp Business Account. A different account starts without them: forget
 * the old ones, then add them to the new account for every message that is on (Meta reviews them
 * again). The same account (a reconnect) keeps them. Never fails the connect.
 */
async function followTemplates(shop, prevWabaId, wabaId, connected) {
  try {
    if (prevWabaId !== wabaId) {
      const n = await automation.resetTemplates(shop);
      if (n) console.log(`[whatsapp-cloud] new WhatsApp account for ${shop}: ${n} template(s) to add again`);
    }
    if (!connected) return;
    const account = await WhatsAppAccount.findOne({ shopDomain: shop }).select('messages').lean();
    for (const [setting, key] of AUTO_KEYS) {
      if (account && account.messages && account.messages[setting]) await automation.ensureTemplate(shop, key);
    }
    // Phase 186: offers after an order that were set up before WhatsApp was connected.
    if (account && !(account.messages && account.messages.offers) && await OrderOffer.exists({ shopDomain: shop, enabled: true })) {
      await automation.setMessages(shop, { offers: true });
    }
    // W6a: the COD form OTP template, when the seller has OTP on (never throws). Lazy: utils/codOtp loads
    // whatsappAutomation lazily too.
    await require('../utils/codOtp').ensureOtpTemplate(shop);
  } catch (err) {
    console.error(`[whatsapp-cloud] template follow-up failed for ${shop}: ${err.message}`);
  }
}

function recentTries(tries, now) {
  const since = now.getTime() - REGISTER_WINDOW_MS;
  return (Array.isArray(tries) ? tries : []).filter((d) => new Date(d).getTime() > since);
}

/** Counts the /register call and marks the number as being set up while it runs. */
async function noteRegisterTry(shop, now, pin) {
  await WhatsAppAccount.updateOne(
    { shopDomain: shop },
    { $pull: { registerTries: { $lte: new Date(now.getTime() - REGISTER_WINDOW_MS) } } }
  );
  await WhatsAppAccount.updateOne(
    { shopDomain: shop },
    {
      $push: { registerTries: now },
      $set: {
        status: 'in_review',
        lastError: null,
        settingUpSince: now,
        registrationPinEnc: encryptSecret(pin),
        reviewCheckAt: new Date(now.getTime() + SETUP_GUARD_MS),
        registerAsap: true, // the server stopping mid-call: the poller tries again without the 8-hour gap
        updatedAt: now,
      },
    }
  );
}

/** Whether Meta reports the number as registered and able to send. Meta not answering: false. */
async function numberIsConnected(shop, phoneNumberId, accessToken) {
  try {
    return (await getPhoneNumberStatus({ phoneNumberId, accessToken })) === 'CONNECTED';
  } catch (err) {
    console.warn(`[whatsapp-cloud] number status check failed for ${shop}: ${String(err && err.message).slice(0, 300)}`);
    return false;
  }
}

async function holdForReview(shop, { pin, reviewStatus, now, waitMs = REVIEW_CHECK_MS }) {
  await WhatsAppAccount.updateOne(
    { shopDomain: shop },
    {
      $set: {
        status: 'in_review',
        lastError: null,
        registrationPinEnc: encryptSecret(pin),
        reviewStatus,
        reviewCheckAt: new Date(now.getTime() + waitMs),
        registerAsap: false,
        settingUpSince: null,
        codeSentAt: null,
        updatedAt: now,
      },
    }
  );
  console.log(`[whatsapp-cloud] Meta is reviewing the WhatsApp account of ${shop}; the number registers once Meta clears it`);
}

// Meta did not answer the register call in time and the number is not connected yet: look again shortly.
async function retrySoon(shop, { reviewStatus, now }) {
  await WhatsAppAccount.updateOne(
    { shopDomain: shop },
    { $set: { status: 'in_review', lastError: null, reviewStatus, reviewCheckAt: new Date(now.getTime() + SLOW_RETRY_MS), registerAsap: true, settingUpSince: now, updatedAt: now } }
  );
  console.log(`[whatsapp-cloud] Meta is still setting up the number of ${shop}; looking again shortly`);
}

async function saveFailure(shop, { error, pin, reviewStatus, now }) {
  const set = { status: 'error', lastError: error, reviewStatus, reviewCheckAt: null, registerAsap: false, settingUpSince: null, codeSentAt: null, updatedAt: now };
  if (pin) set.registrationPinEnc = encryptSecret(pin);
  await WhatsAppAccount.updateOne({ shopDomain: shop }, { $set: set });
}

/**
 * Register the shop's saved number with its PIN (a new one when none is saved), then mark it connected,
 * subscribe our app to the WABA's webhooks and add the templates of the messages that are on.
 * Meta holding the WhatsApp account saves 'in_review' instead (202 { inReview: true }); Meta wanting an
 * ownership code first (133006) saves 'needs_code' and answers { needsCode: true }.
 * opts.review: Meta's review status when the caller has just read it. opts.subscribed: the caller has just
 * subscribed our app (no second call). opts.holdOnLimit: Meta's register limit keeps an 'in_review' account
 * waiting (the poller) instead of failing it. Returns { status, body, needsCode? }.
 */
async function completeRegistration(shop, account, accessToken, opts = {}) {
  const now = opts.now || new Date();
  const saved = account.registrationPinEnc ? decryptSecret(account.registrationPinEnc) : null;
  const pin = /^\d{6}$/.test(String(saved || '')) ? saved : newPin();
  const reviewStatus = opts.review || (await readReview(shop, account.wabaId, accessToken));
  if (HELD.includes(reviewStatus)) {
    await holdForReview(shop, { pin, reviewStatus, now });
    return { status: 202, body: { inReview: true } };
  }
  if (reviewStatus === 'REJECTED') {
    await saveFailure(shop, { error: REJECTED_TEXT, pin, reviewStatus, now });
    return { status: 409, body: { error: REJECTED_TEXT } };
  }

  await noteRegisterTry(shop, now, pin);
  try {
    await registerPhone({ phoneNumberId: account.phoneNumberId, accessToken, pin });
  } catch (err) {
    if (!(err instanceof WhatsAppApiError)) throw err;
    console.warn(`[whatsapp-cloud] number registration failed for ${shop}: ${err.message}`);
    const code = Number(err.code);
    if (err.timedOut) {
      // Meta was slow, which is not a refusal: it may have registered the number anyway.
      if (await numberIsConnected(shop, account.phoneNumberId, accessToken)) {
        return markConnected(shop, account, accessToken, { pin, reviewStatus, now, subscribed: opts.subscribed });
      }
      await retrySoon(shop, { reviewStatus, now });
      return { status: 202, body: { settingUp: true } };
    }
    if (isReviewHold(err)) {
      await holdForReview(shop, { pin, reviewStatus, now });
      return { status: 202, body: { inReview: true } };
    }
    if (code === 133016 && opts.holdOnLimit) {
      await holdForReview(shop, { pin, reviewStatus, now, waitMs: LIMIT_WAIT_MS });
      return { status: 202, body: { inReview: true } };
    }
    if (code === 133006) {
      // "Phone number needs to be verified before registering" (phase W4c): the caller texts a code.
      await WhatsAppAccount.updateOne(
        { shopDomain: shop },
        { $set: { status: 'needs_code', lastError: null, registrationPinEnc: encryptSecret(pin), reviewStatus, reviewCheckAt: null, registerAsap: false, settingUpSince: null, codeSentAt: null, codeTries: 0, updatedAt: now } }
      );
      return { status: 409, body: { needsCode: true }, needsCode: true };
    }
    const error = registerError(err);
    await saveFailure(shop, { error, pin, reviewStatus, now });
    return { status: 502, body: { error } };
  }
  return markConnected(shop, account, accessToken, { pin, reviewStatus, now, subscribed: opts.subscribed });
}

/** The number is registered: mark it connected, subscribe our app to the WABA's webhooks, add the templates. */
async function markConnected(shop, account, accessToken, { pin, reviewStatus, now, subscribed: given }) {
  const subscribed = typeof given === 'boolean' ? given : await trySubscribe(shop, account.wabaId, accessToken);
  await WhatsAppAccount.updateOne(
    { shopDomain: shop },
    {
      $set: {
        status: 'connected',
        lastError: subscribed ? null : WEBHOOK_WARNING,
        registrationPinEnc: encryptSecret(pin),
        reviewStatus,
        reviewCheckAt: null,
        registerAsap: false,
        settingUpSince: null,
        connectedAt: now,
        disconnectedAt: null,
        codeSentAt: null,
        codeTries: 0,
        updatedAt: now,
      },
    }
  );
  await followTemplates(shop, account.wabaId, account.wabaId, true);
  console.log(`[whatsapp-cloud] number registered for ${shop}`);
  return { status: 200, body: { connected: true, webhookSubscribed: subscribed } };
}

/**
 * One held account (or one saved before W4d as "Meta did not finish setting up this number"): look at
 * Meta's review and register the number when Meta no longer holds it and our register budget allows.
 */
async function checkHeld(account, now) {
  const shop = account.shopDomain;
  const accessToken = decryptSecret(account.accessTokenEnc);
  if (!accessToken) {
    await saveFailure(shop, { error: 'The Meta sign-in can no longer be read. Click Connect WhatsApp again.', reviewStatus: 'UNKNOWN', now });
    return;
  }
  if (account.status === 'error') {
    // Saved before W4d. A number Meta still wants an ownership code for gets Send code (phase W4c).
    const code = await getCodeVerificationStatus({ phoneNumberId: account.phoneNumberId, accessToken }).catch(() => null);
    if (code && code !== 'VERIFIED') {
      await WhatsAppAccount.updateOne(
        { shopDomain: shop },
        { $set: { status: 'needs_code', lastError: null, reviewStatus: 'UNKNOWN', reviewCheckAt: null, codeSentAt: null, codeTries: 0, updatedAt: now } }
      );
      console.log(`[whatsapp-cloud] number of ${shop} waits for its code`);
      return;
    }
  }
  const reviewStatus = await readReview(shop, account.wabaId, accessToken);
  if (HELD.includes(reviewStatus)) {
    if (account.status !== 'in_review' || account.settingUpSince) {
      const saved = account.registrationPinEnc ? decryptSecret(account.registrationPinEnc) : null;
      await holdForReview(shop, { pin: /^\d{6}$/.test(String(saved || '')) ? saved : newPin(), reviewStatus, now });
      return;
    }
    await WhatsAppAccount.updateOne(
      { shopDomain: shop },
      { $set: { reviewStatus, reviewCheckAt: new Date(now.getTime() + REVIEW_CHECK_MS), registerAsap: false, updatedAt: now } }
    );
    return;
  }
  const saved = account.registrationPinEnc ? decryptSecret(account.registrationPinEnc) : null;
  const pin = /^\d{6}$/.test(String(saved || '')) ? saved : newPin();
  // A register call Meta answered late may have worked: then no new call is needed.
  if (await numberIsConnected(shop, account.phoneNumberId, accessToken)) {
    await markConnected(shop, account, accessToken, { pin, reviewStatus, now });
    return;
  }
  // Meta just stopped holding it (webhook or a changed answer): register now. Otherwise keep a gap.
  const tries = recentTries(account.registerTries, now);
  const last = tries.reduce((m, d) => Math.max(m, new Date(d).getTime()), 0);
  const changed = account.registerAsap || HELD.includes(account.reviewStatus) || account.status === 'error';
  const gapOk = !last || now.getTime() - last >= REGISTER_GAP_MS;
  if (tries.length >= AUTO_REGISTER_TRIES || !(changed || gapOk)) {
    await WhatsAppAccount.updateOne(
      { shopDomain: shop },
      { $set: { reviewStatus, reviewCheckAt: new Date(now.getTime() + REVIEW_CHECK_MS), updatedAt: now } }
    );
    return;
  }
  await completeRegistration(shop, account, accessToken, { review: reviewStatus, holdOnLimit: true, now });
}

/**
 * Poller (server.js, every tick): held accounts whose next check is due, and accounts saved before W4d as
 * "Meta did not finish setting up this number" (sorted once). Each is claimed atomically first.
 */
async function processReviewHolds(now = new Date()) {
  const filter = {
    accessTokenEnc: { $ne: null },
    phoneNumberId: { $ne: null },
    $or: [
      { status: 'in_review', reviewCheckAt: null },
      { status: 'in_review', reviewCheckAt: { $lte: now } },
      { status: 'error', connectedVia: 'embedded_signup', reviewStatus: null, reviewCheckAt: null, lastError: REGISTER_FAILED_RE },
    ],
  };
  let checked = 0;
  for (let i = 0; i < BATCH; i += 1) {
    const account = await WhatsAppAccount.findOneAndUpdate(
      filter,
      { $set: { reviewCheckAt: new Date(now.getTime() + REVIEW_CHECK_MS) } },
      { projection: HELD_FIELDS, sort: { reviewCheckAt: 1 } }
    ).lean();
    if (!account) break;
    try {
      await checkHeld(account, now);
    } catch (err) {
      console.error(`[whatsapp-cloud] review check failed for ${account.shopDomain}: ${err.message}`);
    }
    checked += 1;
  }
  return checked;
}

/**
 * Meta's account_review_update webhook for one WhatsApp Business Account. APPROVED: register on the next
 * poller tick. REJECTED: the connection fails with a plain reason. Other decisions are only saved.
 */
async function applyAccountReview(wabaId, value) {
  const decision = String((value && value.decision) || '').toUpperCase();
  if (!/^\d{5,30}$/.test(String(wabaId || '')) || !/^[A-Z_]{1,40}$/.test(decision)) return 0;
  const now = new Date();
  let set;
  if (decision === 'APPROVED') set = { reviewStatus: decision, registerAsap: true, reviewCheckAt: now };
  else if (decision === 'REJECTED') {
    set = { status: 'error', lastError: REJECTED_TEXT, reviewStatus: decision, reviewCheckAt: null, registerAsap: false };
  } else set = { reviewStatus: decision };
  const r = await WhatsAppAccount.updateMany({ wabaId, status: 'in_review' }, { $set: { ...set, updatedAt: now } });
  const n = (r && r.modifiedCount) || 0;
  if (n) console.log(`[whatsapp-webhook] account review ${decision} for ${n} held account(s)`);
  return n;
}

module.exports = {
  completeRegistration,
  processReviewHolds,
  applyAccountReview,
  registerError,
  isReviewHold,
  trySubscribe,
  followTemplates,
  newPin,
  readReview,
  WEBHOOK_WARNING,
  REJECTED_TEXT,
  REGISTER_FAILED_RE,
  AUTO_REGISTER_TRIES,
  REGISTER_GAP_MS,
  SLOW_RETRY_MS,
};
