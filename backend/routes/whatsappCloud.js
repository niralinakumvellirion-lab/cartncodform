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
 *   POST /:shopDomain/disconnect      deletes the access token
 *
 * Never logs or returns access tokens or phone numbers.
 */

const express = require('express');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const { encryptSecret } = require('../utils/appCredentials');
const { getWabaPhoneNumber, subscribeApp, WhatsAppApiError } = require('../utils/whatsappCloud');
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

router.get('/:shopDomain', ...guard, async (req, res) => {
  const shop = shopOf(req);
  if (!isAvailable(shop)) return res.json({ available: false });
  try {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [account, byStatus, optOuts] = await Promise.all([
      WhatsAppAccount.findOne({ shopDomain: shop })
        .select('status wabaId phoneNumberId displayPhoneNumber verifiedName connectedAt lastError messages')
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
    const taken = await WhatsAppAccount.exists({ phoneNumberId, shopDomain: { $ne: shop } });
    if (taken) return res.status(409).json({ error: 'This WhatsApp number is already connected to another store.' });

    // Webhooks (delivery status, STOP replies) only arrive once our app is subscribed to the WABA.
    let subscribed = false;
    try {
      subscribed = await subscribeApp({ wabaId, accessToken });
    } catch (err) {
      console.warn(`[whatsapp-cloud] webhook subscribe failed for ${shop}: ${err.message}`);
    }

    const now = new Date();
    await WhatsAppAccount.updateOne(
      { shopDomain: shop },
      {
        $set: {
          wabaId,
          phoneNumberId,
          displayPhoneNumber: info.displayPhoneNumber,
          verifiedName: info.verifiedName,
          accessTokenEnc: encryptSecret(accessToken),
          tokenExpiresAt: null,
          status: 'connected',
          lastError: subscribed ? null : 'Delivery updates and STOP replies may not arrive: webhook subscription failed.',
          connectedAt: now,
          disconnectedAt: null,
          updatedAt: now,
        },
      },
      { upsert: true }
    );
    console.log(`[whatsapp-cloud] connected with an access token for ${shop}`);
    return res.json({ connected: true, webhookSubscribed: subscribed });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ error: 'This WhatsApp number is already connected to another store.' });
    }
    return serverError(res, 'connect', err);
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

router._helpers = { betaShops, testSendError, connectError };
module.exports = router;
