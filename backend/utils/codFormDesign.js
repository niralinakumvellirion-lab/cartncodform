/**
 * Phase 141 — the COD form's design (words, colours, extra fields) and the COD button's text and colours,
 * set by the seller on the admin's "COD form design" page. Pure helpers + load/save.
 * The button settings go to the theme block through the app-data metafield cartncodform.cod_button.
 */
const CodFormDesign = require('../models/CodFormDesign');
const Store = require('../models/Store');
const { shopifyGraphQL } = require('./shopifyGraphQL');
const { refreshAccessTokenIfNeeded } = require('./shopify');

const DEFAULTS = {
  texts: {
    title: 'Cash on Delivery',
    subtitle: 'Pay in cash when your order arrives.',
    buttonText: 'Place order · Pay on delivery',
    thankYouTitle: 'Order placed!',
    thankYouText: 'Thank you! We will call or WhatsApp you soon to confirm. Pay in cash when it arrives.',
  },
  colors: { button: '#18181B', buttonText: '#FFFFFF' },
  fields: {
    email: { show: true, required: false },
    city: { show: true, required: false },
    landmark: { show: false, required: false },
  },
  codButton: { label: 'Order with Cash on Delivery', soldOutLabel: 'Sold out', color: '#111827', textColor: '#FFFFFF' },
};
const TEXT_MAX = { title: 40, subtitle: 90, buttonText: 40, thankYouTitle: 40, thankYouText: 200 };
const BUTTON_MAX = { label: 40, soldOutLabel: 30 };
const HEX = /^#[0-9a-fA-F]{6}$/;

const clean = (v, max) => String(v == null ? '' : v).replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const hex = (v, d) => (HEX.test(String(v || '').trim()) ? String(v).trim().toUpperCase() : d);

/** Any saved or sent design -> a full, safe design (blank text -> the default). */
function normalize(raw) {
  const r = raw || {};
  const t = r.texts || {};
  const c = r.colors || {};
  const f = r.fields || {};
  const b = r.codButton || {};
  const texts = {};
  for (const k of Object.keys(DEFAULTS.texts)) texts[k] = clean(t[k], TEXT_MAX[k]) || DEFAULTS.texts[k];
  const fields = {};
  for (const k of Object.keys(DEFAULTS.fields)) {
    const x = f[k] || {};
    const show = typeof x.show === 'boolean' ? x.show : DEFAULTS.fields[k].show;
    fields[k] = { show, required: show && x.required === true };
  }
  return {
    texts,
    colors: { button: hex(c.button, DEFAULTS.colors.button), buttonText: hex(c.buttonText, DEFAULTS.colors.buttonText) },
    fields,
    codButton: {
      label: clean(b.label, BUTTON_MAX.label) || DEFAULTS.codButton.label,
      soldOutLabel: clean(b.soldOutLabel, BUTTON_MAX.soldOutLabel) || DEFAULTS.codButton.soldOutLabel,
      color: hex(b.color, DEFAULTS.codButton.color),
      textColor: hex(b.textColor, DEFAULTS.codButton.textColor),
    },
  };
}

/** Landmark goes into the address the seller already sees on the order. */
function joinLandmark(address, landmark) {
  const a = String(address || '').trim();
  const l = clean(landmark, 120);
  return l ? `${a}${a ? ', ' : ''}Landmark: ${l}` : a;
}

/**
 * Which required extra field is empty -> { field, error } or null.
 * Phase 145: `askedFields` = the extra fields that were on the shopper's form. One that was not there (the design
 * could not be read when the page opened, or the seller changed it since) never blocks the order.
 */
function missingField(design, body) {
  const b = body || {};
  const need = [['email', 'ccf-email', 'Please enter your email.'], ['city', 'ccf-city', 'Please enter your city.'],
    ['landmark', 'ccf-landmark', 'Please enter a landmark.']];
  const asked = Array.isArray(b.askedFields) ? b.askedFields : null;
  for (const [k, id, error] of need) {
    if (asked && !asked.includes(k)) continue;
    if (design.fields[k].required && !String(b[k] || '').trim()) return { field: id, error };
  }
  return null;
}

async function loadDesign(shop) {
  try {
    const doc = shop ? await CodFormDesign.findOne({ shopDomain: shop }).lean() : null;
    return { design: normalize(doc), saved: !!doc };
  } catch (_) {
    return { design: normalize(null), saved: false };
  }
}

async function syncButtonMetafield(shop, codButton) {
  const store = await Store.findOne({ shopDomain: shop })
    .select('shopDomain accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt');
  if (!store) return false;
  const token = await refreshAccessTokenIfNeeded(store);
  if (!token) return false;
  const idData = await shopifyGraphQL(shop, token, '{ currentAppInstallation { id } }');
  const ownerId = idData && idData.currentAppInstallation && idData.currentAppInstallation.id;
  if (!ownerId) return false;
  const data = await shopifyGraphQL(shop, token,
    'mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message } } }',
    { m: [{ ownerId, namespace: 'cartncodform', key: 'cod_button', type: 'json', value: JSON.stringify(codButton) }] });
  const errs = data && data.metafieldsSet && data.metafieldsSet.userErrors;
  return !!(data && data.metafieldsSet) && !(errs && errs.length);
}

/** Tells the theme again how the saved button looks (phase 172, after a reinstall). -> true when Shopify took it. */
async function syncSavedButton(shop) {
  const doc = await CodFormDesign.findOne({ shopDomain: shop }).lean();
  return !doc || syncButtonMetafield(shop, normalize(doc).codButton);
}

/** Saves the design; tells the theme about the button. { design, synced } */
async function saveDesign(shop, raw) {
  const design = normalize(raw);
  await CodFormDesign.findOneAndUpdate({ shopDomain: shop }, { $set: { shopDomain: shop, ...design } }, { upsert: true });
  let synced = false;
  try {
    synced = await syncButtonMetafield(shop, design.codButton);
  } catch (err) {
    console.error('[codFormDesign] button metafield sync failed:', err.message);
  }
  return { design, synced };
}

module.exports = { DEFAULTS, TEXT_MAX, BUTTON_MAX, normalize, joinLandmark, missingField, loadDesign, saveDesign, syncSavedButton };
