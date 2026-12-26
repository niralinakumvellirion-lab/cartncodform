'use strict';

/**
 * Phase 184 — one place that answers, right before an automatic message goes out: is it still switched on, has
 * this customer had enough for now, and which words does it carry. Used by the poller (server.js), the brain, the
 * send-soon trigger and the WhatsApp queue, so the Automation page means the same everywhere.
 */

const AutomationConfig = require('../models/AutomationConfig');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const SignalConfig = require('../models/SignalConfig');
const Store = require('../models/Store');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const { generateCopy } = require('./aiService');
const { fallbackCopy } = require('../utils/signalCopy');
const { isWayOn } = require('../utils/signalChannels');
const { KEYS } = require('../utils/automationEvents');
const { KEYS: SHIPPING } = require('../utils/orderUpdates');
const { NEWS_TYPES, isOfferMessage } = require('../utils/orderOffers');

const DAY = 24 * 60 * 60 * 1000;
const DEFAULT_CAPS = { perDay: 2, perWeek: 5, offersPerWeek: 1 };
// WhatsApp messages by kind. Reminders always count; order updates only when the seller chose that.
const REMINDERS = ['abandoned_cart', 'offer_reminder', 'offer_last'];
const ORDER_UPDATES = ['order_confirmation', ...SHIPPING, 'offer_open'];
const NEWS = [...SHIPPING, ...NEWS_TYPES]; // notifications and emails about an order, with an offer in them or not

/** The most messages one customer may get, and whether order updates are part of it. */
function capsOf(store) {
  const caps = (store && store.caps) || {};
  const pick = (k) => (Number.isFinite(caps[k]) && caps[k] >= 0 ? caps[k] : DEFAULT_CAPS[k]);
  return { perDay: pick('perDay'), perWeek: pick('perWeek'), offersPerWeek: pick('offersPerWeek'), countOrderUpdates: caps.countOrderUpdates === true };
}

async function countSince(shopDomain, who, since) {
  const kinds = who.countOrderUpdates ? [...REMINDERS, ...ORDER_UPDATES] : REMINDERS;
  const jobs = [];
  const news = who.countOrderUpdates ? {} : { signalType: { $nin: NEWS } };
  if (who.profileId) jobs.push({ profileId: who.profileId });
  if (who.cartTokens.length) jobs.push({ cartToken: { $in: who.cartTokens } });
  if (who.customerId) jobs.push({ customerId: who.customerId });
  const [a, b] = await Promise.all([
    jobs.length ? ScheduledJob.countDocuments({ shopDomain, status: 'sent', sentAt: { $gte: since }, ...news, $or: jobs }) : 0,
    who.phone ? WhatsAppMessage.countDocuments({
      shopDomain, phone: who.phone, kind: { $in: kinds }, status: { $ne: 'failed' }, createdAt: { $gte: since },
    }) : 0,
  ]);
  return a + b;
}

/**
 * Has this customer had the most messages for today or this week? -> null | 'daily_limit' | 'weekly_limit'
 * Counts every message we sent them: notification, email and WhatsApp reminder (order updates when the seller
 * chose "Count as messages").
 */
async function overLimit({ shopDomain, store, profileId = null, cartToken = null, customerId = null, phone = null, now = new Date(), week = true }) {
  const caps = capsOf(store || await Store.findOne({ shopDomain }).select('caps').lean());
  const profile = profileId
    ? await Profile.findOne({ _id: profileId, shopDomain }).select('identifiers.cartTokens channels.whatsapp.phone').lean()
    : phone
      ? await Profile.findOne({ shopDomain, 'channels.whatsapp.phone': phone }).select('identifiers.cartTokens channels.whatsapp.phone').lean()
      : null;
  const who = {
    countOrderUpdates: caps.countOrderUpdates,
    profileId: profileId || (profile && profile._id) || null,
    customerId,
    cartTokens: [...new Set([cartToken, ...((profile && profile.identifiers && profile.identifiers.cartTokens) || [])].filter(Boolean))],
    phone: phone || (profile && profile.channels && profile.channels.whatsapp && profile.channels.whatsapp.phone) || null,
  };
  if (await countSince(shopDomain, who, new Date(now - DAY)) >= caps.perDay) return 'daily_limit';
  if (week && await countSince(shopDomain, who, new Date(now - 7 * DAY)) >= caps.perWeek) return 'weekly_limit';
  return null;
}

/** "Send automatically" is on (it is until a store switches it off). */
async function sendsAutomatically(shopDomain) {
  return !(await AutomationConfig.exists({ shopDomain, enabled: false }));
}

const configOf = (shopDomain, signalType) => SignalConfig.findOne({ shopDomain, signalType }).lean();

/** Why a due job must not go out, or null. A message the seller scheduled or sent by hand ignores the switches. */
async function blockReason(job, store, now = new Date()) {
  const byHand = job.origin === 'manual' || job.origin === 'scheduled';
  const news = NEWS.includes(job.signalType);
  if (isOfferMessage(job.signalType)) { // phase 186: its own switches are looked at when it is planned
    if (!(await sendsAutomatically(job.shopDomain))) return 'switched_off';
    const over = await require('./orderOffers').overReason(job, now);
    if (over) return over;
  } else if (!byHand && (news || KEYS.includes(job.signalType))) {
    const [on, config] = await Promise.all([sendsAutomatically(job.shopDomain), configOf(job.shopDomain, job.signalType)]);
    if (!on || !isWayOn(config, job.channel === 'email' ? 'email' : 'push', job.signalType)) return 'switched_off';
  }
  if (news && !capsOf(store).countOrderUpdates) return null;
  const { shopDomain, profileId, cartToken, customerId } = job;
  return overLimit({ shopDomain, store, profileId, cartToken, customerId, now, week: !byHand });
}

/** The seller's own words for this message and way, or null. */
function ownWords(config, way) {
  const w = config && config.words && config.words[way];
  if (!w || !w.body) return null;
  return way === 'email'
    ? { title: '', subject: w.subject || '', body: w.body }
    : { title: w.title || '', subject: '', body: w.body };
}

/**
 * { title, body, subject } that goes out: the seller's words, else the AI's (one set per message, cached for a day),
 * else ours. The Automation page shows the same set. Never throws.
 */
async function wordsFor(store, signalType, way) {
  const mine = ownWords(await configOf(store.shopDomain, signalType).catch(() => null), way);
  if (mine) return mine;
  return generateCopy(store, signalType, null, way).catch(() => fallbackCopy(signalType, way));
}

module.exports = { REMINDERS, capsOf, overLimit, sendsAutomatically, configOf, blockReason, ownWords, wordsFor };
