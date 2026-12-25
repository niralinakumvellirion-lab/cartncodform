'use strict';

/**
 * Phase W8: the seller's own version of an automatic WhatsApp message (order confirmation, cart reminder).
 *
 * Submitting creates a new template in the seller's WABA at once (`srb_<message>_c<rev>`) and Meta reviews it.
 * The ready-made message (or the seller's last approved version) keeps sending until Meta approves the new one;
 * then the poller sends the new one by itself (services/whatsappAutomation pickTemplate). A rejected version is
 * shown with Meta's reason and never stops what is sending.
 *
 * Image header: none, the product's own photo (filled in per send from Shopify, like the W7 cart photo), or the
 * seller's offer image (stored on our Cloudinary, the same link on every send). Meta's example for an image header
 * is uploaded with the Resumable Upload API: our bundled example for the product photo, the offer image itself.
 *
 * Status: Meta's message_template_status_update webhook (applyCustomStatusEvent), the settings screen (syncCustom)
 * and a poller fallback every 10 minutes for versions still in review (syncPendingCustom).
 *
 * Never logs the seller's text, tokens or image links.
 */

const axios = require('axios');
const WhatsAppCustomTemplate = require('../models/WhatsAppCustomTemplate');
const cloud = require('../utils/whatsappCloud');
const T = require('../utils/whatsappTemplates');

const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_LIMIT = 20; // submissions a shop can make a day (Meta allows 100 new templates an hour per account)
const SYNC_EVERY_MS = 60 * 1000;
const POLL_EVERY_MS = 10 * 60 * 1000;
const POLL_SHOPS = 20;
const IN_REVIEW = ['PENDING', 'IN_APPEAL'];
const OFFER_MAX_BYTES = 5 * 1024 * 1024; // Meta's image limit
const CATEGORY = { order_confirmation: 'UTILITY', abandoned_cart: 'MARKETING' };
// The settings API speaks in switch names (orderConfirmation), the queue in template keys (order_confirmation).
const MESSAGE_OF_SETTING = Object.fromEntries(
  Object.values(T.TEMPLATES).filter((t) => T.CUSTOM_FIELDS[t.key]).map((t) => [t.setting, t.key])
);

// Lazy: whatsappAutomation requires this file.
function shared() {
  return require('./whatsappAutomation')._shared;
}

function lower(shop) {
  return String(shop || '').trim().toLowerCase();
}

/** An offer image we stored: https, in our own Cloudinary folder, a jpg/png. */
function isOurOfferImage(url) {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  if (!cloudName || typeof url !== 'string' || url.length > 500) return false;
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return (
    u.protocol === 'https:' &&
    u.hostname === 'res.cloudinary.com' &&
    !u.username &&
    !u.password &&
    u.pathname.startsWith(`/${cloudName}/image/upload/`) &&
    /\.(jpe?g|png)$/i.test(u.pathname)
  );
}

class OfferImageError extends Error {}

// The offer image's bytes for Meta's example: only from our own Cloudinary folder, jpg/png, 5 MB at most.
async function fetchOfferImage(url) {
  if (!isOurOfferImage(url)) throw new OfferImageError('not our image');
  let res;
  try {
    res = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000, maxContentLength: OFFER_MAX_BYTES, maxRedirects: 0 });
  } catch {
    throw new OfferImageError('image not readable');
  }
  const type = String((res.headers && res.headers['content-type']) || '').split(';')[0].trim().toLowerCase();
  const bytes = Buffer.from(res.data || []);
  if (!['image/jpeg', 'image/png'].includes(type) || !bytes.length || bytes.length > OFFER_MAX_BYTES) {
    throw new OfferImageError('not a jpg/png');
  }
  return { bytes, type };
}

// Phase 182: the order message keeps its Track order and View product buttons in the seller's own words.
function hasButtons(message) {
  return message === 'order_confirmation';
}

function view(row) {
  return { text: row.text, header: row.header, offerImageUrl: row.offerImageUrl || null };
}

/**
 * For the settings screen, per switch name: { fields (editor labels), examples (label -> sample value, for the
 * preview), readyMade (our words with {Field} names),
 * sending (the seller's version in use, or null: ours), latest (a newer version: in review, rejected or failed) }.
 */
async function customSummary(shopDomain) {
  const rows = await WhatsAppCustomTemplate.find({ shopDomain: lower(shopDomain), superseded: { $ne: true } })
    .sort({ rev: -1 })
    .lean();
  const out = {};
  for (const [setting, message] of Object.entries(MESSAGE_OF_SETTING)) {
    const mine = rows.filter((r) => r.message === message);
    const active = mine.find((r) => r.status === 'APPROVED') || null;
    const latest = mine[0] || null;
    out[setting] = {
      fields: T.CUSTOM_FIELDS[message].map((k) => T.FIELDS[k].label),
      examples: Object.fromEntries(T.CUSTOM_FIELDS[message].map((k) => [T.FIELDS[k].label, T.FIELDS[k].example])), // preview
      readyMade: T.readyMadeText(message),
      readyMadeHeader: hasButtons(message) ? 'product' : 'none', // where a first edit starts
      buttons: hasButtons(message) ? T.ORDER_BUTTONS.map((b) => b.text) : [], // phase 182, for the preview
      sending: active ? view(active) : null,
      latest: latest && latest !== active ? { ...view(latest), status: latest.status, reason: latest.reason || null } : null,
    };
  }
  return out;
}

/** The seller's version that sends now for `message` (newest APPROVED, not superseded), or null. */
function activeCustom(shopDomain, message) {
  if (!T.CUSTOM_FIELDS[message]) return Promise.resolve(null);
  return WhatsAppCustomTemplate.findOne({ shopDomain: lower(shopDomain), message, status: 'APPROVED', superseded: { $ne: true } })
    .sort({ rev: -1 })
    .lean();
}

/**
 * Save the seller's version and send it to Meta for review. `setting`: orderConfirmation | abandonedCart.
 * -> { status: 200, custom } (custom = customSummary; a Meta refusal shows there) or { status, error } in plain words.
 */
async function submitCustom(shopDomain, setting, input, overrides = {}) {
  const deps = { fetchImage: fetchOfferImage, now: new Date(), ...overrides };
  const shop = lower(shopDomain);
  const message = MESSAGE_OF_SETTING[setting];
  if (!message) return { status: 400, error: 'This message cannot be changed.' };
  const body = input && typeof input === 'object' ? input : {};
  const parsed = T.parseCustomText(message, body.text);
  if (parsed.error) return { status: 400, error: parsed.error };
  const header = body.header == null ? 'none' : body.header;
  if (!T.CUSTOM_HEADERS.includes(header)) return { status: 400, error: 'Pick an image option.' };
  const offerImageUrl = header === 'offer' ? body.offerImageUrl : null;
  if (header === 'offer' && !isOurOfferImage(offerImageUrl)) return { status: 400, error: 'Add your offer image first.' };

  const { connectedAccount, tokenOf, markTokenInvalid, plainReason, exampleBytes } = shared();
  const account = await connectedAccount(shop);
  const token = tokenOf(account);
  if (!account || !account.wabaId || !token) return { status: 409, error: 'Connect WhatsApp first.' };
  const now = deps.now;
  const recent = await WhatsAppCustomTemplate.countDocuments({ shopDomain: shop, createdAt: { $gte: new Date(now.getTime() - DAY_MS) } });
  if (recent >= DAILY_LIMIT) return { status: 429, error: `You can send ${DAILY_LIMIT} messages to Meta a day. Try again tomorrow.` };

  const top = await WhatsAppCustomTemplate.findOne({ shopDomain: shop, message }).sort({ rev: -1 }).select('rev').lean();
  const rev = (top ? top.rev : 0) + 1;
  let row;
  try {
    row = await WhatsAppCustomTemplate.create({
      shopDomain: shop,
      message,
      rev,
      name: `srb_${message}_c${rev}`,
      language: 'en',
      category: CATEGORY[message],
      text: parsed.text,
      fields: parsed.fields,
      header,
      buttons: hasButtons(message),
      offerImageUrl,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    if (err && err.code === 11000) return { status: 409, error: 'Another change is being saved. Try again.' };
    throw err;
  }
  // This version replaces older ones Meta has not approved; an approved one keeps sending until this one is.
  await WhatsAppCustomTemplate.updateMany(
    { shopDomain: shop, message, rev: { $lt: rev }, status: { $ne: 'APPROVED' } },
    { $set: { superseded: true, updatedAt: now } }
  );

  try {
    let headerHandle;
    if (header !== 'none') {
      const img = header === 'offer'
        ? await deps.fetchImage(offerImageUrl)
        : { bytes: exampleBytes(T.CART_IMAGE), type: T.CART_IMAGE.headerExample.type };
      headerHandle = await cloud.uploadTemplateMedia({
        appId: String(process.env.META_APP_ID || '').trim(),
        accessToken: token,
        fileName: header === 'offer' ? `offer-image.${img.type === 'image/png' ? 'png' : 'jpg'}` : T.CART_IMAGE.headerExample.file,
        fileType: img.type,
        bytes: img.bytes,
      });
    }
    const created = await cloud.createTemplate({
      wabaId: account.wabaId,
      accessToken: token,
      body: T.createBody(T.customDef(row), { headerHandle }),
    });
    await WhatsAppCustomTemplate.updateOne(
      { _id: row._id },
      {
        $set: {
          metaTemplateId: created.id || null,
          status: created.status || 'PENDING',
          category: created.category || row.category,
          reason: null,
          lastSyncedAt: now,
          updatedAt: now,
        },
      }
    );
  } catch (err) {
    let reason;
    if (err instanceof cloud.WhatsAppApiError) {
      if (Number(err.code) === 190) await markTokenInvalid(shop);
      reason = plainReason(err);
    } else if (err instanceof OfferImageError) {
      reason = 'Could not read your offer image. Add it again.';
    } else {
      console.error(`[whatsapp-custom] submit failed for ${shop}: ${err.message}`);
      reason = 'Could not reach Meta. Try again.';
    }
    await WhatsAppCustomTemplate.updateOne(
      { _id: row._id },
      { $set: { status: 'CREATE_FAILED', reason, lastSyncedAt: now, updatedAt: now } }
    );
    console.warn(`[whatsapp-custom] ${row.name} for ${shop}: not created`);
  }
  return { status: 200, custom: await customSummary(shop) };
}

/**
 * Back to the ready-made message: the seller's versions stop being used. Rows are kept (superseded) so the next
 * version gets a new number: the old names still exist in the WABA.
 */
async function removeCustom(shopDomain, setting) {
  const message = MESSAGE_OF_SETTING[setting];
  if (!message) return { status: 400, error: 'This message cannot be changed.' };
  await WhatsAppCustomTemplate.updateMany(
    { shopDomain: lower(shopDomain), message },
    { $set: { superseded: true, updatedAt: new Date() } }
  );
  return { status: 200, custom: await customSummary(shopDomain) };
}

/** A new WABA: the seller's versions don't exist there (phase W4 reset). */
async function resetCustom(shopDomain) {
  const res = await WhatsAppCustomTemplate.deleteMany({ shopDomain: lower(shopDomain) });
  return res.deletedCount || 0;
}

/** Ask Meta about this shop's versions still in review, each at most once per `everyMs`. */
async function syncCustom(shopDomain, { everyMs = SYNC_EVERY_MS, now = new Date() } = {}) {
  const shop = lower(shopDomain);
  const rows = await WhatsAppCustomTemplate.find({
    shopDomain: shop,
    metaTemplateId: { $ne: null },
    superseded: { $ne: true },
    status: { $in: IN_REVIEW },
  }).lean();
  const due = rows.filter((r) => !r.lastSyncedAt || now - new Date(r.lastSyncedAt) >= everyMs);
  if (!due.length) return 0;
  const { connectedAccount, tokenOf, markTokenInvalid } = shared();
  const account = await connectedAccount(shop);
  const token = tokenOf(account);
  if (!account || !account.wabaId || !token) return 0;
  let updated = 0;
  for (const row of due) {
    try {
      const metaRows = await cloud.getTemplatesByName({ wabaId: account.wabaId, accessToken: token, name: row.name });
      const meta = metaRows.find((r) => r.language === row.language) || null;
      const set = meta
        ? {
          status: meta.status || row.status,
          reason: meta.status === 'REJECTED' ? T.plainRejection(meta.rejectedReason) : null,
          category: meta.category || row.category,
        }
        : { status: 'NOT_CREATED', reason: 'Deleted in WhatsApp Manager' };
      await WhatsAppCustomTemplate.updateOne({ _id: row._id }, { $set: { ...set, lastSyncedAt: now, updatedAt: now } });
      updated += 1;
    } catch (err) {
      if (err instanceof cloud.WhatsAppApiError && Number(err.code) === 190) {
        await markTokenInvalid(shop);
        break;
      }
      await WhatsAppCustomTemplate.updateOne({ _id: row._id }, { $set: { lastSyncedAt: now } });
    }
  }
  return updated;
}

/** Poller fallback for a missed webhook: shops with a version in review not asked about for 10 minutes. */
async function syncPendingCustom(now = new Date()) {
  const shops = await WhatsAppCustomTemplate.distinct('shopDomain', {
    metaTemplateId: { $ne: null },
    superseded: { $ne: true },
    status: { $in: IN_REVIEW },
    $or: [{ lastSyncedAt: null }, { lastSyncedAt: { $lt: new Date(now.getTime() - POLL_EVERY_MS) } }],
  });
  let updated = 0;
  for (const shop of shops.slice(0, POLL_SHOPS)) {
    try {
      updated += await syncCustom(shop, { everyMs: POLL_EVERY_MS, now });
    } catch (err) {
      console.error(`[whatsapp-custom] status check failed for ${shop}: ${err.message}`);
    }
  }
  return updated;
}

/** message_template_status_update for one of the seller's versions (by name), on the shops of that WABA. */
async function applyCustomStatusEvent(shops, name, status, value) {
  if (typeof name !== 'string' || !/^srb_[a-z_]+_c\d+$/.test(name) || !shops.length) return 0;
  const now = new Date();
  const reason = status === 'REJECTED' ? T.plainRejection(value && value.reason) : null;
  const res = await WhatsAppCustomTemplate.updateMany(
    { shopDomain: { $in: shops }, name },
    {
      $set: {
        status,
        reason,
        ...(value && value.message_template_id != null ? { metaTemplateId: String(value.message_template_id) } : {}),
        lastSyncedAt: now,
        updatedAt: now,
      },
    }
  );
  return res.modifiedCount || 0;
}

module.exports = {
  MESSAGE_OF_SETTING,
  DAILY_LIMIT,
  isOurOfferImage,
  fetchOfferImage,
  customSummary,
  activeCustom,
  submitCustom,
  removeCustom,
  resetCustom,
  syncCustom,
  syncPendingCustom,
  applyCustomStatusEvent,
};
