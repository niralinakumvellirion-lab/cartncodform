'use client';

/**
 * Connecting a WhatsApp number (phases W4 and W4c), shared by the WhatsApp page and the setup guide (phase 180):
 * the logic only, each screen draws its own button and code field.
 */
import { useEffect, useRef, useState } from 'react';
import { apiSend } from '../../../lib/api';
import { buildSignupUrl, newState, parseSigninReply, parseSignupMessage, waitFor } from './whatsappEmbeddedSignup';

const base = (shop) => `/api/whatsapp-cloud/${encodeURIComponent(shop)}`;

// How long to wait for the popup's session info after FB.login returns the code. Without it the server
// reads the account from the sign-in, so this only needs to cover a message that is a little late.
const SESSION_INFO_WAIT_MS = 3000;
// After the sign-in window closes without a reply, how long a reply already on its way may still take.
const CLOSED_GRACE_MS = 1500;
const CLOSED_TEXT = 'The WhatsApp setup was closed before the end. Nothing changed.';
// Phase W4c: when "Resend code" shows after a code was sent (the backend allows one per 30 s).
const RESEND_AFTER_MS = 30 * 1000;

/**
 * Meta's sign-in window. config: `embeddedSignup` of GET /api/whatsapp-cloud/:shop. onDone runs after our server
 * answered (connected or not: reload the status). -> { start, busy, err, ready }; call start straight from a click.
 */
export function useWhatsAppConnect({ shop, config, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const session = useRef(null);
  const attempt = useRef(null); // { state, popup, done } for the latest click
  const timer = useRef(null);
  const ready = !!(config && config.redirectUri);

  async function finish(code) {
    // Meta's popup message names the account and number. It does not come when the seller continues with
    // earlier settings: then the server reads both from the sign-in.
    const info = await waitFor(() => (session.current && session.current.kind === 'finish' ? session.current : null), SESSION_INFO_WAIT_MS);
    try {
      await apiSend(`${base(shop)}/connect-embedded`, 'POST', {
        code,
        wabaId: (info && info.wabaId) || '',
        phoneNumberId: (info && info.phoneNumberId) || '',
        flow: (info && info.flow) || 'cloud',
      });
    } catch (e) {
      setErr(e.message || 'Could not connect. Try again.');
    }
    setBusy(false);
    if (onDone) await onDone();
  }
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => {
    function onMessage(event) {
      const info = parseSignupMessage(event.origin, event.data);
      if (info) {
        session.current = info;
        return;
      }
      const a = attempt.current;
      if (!a || a.done) return;
      const reply = parseSigninReply(event.origin, event.data, { expectedOrigin: window.location.origin, state: a.state });
      if (!reply) return;
      a.done = true;
      clearInterval(timer.current);
      if (reply.kind === 'code') {
        setErr('');
        setBusy(true);
        finishRef.current(reply.code);
        return;
      }
      setErr(reply.kind === 'cancel' ? CLOSED_TEXT : `Meta stopped the setup${reply.message ? `: ${reply.message}` : '.'}`);
      setBusy(false);
    }
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearInterval(timer.current);
    };
  }, []);

  function start() {
    if (!ready || busy) return;
    const state = newState();
    // Opened straight from the click, or the browser blocks it.
    const popup = window.open(buildSignupUrl({ ...config, state }), 'srb_wa_signin', 'popup,width=640,height=780');
    if (!popup) {
      setErr('Your browser blocked the Meta window. Allow pop-ups for this page, then click Connect WhatsApp again.');
      return;
    }
    const a = { state, popup, done: false };
    attempt.current = a;
    session.current = null;
    setErr('');
    setBusy(true);
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      let closed = false;
      try {
        closed = a.popup.closed;
      } catch {
        closed = false;
      }
      if (!closed || a.done) return;
      clearInterval(timer.current);
      setTimeout(() => {
        // Still accepted if the reply comes later (a.done stays false): this only stops the spinner.
        if (attempt.current !== a || a.done) return;
        const s = session.current;
        setErr(s && s.kind === 'error' && s.message ? `Meta stopped the setup: ${s.message}` : CLOSED_TEXT);
        setBusy(false);
      }, CLOSED_GRACE_MS);
    }, 500);
  }

  return { start, busy, err, ready };
}

/** The SMS code of a number Meta did not verify. verify: { phone (masked), codeSent, codeSentAt } from the server. */
export function useNumberCode({ shop, verify, onDone }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const sentAt = verify && verify.codeSent && verify.codeSentAt ? new Date(verify.codeSentAt).getTime() : 0;
  const [canResend, setCanResend] = useState(false);

  useEffect(() => {
    const left = sentAt ? RESEND_AFTER_MS - (Date.now() - sentAt) : 0;
    if (left <= 0) {
      setCanResend(true);
      return undefined;
    }
    setCanResend(false);
    const t = setTimeout(() => setCanResend(true), left);
    return () => clearTimeout(t);
  }, [sentAt]);

  async function send() {
    if (busy) return;
    setBusy('send');
    setErr('');
    try {
      await apiSend(`${base(shop)}/resend-code`, 'POST', {});
      setCode('');
    } catch (e) {
      setErr(e.message || 'Could not send the code. Try again.');
    }
    setBusy('');
    if (onDone) await onDone();
  }

  async function check(e) {
    e.preventDefault();
    if (busy) return;
    setBusy('verify');
    setErr('');
    try {
      await apiSend(`${base(shop)}/verify-code`, 'POST', { code });
    } catch (e2) {
      setErr(e2.message || 'Could not check the code. Try again.');
    }
    setBusy('');
    if (onDone) await onDone();
  }

  return { code, setCode, busy, err, canResend, send, check };
}
