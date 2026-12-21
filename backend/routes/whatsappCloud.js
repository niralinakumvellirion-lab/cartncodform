'use strict';

/**
 * Seller WhatsApp settings (phase W2), mounted at /api/whatsapp-cloud by server.js.
 * Settings > WhatsApp in the admin uses these. Every route: requireAuth + requireStoreOwner,
 * scoped by shopDomain.
 *
 * Until Embedded Signup ships (W4) this is a beta: only shops listed in WHATSAPP_BETA_SHOPS see it.
 * For everyone else GET answers { available: false } and every write route is 404.
 *
 *   GET  /:shopDomain                 status, message toggles, template approval, 30-day counts, STOP count
 *   PUT  /:shopDomain/messages        { orderConfirmation?, abandonedCart?, backInStock? } booleans;
 *                                     switching a message on creates its template in the seller's
 *                                     WABA (phase W3). backInStock can only be off until it ships.
 *   POST /:shopDomain/test            { phone }  Meta's hello_world template, 5 per hour
 *   POST /:shopDomain/connect-token   { wabaId, phoneNumberId, accessToken }  beta connect
 *   POST /:shopDomain/connect-embedded { code, wabaId?, phoneNumberId?, flow }  Connect WhatsApp button
 *                                     (Meta Embedded Signup, phase W4)
 *   POST /:shopDomain/disconnect      deletes the access token
 *
 * Embedded Signup is offered only when META_APP_ID, WHATSAPP_ES_CONFIG_ID and META_APP_SECRET are set.
 * Never logs or returns access tokens, signup codes, PINs or phone numbers.
 */

const crypto = require('crypto');
const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const { encryptSecret, decryptSecret } = require('../utils/appCredentials');
const {
  getWabaPhoneNumber, listPhoneNumbers, subscribeApp, exchangeCode, debugToken, registerPhone, graphVersion,
  getPhoneNumberPlatform, WhatsAppApiError,
} = require('../utils/whatsappCloud');
const { sendWhatsAppTemplate, disconnectAccount } = require('../services/whatsappSender');
const automation = require('../services/whatsappAutomation');
const { TEMPLATES } = require('../utils/whatsappTemplates');

const router = express.Router();
const guard = [requireAuth, requireStoreOwner];

const MESSAGE_KEYS = ['orderConfirmation', 'abandonedCart', 'backInStock'];
const TEST_LIMIT_PER_HOUR = 5;
// Meta adds this template to every new WhatsApp Business Account.
const TEST_TEMPLATE = { name: 'hello_world', language: 'en_US' };
const ID_RE = /^\d{5,30}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
// Settings keys that send automatically (phase W3) -> template key.
const AUTO_KEYS = Object.fromEntries(Object.values(TEMPLATES).map((t) => [t.setting, t.key]));
const NOT_YET = ['backInStock'];
const SYNC_WAIT_MS = 4000;

// Resolve to the promise's result, or to undefined once `ms` passes (the work carries on).
function within(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => { timer = setTimeout(resolve, ms); }),
  ]).finally(() => clearTimeout(timer));
}

function shopOf(req) {
  return String(req.params.shopDomain || '').trim().toLowerCase();
}

function betaShops() {
  return new Set(
    String(process.env.WHATSAPP_BETA_SHOPS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function isAvailable(shop) {
  return betaShops().has(shop);
}

function requireBeta(req, res, next) {
  if (!isAvailable(shopOf(req))) return res.status(404).json({ error: 'Not found' });
  next();
}

/** What the admin needs to open Meta's Embedded Signup, or null while it is not set up. */
// Where Meta's sign-in window returns (frontend app/whatsapp-connected). Meta ties the code to it, so the
// swap sends exactly this; it must be listed exactly in the Meta app's Valid OAuth Redirect URIs.
const ES_REDIRECT_URI = 'https://app.shopireachboost.com/whatsapp-connected';

function embeddedSignupConfig() {
  const appId = String(process.env.META_APP_ID || '').trim();
  const configId = String(process.env.WHATSAPP_ES_CONFIG_ID || '').trim();
  const secret = String(process.env.META_APP_SECRET || '').trim();
  if (!ID_RE.test(appId) || !ID_RE.test(configId) || !secret) return null;
  return { appId, configId, graphVersion: graphVersion(), redirectUri: ES_REDIRECT_URI };
}

function messagesOf(account) {
  const m = (account && account.messages) || {};
  const out = {};
  for (const k of MESSAGE_KEYS) out[k] = Boolean(m[k]);
  return out;
}

function publicAccount(account) {
  if (!account) return { status: 'disconnected' };
  return {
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
}

function serverError(res, where, err) {
  console.error(`[whatsapp-cloud] ${where} failed: ${err && err.message}`);
  return res.status(500).json({ error: 'Something went wrong. Try again.' });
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
    default: {
      const code = Number(result.errorCode);
      if (code === 131030) {
        return [502, "Meta's test number can only message numbers you added as recipients in the Meta dashboard."];
      }
      if (code === 132001) return [502, 'The hello_world template is not on this WhatsApp Business Account.'];
      if (code === 190) return [502, 'Meta says the access token is not valid any more. Connect again.'];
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

// Registering the number failed: the number cannot send yet. 133005: a different two-step PIN is set.
function registerError(err) {
  const code = Number(err && err.code);
  if (code === 133005) {
    return 'This number already has a two-step verification PIN. Turn it off in WhatsApp Manager, then connect again.';
  }
  return `Meta did not finish setting up this number${Number.isFinite(code) && code ? ` (error ${code})` : ''}. Connect again.`;
}

function newPin() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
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
    for (const [setting, key] of Object.entries(AUTO_KEYS)) {
      if (account && account.messages && account.messages[setting]) await automation.ensureTemplate(shop, key);
    }
    // W6a: the COD form OTP template, when the seller has OTP on (never throws).
    await require('../utils/codOtp').ensureOtpTemplate(shop);
  } catch (err) {
    console.error(`[whatsapp-cloud] template follow-up failed for ${shop}: ${err.message}`);
  }
}

// Webhooks (delivery status, STOP replies) only arrive once our app is subscribed to the WABA.
async function trySubscribe(shop, wabaId, accessToken) {
  try {
    return await subscribeApp({ wabaId, accessToken });
  } catch (err) {
    console.warn(`[whatsapp-cloud] webhook subscribe failed for ${shop}: ${err.message}`);
    return false;
  }
}

const WEBHOOK_WARNING = 'Delivery updates and STOP replies may not arrive: webhook subscription failed.';

router.get('/:shopDomain', ...guard, async (req, res) => {
  const shop = shopOf(req);
  if (!isAvailable(shop)) return res.json({ available: false });
  try {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [account, byStatus, optOuts] = await Promise.all([
      WhatsAppAccount.findOne({ shopDomain: shop })
        .select('status wabaId phoneNumberId displayPhoneNumber verifiedName connectedAt connectedVia tokenExpiresAt lastError messages')
        .lean(),
      WhatsAppMessage.aggregate([
        { $match: { shopDomain: shop, createdAt: { $gte: since } } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]),
      WhatsAppOptOut.countDocuments({ shopDomain: shop }),
    ]);
    if (account && account.status === 'connected') {
      // Follow Meta's template review (at most once a minute; never holds the screen up long).
      await within(
        automation.syncTemplates(shop).catch((err) => console.error(`[whatsapp-cloud] template sync failed for ${shop}: ${err.message}`)),
        SYNC_WAIT_MS
      );
    }
    const templates = await automation.templateSummary(shop);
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
      connectWithToken: true,
      embeddedSignup: embeddedSignupConfig(),
      account: publicAccount(account),
      messages: messagesOf(account),
      templates,
      stats,
      optOuts,
    });
  } catch (err) {
    return serverError(res, 'status', err);
  }
});

router.put('/:shopDomain/messages', ...guard, requireBeta, async (req, res) => {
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

router.post('/:shopDomain/test', ...guard, requireBeta, async (req, res) => {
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
    const result = await sendWhatsAppTemplate({ shopDomain: shop, to: phone, kind: 'test', template: TEST_TEMPLATE });
    if (result.sent) return res.json({ sent: true });
    const [status, error] = testSendError(result);
    return res.status(status).json({ error, reason: result.reason });
  } catch (err) {
    return serverError(res, 'test send', err);
  }
});

router.post('/:shopDomain/connect-token', ...guard, requireBeta, async (req, res) => {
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

router.post('/:shopDomain/connect-embedded', ...guard, requireBeta, async (req, res) => {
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
    if (await WhatsAppAccount.exists({ phoneNumberId, shopDomain: { $ne: shop } })) {
      return res.status(409).json({ error: 'This WhatsApp number is already connected to another store.' });
    }
    const subscribed = await trySubscribe(shop, wabaId, accessToken);
    // The popup's message does not always come (W4 notes): Meta's own answer about the number decides too.
    if (!businessApp) businessApp = await isOnBusinessApp(shop, phoneNumberId, accessToken);

    // Register the number for the Cloud API. A reconnect reuses the PIN we set the first time.
    const samePin = prev && prev.phoneNumberId === phoneNumberId && prev.registrationPinEnc
      ? decryptSecret(prev.registrationPinEnc) : null;
    const pin = /^\d{6}$/.test(String(samePin || '')) ? samePin : newPin();
    let registerFailed = null;
    if (!businessApp) {
      try {
        await registerPhone({ phoneNumberId, accessToken, pin });
      } catch (err) {
        if (!(err instanceof WhatsAppApiError)) throw err;
        registerFailed = registerError(err);
        console.warn(`[whatsapp-cloud] number registration failed for ${shop}: ${err.message}`);
      }
    }

    const saved = await saveConnection(shop, {
      wabaId,
      phoneNumberId,
      info,
      accessToken,
      set: {
        tokenExpiresAt,
        connectedVia: 'embedded_signup',
        registrationPinEnc: businessApp ? null : encryptSecret(pin),
        status: registerFailed ? 'error' : 'connected',
        lastError: registerFailed || (subscribed ? null : WEBHOOK_WARNING),
      },
    });
    if (!saved.ok) return res.status(saved.status).json({ error: saved.error });
    if (registerFailed) return res.status(502).json({ error: registerFailed });
    console.log(`[whatsapp-cloud] connected with Embedded Signup for ${shop}`);
    return res.json({ connected: true, webhookSubscribed: subscribed, tokenExpiresAt });
  } catch (err) {
    return serverError(res, 'embedded connect', err);
  }
});

router.post('/:shopDomain/disconnect', ...guard, requireBeta, async (req, res) => {
  const shop = shopOf(req);
  try {
    await disconnectAccount({ shopDomain: shop }, null);
    console.log(`[whatsapp-cloud] disconnected by the seller for ${shop}`);
    return res.json({ disconnected: true });
  } catch (err) {
    return serverError(res, 'disconnect', err);
  }
});

router._helpers = {
  betaShops, testSendError, connectError, exchangeError, registerError, embeddedSignupConfig, newPin, findSharedNumber,
  ES_REDIRECT_URI,
};
module.exports = router;
