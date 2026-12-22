// Meta WhatsApp Business webhook: https://api.shopireachboost.com/api/meta/whatsapp/webhook
// GET  = Meta's one-time subscription check (WHATSAPP_WEBHOOK_VERIFY_TOKEN).
// POST = signed events (META_APP_SECRET): delivery statuses, shopper replies, account changes.
// Not a seller /api route: Meta calls it, so it is authenticated by Meta's signature instead of
// requireAuth. Inbound message text is never stored or logged; only STOP/START and the COD form's
// "Verify my number: 123456" (phase W6d) are acted on.
const crypto = require('crypto');
const express = require('express');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const { verifySignature, isStopReply, isStartReply, waIdToE164 } = require('../utils/whatsappCloud');
const { recordOptOut, clearOptOut, disconnectAccount } = require('../services/whatsappSender');

const router = express.Router();

// Delivery statuses only move forward; webhooks can arrive out of order.
const RANK = { sent: 1, delivered: 2, read: 3 };

function sameString(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

router.get('/webhook', (req, res) => {
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (
    expected &&
    mode === 'subscribe' &&
    typeof token === 'string' &&
    sameString(token, expected) &&
    typeof challenge === 'string' &&
    /^[A-Za-z0-9_-]{1,200}$/.test(challenge)
  ) {
    return res.status(200).type('text/plain').send(challenge);
  }
  return res.sendStatus(403);
});

router.post('/webhook', async (req, res) => {
  if (!verifySignature(req.rawBody, req.get('x-hub-signature-256'), process.env.META_APP_SECRET)) {
    console.warn('[whatsapp-webhook] missing or bad signature, rejected');
    return res.sendStatus(401);
  }
  try {
    await handleEvent(req.body);
  } catch (err) {
    // Still 200: Meta would otherwise retry the same batch for days.
    console.error('[whatsapp-webhook] processing failed:', err.message);
  }
  return res.sendStatus(200);
});

function toDate(ts) {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
}

async function applyStatus(shopDomain, s) {
  if (!s || typeof s.id !== 'string') return;
  const statusAt = toDate(s.timestamp);
  if (s.status === 'failed') {
    const e = (Array.isArray(s.errors) && s.errors[0]) || {};
    const code = Number(e.code);
    await WhatsAppMessage.updateOne(
      { shopDomain, wamid: s.id },
      {
        $set: {
          status: 'failed',
          statusAt,
          errorCode: Number.isFinite(code) ? code : null,
          errorTitle: typeof e.title === 'string' ? e.title.slice(0, 200) : null,
        },
      }
    );
    return;
  }
  const rank = RANK[s.status];
  if (!rank) return;
  const lower = Object.keys(RANK).filter((k) => RANK[k] < rank);
  await WhatsAppMessage.updateOne(
    { shopDomain, wamid: s.id, status: { $in: lower } },
    { $set: { status: s.status, statusAt } }
  );
}

function replyText(m) {
  if (m.type === 'text') return m.text && m.text.body;
  if (m.type === 'button') return m.button && (m.button.text || m.button.payload);
  if (m.type === 'interactive') {
    const r = m.interactive && (m.interactive.button_reply || m.interactive.list_reply);
    return r && r.title;
  }
  return null;
}

async function applyInbound(shopDomain, m) {
  if (!m) return;
  const phone = waIdToE164(m.from); // null when Meta leaves the number out (WhatsApp usernames)
  const text = replyText(m);
  // Phase W6d: the shopper sent the COD form's code. Checked first: a code message is nothing else.
  if (m.type === 'text') {
    try {
      const r = await require('../utils/codOtp').matchInbound({
        shopDomain, from: phone, text, msgId: m.id, msgTime: m.timestamp ? toDate(m.timestamp) : null,
      });
      if (r.handled) return;
    } catch (err) {
      console.warn(`[whatsapp-webhook] COD code check failed for ${shopDomain}: ${err.message}`);
    }
  }
  if (!phone) return;
  if (isStopReply(text)) await recordOptOut(shopDomain, phone, 'reply_stop');
  else if (isStartReply(text)) await clearOptOut(shopDomain, phone);
}

async function handleMessages(value) {
  const phoneNumberId = value && value.metadata && value.metadata.phone_number_id;
  if (typeof phoneNumberId !== 'string' || !/^\d+$/.test(phoneNumberId)) return;
  const account = await WhatsAppAccount.findOne({ phoneNumberId }).select('shopDomain').lean();
  if (!account) return; // a number not connected to any shop
  for (const s of Array.isArray(value.statuses) ? value.statuses : []) {
    await applyStatus(account.shopDomain, s);
  }
  for (const m of Array.isArray(value.messages) ? value.messages : []) {
    await applyInbound(account.shopDomain, m);
  }
}

async function handleEvent(body) {
  if (!body || body.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) return;
  for (const entry of body.entry) {
    for (const change of (entry && Array.isArray(entry.changes) ? entry.changes : [])) {
      const value = (change && change.value) || {};
      if (change.field === 'messages') {
        await handleMessages(value);
      } else if (change.field === 'message_template_status_update' && typeof entry.id === 'string') {
        // Meta reviewed one of our templates (phase W3): APPROVED / REJECTED / PAUSED / ...
        await require('../services/whatsappAutomation').applyTemplateStatusEvent(entry.id, value);
      } else if (change.field === 'account_review_update' && typeof entry.id === 'string') {
        // Meta finished reviewing a WhatsApp account (phase W4d): APPROVED registers a held number.
        await require('../services/whatsappRegistration').applyAccountReview(entry.id, value);
      } else if (
        change.field === 'account_update' &&
        value.event === 'PARTNER_REMOVED' &&
        typeof entry.id === 'string' &&
        /^\d+$/.test(entry.id)
      ) {
        await disconnectAccount({ wabaId: entry.id }, 'Removed in Meta Business settings');
      }
    }
  }
}

router._handleEvent = handleEvent; // unit tests
module.exports = router;
