// Phase W4: Meta's Embedded Signup in the admin (the "Connect WhatsApp" button).
// Loads Facebook's JS SDK once, reads the popup's session info messages, and says when the seller's
// connection ends. The backend does the code exchange and every check (routes/whatsappCloud.js).

const SDK_URL = 'https://connect.facebook.net/en_US/sdk.js';
const DAY_MS = 24 * 60 * 60 * 1000;
export const REMIND_DAYS = 14;

let sdkPromise = null;

/** Load and init Facebook's JS SDK once per page. Resolves to window.FB. */
export function loadFacebookSdk({ appId, graphVersion }) {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const init = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version: graphVersion });
      resolve(window.FB);
    };
    if (window.FB && typeof window.FB.init === 'function') {
      init();
      return;
    }
    window.fbAsyncInit = init;
    const s = document.createElement('script');
    s.src = SDK_URL;
    s.async = true;
    s.defer = true;
    s.crossOrigin = 'anonymous';
    s.onerror = () => {
      sdkPromise = null;
      s.remove();
      reject(new Error('Could not load the Facebook SDK'));
    };
    document.body.appendChild(s);
  });
  return sdkPromise;
}

/** Tests only: forget the loaded SDK. */
export function resetFacebookSdkForTests() {
  sdkPromise = null;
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
    return {
      kind: 'finish',
      wabaId: data.waba_id != null ? String(data.waba_id) : '',
      phoneNumberId: data.phone_number_id != null ? String(data.phone_number_id) : '',
      flow: event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' ? 'business_app' : 'cloud',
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
