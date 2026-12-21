// The only way the app sends a WhatsApp Cloud API message. Every send passes these gates:
//   1. the number parses to E.164
//   2. the shop has a connected WhatsApp account with a readable, unexpired token
//   3. the number has not opted out (STOP reply, WhatsAppOptOut row, or the seller marked the
//      profile opted out)
// Callers get { sent: true, wamid } or { sent: false, reason }. Never logs numbers or tokens.
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const Profile = require('../models/Profile');
const { decryptSecret } = require('../utils/appCredentials');
const { sendTemplate, WhatsAppApiError } = require('../utils/whatsappCloud');
const { normalizePhone } = require('../utils/phone');

// Meta's "access token invalid or expired" error code.
const TOKEN_INVALID_CODE = 190;

async function isOptedOut(shopDomain, phone) {
  const [row, profile] = await Promise.all([
    WhatsAppOptOut.exists({ shopDomain, phone }),
    Profile.exists({
      shopDomain,
      'channels.whatsapp.phone': phone,
      'channels.whatsapp.optedOutAt': { $ne: null },
    }),
  ]);
  return Boolean(row || profile);
}

// Shopper replied STOP (or the seller opted them out): block every future send to this number.
async function recordOptOut(shopDomain, phone, source = 'reply_stop') {
  const now = new Date();
  await WhatsAppOptOut.updateOne(
    { shopDomain, phone },
    { $setOnInsert: { shopDomain, phone, source, createdAt: now } },
    { upsert: true }
  );
  await Profile.updateMany(
    { shopDomain, 'channels.whatsapp.phone': phone, 'channels.whatsapp.optedOutAt': null },
    { $set: { 'channels.whatsapp.optedOutAt': now } }
  );
}

// Shopper replied START: lift the block. This does not grant marketing consent by itself.
async function clearOptOut(shopDomain, phone) {
  await WhatsAppOptOut.deleteOne({ shopDomain, phone });
  await Profile.updateMany(
    { shopDomain, 'channels.whatsapp.phone': phone, 'channels.whatsapp.optedOutAt': { $ne: null } },
    { $set: { 'channels.whatsapp.optedOutAt': null } }
  );
}

// Seller removed our app in Meta (or disconnected): wipe the token, keep the row for history.
async function disconnectAccount(filter, reason = null) {
  const now = new Date();
  return WhatsAppAccount.updateMany(filter, {
    $set: {
      status: 'disconnected',
      accessTokenEnc: null,
      tokenExpiresAt: null,
      disconnectedAt: now,
      lastError: reason,
      updatedAt: now,
    },
  });
}

/**
 * Send an approved template from the shop's own WhatsApp number.
 * @param {object} p
 * @param {string} p.shopDomain
 * @param {string} p.to            shopper number (E.164, or national with defaultCountry)
 * @param {string} p.kind          WhatsAppMessage kind
 * @param {{name: string, language?: string, components?: Array}} p.template
 * @param {string} [p.defaultCountry='IN']
 */
async function sendWhatsAppTemplate({ shopDomain, to, kind = 'other', template, defaultCountry = 'IN' }) {
  const shop = String(shopDomain || '').trim().toLowerCase();
  const phone = normalizePhone(to, defaultCountry);
  if (!shop || !phone) return { sent: false, reason: 'invalid_phone' };
  if (!template || !template.name) return { sent: false, reason: 'no_template' };

  const account = await WhatsAppAccount.findOne({ shopDomain: shop }).lean();
  if (!account || account.status !== 'connected' || !account.phoneNumberId || !account.accessTokenEnc) {
    return { sent: false, reason: 'not_connected' };
  }
  if (account.tokenExpiresAt && new Date(account.tokenExpiresAt) <= new Date()) {
    return { sent: false, reason: 'token_expired' };
  }
  if (await isOptedOut(shop, phone)) return { sent: false, reason: 'opted_out' };

  const accessToken = decryptSecret(account.accessTokenEnc);
  if (!accessToken) return { sent: false, reason: 'token_unreadable' };

  const base = { shopDomain: shop, phone, kind, templateName: template.name };
  try {
    const { wamid } = await sendTemplate({
      phoneNumberId: account.phoneNumberId,
      accessToken,
      to: phone,
      name: template.name,
      language: template.language || 'en',
      components: template.components,
    });
    await WhatsAppMessage.create({ ...base, wamid, status: 'sent' });
    return { sent: true, wamid };
  } catch (err) {
    if (!(err instanceof WhatsAppApiError)) throw err;
    await WhatsAppMessage.create({
      ...base,
      status: 'failed',
      errorCode: Number.isFinite(Number(err.code)) ? Number(err.code) : null,
      errorTitle: err.title,
    });
    if (Number(err.code) === TOKEN_INVALID_CODE) {
      await WhatsAppAccount.updateOne(
        { shopDomain: shop },
        { $set: { status: 'error', lastError: 'Access token is no longer valid', updatedAt: new Date() } }
      );
    }
    console.warn(`[whatsapp] send failed for ${shop}: ${err.message}`);
    // Meta's own reason (cleaned, numbers masked), for a code the admin has no plain words for.
    const detail = err.userMsg || err.details || null;
    return { sent: false, reason: 'api_error', errorCode: err.code, ...(detail ? { detail } : {}) };
  }
}

module.exports = {
  isOptedOut,
  recordOptOut,
  clearOptOut,
  disconnectAccount,
  sendWhatsAppTemplate,
};
