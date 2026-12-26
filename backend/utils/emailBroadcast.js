// Extracted broadcast logic shared by /:id/broadcast route and
// processFestivalQueue (server.js). Both paths need to send the same
// HTML to every non-suppressed subscriber without duplicating the loop.
//
// sendEmailBroadcast({ shopDomain, templateId, subject, logOrigin })
//   shopDomain  — the shop to send for
//   templateId  — EmailTemplate._id (ObjectId or string)
//   subject     — override subject (falls back to template.subject if omitted)
//   logOrigin   — 'scheduled' | 'manual' (passed to logBroadcastSend)
//   festivalQueueId — ObjectId, written to ScheduledJob rows (optional)
//
// Returns { sent, failed, total, error? }
// Never throws — catches internally and returns { sent:0, failed:0, error }.

const mongoose = require('mongoose');
const { Resend } = require('resend');
const EmailTemplate = require('../models/EmailTemplate');
const Profile = require('../models/Profile');
const Store = require('../models/Store');
const { sendFromStore } = require('./emailSender');
const { emailsLeft, campaignTooBigText } = require('./planUsage');
const { buildUnsubscribeHeaders, buildUnsubscribeUrl } = require('./unsubscribeToken');
const { logBroadcastSend } = require('../services/sendLogService');
const { renderEmailDocument } = require('./emailEngine');
const { designFromTemplate } = require('./emailDesign');
const visitLink = require('./visitLink');
const { buildSegmentQuery } = require('./segmentQuery');

const resend = new Resend(process.env.RESEND_API_KEY || 're_placeholder_no_key');

const VALID_SEGMENTS = ['everyone', 'email_captured', 'has_cart', 'bought_once', 'going_quiet'];
const BROADCAST_CAP = 90;

function tagEmailCtaUrl(url, jobId) {
  if (!url || !/^https:\/\//i.test(url)) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}ccf_src=email&ccf_job=${jobId}`;
}

async function sendEmailBroadcast({
  shopDomain,
  templateId,
  subject: subjectOverride,
  segment = 'everyone',
  logOrigin = 'scheduled',
  festivalQueueId = null,
}) {
  try {
    if (!VALID_SEGMENTS.includes(segment)) segment = 'everyone';

    const template = await EmailTemplate.findOne({ _id: templateId, shopDomain });
    if (!template) return { sent: 0, failed: 0, total: 0, error: 'Template not found' };

    const query = buildSegmentQuery(shopDomain, segment, { requireEmail: true });
    const total = await Profile.countDocuments(query);
    if (total === 0) return { sent: 0, failed: 0, total: 0, error: 'No recipients in segment' };
    if (total > BROADCAST_CAP) {
      return { sent: 0, failed: 0, total, error: `Segment too large (${total} > ${BROADCAST_CAP})` };
    }
    const left = await emailsLeft(shopDomain);
    if (total > left) return { sent: 0, failed: 0, total, error: campaignTooBigText(total, left) };

    const profiles = await Profile.find(query).select('identifiers channels').lean();

    const store = await Store.findOne({ shopDomain }).select('shopName logoUrl primaryColor').lean();
    const storeCtx = {
      shopName: store?.shopName || shopDomain,
      logoUrl: store?.logoUrl || null,
      primaryColor: store?.primaryColor || null,
      shopDomain,
    };

    const broadcastJobId = new mongoose.Types.ObjectId();
    const baseDesign = designFromTemplate(template, storeCtx, { placeholder: false });
    // Queue (festival) emails carry the FestivalQueue id, like queue pushes, so
    // a revisit resolves to the queue item; other broadcasts carry broadcastJobId.
    baseDesign.ctaUrl = tagEmailCtaUrl(baseDesign.ctaUrl, festivalQueueId || broadcastJobId);
    if (subjectOverride) baseDesign.subject = subjectOverride;
    const finalSubject = subjectOverride || template.subject;

    let sent = 0;
    let failed = 0;
    const logRecipients = [];

    for (const profile of profiles) {
      const email = profile.channels?.email?.address || profile.identifiers?.emails?.[0];
      if (!email) { failed++; continue; }
      const profileId = String(profile._id);
      const perDesign = Object.assign({}, baseDesign, {
        unsubscribeUrl: buildUnsubscribeUrl(shopDomain, profileId),
        ctaUrl: visitLink.mark(baseDesign.ctaUrl, { shop: shopDomain, profileId, messageId: broadcastJobId }), // Phase 195: whose email it is
      });
      const html = renderEmailDocument(perDesign);
      const headers = buildUnsubscribeHeaders(shopDomain, profileId);
      try {
        const { error } = await sendFromStore(resend, {
          to: email,
          subject: finalSubject,
          html,
          headers,
        }, storeCtx.shopName);
        const success = !error;
        if (!success) console.error('[emailBroadcast] Resend error:', error.message);
        logRecipients.push({
          token: email,
          customerId: profile.identifiers?.customerId || null,
          success,
          errorCode: success ? null : error.message,
        });
        if (success) sent++; else failed++;
      } catch (err) {
        console.error('[emailBroadcast] send throw:', err.message);
        logRecipients.push({ token: email, customerId: profile.identifiers?.customerId || null, success: false, errorCode: err.message });
        failed++;
      }
    }

    await logBroadcastSend({
      shopDomain,
      festivalQueueId,
      signalType: 'email_broadcast',
      channel: 'email',
      title: finalSubject,
      body: template.body || '',
      imageUrl: template.imageUrl || '',
      recipients: logRecipients,
      origin: logOrigin,
      broadcastId: broadcastJobId,
    });

    return { sent, failed, total: profiles.length };
  } catch (err) {
    console.error('[emailBroadcast] error:', err.message);
    return { sent: 0, failed: 0, total: 0, error: err.message };
  }
}

module.exports = { sendEmailBroadcast };
