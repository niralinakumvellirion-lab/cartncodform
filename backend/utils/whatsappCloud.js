// Thin client for Meta's WhatsApp Cloud API plus webhook helpers.
// No database access here; services/whatsappSender.js decides who may be messaged.
// Never log the access token, phone numbers or message text.
const crypto = require('crypto');
const axios = require('axios');

const GRAPH_URL = 'https://graph.facebook.com';

function graphVersion() {
  const v = String(process.env.WHATSAPP_GRAPH_VERSION || '').trim();
  return /^v\d+\.\d+$/.test(v) ? v : 'v25.0';
}

class WhatsAppApiError extends Error {
  // `extra`: Meta's error_data.details and error_user_msg (phase W4c), already cleaned by metaText.
  constructor(code, title, httpStatus, subcode, extra = {}) {
    const details = (extra && extra.details) || null;
    const userMsg = (extra && extra.userMsg) || null;
    const more = [details, userMsg && userMsg !== details ? userMsg : null].filter(Boolean).join(' / ');
    super(
      `WhatsApp API error${code ? ` ${code}` : ''}${subcode ? `/${subcode}` : ''}: ${title || 'request failed'}` +
        (more ? ` (${more})` : '')
    );
    this.name = 'WhatsAppApiError';
    this.code = code || null;
    this.title = title || null;
    this.httpStatus = httpStatus || null;
    this.subcode = subcode || null; // Meta's error_subcode, e.g. 36007 expired code
    this.details = details; // Meta's error_data.details: the real reason behind a "(#100) Invalid parameter"
    this.userMsg = userMsg; // Meta's error_user_msg
    // Phase W4d: Meta did not answer in time. The call may still have worked on Meta's side.
    this.timedOut = Boolean(extra && extra.timedOut);
  }
}

// Meta's free text for logs: one line, runs of 7+ digits (phone numbers, ids) masked, cut to 200 chars.
function metaText(value) {
  if (typeof value !== 'string') return null;
  const s = value.replace(/\s+/g, ' ').replace(/\+?\d[\d ().-]{5,}\d/g, '[number]').trim().slice(0, 200);
  return s || null;
}

// "+919876543210" -> "919876543210" (the Cloud API's `to` / `wa_id` form).
function e164ToWaId(e164) {
  return typeof e164 === 'string' && /^\+\d{8,15}$/.test(e164) ? e164.slice(1) : null;
}

// "919876543210" -> "+919876543210".
function waIdToE164(waId) {
  return typeof waId === 'string' && /^\d{8,15}$/.test(waId) ? `+${waId}` : null;
}

/**
 * Send an approved template message from a seller's number.
 * Returns { wamid }. Throws WhatsAppApiError (code + Meta's short message, no PII).
 */
async function sendTemplate({ phoneNumberId, accessToken, to, name, language = 'en', components }) {
  if (typeof phoneNumberId !== 'string' || !/^\d+$/.test(phoneNumberId)) {
    throw new WhatsAppApiError(null, 'invalid phone number id');
  }
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  const waId = e164ToWaId(to);
  if (!waId) throw new WhatsAppApiError(null, 'invalid recipient number');
  if (typeof name !== 'string' || !/^[a-z0-9_]{1,512}$/.test(name)) {
    throw new WhatsAppApiError(null, 'invalid template name');
  }

  const template = { name, language: { code: language } };
  if (Array.isArray(components) && components.length) template.components = components;

  try {
    const { data } = await axios.post(
      `${GRAPH_URL}/${graphVersion()}/${phoneNumberId}/messages`,
      { messaging_product: 'whatsapp', recipient_type: 'individual', to: waId, type: 'template', template },
      {
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        timeout: 15000,
      }
    );
    return { wamid: (data && data.messages && data.messages[0] && data.messages[0].id) || null };
  } catch (err) {
    throw graphError(err);
  }
}

// Meta's error -> WhatsAppApiError (code + Meta's short message, cut to 200 chars, no PII), with
// error_data.details and error_user_msg when Meta sends them (phase W4c).
function graphError(err) {
  const e = err && err.response && err.response.data && err.response.data.error;
  const title = e && typeof e.message === 'string' ? e.message.slice(0, 200) : err && err.message;
  const extra = e
    ? { details: metaText(e.error_data && e.error_data.details), userMsg: metaText(e.error_user_msg) }
    : {
      timedOut: Boolean(
        err && !err.response && (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || /timeout/i.test(String(err.message)))
      ),
    };
  return new WhatsAppApiError(e && e.code, title, err && err.response && err.response.status, e && e.error_subcode, extra);
}

const GRAPH_ID_RE = /^\d{5,30}$/;

/**
 * Find one number in a WhatsApp Business Account the token can see. Proves the token works, the
 * WABA is reachable with it and the number belongs to that WABA.
 * Returns { displayPhoneNumber, verifiedName } or null when the number is not in the WABA.
 */
/** The numbers in a WhatsApp Business Account (phase W4): [{ id, displayPhoneNumber, verifiedName }]. */
async function listPhoneNumbers({ wabaId, accessToken }) {
  if (!GRAPH_ID_RE.test(String(wabaId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  let data;
  try {
    ({ data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/${wabaId}/phone_numbers`, {
      params: { fields: 'id,display_phone_number,verified_name', limit: 100 },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    }));
  } catch (err) {
    throw graphError(err);
  }
  const rows = (data && Array.isArray(data.data) && data.data) || [];
  return rows
    .filter((r) => r && GRAPH_ID_RE.test(String(r.id)))
    .map((r) => ({
      id: String(r.id),
      displayPhoneNumber: typeof r.display_phone_number === 'string' ? r.display_phone_number : null,
      verifiedName: typeof r.verified_name === 'string' ? r.verified_name : null,
    }));
}

/**
 * Phase W4b: whether a number is also on the WhatsApp Business app (Meta's Business app onboarding).
 * Such a number is already registered: we must not register it. Returns { onBizApp, platformType }.
 */
async function getPhoneNumberPlatform({ phoneNumberId, accessToken }) {
  if (!GRAPH_ID_RE.test(String(phoneNumberId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  try {
    const { data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/${phoneNumberId}`, {
      params: { fields: 'is_on_biz_app,platform_type' },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    return {
      onBizApp: Boolean(data && data.is_on_biz_app === true),
      platformType: data && typeof data.platform_type === 'string' ? data.platform_type.slice(0, 40) : null,
    };
  } catch (err) {
    throw graphError(err);
  }
}

async function getWabaPhoneNumber({ wabaId, phoneNumberId, accessToken }) {
  if (!GRAPH_ID_RE.test(String(wabaId || '')) || !GRAPH_ID_RE.test(String(phoneNumberId || ''))) {
    throw new WhatsAppApiError(null, 'invalid id');
  }
  const row = (await listPhoneNumbers({ wabaId, accessToken })).find((r) => r.id === String(phoneNumberId));
  if (!row) return null;
  return { displayPhoneNumber: row.displayPhoneNumber, verifiedName: row.verifiedName };
}

const TEMPLATE_NAME_RE = /^[a-z0-9_]{1,512}$/;

/**
 * Create a message template in a WABA (phase W3). `body` is the Graph request body
 * (utils/whatsappTemplates createBody). Returns { id, status, category } as Meta reports them.
 */
async function createTemplate({ wabaId, accessToken, body }) {
  if (!GRAPH_ID_RE.test(String(wabaId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  if (!body || !TEMPLATE_NAME_RE.test(String(body.name || ''))) throw new WhatsAppApiError(null, 'invalid template name');
  try {
    const { data } = await axios.post(`${GRAPH_URL}/${graphVersion()}/${wabaId}/message_templates`, body, {
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      timeout: 15000,
    });
    return {
      id: data && data.id != null ? String(data.id) : null,
      status: data && typeof data.status === 'string' ? data.status : null,
      category: data && typeof data.category === 'string' ? data.category : null,
    };
  } catch (err) {
    throw graphError(err);
  }
}

/** Templates with this name in a WABA: [{ id, name, language, status, category, rejectedReason }]. */
async function getTemplatesByName({ wabaId, accessToken, name }) {
  if (!GRAPH_ID_RE.test(String(wabaId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  if (!TEMPLATE_NAME_RE.test(String(name || ''))) throw new WhatsAppApiError(null, 'invalid template name');
  let data;
  try {
    ({ data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/${wabaId}/message_templates`, {
      params: { name, fields: 'id,name,language,status,category,rejected_reason', limit: 50 },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    }));
  } catch (err) {
    throw graphError(err);
  }
  const rows = (data && Array.isArray(data.data) && data.data) || [];
  return rows
    .filter((r) => r && r.name === name)
    .map((r) => ({
      id: r.id != null ? String(r.id) : null,
      name: r.name,
      language: typeof r.language === 'string' ? r.language : null,
      status: typeof r.status === 'string' ? r.status : null,
      category: typeof r.category === 'string' ? r.category : null,
      rejectedReason: typeof r.rejected_reason === 'string' && r.rejected_reason !== 'NONE' ? r.rejected_reason.slice(0, 200) : null,
    }));
}

const UPLOAD_TYPES = new Set(['image/jpeg', 'image/png']);
const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Phase W7: upload a template's example media with Meta's Resumable Upload API and return its handle, the
 * value a media HEADER needs in `example.header_handle` at creation. Two calls: start a session on our app
 * (POST /{app-id}/uploads), then send the bytes in one go (POST /upload:<session>). The token goes in the
 * Authorization header on both, never in the URL. Throws WhatsAppApiError.
 */
async function uploadTemplateMedia({ appId, accessToken, fileName, fileType, bytes }) {
  if (!GRAPH_ID_RE.test(String(appId || ''))) throw new WhatsAppApiError(null, 'Meta app id missing');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(String(fileName || ''))) throw new WhatsAppApiError(null, 'invalid file name');
  if (!UPLOAD_TYPES.has(fileType)) throw new WhatsAppApiError(null, 'unsupported file type');
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > UPLOAD_MAX_BYTES) {
    throw new WhatsAppApiError(null, 'invalid file');
  }
  const auth = { Authorization: `OAuth ${accessToken}` };
  let session;
  try {
    const { data } = await axios.post(`${GRAPH_URL}/${graphVersion()}/${appId}/uploads`, null, {
      params: { file_name: fileName, file_length: bytes.length, file_type: fileType },
      headers: auth,
      timeout: 15000,
    });
    session = data && typeof data.id === 'string' ? data.id : null;
  } catch (err) {
    throw graphError(err);
  }
  // "upload:<id>", sometimes followed by "?sig=...": used as the path of the next call, as Meta's docs do.
  if (!session || !/^upload:[^\s#]{1,2000}$/.test(session)) throw new WhatsAppApiError(null, 'upload session not started');
  let data;
  try {
    ({ data } = await axios.post(`${GRAPH_URL}/${graphVersion()}/${session}`, bytes, {
      headers: { ...auth, file_offset: '0', 'Content-Type': fileType },
      timeout: 30000,
      maxBodyLength: UPLOAD_MAX_BYTES + 1024,
    }));
  } catch (err) {
    throw graphError(err);
  }
  const handle = data && typeof data.h === 'string' ? data.h.trim() : '';
  if (!handle || handle.length > 4000) throw new WhatsAppApiError(null, 'upload returned no handle');
  return handle;
}

/**
 * Phase W8: entries of Meta's Template Library (UTILITY / AUTHENTICATION templates with fixed text). Filters:
 * usecase (e.g. ORDER_CONFIRMATION), topic, industry (E_COMMERCE), language (en_US), search. Returns
 * [{ name, language, category, usecase, header, body, bodyParams, buttons }]. Used by
 * scripts/whatsappLibraryLookup.js to pick an entry for utils/whatsappTemplates LIBRARY.
 */
async function listLibraryTemplates({ accessToken, usecase, topic, industry, language, search }) {
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  const params = {};
  for (const [k, v] of Object.entries({ usecase, topic, industry, language, search })) {
    if (typeof v === 'string' && /^[A-Za-z0-9_ ]{1,60}$/.test(v)) params[k] = v;
  }
  let data;
  try {
    ({ data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/message_template_library`, {
      params,
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    }));
  } catch (err) {
    throw graphError(err);
  }
  const rows = (data && Array.isArray(data.data) && data.data) || [];
  const str = (v) => (typeof v === 'string' ? v : null);
  return rows.filter((r) => r && typeof r.name === 'string').map((r) => ({
    name: r.name,
    language: str(r.language),
    category: str(r.category),
    usecase: str(r.usecase),
    header: str(r.header),
    body: str(r.body),
    bodyParams: Array.isArray(r.body_params) ? r.body_params.map(String) : [],
    buttons: Array.isArray(r.buttons)
      ? r.buttons.filter(Boolean).map((b) => ({ type: str(b.type), text: str(b.text), url: str(b.url) }))
      : [],
  }));
}

/** Subscribe our app to the WABA's webhooks (idempotent). Returns true on success. */
async function subscribeApp({ wabaId, accessToken }) {
  if (!GRAPH_ID_RE.test(String(wabaId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  try {
    const { data } = await axios.post(`${GRAPH_URL}/${graphVersion()}/${wabaId}/subscribed_apps`, null, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    return Boolean(data && data.success);
  } catch (err) {
    throw graphError(err);
  }
}

// ── Embedded Signup (phase W4) ─────────────────────────────────────────────────────────────────────

/**
 * Swap the code from the seller's Embedded Signup popup for their business token (server-side only;
 * the code lives 5 minutes). Returns the token string. Never log the code or the token.
 */
async function exchangeCode({ code, appId, appSecret, redirectUri = null }) {
  if (typeof code !== 'string' || code.length < 10 || code.length > 2048 || /\s/.test(code)) {
    throw new WhatsAppApiError(null, 'invalid code');
  }
  if (!appId || !appSecret) throw new WhatsAppApiError(null, 'app not configured');
  // Meta ties the code to the sign-in window's redirect_uri: send exactly that one. English error text
  // (Meta otherwise picks a language for our server's location).
  const params = { client_id: appId, client_secret: appSecret, code, locale: 'en_US' };
  if (typeof redirectUri === 'string' && redirectUri) params.redirect_uri = redirectUri;
  let data;
  try {
    ({ data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/oauth/access_token`, { params, timeout: 15000 }));
  } catch (err) {
    throw graphError(err);
  }
  const token = data && typeof data.access_token === 'string' ? data.access_token : '';
  if (!token) throw new WhatsAppApiError(null, 'no access token in the reply');
  return token;
}

/**
 * What Meta knows about a token, asked with our app's own token (appId|appSecret).
 * Returns { appId, isValid, expiresAt } where expiresAt is a Date, or null when it never expires.
 */
async function debugToken({ token, appId, appSecret }) {
  if (!token) throw new WhatsAppApiError(null, 'missing access token');
  if (!appId || !appSecret) throw new WhatsAppApiError(null, 'app not configured');
  let data;
  try {
    ({ data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/debug_token`, {
      params: { input_token: token, access_token: `${appId}|${appSecret}` },
      timeout: 15000,
    }));
  } catch (err) {
    throw graphError(err);
  }
  const d = (data && data.data) || {};
  const exp = Number(d.expires_at);
  // The WhatsApp Business Accounts the seller shared, newest first (Meta: "Manage accounts").
  const scopes = Array.isArray(d.granular_scopes) ? d.granular_scopes : [];
  const wa = scopes.find((g) => g && g.scope === 'whatsapp_business_management');
  const wabaIds = (wa && Array.isArray(wa.target_ids) ? wa.target_ids : [])
    .map(String)
    .filter((id, i, all) => GRAPH_ID_RE.test(id) && all.indexOf(id) === i);
  return {
    appId: d.app_id != null ? String(d.app_id) : null,
    isValid: d.is_valid === true,
    expiresAt: Number.isFinite(exp) && exp > 0 ? new Date(exp * 1000) : null,
    wabaIds,
  };
}

/**
 * Register a number for the Cloud API (needed once before it can send). `pin` becomes the number's
 * two-step verification PIN: 6 digits. Returns true on success.
 */
const REGISTER_TIMEOUT_MS = 60000;

async function registerPhone({ phoneNumberId, accessToken, pin }) {
  if (!GRAPH_ID_RE.test(String(phoneNumberId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  if (!/^\d{6}$/.test(String(pin || ''))) throw new WhatsAppApiError(null, 'invalid pin');
  try {
    const { data } = await axios.post(
      `${GRAPH_URL}/${graphVersion()}/${phoneNumberId}/register`,
      { messaging_product: 'whatsapp', pin: String(pin) },
      // Phase W4d: Meta can take longer than 15 s to register a number.
      { headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, timeout: REGISTER_TIMEOUT_MS }
    );
    return Boolean(data && data.success);
  } catch (err) {
    throw graphError(err);
  }
}

/**
 * Phase W4c: whether Meta has seen the number's ownership code: 'VERIFIED', 'NOT_VERIFIED', 'EXPIRED', or
 * null when Meta does not say. A number must be VERIFIED before it can be registered.
 */
async function getCodeVerificationStatus({ phoneNumberId, accessToken }) {
  if (!GRAPH_ID_RE.test(String(phoneNumberId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  try {
    const { data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/${phoneNumberId}`, {
      params: { fields: 'code_verification_status' },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    const s = data && data.code_verification_status;
    return typeof s === 'string' && /^[A-Za-z_]{1,40}$/.test(s) ? s.toUpperCase() : null;
  } catch (err) {
    throw graphError(err);
  }
}

/** Phase W4c: Meta texts (SMS) a verification code to the business number. Returns true on success. */
/**
 * Phase W4d: Meta's review of the WhatsApp Business Account: APPROVED, PENDING, DEFERRED or REJECTED. A new
 * account in a new portfolio can be held (PENDING/DEFERRED) and "cannot be used with our APIs" until Meta clears
 * it, so registering its number fails. null when Meta does not say.
 */
async function getWabaReviewStatus({ wabaId, accessToken }) {
  if (!GRAPH_ID_RE.test(String(wabaId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  try {
    const { data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/${wabaId}`, {
      params: { fields: 'account_review_status' },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    const s = data && data.account_review_status;
    return typeof s === 'string' && /^[A-Za-z_]{1,40}$/.test(s) ? s.toUpperCase() : null;
  } catch (err) {
    throw graphError(err);
  }
}

/**
 * Phase W4d: the number's own status (CONNECTED once it is registered and can send; PENDING before). Read after
 * a /register call that timed out, to see whether Meta registered the number anyway. null when Meta does not say.
 */
async function getPhoneNumberStatus({ phoneNumberId, accessToken }) {
  if (!GRAPH_ID_RE.test(String(phoneNumberId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  try {
    const { data } = await axios.get(`${GRAPH_URL}/${graphVersion()}/${phoneNumberId}`, {
      params: { fields: 'status' },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    const s = data && data.status;
    return typeof s === 'string' && /^[A-Za-z_]{1,40}$/.test(s) ? s.toUpperCase() : null;
  } catch (err) {
    throw graphError(err);
  }
}

async function requestVerificationCode({ phoneNumberId, accessToken, language = 'en' }) {
  if (!GRAPH_ID_RE.test(String(phoneNumberId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  try {
    const { data } = await axios.post(`${GRAPH_URL}/${graphVersion()}/${phoneNumberId}/request_code`, null, {
      params: { code_method: 'SMS', language },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    return Boolean(data && data.success);
  } catch (err) {
    throw graphError(err);
  }
}

/** Phase W4c: send the seller's 6-digit code to Meta. Returns true when Meta accepts it. */
async function verifyPhoneCode({ phoneNumberId, accessToken, code }) {
  if (!GRAPH_ID_RE.test(String(phoneNumberId || ''))) throw new WhatsAppApiError(null, 'invalid id');
  if (!accessToken) throw new WhatsAppApiError(null, 'missing access token');
  if (!/^\d{6}$/.test(String(code || ''))) throw new WhatsAppApiError(null, 'invalid code');
  try {
    const { data } = await axios.post(
      `${GRAPH_URL}/${graphVersion()}/${phoneNumberId}/verify_code`,
      { code: String(code) },
      { headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, timeout: 15000 }
    );
    return Boolean(data && data.success);
  } catch (err) {
    throw graphError(err);
  }
}

/**
 * Meta signs every webhook POST: X-Hub-Signature-256: sha256=<hex HMAC of the raw body>,
 * keyed with the Meta app secret.
 */
function verifySignature(rawBody, header, appSecret) {
  if (!appSecret || typeof rawBody !== 'string' || typeof header !== 'string') return false;
  if (!header.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  const given = header.slice('sha256='.length);
  if (given.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given));
  } catch {
    return false;
  }
}

// Exact replies only, so "stop sending the blue one" or "cancel my order" never opts anyone out.
const STOP_REPLIES = new Set(['STOP', 'STOP ALL', 'STOPALL', 'UNSUBSCRIBE', 'OPT OUT', 'OPTOUT', 'STOP PROMOTIONS']);
const START_REPLIES = new Set(['START', 'UNSTOP', 'SUBSCRIBE', 'OPT IN', 'OPTIN']);

function normaliseReply(text) {
  return String(text || '')
    .toUpperCase()
    .replace(/[^A-Z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const isStopReply = (text) => STOP_REPLIES.has(normaliseReply(text));
const isStartReply = (text) => START_REPLIES.has(normaliseReply(text));

module.exports = {
  GRAPH_URL,
  graphVersion,
  WhatsAppApiError,
  e164ToWaId,
  waIdToE164,
  sendTemplate,
  getWabaPhoneNumber,
  getPhoneNumberPlatform,
  listPhoneNumbers,
  subscribeApp,
  createTemplate,
  getTemplatesByName,
  uploadTemplateMedia,
  listLibraryTemplates,
  exchangeCode,
  debugToken,
  registerPhone,
  getCodeVerificationStatus,
  getWabaReviewStatus,
  getPhoneNumberStatus,
  REGISTER_TIMEOUT_MS,
  requestVerificationCode,
  verifyPhoneCode,
  metaText,
  verifySignature,
  isStopReply,
  isStartReply,
};
