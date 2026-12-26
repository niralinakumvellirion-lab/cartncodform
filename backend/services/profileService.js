const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const AttributedEvent = require('../models/AttributedEvent');
const { normalizePhone, getNationalNumber } = require('../utils/phone');

/**
 * Identity resolution + profile upsert.
 *
 *   upsertProfile(shopDomain, identifiers, updates = {})
 *
 * `identifiers` may contain any subset of:
 *   { customerId, email, phone, sessionId, cartToken, pushToken }
 *   - sessionId  -> stored in identifiers.sessionIds (ccfSessionId, a stable UUID)
 *   - cartToken  -> stored in identifiers.cartTokens
 *   - pushToken  -> stored in identifiers.pushTokens (FCM token)
 *
 * `updates` may mix:
 *   - plain dot-notation fields   -> applied via $set   (e.g. 'lastSeenAt', 'channels.push.subscribed')
 *   - MongoDB update operators    -> merged at top level (e.g. { $inc: { 'orders.count': 1 } })
 *
 * Merge priority (highest first): customerId -> email -> phone -> cartToken -> sessionId -> pushToken
 *
 * Fire-and-forget from every ingest path. Never logs PII — only profileId + shopDomain.
 *
 * @returns {Promise<Profile|null>} the resolved profile, or null if no usable identifier was supplied.
 */

// Priority order + the array field each identifier maps to.
const PRIORITY = ['customerId', 'email', 'phone', 'cartToken', 'sessionId', 'pushToken'];
const ARRAY_FIELD = {
  email: 'emails',
  phone: 'phones',
  cartToken: 'cartTokens',
  sessionId: 'sessionIds',
  pushToken: 'pushTokens',
};

// defaultCountry is the ISO-3166-1 alpha-2 country code used when normalising
// a bare local phone number (e.g. "9876543210") to E.164. Must be supplied by
// the caller; no default here so the default site is easy to grep for.
function cleanIdentifiers(identifiers = {}, defaultCountry) {
  const out = {};
  for (const key of PRIORITY) {
    let val = identifiers[key];
    if (val == null) continue;
    val = String(val).trim();
    if (!val) continue;
    if (key === 'email') val = val.toLowerCase();
    if (key === 'phone') {
      // Normalise to E.164 so identity lookups are consistent regardless of
      // whether the caller supplied "9876543210" (COD form) or "+919876543210"
      // (WA popup). Falls back to the raw trimmed value when normalisation
      // fails (e.g. a deliberately invalid/test number) so no data is lost.
      val = normalizePhone(val, defaultCountry) || val;
    }
    out[key] = val;
  }
  return out;
}

// Split the `updates` param into a $set object and a bag of other operators.
function splitUpdates(updates = {}) {
  const set = {};
  const operators = {};
  for (const [key, value] of Object.entries(updates)) {
    if (key.startsWith('$')) {
      operators[key] = { ...(operators[key] || {}), ...value };
    } else if (value !== undefined) {
      set[key] = value;
    }
  }
  return { set, operators };
}

// Build the $or clause (+ shopDomain) that finds every profile any provided
// identifier already points at.
//
// phoneVariants: all string forms of the phone that should match (de-duped array).
// Always contains ids.phone; may also contain the raw caller value and the
// national-number form to find old profiles stored before E.164 normalisation.
function buildQuery(shopDomain, ids, phoneVariants) {
  const or = [];
  for (const [key, val] of Object.entries(ids)) {
    if (key === 'customerId') {
      or.push({ 'identifiers.customerId': val });
    } else if (key === 'phone' && phoneVariants && phoneVariants.length > 1) {
      or.push({ 'identifiers.phones': { $in: phoneVariants } });
    } else {
      or.push({ [`identifiers.${ARRAY_FIELD[key]}`]: val });
    }
  }
  return { shopDomain, $or: or };
}

// Rank a profile by the highest-priority identifier it already contains.
// Lower number = higher priority. PRIORITY.length = matches nothing.
function matchRank(profile, ids) {
  const pid = profile.identifiers || {};
  for (let i = 0; i < PRIORITY.length; i++) {
    const key = PRIORITY[i];
    const val = ids[key];
    if (!val) continue;
    if (key === 'customerId') {
      if (pid.customerId && pid.customerId === val) return i;
    } else {
      const arr = pid[ARRAY_FIELD[key]] || [];
      if (arr.includes(val)) return i;
    }
  }
  return PRIORITY.length;
}

// Derive stage from identity + order history, never downgrading.
const STAGE_RANK = { anonymous: 0, identified: 1, lapsed: 2, customer: 3 };
function nextStage(profile) {
  const pid = profile.identifiers || {};
  const hasCustomer = Boolean(pid.customerId) || (profile.orders && profile.orders.count > 0);
  const hasContact = (pid.emails && pid.emails.length > 0) || (pid.phones && pid.phones.length > 0);

  let candidate = 'anonymous';
  if (hasCustomer) candidate = 'customer';
  else if (hasContact) candidate = 'identified';

  const current = profile.stage || 'anonymous';
  return STAGE_RANK[candidate] > STAGE_RANK[current] ? candidate : current;
}

// Keep only the 20 most recent messages, newest first.
function capMessages(messages) {
  const list = Array.isArray(messages) ? messages.slice() : [];
  list.sort((a, b) => new Date(b.sentAt || 0) - new Date(a.sentAt || 0));
  return list.slice(0, 20);
}

// $addToSet payload that adds every provided identifier value to its array.
function addToSetForIds(ids) {
  const add = {};
  for (const [key, val] of Object.entries(ids)) {
    if (key === 'customerId') continue; // scalar, handled separately
    add[`identifiers.${ARRAY_FIELD[key]}`] = val;
  }
  return add;
}

// Apply identifiers + updates to one existing profile, then fix up stage +
// messages cap in a second lightweight write. Returns the final doc.
async function applyToProfile(profileId, shopDomain, ids, updates, existingCustomerId) {
  const { set, operators } = splitUpdates(updates);

  const update = { ...operators };
  update.$set = { ...(operators.$set || {}), ...set, updatedAt: new Date() };

  // customerId is a scalar — only set it if the profile doesn't already have one.
  if (ids.customerId && !existingCustomerId) {
    update.$set['identifiers.customerId'] = ids.customerId;
  }

  const addToSet = addToSetForIds(ids);
  if (Object.keys(addToSet).length > 0) {
    update.$addToSet = { ...(operators.$addToSet || {}), ...addToSet };
  }

  let doc = await Profile.findOneAndUpdate({ _id: profileId, shopDomain }, update, { new: true });
  if (!doc) return null;

  const stage = nextStage(doc);
  const capped = capMessages(doc.messages);
  const needsMessageCap = Array.isArray(doc.messages) && doc.messages.length > capped.length;

  if (stage !== doc.stage || needsMessageCap) {
    doc = await Profile.findOneAndUpdate(
      { _id: profileId, shopDomain },
      { $set: { stage, messages: capped, updatedAt: new Date() } },
      { new: true }
    );
  }
  return doc;
}

/**
 * Phase 195: a browser joined to `profile` because a message link was opened there (services/visitorLinks.js) is a
 * guess. The email, phone or customer id the visitor gives now settles it: 'theirs', 'other' (somebody else uses that
 * browser), or null when it says nothing (no contact given, or the record has none of that kind).
 */
function linkGuess(profile, ids, phoneVariants) {
  const pid = profile.identifiers || {};
  if (!ids.sessionId || !(pid.linkSessions || []).includes(ids.sessionId)) return null;
  let differs = false;
  for (const [given, have] of [
    [ids.customerId ? [ids.customerId] : [], pid.customerId ? [pid.customerId] : []],
    [ids.email ? [ids.email] : [], pid.emails || []],
    [ids.phone ? phoneVariants || [ids.phone] : [], pid.phones || []],
  ]) {
    if (!given.length || !have.length) continue;
    if (given.some((v) => have.includes(v))) return 'theirs';
    differs = true;
  }
  return differs ? 'other' : null;
}

/** Settle that guess on every record found; the ones that are somebody else's no longer count as a match. */
async function settleLinkGuesses(matches, shopDomain, ids, phoneVariants) {
  const left = [];
  for (const p of matches) {
    const says = linkGuess(p, ids, phoneVariants);
    if (says) {
      const pull = { 'identifiers.linkSessions': ids.sessionId };
      if (says === 'other') {
        pull['identifiers.sessionIds'] = ids.sessionId;
        if (ids.cartToken) pull['identifiers.cartTokens'] = ids.cartToken;
        if (ids.pushToken) pull['identifiers.pushTokens'] = ids.pushToken;
      }
      await Profile.updateOne({ _id: p._id, shopDomain }, { $pull: pull });
    }
    if (says !== 'other') left.push(p);
  }
  return left;
}

// options.defaultCountry: ISO-3166-1 alpha-2 for phone normalisation (default 'IN').
async function upsertProfile(shopDomain, identifiers = {}, updates = {}, options = {}) {
  try {
    const shop = String(shopDomain || '').trim().toLowerCase();
    const defaultCountry = options.defaultCountry || 'IN';

    // Capture raw phone BEFORE normalisation.
    const rawPhone = identifiers.phone != null ? String(identifiers.phone).trim() : null;

    const ids = cleanIdentifiers(identifiers, defaultCountry);

    if (!shop || Object.keys(ids).length === 0) {
      // Nothing to resolve on — silently no-op (no PII, no id to log).
      return null;
    }

    // Build a de-duped set of phone variants for the backward-compat $in lookup.
    // Includes: normalised E.164, raw caller value (if different), and the national
    // number of the E.164 form (e.g. "9876543210" for "+919876543210") to match
    // old profiles that stored a bare national number before this fix was deployed.
    let phoneVariants = null;
    if (ids.phone) {
      const variants = new Set([ids.phone]);
      if (rawPhone && rawPhone !== ids.phone) variants.add(rawPhone);
      const nat = getNationalNumber(ids.phone);
      if (nat) variants.add(nat);
      phoneVariants = [...variants];
    }

    const matches = await settleLinkGuesses(await Profile.find(buildQuery(shop, ids, phoneVariants)), shop, ids, phoneVariants);

    // ---- 0 matches: create fresh, then apply updates ----
    if (matches.length === 0) {
      const seed = { shopDomain: shop, identifiers: {} };
      if (ids.customerId) seed.identifiers.customerId = ids.customerId;
      for (const [key, val] of Object.entries(ids)) {
        if (key === 'customerId') continue;
        seed.identifiers[ARRAY_FIELD[key]] = [val];
      }
      const created = await Profile.create(seed);
      const result = await applyToProfile(created._id, shop, ids, updates, ids.customerId || null);
      console.log(`[profile] created ${result?._id} for ${shop}`);
      return result;
    }

    // ---- 1 match: add new identifiers + apply updates ----
    if (matches.length === 1) {
      const p = matches[0];
      const result = await applyToProfile(
        p._id,
        shop,
        ids,
        updates,
        p.identifiers && p.identifiers.customerId
      );
      return result;
    }

    // ---- multiple matches: merge into the highest-priority profile ----
    const ranked = matches
      .map((p) => ({ p, rank: matchRank(p, ids) }))
      .sort((a, b) => a.rank - b.rank || new Date(a.p.createdAt || 0) - new Date(b.p.createdAt || 0));

    const winner = ranked[0].p;
    const losers = ranked.slice(1).map((r) => r.p);

    // Collect identifier values from every loser.
    const mergedArrays = { emails: [], phones: [], sessionIds: [], linkSessions: [], cartTokens: [], pushTokens: [] };
    let mergedCustomerId = (winner.identifiers && winner.identifiers.customerId) || null;
    let mergedMessages = Array.isArray(winner.messages) ? winner.messages.slice() : [];

    for (const loser of losers) {
      const lid = loser.identifiers || {};
      for (const arrKey of Object.keys(mergedArrays)) {
        if (Array.isArray(lid[arrKey])) mergedArrays[arrKey].push(...lid[arrKey]);
      }
      if (!mergedCustomerId && lid.customerId) mergedCustomerId = lid.customerId;
      if (Array.isArray(loser.messages)) mergedMessages.push(...loser.messages);
    }

    const mergeUpdate = { $addToSet: {}, $set: { updatedAt: new Date() } };
    for (const [arrKey, vals] of Object.entries(mergedArrays)) {
      if (vals.length > 0) mergeUpdate.$addToSet[`identifiers.${arrKey}`] = { $each: vals };
    }
    if (mergedCustomerId && !(winner.identifiers && winner.identifiers.customerId)) {
      mergeUpdate.$set['identifiers.customerId'] = mergedCustomerId;
    }
    mergeUpdate.$set.messages = capMessages(mergedMessages);
    if (Object.keys(mergeUpdate.$addToSet).length === 0) delete mergeUpdate.$addToSet;

    // FIX 1: carry the most recently captured email address to the winner.
    // The loop above only merges identifiers.* arrays; channels.email is not propagated.
    const emailCandidates = [winner, ...losers]
      .map((p) => {
        const ce = p.channels && p.channels.email;
        return ce && ce.address ? ce : null;
      })
      .filter(Boolean);
    if (emailCandidates.length > 0) {
      emailCandidates.sort(
        (a, b) => new Date(b.capturedAt || 0) - new Date(a.capturedAt || 0)
      );
      const best = emailCandidates[0];
      const winnerCapture =
        winner.channels && winner.channels.email && winner.channels.email.capturedAt;
      if (!winnerCapture || new Date(best.capturedAt || 0) > new Date(winnerCapture)) {
        mergeUpdate.$set['channels.email.address'] = best.address;
        mergeUpdate.$set['channels.email.source'] = best.source || null;
        mergeUpdate.$set['channels.email.capturedAt'] = best.capturedAt || null;
      }
    }

    // FIX 2: carry the most recent WhatsApp consent; never silently drop an opt-out.
    const waCandidates = [winner, ...losers]
      .map((p) => {
        const wa = p.channels && p.channels.whatsapp;
        return wa && wa.consentedAt ? wa : null;
      })
      .filter(Boolean);
    if (waCandidates.length > 0) {
      waCandidates.sort(
        (a, b) => new Date(b.consentedAt || 0) - new Date(a.consentedAt || 0)
      );
      const bestWa = waCandidates[0];
      const winnerConsent =
        winner.channels && winner.channels.whatsapp && winner.channels.whatsapp.consentedAt;
      if (!winnerConsent || new Date(bestWa.consentedAt) > new Date(winnerConsent)) {
        mergeUpdate.$set['channels.whatsapp.phone'] = bestWa.phone;
        mergeUpdate.$set['channels.whatsapp.consentedAt'] = bestWa.consentedAt;
        mergeUpdate.$set['channels.whatsapp.source'] = bestWa.source || null;
      }
    }
    // Preserve any opt-out. Keep the latest optedOutAt unless the best consent
    // candidate's consentedAt is more recent (re-consent after opt-out).
    const allOptOuts = [winner, ...losers]
      .map((p) => p.channels && p.channels.whatsapp && p.channels.whatsapp.optedOutAt)
      .filter(Boolean);
    if (allOptOuts.length > 0) {
      allOptOuts.sort((a, b) => new Date(b) - new Date(a));
      const latestOptOut = allOptOuts[0];
      const effectiveConsent =
        mergeUpdate.$set['channels.whatsapp.consentedAt'] ||
        (winner.channels && winner.channels.whatsapp && winner.channels.whatsapp.consentedAt);
      if (!effectiveConsent || new Date(latestOptOut) > new Date(effectiveConsent)) {
        // Opt-out is most recent (or no consent) — preserve it
        mergeUpdate.$set['channels.whatsapp.optedOutAt'] = latestOptOut;
      } else {
        // Re-consent post-dates the opt-out — explicitly clear optedOutAt on the winner
        mergeUpdate.$set['channels.whatsapp.optedOutAt'] = null;
      }
    }

    await Profile.findOneAndUpdate({ _id: winner._id, shopDomain: shop }, mergeUpdate);
    await Profile.deleteMany({ _id: { $in: losers.map((l) => l._id) } });

    // Keep send history and revisit events attached to the profile that survives;
    // otherwise they point at a deleted profile and show as "anonymous" in the dashboard.
    // Pending jobs are left alone (a unique index allows one pending job per profile and signal).
    try {
      const loserIds = losers.map((l) => l._id);
      await ScheduledJob.updateMany(
        { shopDomain: shop, profileId: { $in: loserIds }, status: { $ne: 'pending' } },
        { $set: { profileId: winner._id } }
      );
      await AttributedEvent.updateMany(
        { shopDomain: shop, profileId: { $in: loserIds } },
        { $set: { profileId: winner._id } }
      );
    } catch (repointErr) {
      console.error('[profile] could not move history to merged profile:', repointErr.message);
    }
    console.log(`[profile] merged ${losers.length} profile(s) into ${winner._id} for ${shop}`);

    // Re-apply this call's own identifiers + updates onto the winner.
    const result = await applyToProfile(
      winner._id,
      shop,
      ids,
      updates,
      mergedCustomerId
    );
    return result;
  } catch (err) {
    console.error('[profile] upsertProfile error:', err.message);
    return null;
  }
}

module.exports = { upsertProfile };
