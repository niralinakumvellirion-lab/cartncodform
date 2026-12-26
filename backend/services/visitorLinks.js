'use strict';

/**
 * Phase 195 — a customer opens the link of a message on another phone or browser: that visitor is them.
 *
 * Only for a message that went to one customer (email or WhatsApp; a notification opens in the browser we already
 * know). It is a good guess, not a proof, so:
 *   - only the first browser that opens a message's link counts, a link sent on to a friend doesn't;
 *   - a visitor who already left an email or phone is never touched;
 *   - when the visitor later gives another email or phone, the browser is taken off the customer again
 *     (services/profileService.js, `identifiers.linkSessions`).
 * Nothing about the customer goes back to the browser. Never logs ids of shoppers.
 */
const mongoose = require('mongoose');
const LinkOpen = require('../models/LinkOpen');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const visitLink = require('../utils/visitLink');
const { upsertProfile } = require('./profileService');

const DAY = 24 * 60 * 60 * 1000;
const SESSION_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const FIELDS = 'identifiers.customerId identifiers.emails identifiers.phones identifiers.sessionIds';
const KINDS = WhatsAppOutbox.schema.path('kind').enumValues;

/** The one contact that names this customer best, for upsertProfile; null: we don't know who they are either. */
function contactOf(profile) {
  const ids = (profile && profile.identifiers) || {};
  if (ids.customerId) return { customerId: ids.customerId };
  if (ids.emails && ids.emails[0]) return { email: ids.emails[0] };
  if (ids.phones && ids.phones[0]) return { phone: ids.phones[0] };
  return null;
}

/** Who the message was for: { key, profile } or null. */
async function customerOf(shop, { job, me }, now) {
  const link = me ? visitLink.verify(me, now.getTime()) : null;
  if (link && link.shop === shop) {
    if (link.orderId) {
      const row = await WhatsAppOutbox.findOne({ shopDomain: shop, kind: { $in: KINDS }, refId: { $in: [link.orderId, `${link.orderId}-late`] } }).select('phone').lean();
      if (!row) return null;
      const profile = await Profile.findOne({ shopDomain: shop, 'identifiers.phones': row.phone }).select(FIELDS).lean();
      return profile && { key: `order:${link.orderId}`, profile };
    }
    const profile = await Profile.findOne({ _id: link.profileId, shopDomain: shop }).select(FIELDS).lean();
    return profile && { key: `mail:${link.messageId}:${link.profileId}`, profile };
  }
  if (typeof job !== 'string' || !/^[a-f0-9]{24}$/i.test(job)) return null;
  const row = await ScheduledJob.findOne({
    _id: new mongoose.Types.ObjectId(job), shopDomain: shop, channel: { $in: ['email', 'whatsapp'] }, status: 'sent',
    sentAt: { $gte: new Date(now.getTime() - visitLink.MAX_DAYS * DAY) },
  }).select('profileId').lean();
  if (!row || !row.profileId) return null;
  const profile = await Profile.findOne({ _id: row.profileId, shopDomain: shop }).select(FIELDS).lean();
  return profile && { key: `job:${row._id}`, profile };
}

/**
 * -> 'joined' (this browser is now part of the customer's record), 'known' (it was already), 'later' (not the first
 * browser to open this link), 'someone' (the visitor is someone we know by name) or 'nobody'. Never throws.
 */
async function opened(shopDomain, { sessionId, job, me } = {}, now = new Date()) {
  try {
    const shop = String(shopDomain || '').trim().toLowerCase();
    if (!shop || typeof sessionId !== 'string' || !SESSION_RE.test(sessionId)) return 'nobody';
    const found = await customerOf(shop, { job, me }, now);
    const contact = found && contactOf(found.profile);
    if (!contact) return 'nobody';

    try {
      await LinkOpen.create({ shopDomain: shop, key: found.key, sessionId });
    } catch (err) {
      if (err.code !== 11000) throw err;
      if (!(await LinkOpen.exists({ shopDomain: shop, key: found.key, sessionId }))) return 'later';
    }
    if ((found.profile.identifiers.sessionIds || []).includes(sessionId)) return 'known';
    const visitor = await Profile.findOne({ shopDomain: shop, 'identifiers.sessionIds': sessionId }).select(FIELDS).lean();
    if (contactOf(visitor)) return 'someone';

    const joined = await upsertProfile(shop, { ...contact, sessionId }, { $addToSet: { 'identifiers.linkSessions': sessionId } });
    if (!joined) return 'nobody';
    console.log(`[visitor-links] ${shop}: a customer was recognised from a message link`);
    return 'joined';
  } catch (err) {
    console.error(`[visitor-links] failed: ${err.message}`);
    return 'nobody';
  }
}

module.exports = { opened };
