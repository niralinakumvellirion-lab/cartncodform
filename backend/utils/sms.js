'use strict';

/**
 * Phase 113 — OTP SMS through MSG91 (DLT-approved OTP template). The only SMS the app sends.
 * Env: MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID (template text has a variable named "otp").
 * Never logs the phone number or the code.
 */
const FLOW_URL = 'https://control.msg91.com/api/v5/flow';

function smsReady() {
  return !!(process.env.MSG91_AUTH_KEY && process.env.MSG91_OTP_TEMPLATE_ID);
}

/** phone: E.164 Indian number (+91XXXXXXXXXX). -> true when MSG91 accepted it. */
async function sendOtpSms(phone, code) {
  if (!smsReady()) return false;
  const mobiles = String(phone || '').replace(/^\+/, '');
  if (!/^91[6-9]\d{9}$/.test(mobiles)) return false;
  try {
    const res = await fetch(FLOW_URL, {
      method: 'POST',
      headers: { authkey: process.env.MSG91_AUTH_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        template_id: process.env.MSG91_OTP_TEMPLATE_ID,
        short_url: '0',
        recipients: [{ mobiles, otp: String(code) }],
      }),
    });
    if (!res.ok) {
      console.warn('[sms] MSG91 refused the OTP, status', res.status);
      return false;
    }
    const body = await res.json().catch(() => ({}));
    if (body && body.type === 'error') {
      console.warn('[sms] MSG91 error:', String(body.message || '').slice(0, 120));
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[sms] MSG91 not reachable:', err.message);
    return false;
  }
}

module.exports = { smsReady, sendOtpSms };
