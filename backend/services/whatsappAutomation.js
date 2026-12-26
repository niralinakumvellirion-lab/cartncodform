'use strict';

/**
 * Automatic WhatsApp messages (phase W3): order confirmation and abandoned cart.
 *
 * Templates: the app creates its templates (utils/whatsappTemplates) in the seller's WhatsApp
 * Business Account when the seller switches a message on, then follows Meta's approval
 * (settings-screen sync + message_template_status_update webhook). Only APPROVED templates send.
 * The COD form OTP template (phase W6a) goes through the same create / sync / webhook code; it is
 * created by utils/codOtp.ensureOtpTemplate and sent by utils/codOtp.sendCode, not by this queue.
 *
 * Queue: orders/create and checkouts/* webhooks queue one WhatsAppOutbox row per order / checkout,
 * only when the switch is on, the template is approved and the shopper agreed to WhatsApp messages
 * (Profile.channels.whatsapp.consentedAt for that exact number, not opted out). The 30 s poller
 * (processWhatsAppOutbox) re-checks all of that and sends through services/whatsappSender.js,
 * which adds the connection, token and STOP gates.
 *
 * Phase W7: the cart reminder has a second template, srb_abandoned_cart_v2, with the photo of the cart's first
 * product as an IMAGE header. Both are made together; the poller asks for v2 for sellers who were already
 * sending v1. A reminder goes out as v2 only when Meta approved v2 and the photo is a usable https jpg/png,
 * else as v1, so v2 never goes out without its photo and a seller waiting on Meta keeps sending v1.
 *
 * Phase W8: a message can also have a Meta Template Library version (order confirmation, only while
 * utils/whatsappTemplates LIBRARY has an entry) and the seller's own version (services/whatsappCustom). Sending
 * picks the seller's approved version, then ours, then (phase 177) the library one, which only bridges the wait
 * for ours; each falls through when it can't be filled (a photo missing, a row queued before W8 without values).
 *
 * Phase 182: the order confirmation has a version like that too, srb_order_confirmation_v2: the product photo (a
 * neutral picture when there is none), what was ordered, and two buttons, "Track order" and "View product"
 * (utils/orderLink). It goes out once Meta approved it as a utility message; until then v1 does. Sellers who had
 * the message on before get v2 from the poller (addMissingPhotoTemplates).
 *
 * Phase 185: Shipped, Out for delivery and Delivered go through the same queue (queueOrderUpdate). They have one
 * template each, with a photo; one Meta files as marketing is not sent.
 *
 * Never logs phone numbers, names, links or tokens.
 */

const fs = require('fs');
const path = require('path');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const OfferGrant = require('../models/OfferGrant');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const AbandonedCustomer = require('../models/AbandonedCustomer');
const Profile = require('../models/Profile');
const Store = require('../models/Store');
const { decryptSecret } = require('../utils/appCredentials');
const { normalizePhone } = require('../utils/phone');
const { isQuietNow } = require('../utils/timezone');
const { hasActivePlan } = require('../utils/planAccess');
const { PLAN_FIELDS } = require('../utils/plans');
const { fetchProductImageWithTimeout } = require('../utils/productImage');
const cloud = require('../utils/whatsappCloud');
const T = require('../utils/whatsappTemplates');
const orderLink = require('../utils/orderLink');
const sender = require('./whatsappSender');
const custom = require('./whatsappCustom');
const AutomationConfig = require('../models/AutomationConfig');
const { REMINDERS, capsOf, overLimit, sendsAutomatically } = require('./automaticMessages');

const CART_DELAY_MS = 5 * 60 * 1000; // abandoned cart: 5 minutes after the last checkout update, unless the seller chose a wait
const MAX_QUEUE_AGE_MS = 24 * 60 * 60 * 1000; // never send a message a day after its time (the server was down)
const STUCK_MS = 10 * 60 * 1000; // a row left in `sending` this long is failed, never resent
const QUIET_RETRY_MS = 15 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const BATCH = 25;
const SYNC_EVERY_MS = 60 * 1000;
const IMAGE_LOOKUP_MS = 3000; // W7: the product photo lookup never holds a send up longer than this
const IMAGE_TEMPLATE_RETRY_MS = 24 * 60 * 60 * 1000; // W7: the poller asks again for a v2 Meta refused
const MISSING_EVERY_MS = 10 * 60 * 1000; // phase 182: how often the poller looks for sellers without a v2
const MISSING_SHOPS = 5;
// Meta errors worth one more try later: rate limits, temporary outages.
const TRANSIENT_CODES = new Set([4, 80007, 130429, 131000, 131016, 131048, 131056, 133004]);
const TOKEN_INVALID_CODE = 190;

function lower(shop) {
  return String(shop || '').trim().toLowerCase();
}

async function connectedAccount(shopDomain) {
  return WhatsAppAccount.findOne({ shopDomain, status: 'connected' })
    .select('wabaId phoneNumberId accessTokenEnc tokenExpiresAt messages')
    .lean();
}

function tokenOf(account) {
  if (!account || !account.accessTokenEnc) return null;
  if (account.tokenExpiresAt && new Date(account.tokenExpiresAt) <= new Date()) return null;
  return decryptSecret(account.accessTokenEnc);
}

async function markTokenInvalid(shopDomain) {
  await WhatsAppAccount.updateOne(
    { shopDomain },
    { $set: { status: 'error', lastError: 'Access token is no longer valid', updatedAt: new Date() } }
  );
}

function plainReason(err) {
  const code = Number(err && err.code);
  if (code === TOKEN_INVALID_CODE) return 'Meta says the access token is not valid any more. Connect again.';
  const title = T.cleanVar(err && err.title, 160);
  return title || `Meta refused the request${Number.isFinite(code) && code ? ` (error ${code})` : ''}.`;
}

// ---------------------------------------------------------------- templates

function pickLanguage(rows, def) {
  return rows.find((r) => r.language === def.language) || null;
}

async function saveFromMeta(shopDomain, def, row, now = new Date()) {
  await WhatsAppTemplate.updateOne(
    { shopDomain, key: def.key },
    {
      $set: {
        name: def.name,
        language: def.language,
        category: row.category || def.category,
        metaTemplateId: row.id || null,
        status: row.status || 'PENDING',
        reason: row.status === 'REJECTED' ? row.rejectedReason || 'Rejected by Meta' : null,
        lastSyncedAt: now,
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );
}

async function saveCreateFailure(shopDomain, def, reason, now = new Date()) {
  await WhatsAppTemplate.updateOne(
    { shopDomain, key: def.key },
    {
      $set: {
        name: def.name,
        language: def.language,
        category: def.category,
        status: 'CREATE_FAILED',
        reason,
        lastSyncedAt: now,
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );
}

const exampleFiles = new Map();

// W7: the example image Meta reviews for an IMAGE header template (backend/assets/whatsapp), read once.
function exampleBytes(def) {
  const file = def.headerExample.file;
  if (!exampleFiles.has(file)) exampleFiles.set(file, fs.readFileSync(path.join(__dirname, '..', 'assets', 'whatsapp', file)));
  return exampleFiles.get(file);
}

// The Graph create body. An IMAGE header template first uploads its example image to get the handle Meta
// needs, with our app id and the seller's token (phase W7).
async function createBodyFor(def, token) {
  if (def.header !== 'IMAGE') return T.createBody(def);
  const headerHandle = await cloud.uploadTemplateMedia({
    appId: String(process.env.META_APP_ID || '').trim(),
    accessToken: token,
    fileName: def.headerExample.file,
    fileType: def.headerExample.type,
    bytes: exampleBytes(def),
  });
  return T.createBody(def, { headerHandle });
}

/**
 * Make sure the template for `key` exists in the seller's WABA. Creates it when we have no row or
 * the last create failed; if Meta already has one with that name (created before), adopts it.
 * Returns the stored row (lean) or null when the shop is not connected.
 * A message with a photo version (the cart reminder, W7) gets that template too; its failure never
 * changes what is returned.
 */
async function ensureTemplate(shopDomain, key) {
  const def = T.defFor(key);
  if (!def) throw new Error(`unknown template key ${key}`);
  const row = await ensureOne(lower(shopDomain), def);
  // W7 photo version, W8 library version (only while configured, and not needed once ours is approved: phase 177).
  const libraryKey = row && row.status === 'APPROVED' ? null : def.libraryKey;
  for (const extra of [def.imageKey, libraryKey].filter((k) => k !== def.key).map((k) => k && T.defFor(k)).filter(Boolean)) {
    try {
      await ensureOne(lower(shopDomain), extra);
    } catch (err) {
      console.error(`[whatsapp-auto] template ${extra.name} for ${lower(shopDomain)}: ${err.message}`);
    }
  }
  return row;
}

/**
 * Switch automatic messages on or off: { orderConfirmation?, abandonedCart?, ... }. A message switched on needs
 * its template in the seller's WABA, so it is created now and Meta's review starts; a failure is saved on the
 * template row and shown on the screen. -> the account's messages, or null when the shop is not connected.
 */
async function setMessages(shopDomain, changes) {
  const shop = lower(shopDomain);
  const set = { updatedAt: new Date() };
  for (const [k, on] of Object.entries(changes)) set[`messages.${k}`] = on;
  const account = await WhatsAppAccount.findOneAndUpdate(
    { shopDomain: shop, status: 'connected' },
    { $set: set },
    { new: true, projection: { messages: 1 } }
  ).lean();
  if (!account) return null;
  for (const def of Object.values(T.TEMPLATES)) {
    if (changes[def.setting] !== true) continue;
    try {
      await module.exports.ensureTemplate(shop, def.key);
    } catch (err) {
      console.error(`[whatsapp-cloud] template create failed for ${shop}: ${err.message}`);
    }
  }
  return account.messages || {};
}

async function ensureOne(shop, def) {
  const key = def.key;
  const existing = await WhatsAppTemplate.findOne({ shopDomain: shop, key }).lean();
  if (existing && !['NOT_CREATED', 'CREATE_FAILED'].includes(existing.status)) return existing;

  const account = await connectedAccount(shop);
  const token = tokenOf(account);
  if (!account || !account.wabaId || !token) return existing || null;

  try {
    const body = await createBodyFor(def, token);
    const created = await cloud.createTemplate({ wabaId: account.wabaId, accessToken: token, body });
    await saveFromMeta(shop, def, { ...created, status: created.status || 'PENDING' });
  } catch (err) {
    if (!(err instanceof cloud.WhatsAppApiError)) throw err;
    if (Number(err.code) === TOKEN_INVALID_CODE) await markTokenInvalid(shop);
    // Often "a template with this name already exists": adopt Meta's copy if there is one.
    let adopted = false;
    if (Number(err.code) !== TOKEN_INVALID_CODE) {
      try {
        const rows = await cloud.getTemplatesByName({ wabaId: account.wabaId, accessToken: token, name: def.name });
        const row = pickLanguage(rows, def);
        if (row) {
          await saveFromMeta(shop, def, row);
          adopted = true;
        }
      } catch {
        /* keep the create error below */
      }
    }
    if (!adopted) await saveCreateFailure(shop, def, plainReason(err));
    console.warn(`[whatsapp-auto] template ${def.name} create for ${shop}: ${adopted ? 'adopted existing' : `failed (${err.code || 'n/a'})`}`);
  }
  return WhatsAppTemplate.findOne({ shopDomain: shop, key }).lean();
}

/**
 * The shop connected a different WhatsApp Business Account: templates approved in the old one do not
 * exist in the new one, so forget them (phase W4). Sending then waits until Meta approves the new ones.
 */
async function resetTemplates(shopDomain) {
  const res = await WhatsAppTemplate.deleteMany({ shopDomain: lower(shopDomain) });
  await custom.resetCustom(shopDomain); // W8: the seller's versions were in the old account too
  return res.deletedCount || 0;
}

/** Refresh template statuses from Meta (at most once a minute per shop unless forced). */
async function syncTemplates(shopDomain, { force = false, now = new Date() } = {}) {
  const shop = lower(shopDomain);
  const rows = await WhatsAppTemplate.find({ shopDomain: shop, metaTemplateId: { $ne: null } }).lean();
  const due = rows.filter((r) => force || !r.lastSyncedAt || now - new Date(r.lastSyncedAt) >= SYNC_EVERY_MS);
  if (!due.length) return 0;
  const account = await connectedAccount(shop);
  const token = tokenOf(account);
  if (!account || !account.wabaId || !token) return 0;
  let updated = 0;
  for (const row of due) {
    const def = T.defFor(row.key);
    if (!def) continue;
    try {
      const metaRows = await cloud.getTemplatesByName({ wabaId: account.wabaId, accessToken: token, name: def.name });
      const meta = pickLanguage(metaRows, def);
      if (meta) {
        await saveFromMeta(shop, def, meta, now);
      } else {
        // Deleted in WhatsApp Manager: the next switch-on creates it again.
        await WhatsAppTemplate.updateOne(
          { _id: row._id },
          { $set: { status: 'NOT_CREATED', metaTemplateId: null, reason: 'Deleted in WhatsApp Manager', lastSyncedAt: now, updatedAt: now } }
        );
      }
      updated += 1;
    } catch (err) {
      if (err instanceof cloud.WhatsAppApiError && Number(err.code) === TOKEN_INVALID_CODE) {
        await markTokenInvalid(shop);
        break;
      }
      await WhatsAppTemplate.updateOne({ _id: row._id }, { $set: { lastSyncedAt: now } });
    }
  }
  return updated;
}

/** message_template_status_update webhook: entry.id is the WABA. */
async function applyTemplateStatusEvent(wabaId, value) {
  if (typeof wabaId !== 'string' || !/^\d+$/.test(wabaId) || !value) return 0;
  const name = value.message_template_name;
  const status = typeof value.event === 'string' ? value.event.toUpperCase() : null;
  if (typeof name !== 'string' || !status || !/^[A-Z_]{3,40}$/.test(status)) return 0;
  const def = T.defByName(name);
  if (!def) {
    // W8: one of the seller's own versions, or not ours at all.
    if (!/^srb_[a-z_]+_c\d+$/.test(name)) return 0;
    const shops = await WhatsAppAccount.distinct('shopDomain', { wabaId });
    return custom.applyCustomStatusEvent(shops, name, status, value);
  }
  if (value.message_template_language && value.message_template_language !== def.language) return 0;
  const shops = await WhatsAppAccount.distinct('shopDomain', { wabaId });
  if (!shops.length) return 0;
  const now = new Date();
  const reason = status === 'REJECTED'
    ? T.cleanVar(value.reason && value.reason !== 'NONE' ? value.reason : 'Rejected by Meta', 160)
    : null;
  const res = await WhatsAppTemplate.updateMany(
    { shopDomain: { $in: shops }, key: def.key },
    {
      $set: {
        status,
        reason,
        ...(value.message_template_id != null ? { metaTemplateId: String(value.message_template_id) } : {}),
        ...(/^[A-Z]{3,20}$/.test(value.message_template_category || '') ? { category: value.message_template_category } : {}), // phase 182
        lastSyncedAt: now,
        updatedAt: now,
      },
    }
  );
  return res.modifiedCount || 0;
}

/** { orderConfirmation: {status, reason, category}, abandonedCart: {...} } for the settings screen. */
async function templateSummary(shopDomain) {
  const rows = await WhatsAppTemplate.find({ shopDomain: lower(shopDomain) }).select('key status reason category').lean();
  const out = {};
  for (const def of Object.values(T.TEMPLATES)) {
    if (def.offer) continue; // phase 186: not a switch on the WhatsApp page
    // W8: an approved library version sends while ours waits for Meta.
    const lib = def.libraryKey && T.defFor(def.libraryKey) ? rows.find((x) => x.key === def.libraryKey && x.status === 'APPROVED') : null;
    const r = lib || rows.find((x) => x.key === def.key);
    out[def.setting] = r
      ? { status: r.status, reason: r.reason || null, category: r.category || def.category }
      : { status: 'NOT_CREATED', reason: null, category: def.category };
  }
  return out;
}

// ---------------------------------------------------------------- queue

// Phase 182: the test shows the order message as shoppers get it, with the photo of the last product ordered. It
// carries no order: its Track order button opens the store's tracking page.
async function richTest(shop, rows) {
  const def = T.ORDER_IMAGE;
  const row = rows.find((r) => r.key === def.key && usable(r, def));
  if (!row) return null;
  const [store, last] = await Promise.all([
    Store.findOne({ shopDomain: shop }).select('shopName currencyCode').lean(),
    WhatsAppOutbox.findOne({ shopDomain: shop, kind: 'order_confirmation', productId: { $ne: null } }).sort({ createdAt: -1 }).select('productId').lean(),
  ]);
  const productId = last ? last.productId : null;
  const linkCode = orderLink.sign({ shop, productId });
  if (!linkCode) return null;
  const [customer_name, order_number, store_name, total_line] = T.testVars('order_confirmation', store, shop);
  const image = await productPhoto({ shopDomain: shop, productId }, { productImage }) || def.fallbackImage;
  return {
    name: row.name || def.name,
    language: row.language || def.language,
    components: T.namedComponents(def.fields, { customer_name, items: 'A test item', order_number, total_line, store_name }, { image, linkCode }),
  };
}

/**
 * Phase W4d: the template for the seller's "Send test": one of ours that Meta APPROVED in the seller's WABA
 * (order confirmation first), with sample values. The library version counts while ours waits (phase 177).
 * null while Meta has approved none.
 */
async function testTemplate(shopDomain) {
  const shop = lower(shopDomain);
  const rows = await WhatsAppTemplate.find({ shopDomain: shop, status: 'APPROVED' }).select('key name language category status').lean();
  const rich = await richTest(shop, rows);
  if (rich) return rich;
  for (const def of Object.values(T.TEMPLATES)) {
    if (def.fields) continue; // a shipping message (phase 185) says something that hasn't happened
    const libDef = def.libraryKey ? T.defFor(def.libraryKey) : null;
    const own = rows.find((r) => r.key === def.key);
    const row = own || (libDef && rows.find((r) => r.key === libDef.key));
    if (!row) continue;
    const store = await Store.findOne({ shopDomain: shop }).select('shopName currencyCode').lean();
    const vars = T.testVars(def.key, store, shop);
    if (own) return { name: own.name || def.name, language: own.language || def.language, components: T.sendComponents(vars) };
    const [customer_name, order_number, store_name, total] = vars; // only the order confirmation has a library version
    return {
      name: row.name || libDef.name,
      language: row.language || libDef.language,
      components: T.namedComponents(libDef.library.params, { customer_name, order_number, store_name, total }),
    };
  }
  return null;
}

// Approved, and still the kind of message we asked for: Meta may file a utility template as marketing, which costs
// the seller more, so the plain version goes out then (phase 182).
function usable(row, def) {
  return row.status === 'APPROVED' && !(def.category === 'UTILITY' && row.category === 'MARKETING');
}

/**
 * Switch on + connected + a template approved -> { account, template, imageTemplate, imageRow }, else null.
 * `template`: the APPROVED text template or null. Cart reminder (W7): `imageTemplate` is v2 when APPROVED,
 * `imageRow` the v2 row in any state (null: never asked for); either template approved makes it ready.
 */
async function readyFor(shopDomain, kind) {
  const def = T.TEMPLATES[kind];
  if (!def) return null;
  const account = await WhatsAppAccount.findOne({ shopDomain, status: 'connected' }).select('messages').lean();
  if (!account || !account.messages || !account.messages[def.setting]) return null;
  const libDef = def.libraryKey ? T.defFor(def.libraryKey) : null;
  const keys = [kind, def.imageKey, libDef && libDef.key].filter(Boolean);
  const [rows, mine] = await Promise.all([
    WhatsAppTemplate.find({ shopDomain, key: { $in: keys } }).lean(),
    custom.activeCustom(shopDomain, kind),
  ]);
  const approved = (key) => rows.find((r) => r.key === key && r.status === 'APPROVED') || null;
  const template = def.fields ? null : approved(kind); // phase 185: a shipping message has only its photo version
  const imageTemplate = (def.imageKey && rows.find((r) => r.key === def.imageKey && usable(r, T.defFor(def.imageKey)))) || null;
  const libraryRow = libDef ? approved(libDef.key) : null;
  if (!template && !imageTemplate && !libraryRow && !mine) return null;
  const imageRow = def.imageKey ? rows.find((r) => r.key === def.imageKey) || null : null;
  return {
    account,
    template,
    imageTemplate,
    imageRow,
    library: libraryRow ? { row: libraryRow, def: libDef } : null, // W8
    custom: mine || null, // W8: the seller's approved version
  };
}

function hasConsent(shopDomain, phone) {
  return Profile.exists({
    shopDomain,
    'channels.whatsapp.phone': phone,
    'channels.whatsapp.consentedAt': { $ne: null },
    'channels.whatsapp.optedOutAt': null,
  });
}

/** The first of `rawPhones` that is a WhatsApp number this shopper agreed to be messaged on. */
async function consentedPhone(shopDomain, rawPhones, country) {
  const seen = new Set();
  for (const raw of rawPhones) {
    if (!raw) continue;
    const e164 = normalizePhone(raw, country || 'IN');
    if (!e164 || seen.has(e164)) continue;
    seen.add(e164);
    if (await hasConsent(shopDomain, e164)) return e164;
  }
  return null;
}

function countryOf(payload) {
  const c = payload && (payload.shipping_address?.country_code || payload.billing_address?.country_code);
  return typeof c === 'string' && /^[A-Z]{2}$/.test(c) ? c : 'IN';
}

function phonesOf(payload) {
  const p = payload || {};
  return [p.phone, p.customer?.phone, p.billing_address?.phone, p.shipping_address?.phone, p.sms_marketing_phone];
}

/** orders/create: queue the order confirmation. Never throws. -> { queued, reason } */
async function queueOrderConfirmation(shopDomain, order) {
  try {
    const shop = lower(shopDomain);
    if (!shop || !order || order.id == null) return { queued: false, reason: 'no_order' };
    if (!(await readyFor(shop, 'order_confirmation'))) return { queued: false, reason: 'not_ready' };
    const phone = await consentedPhone(shop, phonesOf(order), countryOf(order));
    if (!phone) return { queued: false, reason: 'no_consent' };
    const store = await Store.findOne({ shopDomain: shop }).select('shopName').lean();
    const now = new Date();
    const res = await WhatsAppOutbox.updateOne(
      { shopDomain: shop, kind: 'order_confirmation', refId: String(order.id) },
      {
        $setOnInsert: {
          phone,
          vars: T.orderVars(order, store, shop),
          values: T.orderValues(order, store, shop), // W8
          productId: T.cartProductId(order), // W8: a seller's version may carry the product photo
          sendAfter: now,
          status: 'queued',
          attempts: 0,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true }
    );
    return { queued: res.upsertedCount === 1, reason: res.upsertedCount === 1 ? null : 'already_queued' };
  } catch (err) {
    if (err && err.code === 11000) return { queued: false, reason: 'already_queued' };
    console.error(`[whatsapp-auto] queue order confirmation failed: ${err.message}`);
    return { queued: false, reason: 'error' };
  }
}

/**
 * orders/create: queue the order confirmation and send it at once (phase 194), not at the poller's next look.
 * The caller only waits for the queue. Never throws. -> { queued, reason }
 */
async function confirmOrder(shopDomain, order) {
  const res = await queueOrderConfirmation(shopDomain, order);
  if (res.queued) sendNow(shopDomain, 'order_confirmation', order.id);
  return res;
}

/**
 * Phase 185: tell the customer their order was shipped, is out for delivery or has arrived (services/shippingUpdates
 * decides when). Never throws. -> { queued, reason }
 */
async function queueOrderUpdate(shopDomain, kind, { orderId, phone, values, productId }) {
  try {
    const shop = lower(shopDomain);
    if (!(await readyFor(shop, kind))) return { queued: false, reason: 'not_ready' };
    if (!phone || !(await hasConsent(shop, phone))) return { queued: false, reason: 'no_consent' };
    const now = new Date();
    const res = await WhatsAppOutbox.updateOne(
      { shopDomain: shop, kind, refId: String(orderId) },
      { $setOnInsert: { phone, values, productId: productId || null, sendAfter: now, status: 'queued', attempts: 0, createdAt: now, updatedAt: now } },
      { upsert: true }
    );
    return { queued: res.upsertedCount === 1, reason: res.upsertedCount === 1 ? null : 'already_queued' };
  } catch (err) {
    if (err && err.code === 11000) return { queued: false, reason: 'already_queued' };
    console.error(`[whatsapp-auto] queue ${kind} failed: ${err.message}`);
    return { queued: false, reason: 'error' };
  }
}

/**
 * checkouts/create|update: queue (or push back) the one abandoned-cart reminder for this checkout.
 * A reminder already sent or skipped is never queued again. Never throws. -> { queued, reason }
 */
/** How long after the last checkout update the reminder goes: the wait chosen on the Automation page, else 5 minutes. */
async function cartDelay(shop) {
  const cfg = await AutomationConfig.findOne({ shopDomain: shop }).select('realtimeTriggers.checkout_abandon checkoutAbandonDelay').lean();
  const minutes = cfg && cfg.realtimeTriggers && cfg.realtimeTriggers.checkout_abandon === true ? Number(cfg.checkoutAbandonDelay) : 0;
  return minutes > 0 ? minutes * 60 * 1000 : CART_DELAY_MS;
}

async function queueAbandonedCart(shopDomain, checkout) {
  try {
    const shop = lower(shopDomain);
    const token = checkout && checkout.token != null ? String(checkout.token).trim() : '';
    if (!shop || !token) return { queued: false, reason: 'no_checkout' };
    if (checkout.completed_at) return { queued: false, reason: 'completed' };
    if (!(await readyFor(shop, 'abandoned_cart'))) return { queued: false, reason: 'not_ready' };
    const phone = await consentedPhone(shop, phonesOf(checkout), countryOf(checkout));
    if (!phone) return { queued: false, reason: 'no_consent' };
    const store = await Store.findOne({ shopDomain: shop }).select('shopName').lean();
    const now = new Date();
    const cartToken = checkout.cart_token != null ? String(checkout.cart_token).split('?')[0].trim() || null : null;
    // Filter includes status 'queued': if this checkout's reminder was already sent/skipped, the
    // upsert hits the unique index and nothing changes.
    await WhatsAppOutbox.updateOne(
      { shopDomain: shop, kind: 'abandoned_cart', refId: token, status: 'queued' },
      {
        $set: {
          phone,
          cartToken,
          vars: T.cartVars(checkout, store, shop),
          values: T.cartValues(checkout, store, shop), // W8
          productId: T.cartProductId(checkout), // W7: its photo is looked up at send time
          sendAfter: new Date(now.getTime() + await cartDelay(shop)),
          updatedAt: now,
        },
        $setOnInsert: { attempts: 0, createdAt: now },
      },
      { upsert: true }
    );
    return { queued: true, reason: null };
  } catch (err) {
    if (err && err.code === 11000) return { queued: false, reason: 'already_handled' };
    console.error(`[whatsapp-auto] queue abandoned cart failed: ${err.message}`);
    return { queued: false, reason: 'error' };
  }
}

/** orders/create: the shopper bought, so drop any waiting cart reminder. Never throws. */
async function cancelCartReminders(shopDomain, tokens) {
  try {
    const list = [...new Set((tokens || []).filter(Boolean).map((t) => String(t).split('?')[0].trim()).filter(Boolean))];
    if (!list.length) return 0;
    const res = await WhatsAppOutbox.updateMany(
      { shopDomain: lower(shopDomain), kind: 'abandoned_cart', status: 'queued', $or: [{ refId: { $in: list } }, { cartToken: { $in: list } }] },
      { $set: { status: 'skipped', reason: 'order_placed', updatedAt: new Date() } }
    );
    return res.modifiedCount || 0;
  } catch (err) {
    console.error(`[whatsapp-auto] cancel cart reminders failed: ${err.message}`);
    return 0;
  }
}

// ---------------------------------------------------------------- sender (poller)

const orderOf = (row) => String(row.refId).split('-')[0]; // an offer that opened late waits as "<order>-late" (services/orderOffers)

async function finish(row, status, reason, extra = {}) {
  if (status !== 'sent' && T.TEMPLATES[row.kind].offer) await require('./orderOffers').notOnWhatsapp(row);
  await WhatsAppOutbox.updateOne(
    { _id: row._id, status: 'sending' },
    { $set: { status, reason: reason || null, updatedAt: new Date(), ...extra } }
  );
  return status;
}

// Back to `queued` for later. refundAttempt: waiting (quiet hours) does not use up a try.
async function defer(row, ms, reason, now, { refundAttempt = false } = {}) {
  await WhatsAppOutbox.updateOne(
    { _id: row._id, status: 'sending' },
    {
      $set: { status: 'queued', sendAfter: new Date(now.getTime() + ms), reason, updatedAt: new Date() },
      ...(refundAttempt ? { $inc: { attempts: -1 } } : {}),
    }
  );
  return 'deferred';
}

// W7: ask Meta for the photo template when this seller has none yet (sellers who were sending v1 before W7),
// or Meta refused it a day ago or more. One deleted in WhatsApp Manager (NOT_CREATED) is left alone.
function imageTemplateDue(imageRow, now) {
  if (!imageRow) return true;
  if (imageRow.status !== 'CREATE_FAILED') return false;
  return !imageRow.lastSyncedAt || now - new Date(imageRow.lastSyncedAt) >= IMAGE_TEMPLATE_RETRY_MS;
}

async function askForImageTemplate(shopDomain, deps) {
  try {
    await deps.addImageTemplate(shopDomain);
  } catch (err) {
    console.error(`[whatsapp-auto] photo template request failed for ${shopDomain}: ${err.message}`);
  }
}

function productImage(shop, productId) {
  return fetchProductImageWithTimeout(shop, productId, IMAGE_LOOKUP_MS);
}

// The first product's photo as a header link, or null (no product, lookup failed, not an https jpg/png).
async function productPhoto(row, deps) {
  if (!row.productId) return null;
  let raw = null;
  try {
    raw = await deps.productImage(row.shopDomain, row.productId);
  } catch {
    raw = null;
  }
  return T.headerImageUrl(raw);
}

// Phase 182: the end of the address behind this order's buttons, or null.
function linkCodeOf(row) {
  return orderLink.sign({ shop: row.shopDomain, orderId: orderOf(row), productId: row.productId });
}

// W7: v2 with the product's photo as its header, or null (v2 not approved, no usable photo). The order message
// (phase 182) has a picture of its own for that, and is null for a row queued before it, without its values.
async function photoTemplate(row, ready, deps) {
  if (!ready.imageTemplate) return null;
  const def = T.defFor(T.TEMPLATES[row.kind].imageKey);
  const image = await productPhoto(row, deps) || def.fallbackImage;
  if (!image) return null;
  const linkCode = def.buttons ? linkCodeOf(row) : null;
  if (def.buttons && !linkCode) return null;
  const components = def.fields
    ? T.namedComponents(def.fields, row.values, { image, linkCode, buttons: def.buttons })
    : T.sendComponents(row.vars, { image });
  return components ? { name: ready.imageTemplate.name, language: ready.imageTemplate.language, components } : null;
}

// W8: the seller's approved version, or null when it can't be filled (old row, missing photo or offer image).
async function customTemplate(row, mine, deps) {
  if (!mine || !row.values) return null;
  let image = null;
  if (mine.header === 'product') image = await productPhoto(row, deps);
  if (mine.header === 'offer') image = T.headerImageUrl(mine.offerImageUrl);
  if (mine.header !== 'none' && !image) return null;
  const linkCode = mine.buttons ? linkCodeOf(row) : null;
  if (mine.buttons && !linkCode) return null;
  const components = T.namedComponents(mine.fields, row.values, { image, linkCode, buttons: T.buttonsOf(row.kind) });
  return components ? { name: mine.name, language: mine.language, components } : null;
}

// W8: the library version, or null.
function libraryTemplate(row, library) {
  if (!library || !row.values) return null;
  const components = T.namedComponents(library.def.library.params, row.values);
  return components ? { name: library.row.name, language: library.row.language, components } : null;
}

/**
 * What goes out: the seller's version, ours with the photo, ours, and Meta's library one while ours isn't
 * approved (phase 177: it carries no total). null: nothing fits.
 */
async function pickTemplate(row, ready, deps) {
  const mine = await customTemplate(row, ready.custom, deps);
  if (mine) return mine;
  const withPhoto = await photoTemplate(row, ready, deps);
  if (withPhoto) return withPhoto;
  return ready.template
    ? { name: ready.template.name, language: ready.template.language, components: T.sendComponents(row.vars) }
    : libraryTemplate(row, ready.library);
}

async function sendOne(row, now, deps) {
  const store = await Store.findOne({ shopDomain: row.shopDomain })
    .select(`timezone quietHours caps suspended subscriptionStatus ${PLAN_FIELDS}`)
    .lean();
  if (!store || store.suspended || !hasActivePlan(store)) return finish(row, 'skipped', 'store_inactive');
  if (!(await sendsAutomatically(row.shopDomain))) return finish(row, 'skipped', 'switched_off'); // phase 184
  const ready = await readyFor(row.shopDomain, row.kind);
  if (!ready) return finish(row, 'skipped', 'switched_off_or_not_approved');
  if (!(await hasConsent(row.shopDomain, row.phone))) return finish(row, 'skipped', 'no_consent');

  if (row.kind === 'abandoned_cart') {
    const tokens = [row.refId, row.cartToken].filter(Boolean);
    const recovered = await AbandonedCustomer.exists({ shopDomain: row.shopDomain, sessionId: { $in: tokens }, status: 'recovered' });
    if (recovered) return finish(row, 'skipped', 'order_placed');
    if (deps.isQuietNow(store, now)) return defer(row, QUIET_RETRY_MS, 'quiet_hours', now, { refundAttempt: true });
    if (imageTemplateDue(ready.imageRow, now)) await askForImageTemplate(row.shopDomain, deps);
  }
  // Phase 186: an offer that was used or stopped while its message waited; never at night.
  if (T.TEMPLATES[row.kind].offer) {
    if (!(await OfferGrant.exists({ shopDomain: row.shopDomain, orderId: orderOf(row), state: 'open', endsAt: { $gt: now } }))) return finish(row, 'skipped', 'offer_over');
    if (deps.isQuietNow(store, now)) return defer(row, QUIET_RETRY_MS, 'quiet_hours', now, { refundAttempt: true });
  }
  // Phase 184: the customer's message limit. Order updates go out regardless, unless the seller counts them.
  if (REMINDERS.includes(row.kind) || capsOf(store).countOrderUpdates) {
    const over = await overLimit({ shopDomain: row.shopDomain, store, phone: row.phone, cartToken: row.cartToken, now });
    if (over) return finish(row, 'skipped', over);
  }
  // Only image versions approved and no usable image: an image template never goes out without its header.
  const template = await pickTemplate(row, ready, deps);
  if (!template) return finish(row, 'skipped', 'no_image');

  const result = await deps.sendWhatsAppTemplate({
    shopDomain: row.shopDomain,
    to: row.phone,
    kind: row.kind,
    template,
  });
  if (result.sent) return finish(row, 'sent', null, { wamid: result.wamid || null });
  const code = Number(result.errorCode);
  if (result.reason === 'api_error' && TRANSIENT_CODES.has(code) && row.attempts < MAX_ATTEMPTS) {
    return defer(row, RETRY_MS, `api_error_${code}`, now);
  }
  const reason = result.reason === 'api_error' && Number.isFinite(code) ? `api_error_${code}` : result.reason;
  return finish(row, result.reason === 'opted_out' ? 'skipped' : 'failed', reason);
}

let missingCheckedAt = 0;

/**
 * Phase 182, poller step: ask Meta for the order message with photo and buttons for sellers who had the message on
 * before it existed (a few shops each time). One Meta refused is asked for again a day later; one deleted in
 * WhatsApp Manager is left alone. -> how many were asked for
 */
async function addMissingPhotoTemplates(now = new Date(), { force = false } = {}) {
  if (!force && now - missingCheckedAt < MISSING_EVERY_MS) return 0;
  missingCheckedAt = Number(now);
  const def = T.ORDER_IMAGE;
  const have = await WhatsAppTemplate.distinct('shopDomain', {
    key: def.key,
    $or: [{ status: { $ne: 'CREATE_FAILED' } }, { lastSyncedAt: { $gte: new Date(now.getTime() - IMAGE_TEMPLATE_RETRY_MS) } }],
  });
  const accounts = await WhatsAppAccount.find({
    status: 'connected',
    'messages.orderConfirmation': true,
    wabaId: { $ne: null },
    accessTokenEnc: { $ne: null },
    $or: [{ tokenExpiresAt: null }, { tokenExpiresAt: { $gt: now } }],
    shopDomain: { $nin: have },
  }).select('shopDomain').limit(MISSING_SHOPS).lean();
  let asked = 0;
  for (const { shopDomain } of accounts) {
    try {
      if (await ensureOne(shopDomain, def)) asked += 1;
    } catch (err) {
      console.error(`[whatsapp-auto] template ${def.name} for ${shopDomain}: ${err.message}`);
    }
  }
  return asked;
}

const depsWith = (overrides) => ({
  sendWhatsAppTemplate: sender.sendWhatsAppTemplate,
  isQuietNow,
  productImage,
  addImageTemplate: (shop) => ensureOne(lower(shop), T.CART_IMAGE),
  syncPendingCustom: custom.syncPendingCustom, // W8: a seller's version Meta decided on without a webhook
  ...overrides,
});

// The next due row (or the one asked for), claimed: nobody else sends it.
function claimRow(now, only = {}) {
  return WhatsAppOutbox.findOneAndUpdate(
    { ...only, status: 'queued', sendAfter: { $lte: now } },
    { $set: { status: 'sending', claimedAt: now, updatedAt: now }, $inc: { attempts: 1 } },
    { sort: { sendAfter: 1 }, new: true }
  ).lean();
}

async function sendClaimed(row, now, deps) {
  try {
    return await sendOne(row, now, deps);
  } catch (err) {
    console.error(`[whatsapp-auto] send failed for ${row.shopDomain}: ${err.message}`);
    return finish(row, 'failed', 'error');
  }
}

let sendingNow = 0;

/**
 * Phase 194: send one queued message at once. The row is claimed first, so the poller never sends it again, and it
 * keeps the poller's rules (sendOne). While BATCH are on their way the poller takes it. Never throws.
 * -> 'sent' | 'skipped' | 'failed' | 'deferred' | 'later'
 */
async function sendNow(shopDomain, kind, refId, now = new Date(), overrides = {}) {
  if (sendingNow >= BATCH) return 'later';
  sendingNow += 1;
  const shop = lower(shopDomain);
  try {
    const row = await claimRow(now, { shopDomain: shop, kind, refId: String(refId) });
    if (!row) return 'later';
    const outcome = await sendClaimed(row, now, depsWith(overrides));
    console.log(`[whatsapp-auto] ${shop} ${kind}: ${outcome} right away`);
    return outcome;
  } catch (err) {
    console.error(`[whatsapp-auto] ${shop} ${kind} not sent right away: ${err.message}`);
    return 'later';
  } finally {
    sendingNow -= 1;
  }
}

/** Poller step: send due rows. -> { sent, skipped, failed, deferred } */
async function processWhatsAppOutbox(now = new Date(), overrides = {}) {
  const deps = depsWith(overrides);
  const summary = { sent: 0, skipped: 0, failed: 0, deferred: 0 };
  await WhatsAppOutbox.updateMany(
    { status: 'sending', claimedAt: { $lt: new Date(now.getTime() - STUCK_MS) } },
    { $set: { status: 'failed', reason: 'interrupted', updatedAt: now } }
  );
  await WhatsAppOutbox.updateMany(
    { status: 'queued', sendAfter: { $lt: new Date(now.getTime() - MAX_QUEUE_AGE_MS) } },
    { $set: { status: 'skipped', reason: 'expired', updatedAt: now } }
  );
  try {
    await deps.syncPendingCustom(now);
  } catch (err) {
    console.error(`[whatsapp-auto] custom template check failed: ${err.message}`);
  }
  for (let i = 0; i < BATCH; i += 1) {
    const row = await claimRow(now);
    if (!row) break;
    const outcome = await sendClaimed(row, now, deps);
    if (summary[outcome] != null) summary[outcome] += 1;
  }
  if (summary.sent || summary.failed) {
    console.log(`[whatsapp-auto] outbox: ${summary.sent} sent, ${summary.skipped} skipped, ${summary.failed} failed, ${summary.deferred} deferred`);
  }
  return summary;
}

module.exports = {
  CART_DELAY_MS,
  ensureTemplate,
  setMessages,
  resetTemplates,
  syncTemplates,
  applyTemplateStatusEvent,
  templateSummary,
  testTemplate,
  queueOrderConfirmation,
  confirmOrder,
  sendNow,
  queueOrderUpdate,
  queueAbandonedCart,
  cancelCartReminders,
  processWhatsAppOutbox,
  addMissingPhotoTemplates,
  _internals: { readyFor, consentedPhone, imageTemplateDue, TRANSIENT_CODES },
  // W8: for services/whatsappCustom (loaded lazily there).
  _shared: { connectedAccount, tokenOf, markTokenInvalid, plainReason, exampleBytes },
  /** Phase 185: the number of this order's customer that agreed to WhatsApp messages, or null. */
  shopperPhone: (shop, order) => consentedPhone(lower(shop), phonesOf(order), countryOf(order)),
};
