// Phase W4: Meta's Embedded Signup in the admin (the "Connect WhatsApp" button).
// Opens Meta's sign-in window ourselves with a fixed return page (app/whatsapp-connected), reads its reply
// and the popup's session info messages, and says when the seller's connection ends. The backend does the
// code exchange and every check (routes/whatsappCloud.js).

const DAY_MS = 24 * 60 * 60 * 1000;
export const REMIND_DAYS = 14;
/** The return page's message to the window that opened Meta's sign-in. */
export const SIGNIN_REPLY = 'SRB_WA_SIGNIN';

/** A random, unguessable value tying Meta's reply to this click (OAuth `state`). */
export function newState() {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Phase W4b: Meta's WhatsApp Business app onboarding (opt-in on Embedded Signup v4). A number already on
 * the seller's WhatsApp Business app stays there and is shared with us too; a new number works as before.
 * The flow needs session logging, version 3.
 */
export const SIGNUP_EXTRAS = { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' };

/**
 * Meta's Embedded Signup dialog, as Facebook's SDK opens it, but returning to our own fixed page so the
 * backend knows the exact redirect_uri the code is tied to.
 */
export function buildSignupUrl({ appId, configId, graphVersion, redirectUri, state }) {
  const q = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    response_type: 'code',
    override_default_response_type: 'true',
    extras: JSON.stringify(SIGNUP_EXTRAS),
    display: 'popup',
    redirect_uri: redirectUri,
    state,
  });
  return `https://www.facebook.com/${graphVersion}/dialog/oauth?${q.toString()}`;
}

/**
 * The return page's query string -> the message it hands back:
 *   { type, state, code } or { type, state, error, reason, description }, or null without a state.
 */
export function signinReplyFromQuery(search) {
  const q = new URLSearchParams(search || '');
  const state = q.get('state') || '';
  if (!/^[0-9a-f]{32}$/.test(state)) return null;
  const code = q.get('code') || '';
  if (code) return { type: SIGNIN_REPLY, state, code };
  return {
    type: SIGNIN_REPLY,
    state,
    error: (q.get('error') || 'unknown').slice(0, 80),
    reason: (q.get('error_reason') || '').slice(0, 80),
    description: (q.get('error_description') || '').slice(0, 200),
  };
}

/**
 * A window "message" from our return page -> { kind: 'code', code } | { kind: 'cancel' } |
 * { kind: 'error', message }, or null when it is not the reply to this click (other origin or state).
 */
export function parseSigninReply(origin, data, { expectedOrigin, state }) {
  if (!state || origin !== expectedOrigin || !data || typeof data !== 'object') return null;
  if (data.type !== SIGNIN_REPLY || data.state !== state) return null;
  if (typeof data.code === 'string' && data.code) return { kind: 'code', code: data.code };
  if (data.error === 'access_denied' || data.reason === 'user_denied') return { kind: 'cancel' };
  const message = String(data.description || data.error || '').replace(/\+/g, ' ').slice(0, 200);
  return { kind: 'error', message };
}

/** https://facebook.com or https://<anything>.facebook.com, nothing else ("evilfacebook.com" is not). */
export function isFacebookOrigin(origin) {
  try {
    const u = new URL(origin);
    return u.protocol === 'https:' && (u.hostname === 'facebook.com' || u.hostname.endsWith('.facebook.com'));
  } catch {
    return false;
  }
}

/**
 * One window "message" from the signup popup -> what happened, or null when it is not one.
 *   { kind: 'finish', wabaId, phoneNumberId, flow: 'cloud' | 'business_app' }
 *   { kind: 'cancel', step }   the seller closed the popup before the end
 *   { kind: 'error', message } Meta stopped the flow
 */
export function parseSignupMessage(origin, raw) {
  if (!isFacebookOrigin(origin)) return null;
  let d = raw;
  if (typeof raw === 'string') {
    try {
      d = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!d || typeof d !== 'object' || d.type !== 'WA_EMBEDDED_SIGNUP') return null;
  const data = d.data && typeof d.data === 'object' ? d.data : {};
  const event = typeof d.event === 'string' ? d.event : '';
  if (event.startsWith('FINISH')) {
    // Embedded Signup v5 names the account in messaging_account_ids instead of waba_id, and says
    // is_on_biz_app for a number that stays on the WhatsApp Business app.
    const accounts = Array.isArray(data.messaging_account_ids) ? data.messaging_account_ids : [];
    const waba = data.waba_id != null ? data.waba_id : accounts[0];
    return {
      kind: 'finish',
      wabaId: waba != null ? String(waba) : '',
      phoneNumberId: data.phone_number_id != null ? String(data.phone_number_id) : '',
      flow: event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || data.is_on_biz_app === true ? 'business_app' : 'cloud',
    };
  }
  if (event === 'CANCEL') return { kind: 'cancel', step: typeof data.current_step === 'string' ? data.current_step : null };
  if (event === 'ERROR') {
    return { kind: 'error', message: typeof data.error_message === 'string' ? data.error_message.slice(0, 200) : '' };
  }
  return null;
}

export function formatDay(date) {
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Meta ends an Embedded Signup connection after 60 days unless the seller reconnects.
 * Returns { tone: 'critical' | 'warning', ended, text } or null when nothing to say.
 */
export function tokenExpiryNote(account, now = Date.now()) {
  const at = account && account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : NaN;
  if (!Number.isFinite(at) || !account || account.status !== 'connected') return null;
  const day = formatDay(at);
  if (at <= now) {
    return {
      tone: 'critical',
      ended: true,
      text: `Meta ended this connection on ${day}, so WhatsApp messages stopped. Reconnect to send again.`,
    };
  }
  if (at - now <= REMIND_DAYS * DAY_MS) {
    return {
      tone: 'warning',
      ended: false,
      text: `Meta ends this connection on ${day}. Reconnect before then to keep sending; it takes a minute.`,
    };
  }
  return null;
}

/** Resolve with check() once it returns something truthy, or null after `ms`. */
export function waitFor(check, ms, every = 100) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      const v = check();
      if (v) return resolve(v);
      if (Date.now() - started >= ms) return resolve(null);
      setTimeout(tick, every);
    };
    tick();
  });
}
