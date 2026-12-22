'use strict';

/** Which stores can connect WhatsApp today: WHATSAPP_BETA_SHOPS, comma-separated shop domains. */
function betaShops() {
  return new Set(
    String(process.env.WHATSAPP_BETA_SHOPS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function isAvailable(shop) {
  return betaShops().has(String(shop || '').trim().toLowerCase());
}

module.exports = { betaShops, isAvailable };
