'use strict';

/**
 * Seller WhatsApp settings (phase W2), mounted at /api/whatsapp-cloud by server.js.
 * Settings > WhatsApp in the admin uses these. Every route: requireAuth + requireStoreOwner,
 * scoped by shopDomain.
 *
 * Phase W9: every store, once Embedded Signup is set up (utils/whatsappBeta.js). Until then only the test
 * stores in WHATSAPP_BETA_SHOPS: for everyone else GET answers { available: false } and writes are 404.
 *
 *   GET  /:shopDomain                 status, message toggles, template approval, 30-day counts, STOP count
 *   PUT  /:shopDomain/messages        { orderConfirmation?, abandonedCart?, backInStock? } booleans;
 *                                     switching a message on creates its template in the seller's
 *                                     WABA (phase W3). backInStock can only be off until it ships.
 *   POST /:shopDomain/test            { phone }  one of our approved templates with sample values, 5 per hour
 *   POST /:shopDomain/connect-token   { wabaId, phoneNumberId, accessToken }  test stores only
 *   POST /:shopDomain/connect-embedded { code, wabaId?, phoneNumberId?, flow }  Connect WhatsApp button
 *                                     (Meta Embedded Signup, phase W4)
 *   POST /:shopDomain/disconnect      deletes the access token
 *   POST /:shopDomain/verify-code     { code }  the SMS code for a number Meta's popup did not verify
 *                                     (phase W4c), then registers the number
 *   POST /:shopDomain/resend-code     texts a new code (30 s apart, 5 a day); also "Send code" when the
 *                                     code could not be sent at connect
 *   PUT  /:shopDomain/messages/:message/custom  { text, header: none|product|offer, offerImageUrl? } the seller's
 *                                     own version, sent to Meta for review (phase W8); the current one keeps sending
 *   DELETE /:shopDomain/messages/:message/custom  back to the ready-made message (phase W8)
 *   POST /:shopDomain/offer-image     { dataUrl } JPEG/PNG up to 5 MB -> { url } on our Cloudinary (phase W8)
 *
 * Phase W4d: Meta can hold a new WhatsApp account for review. The connection is then saved as 'in_review'
 * and the poller registers the number once Meta clears it (services/whatsappRegistration.js).
 *
 * Embedded Signup is offered only when META_APP_ID, WHATSAPP_ES_CONFIG_ID and META_APP_SECRET are set.
 * Never logs or returns access tokens, signup codes, PINs or phone numbers.
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const { encryptSecret, decryptSecret } = require('../utils/appCredentials');
const {
  getWabaPhoneNumber, listPhoneNumbers, exchangeCode, debugToken, graphVersion,
  getPhoneNumberPlatform, getCodeVerificationStatus, requestVerificationCode, verifyPhoneCode, WhatsAppApiError,
} = require('../utils/whatsappCloud');
const { sendWhatsAppTemplate, disconnectAccount } = require('../services/whatsappSender');
const automation = require('../services/whatsappAutomation');
const custom = require('../services/whatsappCustom');
const { uploadImage } = require('../utils/cloudinary');
const {
  completeRegistration, registerError, trySubscribe, followTemplates, newPin, WEBHOOK_WARNING,
} = require('../services/whatsappRegistration');
const { TEMPLATES } = require('../utils/whatsappTemplates');
const { betaShops, isAvailable, isTestShop, signupIds } = require('../utils/whatsappBeta');

const router = express.Router();
const guard = [requireAuth, requireStoreOwner];

const MESSAGE_KEYS = ['orderConfirmation', 'abandonedCart', 'backInStock'];
const TEST_LIMIT_PER_HOUR = 5;
const OFFER_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // Meta's image limit (phase W8)
// Meta adds this template to every new WhatsApp Business Account.
// Phase W4d: Send test uses one of our templates Meta approved (Meta's hello_world goes out only from Meta's
// own test numbers, error 131058).
const NO_TEST_TEXT = 'Test available once Meta approves your messages';

// Phase W4d: Meta's common send errors in plain words.
const SEND_ERRORS = {
  131058: "Meta's sample message goes out only from Meta's test numbers.",
  131030: "Meta's test number can only message numbers you added as recipients in the Meta dashboard.",
  131026: 'WhatsApp could not deliver to this number. Check that it uses WhatsApp.',
  131021: 'Send the test to a number other than your business number.',
  131049: 'Meta held this message back to limit business messages to this number. Try another number.',
  131042: 'Meta could not charge your WhatsApp account. Check its payment method in WhatsApp Manager.',
  131031: 'Meta has locked this WhatsApp account. Check it in WhatsApp Manager.',
  368: 'Meta has paused sending from this account for a policy issue. Check it in WhatsApp Manager.',
  131056: 'Too many messages to this number. Try again in a minute.',
  130429: 'Too many messages right now. Try again in a minute.',
  80007: 'Too many messages right now. Try again in a minute.',
  131000: 'Meta had a problem sending. Try again in a few minutes.',
  131016: 'Meta had a problem sending. Try again in a few minutes.',
  132001: 'Meta cannot find this message in your WhatsApp account. Try again later.',
  132015: 'Meta paused this message for low quality. Check it in WhatsApp Manager.',
  132016: 'Meta turned this message off for low quality. Check it in WhatsApp Manager.',
  133010: 'This number is not set up on WhatsApp yet. Connect again.',
  131005: 'Meta does not let this app send from your number. Connect again.',
  10: 'Meta does not let this app send from your number. Connect again.',
  190: 'Meta says the access token is not valid any more. Connect again.',
};
const ID_RE = /^\d{5,30}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
// Settings keys that send automatically (phase W3) -> template key.
const AUTO_KEYS = Object.fromEntries(Object.values(TEMPLATES).map((t) => [t.setting, t.key]));
const NOT_YET = ['backInStock'];
const SYNC_WAIT_MS = 4000;
// Phase W4c: SMS codes for a number Meta's popup did not verify.
const CODE_GAP_MS = 30 * 1000;
const CODES_PER_DAY = 5;
const CODE_TRIES = 5;
const CODE_FIELDS =
  'status connectedVia accessTokenEnc registrationPinEnc lastError wabaId phoneNumberId displayPhoneNumber codeSentAt codeSends codeTries';

// Phase W4d: Meta can take up to a minute to register a number, longer than the admin waits for an answer
// (30 s). After this the request answers { settingUp: true }; the registration carries on, saves its own result,
// and the card says "Meta is still setting up your number" until then.
let registerWaitMs = 15000;

// Resolve to the promise's result, or to undefined once `ms` passes (the work carries on).
function within(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => { timer = setTimeout(resolve, ms); }),
  ]).finally(() => clearTimeout(timer));
}

function registerWithin(shop, account, accessToken, opts) {
  const work = completeRegistration(shop, account, accessToken, opts).catch((err) => {
    console.error(`[whatsapp-cloud] registration failed for ${shop}: ${err && err.message}`);
    return { status: 500, body: { error: 'Something went wrong. Try again.' } };
  });
  return within(work, registerWaitMs).then((out) => out || { status: 202, body: { settingUp: true } });
}

function shopOf(req) {
  return String(req.params.shopDomain || '').trim().toLowerCase();
}

function requireAvailable(req, res, next) {
  if (!isAvailable(shopOf(req))) return res.status(404).json({ error: 'Not found' });
  next();
}

// Pasting a token is for our test stores; a seller connects with the button.
function requireTestShop(req, res, next) {
  if (!isTestShop(shopOf(req))) return res.status(404).json({ error: 'Not found' });
  next();
}

/** What the admin needs to open Meta's Embedded Signup, or null while it is not set up. */
// Where Meta's sign-in window returns (frontend app/whatsapp-connected). Meta ties the code to it, so the
// swap sends exactly this; it must be listed exactly in the Meta app's Valid OAuth Redirect URIs.
const ES_REDIRECT_URI = 'https://app.shopireachboost.com/whatsapp-connected';

function embeddedSignupConfig() {
  const ids = signupIds();
  return ids && { ...ids, graphVersion: graphVersion(), redirectUri: ES_REDIRECT_URI };
}

function messagesOf(account) {
  const m = (account && account.messages) || {};
  const out = {};
  for (const k of MESSAGE_KEYS) out[k] = Boolean(m[k]);
  return out;
}

function publicAccount(account) {
  if (!account) return { status: 'disconnected' };
  const out = {
    status: account.status || 'disconnected',
    wabaId: account.wabaId || null,
    phoneNumberId: account.phoneNumberId || null,
    displayPhoneNumber: account.displayPhoneNumber || null,
    verifiedName: account.verifiedName || null,
    connectedAt: account.connectedAt || null,
    connectedVia: account.connectedVia || null,
    tokenExpiresAt: account.tokenExpiresAt || null,
    lastError: account.lastError || null,
  };
  if (account.status === 'in_review' && account.settingUpSince) out.settingUp = true;
  const verify = verifyInfo(account);
  if (verify) out.verify = verify;
  return out;
}

// "+91 98988 16322" -> "+91 •••• 6322" for the code line.
function maskPhone(display) {
  const s = String(display || '');
  const digits = s.replace(/\D/g, '');
  if (digits.length < 4) return 'your number';
  const cc = (s.match(/^\s*(\+\d{1,3})[\s-]/) || [])[1];
  return `${cc ? `${cc} ` : ''}•••• ${digits.slice(-4)}`;
}

/**
 * Phase W4c: a number waiting for its SMS code; it can get one without a new Meta sign-in (we hold the token).
 * Phase W4d: only 'needs_code'. A failed registration of a number Meta already counts as verified gets no
 * Send code: a code would not help (the poller sorts the ones saved before W4d).
 */
function waitsForCode(account) {
  return Boolean(account && account.accessTokenEnc && account.phoneNumberId && account.status === 'needs_code');
}

function verifyInfo(account) {
  if (!waitsForCode(account)) return null;
  const codeSent = account.status === 'needs_code' && Boolean(account.codeSentAt);
  return { phone: maskPhone(account.displayPhoneNumber), codeSent, codeSentAt: codeSent ? account.codeSentAt : null };
}

function serverError(res, where, err) {
  console.error(`[whatsapp-cloud] ${where} failed: ${err && err.message}`);
  return res.status(500).json({ error: 'Something went wrong. Try again.' });
}

// Phase 158 — why the seller's messages failed: Meta code -> plain words. Same reason twice = one row.
const FAIL_REASONS = {
  131026: 'The number is not on WhatsApp, or uses an old version of it.',
  131047: 'The customer had not written to you in the last 24 hours.',
  131049: 'Meta held the message back because this customer already gets many business messages.',
  131050: 'The customer turned off marketing messages from you.',
  130472: 'Meta held the message back as part of a test it runs.',
  131042: 'Meta could not charge your WhatsApp account. Check its payment method in WhatsApp Manager.',
  131031: 'Meta has locked this WhatsApp account. Check it in WhatsApp Manager.',
  368: 'Meta has paused sending from this account for a policy issue. Check it in WhatsApp Manager.',
  131030: "Meta's test number can only message numbers you added in the Meta dashboard.",
  131021: 'The message was sent to your own business number.',
  131048: 'Meta limited your sending because some people blocked or reported your messages.',
  131056: 'Too many messages to the same number in a short time.',
  130429: 'Too many messages in a short time.',
  80007: 'Too many messages in a short time.',
  131000: 'Meta had a problem sending.',
  131016: 'Meta had a problem sending.',
  132001: 'Meta could not find the message in your WhatsApp account.',
  132015: 'Meta paused this message because of its quality.',
  132016: 'Meta turned this message off because of its quality.',
  190: 'The WhatsApp connection had ended. Connect it again.',
};
function failureReasons(rows) {
  const by = new Map();
  for (const r of rows || []) {
    const title = typeof r.title === 'string' ? r.title.trim().replace(/[.\s]+$/, '').slice(0, 160) : '';
    const text = FAIL_REASONS[r._id]
      || (title ? `Meta said: ${title}.` : `Meta gave no reason${r._id ? ` (error ${r._id})` : ''}.`);
    by.set(text, (by.get(text) || 0) + r.n);
  }
  return [...by.entries()].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 5);
}

// Plain sentence for a failed test send. Meta codes: 131030 recipient not on the test number's
// allowed list, 132001 template missing, 190 token invalid, 131047 outside the 24-hour window.
function testSendError(result) {
  switch (result.reason) {
    case 'invalid_phone':
      return [400, 'Enter the number with its country code, like +91 98765 43210.'];
    case 'not_connected':
      return [409, 'Connect WhatsApp first.'];
    case 'token_expired':
    case 'token_unreadable':
      return [409, 'The access token no longer works. Connect again.'];
    case 'opted_out':
      return [409, 'This number replied STOP, so it gets no messages until it replies START.'];
    case 'no_template':
      return [409, NO_TEST_TEXT];
    default: {
      const code = Number(result.errorCode);
      if (SEND_ERRORS[code]) return [502, SEND_ERRORS[code]];
      const detail = typeof result.detail === 'string' ? result.detail.trim().replace(/[.\s]+$/, '') : '';
      if (detail) return [502, `Meta did not send the message: ${detail}.`];
      return [502, `Meta did not send the message${Number.isFinite(code) && code ? ` (error ${code})` : ''}.`];
    }
  }
}

function connectError(err) {
  const code = Number(err && err.code);
  if (code === 190) return 'Meta says this access token is not valid or has expired.';
  if (code === 100 || code === 200 || code === 10) {
    return 'Meta could not find that WhatsApp Business Account, or the token has no access to it.';
  }
  return `Meta refused the request${Number.isFinite(code) && code ? ` (error ${code})` : ''}.`;
}

// The signup code could not be swapped for a token. Meta answers 100 for an expired or used code.
function exchangeError(err) {
  const code = Number(err && err.code);
  const sub = Number(err && err.subcode);
  const title = String((err && err.title) || '');
  if (sub === 36007 || /expired/i.test(title)) {
    return 'The Meta sign-in expired before it reached us. Click Connect WhatsApp again.';
  }
  if (sub === 36009 || /has been used/i.test(title)) {
    return 'That Meta sign-in was already used. Click Connect WhatsApp again.';
  }
  const nums = [code, sub].filter((n) => Number.isFinite(n) && n > 0).join('/');
  const reason = title && !/^request failed$/.test(title) ? `: ${title.slice(0, 160).replace(/\.$/, '')}` : '';
  return `Meta refused the sign-in${reason}${nums ? ` (error ${nums})` : ''}. Click Connect WhatsApp again.`;
}

// Phase W4c: Meta's answer to a code request ('send') or a code check ('verify') -> [httpStatus, plain text].
function codeError(err, stage) {
  const code = Number(err && err.code);
  const text = [err && err.title, err && err.details, err && err.userMsg].filter(Boolean).join(' ');
  if (code === 190) return [409, 'Meta says the sign-in has ended. Click Connect WhatsApp again.'];
  if (code === 4 || code === 80007 || (err && err.httpStatus === 429) || /too many|rate limit|try again later/i.test(text)) {
    return stage === 'verify'
      ? [429, 'Too many tries. Wait a few minutes, then click Resend code.']
      : [429, 'Meta has sent too many codes to this number. Try again later.'];
  }
  if (stage === 'verify') {
    if (err && err.httpStatus >= 500) return [502, 'Meta could not check the code. Try again.'];
    if (/expire/i.test(text)) return [400, 'That code has expired. Click Resend code.'];
    return [400, "That code didn't work. Check the SMS and try again."];
  }
  return [502, `Meta could not send the code${Number.isFinite(code) && code ? ` (error ${code})` : ''}. Try again.`];
}

/** Whether Meta still wants an ownership code for this number. Meta not answering: false (register as before). */
async function numberNeedsCode(shop, phoneNumberId, accessToken) {
  try {
    const s = await getCodeVerificationStatus({ phoneNumberId, accessToken });
    return Boolean(s) && s !== 'VERIFIED';
  } catch (err) {
    console.warn(`[whatsapp-cloud] number verification check failed for ${shop}: ${String(err && err.message).slice(0, 300)}`);
    return false;
  }
}

/**
 * Claim one code send for the shop: none in the last 30 s, fewer than 5 in the last 24 h. Atomic, so two
 * clicks can't both send. Returns null with the reason when the limit is reached.
 */
async function claimCodeSend(shop, now) {
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const gapAgo = new Date(now.getTime() - CODE_GAP_MS);
  await WhatsAppAccount.updateOne({ shopDomain: shop }, { $pull: { codeSends: { $lte: dayAgo } } });
  const claimed = await WhatsAppAccount.findOneAndUpdate(
    {
      shopDomain: shop,
      codeSends: { $not: { $elemMatch: { $gt: gapAgo } } },
      [`codeSends.${CODES_PER_DAY - 1}`]: { $exists: false },
    },
    { $push: { codeSends: now } },
    { new: true, projection: { _id: 1 } }
  ).lean();
  if (claimed) return { ok: true };
  const cur = await WhatsAppAccount.findOne({ shopDomain: shop }).select('codeSends').lean();
  const sends = (cur && cur.codeSends) || [];
  if (sends.length >= CODES_PER_DAY) {
    return { ok: false, error: `You can ask for ${CODES_PER_DAY} codes a day. Try again tomorrow.` };
  }
  return { ok: false, error: 'Wait 30 seconds before asking for another code.' };
}

/**
 * Phase W4c: ask Meta to text a code to the shop's saved number. The caller has claimed the send
 * (claimCodeSend). Meta saying the number is already verified (136024) registers it at once.
 * Returns { status, body }.
 */
async function sendCode(shop, account, accessToken) {
  const now = new Date();
  try {
    await requestVerificationCode({ phoneNumberId: account.phoneNumberId, accessToken });
  } catch (err) {
    if (!(err instanceof WhatsAppApiError)) throw err;
    if (Number(err.code) === 136024) return completeRegistration(shop, account, accessToken);
    console.warn(`[whatsapp-cloud] code request failed for ${shop}: ${err.message}`);
    const [status, error] = codeError(err, 'send');
    return { status, body: { error } };
  }
  await WhatsAppAccount.updateOne(
    { shopDomain: shop },
    { $set: { status: 'needs_code', codeSentAt: now, codeTries: 0, lastError: null, updatedAt: now } }
  );
  console.log(`[whatsapp-cloud] verification code sent for ${shop}`);
  return { status: 200, body: { needsCode: true, codeSent: true, displayPhoneNumber: account.displayPhoneNumber || null } };
}

/**
 * Phase 176: a number its old store has disconnected can move to another store. Frees it there and returns
 * the PIN we registered it with (Meta refuses a different one), or null. Only called once Meta has shown
 * that this seller's sign-in has the number.
 */
async function freeDisconnectedNumber(shop, phoneNumberId) {
  const old = await WhatsAppAccount.findOneAndUpdate(
    { phoneNumberId, shopDomain: { $ne: shop }, status: 'disconnected' },
    { $set: { phoneNumberId: null, registrationPinEnc: null, updatedAt: new Date() } }
  ).select('registrationPinEnc').lean();
  return old && old.registrationPinEnc ? decryptSecret(old.registrationPinEnc) : null;
}

/**
 * Save a checked connection for the shop (both connect routes). The routes refuse a number another
 * store has before touching Meta; the unique index catches a race. Returns { ok: true } or { status, error }.
 */
async function saveConnection(shop, { wabaId, phoneNumberId, info, accessToken, set }) {
  const now = new Date();
  const prev = await WhatsAppAccount.findOne({ shopDomain: shop }).select('wabaId').lean();
  try {
    await WhatsAppAccount.updateOne(
      { shopDomain: shop },
      {
        $set: {
          wabaId,
          phoneNumberId,
          displayPhoneNumber: info.displayPhoneNumber,
          verifiedName: info.verifiedName,
          accessTokenEnc: encryptSecret(accessToken),
          connectedAt: now,
          disconnectedAt: null,
          updatedAt: now,
          ...set,
        },
      },
      { upsert: true }
    );
  } catch (err) {
    if (err && err.code === 11000) {
      return { status: 409, error: 'This WhatsApp number is already connected to another store.' };
    }
    throw err;
  }
  await followTemplates(shop, prev && prev.wabaId, wabaId, set.status === 'connected');
  return { ok: true };
}

router.get('/:shopDomain', ...guard, async (req, res) => {
  const shop = shopOf(req);
  if (!isAvailable(shop)) return res.json({ available: false });
  try {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [account, byStatus, optOuts, failedBy] = await Promise.all([
      WhatsAppAccount.findOne({ shopDomain: shop })
        // accessTokenEnc only decides whether a code can be sent: never returned.
        .select('status wabaId phoneNumberId displayPhoneNumber verifiedName connectedAt connectedVia tokenExpiresAt lastError messages accessTokenEnc codeSentAt settingUpSince')
        .lean(),
      WhatsAppMessage.aggregate([
        { $match: { shopDomain: shop, createdAt: { $gte: since } } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]),
      WhatsAppOptOut.countDocuments({ shopDomain: shop }),
      WhatsAppMessage.aggregate([
        { $match: { shopDomain: shop, status: 'failed', createdAt: { $gte: since } } },
        { $group: { _id: '$errorCode', title: { $last: '$errorTitle' }, n: { $sum: 1 } } },
        { $sort: { n: -1, _id: 1 } },
      ]),
    ]);
    if (account && account.status === 'connected') {
      // Follow Meta's template review (at most once a minute; never holds the screen up long).
      await within(
        Promise.all([
          automation.syncTemplates(shop).catch((err) => console.error(`[whatsapp-cloud] template sync failed for ${shop}: ${err.message}`)),
          custom.syncCustom(shop).catch((err) => console.error(`[whatsapp-cloud] custom template sync failed for ${shop}: ${err.message}`)),
        ]),
        SYNC_WAIT_MS
      );
    }
    const [templates, customs] = await Promise.all([automation.templateSummary(shop), custom.customSummary(shop)]);
    const n = Object.fromEntries(byStatus.map((r) => [r._id, r.n]));
    const read = n.read || 0;
    const delivered = (n.delivered || 0) + read;
    const stats = {
      sent: (n.sent || 0) + delivered, // accepted by Meta; a row keeps its furthest status
      delivered,
      read,
      failed: n.failed || 0,
    };
    return res.json({
      available: true,
      connectWithToken: isTestShop(shop),
      embeddedSignup: embeddedSignupConfig(),
      account: publicAccount(account),
      messages: messagesOf(account),
      templates,
      custom: customs, // W8: the seller's own versions per message
      stats,
      failures: failureReasons(failedBy), // phase 158: why messages failed, in plain words
      optOuts,
    });
  } catch (err) {
    return serverError(res, 'status', err);
  }
});

router.put('/:shopDomain/messages', ...guard, requireAvailable, async (req, res) => {
  const shop = shopOf(req);
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const keys = Object.keys(body);
  if (!keys.length || keys.some((k) => !MESSAGE_KEYS.includes(k) || typeof body[k] !== 'boolean')) {
    return res.status(400).json({ error: `Send true or false for: ${MESSAGE_KEYS.join(', ')}.` });
  }
  if (NOT_YET.some((k) => body[k] === true)) {
    return res.status(400).json({ error: 'Back in stock alerts on WhatsApp come in a later update.' });
  }
  try {
    const set = { updatedAt: new Date() };
    for (const k of keys) set[`messages.${k}`] = body[k];
    const account = await WhatsAppAccount.findOneAndUpdate(
      { shopDomain: shop, status: 'connected' },
      { $set: set },
      { new: true, projection: { messages: 1 } }
    ).lean();
    if (!account) return res.status(409).json({ error: 'Connect WhatsApp first.' });
    // A message switched on needs its template in the seller's WABA: create it now so Meta's
    // review starts. A failure is saved on the template row and shown on the screen.
    for (const k of keys) {
      if (body[k] !== true || !AUTO_KEYS[k]) continue;
      try {
        await automation.ensureTemplate(shop, AUTO_KEYS[k]);
      } catch (err) {
        console.error(`[whatsapp-cloud] template create failed for ${shop}: ${err.message}`);
      }
    }
    return res.json({ messages: messagesOf(account), templates: await automation.templateSummary(shop) });
  } catch (err) {
    return serverError(res, 'messages', err);
  }
});

// Phase W8: the seller's own version of a message. Meta reviews it; the current message keeps sending meanwhile.
router.put('/:shopDomain/messages/:message/custom', ...guard, requireAvailable, async (req, res) => {
  const shop = shopOf(req);
  try {
    const out = await custom.submitCustom(shop, req.params.message, req.body);
    if (out.status !== 200) return res.status(out.status).json({ error: out.error });
    return res.json({ custom: out.custom });
  } catch (err) {
    return serverError(res, 'custom message', err);
  }
});

router.delete('/:shopDomain/messages/:message/custom', ...guard, requireAvailable, async (req, res) => {
  try {
    const out = await custom.removeCustom(shopOf(req), req.params.message);
    if (out.status !== 200) return res.status(out.status).json({ error: out.error });
    return res.json({ custom: out.custom });
  } catch (err) {
    return serverError(res, 'custom message reset', err);
  }
});

// 20 offer images an hour per shop (Cloudinary storage).
const offerImageLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `shop:${shopOf(req)}`, // the guard has checked the shop
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many images. Try again in an hour.' },
});

// Phase W8: the seller's offer image for a message header, kept on our Cloudinary (no Shopify file scope).
router.post('/:shopDomain/offer-image', ...guard, requireAvailable, offerImageLimiter, express.json({ limit: '8mb' }), async (req, res) => {
  try {
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_UPLOAD_PRESET) {
      return res.status(503).json({ error: 'Image upload is not set up yet.' });
    }
    const dataUrl = req.body && req.body.dataUrl;
    if (typeof dataUrl !== 'string' || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
      return res.status(400).json({ error: 'Use a JPG or PNG image.' });
    }
    const bytes = Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);
    if (bytes > OFFER_IMAGE_MAX_BYTES) return res.status(413).json({ error: 'Use an image under 5 MB.' });
    const result = await uploadImage(dataUrl);
    if (!result || !custom.isOurOfferImage(result.url)) {
      return res.status(502).json({ error: 'Could not save the image. Try again.' });
    }
    return res.json({ url: result.url });
  } catch (err) {
    return serverError(res, 'offer image', err);
  }
});

router.post('/:shopDomain/test', ...guard, requireAvailable, async (req, res) => {
  const shop = shopOf(req);
  const phone = req.body && req.body.phone;
  if (typeof phone !== 'string' || !phone.trim() || phone.length > 32) {
    return res.status(400).json({ error: 'Enter the number with its country code, like +91 98765 43210.' });
  }
  try {
    const recent = await WhatsAppMessage.countDocuments({
      shopDomain: shop,
      kind: 'test',
      createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
    });
    if (recent >= TEST_LIMIT_PER_HOUR) {
      return res.status(429).json({ error: `You can send ${TEST_LIMIT_PER_HOUR} test messages an hour. Try again later.` });
    }
    const template = await automation.testTemplate(shop);
    if (!template) {
      const connected = await WhatsAppAccount.exists({ shopDomain: shop, status: 'connected' });
      const [status, error] = testSendError({ reason: connected ? 'no_template' : 'not_connected' });
      return res.status(status).json({ error, reason: connected ? 'no_template' : 'not_connected' });
    }
    const result = await sendWhatsAppTemplate({ shopDomain: shop, to: phone, kind: 'test', template });
    if (result.sent) return res.json({ sent: true });
    const [status, error] = testSendError(result);
    return res.status(status).json({ error, reason: result.reason });
  } catch (err) {
    return serverError(res, 'test send', err);
  }
});

router.post('/:shopDomain/connect-token', ...guard, requireTestShop, async (req, res) => {
  const shop = shopOf(req);
  const body = req.body || {};
  const wabaId = typeof body.wabaId === 'string' ? body.wabaId.trim() : '';
  const phoneNumberId = typeof body.phoneNumberId === 'string' ? body.phoneNumberId.trim() : '';
  const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
  if (!ID_RE.test(wabaId) || !ID_RE.test(phoneNumberId)) {
    return res.status(400).json({ error: 'The WhatsApp Business Account ID and phone number ID are numbers only.' });
  }
  if (accessToken.length < 20 || accessToken.length > 2048 || /\s/.test(accessToken)) {
    return res.status(400).json({ error: 'Paste the whole access token.' });
  }

  let info;
  try {
    info = await getWabaPhoneNumber({ wabaId, phoneNumberId, accessToken });
  } catch (err) {
    if (err instanceof WhatsAppApiError) return res.status(400).json({ error: connectError(err) });
    return serverError(res, 'connect lookup', err);
  }
  if (!info) {
    return res.status(400).json({ error: 'That phone number ID is not in this WhatsApp Business Account.' });
  }

  try {
    await freeDisconnectedNumber(shop, phoneNumberId);
    if (await WhatsAppAccount.exists({ phoneNumberId, shopDomain: { $ne: shop } })) {
      return res.status(409).json({ error: 'This WhatsApp number is already connected to another store.' });
    }
    const subscribed = await trySubscribe(shop, wabaId, accessToken);
    const saved = await saveConnection(shop, {
      wabaId,
      phoneNumberId,
      info,
      accessToken,
      set: {
        tokenExpiresAt: null,
        connectedVia: 'token',
        status: 'connected',
        lastError: subscribed ? null : WEBHOOK_WARNING,
      },
    });
    if (!saved.ok) return res.status(saved.status).json({ error: saved.error });
    console.log(`[whatsapp-cloud] connected with an access token for ${shop}`);
    return res.json({ connected: true, webhookSubscribed: subscribed });
  } catch (err) {
    return serverError(res, 'connect', err);
  }
});

// Phase W4: the seller finished Meta's Embedded Signup popup. The admin sends the code from FB.login
// and the WABA / number the popup reported; everything else is checked here with Meta.
const EDIT_SETTINGS = 'Click Connect WhatsApp again, choose "Edit settings" in the Meta window';

/**
 * No popup message (the seller continued with earlier settings): read the WhatsApp Business Account the
 * token was shared for, then its number, as Meta documents. A reconnect keeps the shop's own account and
 * number when they are among them. Returns { wabaId, phoneNumberId } or { status, error }.
 */
async function findSharedNumber({ accessToken, sharedWabaIds, wabaId, phoneNumberId, prev }) {
  let waba = wabaId;
  if (!waba) {
    if (sharedWabaIds === null) {
      return { status: 502, error: 'Could not read your WhatsApp account from Meta. Click Connect WhatsApp again.' };
    }
    if (!sharedWabaIds.length) {
      return { status: 400, error: `Meta did not share a WhatsApp Business account with us. ${EDIT_SETTINGS} and pick or create one.` };
    }
    waba = prev && prev.wabaId && sharedWabaIds.includes(prev.wabaId) ? prev.wabaId : sharedWabaIds[0];
  }
  let number = phoneNumberId;
  if (!number) {
    const numbers = await listPhoneNumbers({ wabaId: waba, accessToken });
    if (!numbers.length) {
      return { status: 400, error: `Your WhatsApp Business account has no phone number yet. ${EDIT_SETTINGS} and add your number.` };
    }
    const again = prev && prev.phoneNumberId ? numbers.find((n) => n.id === prev.phoneNumberId) : null;
    if (numbers.length > 1 && !again) {
      return { status: 400, error: `Your WhatsApp Business account has more than one number. ${EDIT_SETTINGS} and pick the number to use.` };
    }
    number = (again || numbers[0]).id;
  }
  return { wabaId: waba, phoneNumberId: number };
}

/**
 * Phase W4b: is this number also on the seller's WhatsApp Business app? Then Meta registered it and we
 * must not. Meta not answering keeps the popup's word (false here).
 */
async function isOnBusinessApp(shop, phoneNumberId, accessToken) {
  try {
    return (await getPhoneNumberPlatform({ phoneNumberId, accessToken })).onBizApp;
  } catch (err) {
    console.warn(`[whatsapp-cloud] number platform check failed for ${shop}: ${String(err && err.message).slice(0, 200)}`);
    return false;
  }
}

router.post('/:shopDomain/connect-embedded', ...guard, requireAvailable, async (req, res) => {
  const shop = shopOf(req);
  const config = embeddedSignupConfig();
  if (!config) return res.status(503).json({ error: 'Connect WhatsApp is not set up yet. Use an access token for now.' });
  const appSecret = String(process.env.META_APP_SECRET || '').trim();

  const body = req.body || {};
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  // From Meta's popup message. It does not come when the seller continues with earlier settings: then
  // both are read from the token below.
  let wabaId = typeof body.wabaId === 'string' ? body.wabaId.trim() : '';
  let phoneNumberId = typeof body.phoneNumberId === 'string' ? body.phoneNumberId.trim() : '';
  // WhatsApp Business app onboarding (the number stays on the seller's app): Meta registers it, we must not.
  let businessApp = body.flow === 'business_app';
  if (code.length < 10 || code.length > 2048 || /\s/.test(code)) {
    return res.status(400).json({ error: 'The Meta sign-in did not finish. Click Connect WhatsApp again.' });
  }
  if ((wabaId && !ID_RE.test(wabaId)) || (phoneNumberId && !ID_RE.test(phoneNumberId))) {
    return res.status(400).json({ error: 'Meta did not say which WhatsApp number you picked. Click Connect WhatsApp again and choose a number.' });
  }

  let accessToken;
  try {
    accessToken = await exchangeCode({ code, appId: config.appId, appSecret, redirectUri: config.redirectUri });
  } catch (err) {
    if (err instanceof WhatsAppApiError) {
      // Meta's reason only: never the code, the token or the app secret.
      console.warn(`[whatsapp-cloud] code exchange refused for ${shop}: ${err.code || '-'}/${err.subcode || '-'} ${String(err.title || '').slice(0, 200)}`);
      return res.status(400).json({ error: exchangeError(err) });
    }
    return serverError(res, 'code exchange', err);
  }

  // The token must be ours; its real end date decides when the seller has to reconnect.
  let tokenExpiresAt = null;
  let sharedWabaIds = null; // null: the token check failed
  try {
    const t = await debugToken({ token: accessToken, appId: config.appId, appSecret });
    if (t.appId && t.appId !== config.appId) {
      return res.status(400).json({ error: 'That Meta sign-in was not for this app. Click Connect WhatsApp again.' });
    }
    tokenExpiresAt = t.expiresAt;
    sharedWabaIds = Array.isArray(t.wabaIds) ? t.wabaIds : [];
  } catch (err) {
    // Not fatal when the popup named the number: sending works; we just cannot warn before the token ends.
    console.warn(`[whatsapp-cloud] token check failed for ${shop}: ${err.message}`);
  }

  let prev;
  try {
    prev = await WhatsAppAccount.findOne({ shopDomain: shop }).select('wabaId phoneNumberId registrationPinEnc').lean();
  } catch (err) {
    return serverError(res, 'embedded connect', err);
  }

  let info;
  try {
    if (!wabaId || !phoneNumberId) {
      const found = await findSharedNumber({ accessToken, sharedWabaIds, wabaId, phoneNumberId, prev });
      if (found.error) return res.status(found.status).json({ error: found.error });
      ({ wabaId, phoneNumberId } = found);
      console.log(`[whatsapp-cloud] WhatsApp account read from the Meta token for ${shop}`);
    }
    info = await getWabaPhoneNumber({ wabaId, phoneNumberId, accessToken });
  } catch (err) {
    if (err instanceof WhatsAppApiError) return res.status(400).json({ error: connectError(err) });
    return serverError(res, 'embedded lookup', err);
  }
  if (!info) return res.status(400).json({ error: 'That number is not in the WhatsApp Business Account you picked.' });

  try {
    const movedPin = await freeDisconnectedNumber(shop, phoneNumberId);
    if (await WhatsAppAccount.exists({ phoneNumberId, shopDomain: { $ne: shop } })) {
      return res.status(409).json({ error: 'This WhatsApp number is already connected to another store.' });
    }
    const subscribed = await trySubscribe(shop, wabaId, accessToken);
    // The popup's message does not always come (W4 notes): Meta's own answer about the number decides too.
    if (!businessApp) businessApp = await isOnBusinessApp(shop, phoneNumberId, accessToken);

    // Register the number for the Cloud API. A reconnect, or a number moved from another store, reuses the
    // PIN we set the first time.
    const samePin = prev && prev.phoneNumberId === phoneNumberId && prev.registrationPinEnc
      ? decryptSecret(prev.registrationPinEnc) : movedPin;
    const pin = /^\d{6}$/.test(String(samePin || '')) ? samePin : newPin();
    // Phase W4c: Meta's popup does not always verify the number. Unverified: text a code instead of
    // registering (Meta refuses that), and register once the seller types the code in.
    let needsCode = !businessApp && (await numberNeedsCode(shop, phoneNumberId, accessToken));

    // A Business app number is connected now. A Cloud API number is saved first and then registered
    // (phase W4d: or held for Meta's review).
    const saved = await saveConnection(shop, {
      wabaId,
      phoneNumberId,
      info,
      accessToken,
      set: {
        tokenExpiresAt,
        connectedVia: 'embedded_signup',
        registrationPinEnc: businessApp ? null : encryptSecret(pin),
        // A Cloud API number is being set up until the registration below ends (phase W4d).
        status: businessApp ? 'connected' : needsCode ? 'needs_code' : 'in_review',
        lastError: businessApp && !subscribed ? WEBHOOK_WARNING : null,
        settingUpSince: businessApp || needsCode ? null : new Date(),
        reviewStatus: null,
        // Keeps the poller off this account while the registration below runs; if the server stops in
        // between, the poller takes it over then.
        reviewCheckAt: businessApp || needsCode ? null : new Date(Date.now() + 10 * 60 * 1000),
        registerAsap: !businessApp && !needsCode,
        codeSentAt: null,
        codeTries: 0,
      },
    });
    if (!saved.ok) return res.status(saved.status).json({ error: saved.error });
    if (!businessApp && !needsCode) {
      const out = await registerWithin(
        shop,
        { phoneNumberId, wabaId, registrationPinEnc: encryptSecret(pin) },
        accessToken,
        { subscribed }
      );
      if (out.needsCode) needsCode = true; // 133006 from Meta: text a code below
      else if (out.status !== 200) return res.status(out.status).json(out.body);
    }
    if (needsCode) {
      const account = { phoneNumberId, wabaId, displayPhoneNumber: info.displayPhoneNumber, registrationPinEnc: encryptSecret(pin) };
      const slot = await claimCodeSend(shop, new Date());
      const out = slot.ok ? await sendCode(shop, account, accessToken) : { status: 429, body: { error: slot.error } };
      // A code that could not be sent: the page offers Send code, and shows why here.
      return res.status(out.status).json(out.body.error ? { ...out.body, needsCode: true } : out.body);
    }
    console.log(`[whatsapp-cloud] connected with Embedded Signup for ${shop}`);
    return res.json({ connected: true, webhookSubscribed: subscribed, tokenExpiresAt });
  } catch (err) {
    return serverError(res, 'embedded connect', err);
  }
});

router.post('/:shopDomain/disconnect', ...guard, requireAvailable, async (req, res) => {
  const shop = shopOf(req);
  try {
    await disconnectAccount({ shopDomain: shop }, null);
    console.log(`[whatsapp-cloud] disconnected by the seller for ${shop}`);
    return res.json({ disconnected: true });
  } catch (err) {
    return serverError(res, 'disconnect', err);
  }
});

// Phase W4c: text a (new) code to the number waiting for one. Already verified: registers at once (or
// waits for Meta's review, W4d). Rate limited per store.
router.post('/:shopDomain/resend-code', ...guard, requireAvailable, async (req, res) => {
  const shop = shopOf(req);
  try {
    const account = await WhatsAppAccount.findOne({ shopDomain: shop }).select(CODE_FIELDS).lean();
    if (!waitsForCode(account)) {
      return res.status(409).json({ error: 'No number is waiting for a code. Click Connect WhatsApp.' });
    }
    const accessToken = decryptSecret(account.accessTokenEnc);
    if (!accessToken) return res.status(409).json({ error: 'Click Connect WhatsApp again.' });
    const slot = await claimCodeSend(shop, new Date());
    if (!slot.ok) return res.status(429).json({ error: slot.error });
    const verified = (await getCodeVerificationStatus({ phoneNumberId: account.phoneNumberId, accessToken }).catch((err) => {
      console.warn(`[whatsapp-cloud] number verification check failed for ${shop}: ${String(err && err.message).slice(0, 300)}`);
      return null;
    })) === 'VERIFIED';
    const out = verified ? await registerWithin(shop, account, accessToken) : await sendCode(shop, account, accessToken);
    return res.status(out.status).json(out.body);
  } catch (err) {
    return serverError(res, 'code send', err);
  }
});

// Phase W4c: the seller typed the SMS code. Meta checks it, then we register the number with our PIN.
router.post('/:shopDomain/verify-code', ...guard, requireAvailable, async (req, res) => {
  const shop = shopOf(req);
  const raw = req.body && req.body.code;
  const code = typeof raw === 'string' ? raw.replace(/[\s-]/g, '') : '';
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code from the SMS.' });
  try {
    // One try counted per check, at most CODE_TRIES per code sent.
    const account = await WhatsAppAccount.findOneAndUpdate(
      { shopDomain: shop, status: 'needs_code', codeSentAt: { $ne: null }, codeTries: { $lt: CODE_TRIES } },
      { $inc: { codeTries: 1 } },
      { new: true, projection: CODE_FIELDS }
    ).lean();
    if (!account) {
      const cur = await WhatsAppAccount.findOne({ shopDomain: shop }).select('status codeSentAt').lean();
      if (cur && cur.status === 'needs_code' && cur.codeSentAt) {
        return res.status(429).json({ error: 'Too many wrong codes. Click Resend code.' });
      }
      return res.status(409).json({ error: 'Ask for a code first.' });
    }
    const accessToken = decryptSecret(account.accessTokenEnc);
    if (!accessToken) return res.status(409).json({ error: 'Click Connect WhatsApp again.' });
    try {
      await verifyPhoneCode({ phoneNumberId: account.phoneNumberId, accessToken, code });
    } catch (err) {
      if (!(err instanceof WhatsAppApiError)) throw err;
      const said = [err.title, err.details, err.userMsg].filter(Boolean).join(' ');
      if (!/already verified/i.test(said)) {
        // Meta's reason only, never the code.
        console.warn(`[whatsapp-cloud] code check failed for ${shop}: ${String(err.message).split(code).join('[code]')}`);
        const [status, error] = codeError(err, 'verify');
        return res.status(status).json({ error });
      }
    }
    const out = await registerWithin(shop, account, accessToken);
    return res.status(out.status).json(out.body);
  } catch (err) {
    return serverError(res, 'code check', err);
  }
});

router._helpers = {
  betaShops, testSendError, connectError, exchangeError, registerError, embeddedSignupConfig, newPin, findSharedNumber,
  ES_REDIRECT_URI, maskPhone, waitsForCode, codeError,
  setRegisterWait(ms) { registerWaitMs = ms; }, // tests
};
module.exports = router;
