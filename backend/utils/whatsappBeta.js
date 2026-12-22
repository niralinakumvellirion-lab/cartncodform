'use strict';

/**
 * Who can use WhatsApp (phase W9): every store, once Meta's Connect WhatsApp button is set up here
 * (META_APP_ID, WHATSAPP_ES_CONFIG_ID, META_APP_SECRET). Taking one of them away closes it again for all
 * but the test stores.
 *
 * WHATSAPP_BETA_SHOPS (comma-separated shop domains) are the test stores: they can also connect by pasting
 * an access token.
 */
const ID_RE = /^\d{5,30}$/;

function betaShops() {
  return new Set(
    String(process.env.WHATSAPP_BETA_SHOPS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function isTestShop(shop) {
  return betaShops().has(String(shop || '').trim().toLowerCase());
}

/** Meta's app and Embedded Signup configuration ids, or null while the button is not set up. */
function signupIds() {
  const appId = String(process.env.META_APP_ID || '').trim();
  const configId = String(process.env.WHATSAPP_ES_CONFIG_ID || '').trim();
  const secret = String(process.env.META_APP_SECRET || '').trim();
  if (!ID_RE.test(appId) || !ID_RE.test(configId) || !secret) return null;
  return { appId, configId };
}

function isAvailable(shop) {
  return signupIds() !== null || isTestShop(shop);
}

module.exports = { betaShops, isTestShop, signupIds, isAvailable };
