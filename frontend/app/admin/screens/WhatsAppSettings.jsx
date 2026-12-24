'use client';

// Phase W2/W3/W4: Settings > WhatsApp. Shows the seller's WhatsApp Cloud API connection, the Connect
// WhatsApp button (Meta Embedded Signup, W4), a test message, which automatic messages are on and whether
// Meta approved each one's template, and (W8) "Customise" for each message (WhatsAppCustomMessage.jsx).
// The backend decides everything (routes/whatsappCloud.js);
// this file only fetches and renders. Hidden unless the backend says `available` (beta shops).
import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Banner, Button } from '@shopify/polaris';
import { apiGet, apiSend } from '../../../lib/api';
import { CustomMessageEditor, customStatusText, CUSTOM_CSS } from './WhatsAppCustomMessage';
import {
  buildSignupUrl, newState, parseSigninReply, parseSignupMessage, tokenExpiryNote, waitFor,
} from '../lib/whatsappEmbeddedSignup';

// How long to wait for the popup's session info after FB.login returns the code. Without it the server
// reads the account from the sign-in, so this only needs to cover a message that is a little late.
const SESSION_INFO_WAIT_MS = 3000;

export const WA_MESSAGE_TYPES = [
  {
    key: 'orderConfirmation',
    label: 'Order confirmation',
    help: 'Right after an order is placed, with the order number and total.',
  },
  {
    key: 'abandonedCart',
    label: 'Abandoned cart',
    help: 'One reminder 5 minutes after a customer leaves checkout.',
  },
  {
    key: 'backInStock',
    label: 'Back in stock',
    help: 'Coming in a later update. Until then, send these by hand from Back in stock.',
    soon: true,
  },
];

const LIVE_TYPES = WA_MESSAGE_TYPES.filter((m) => !m.soon);

/** What Meta's review of this message's template means for the seller, or '' when nothing to say. */
export function templateStatusText(t, on) {
  const status = t && t.status ? t.status : 'NOT_CREATED';
  const reason = t && t.reason ? ` ${String(t.reason).replace(/\.?$/, '.')}` : '';
  switch (status) {
    case 'APPROVED':
      return on ? 'Approved by Meta. Sending.' : 'Approved by Meta.';
    case 'PENDING':
    case 'IN_APPEAL':
      return 'Waiting for Meta to approve this message (usually minutes, up to 24 hours). Nothing is sent until then.';
    case 'REJECTED':
      return `Meta rejected this message.${reason} Contact support and we will fix it.`;
    case 'PAUSED':
      return 'Meta paused this message because customers blocked or reported it. It starts again when Meta lifts the pause.';
    case 'DISABLED':
      return 'Meta turned this message off after repeated reports. Contact support.';
    case 'CREATE_FAILED':
      return `Could not add this message to your WhatsApp account.${reason} Turn it off and on to try again.`;
    case 'NOT_CREATED':
      return on ? 'Not added to your WhatsApp account yet. Turn it off and on to try again.' : '';
    default:
      return `Meta status: ${String(status).toLowerCase().replace(/_/g, ' ')}.`;
  }
}

function templateTone(t) {
  const status = t && t.status;
  if (status === 'APPROVED') return 'wa-ok';
  if (['REJECTED', 'DISABLED', 'CREATE_FAILED', 'PAUSED'].includes(status)) return 'wa-err';
  return 'wa-p';
}

function base(shop) {
  return `/api/whatsapp-cloud/${encodeURIComponent(shop)}`;
}

/** Loads the WhatsApp status once per shop. `data` stays null until loaded or on error. */
export function useWhatsAppStatus(shop) {
  const [data, setData] = useState(null);
  const reload = useCallback(async () => {
    if (!shop) return;
    try {
      const d = await apiGet(base(shop));
      setData(d && typeof d === 'object' ? d : null);
    } catch {
      setData(null);
    }
  }, [shop]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, reload, setData };
}

// What each automatic message means for a shopper who shared their number (Discounts > Popup help).
const CAPTURE_PHRASES = {
  orderConfirmation: 'order confirmations for orders placed at Shopify checkout',
  abandonedCart: 'cart reminders',
};

/**
 * Help under Discounts > Popup > "Collect WhatsApp number in the popup": what happens to the numbers
 * shoppers share, from the same status the WhatsApp settings show (null while loading or on error).
 * Only messages that are switched on AND approved by Meta count as sending.
 */
export function whatsappCaptureHelp(data) {
  const lead = 'Visitors can share their WhatsApp number and agree to messages.';
  if (!data || !data.available) return `${lead} You message them yourself from Customers.`;
  const a = data.account || {};
  if (a.status !== 'connected') {
    return `${lead} Connect your WhatsApp number in Messages, WhatsApp, to send them order confirmations and cart reminders automatically. Until then, message them yourself from Customers.`;
  }
  const templates = data.templates || {};
  const sending = LIVE_TYPES.filter(
    (m) => data.messages && data.messages[m.key] && templates[m.key] && templates[m.key].status === 'APPROVED',
  ).map((m) => CAPTURE_PHRASES[m.key]);
  if (!sending.length) {
    return `${lead} No automatic WhatsApp message is sending yet: see Messages, WhatsApp. Until then, message them yourself from Customers.`;
  }
  return `${lead} Those who agree get ${sending.join(' and ')} on WhatsApp automatically. You can also message them yourself from Customers.`;
}

/** One-line summary for the Settings section header. */
// Phase W4d: Meta holds the new WhatsApp account for review; the backend registers the number once Meta clears it.
const REVIEW_TEXT = 'Meta is reviewing your WhatsApp account';
// Phase W4d: the test uses one of our messages Meta approved (Meta's own sample goes out only from its test numbers).
const NO_TEST_TEXT = 'Test available once Meta approves your messages';
// Meta is slow to register the number; the backend finishes it (or tries again) by itself.
const SETUP_TEXT = 'Meta is still setting up your number';
const SETUP_REFRESH_MS = 10000;
const SETUP_REFRESH_FOR_MS = 3 * 60 * 1000;

export function whatsappSummary(data) {
  if (!data || !data.available) return '';
  const a = data.account || {};
  const expiry = tokenExpiryNote(a);
  if (expiry && expiry.ended) return 'Needs attention · connect again';
  if (a.verify) return 'Needs attention · verify your number';
  if (a.status === 'in_review') return a.settingUp ? SETUP_TEXT : REVIEW_TEXT;
  if (a.status === 'connected') {
    const on = LIVE_TYPES.filter((m) => data.messages && data.messages[m.key]).length;
    return `Connected · ${a.displayPhoneNumber || a.verifiedName || 'your number'} · ${on} of ${LIVE_TYPES.length} messages on`;
  }
  if (a.status === 'error') return 'Needs attention · connect again';
  return 'Not connected · send from your own WhatsApp Business number';
}

const CSS =
  '.wa-block{padding:12px 0;border-top:1px solid #EBEBEB}' +
  '.wa-block:first-child{border-top:0;padding-top:0}' +
  '.wa-h{font-size:13px;font-weight:650;color:#303030;margin:0 0 6px}' +
  '.wa-p{font-size:13px;line-height:20px;color:#616161;margin:0 0 8px}' +
  '.wa-status{display:flex;align-items:center;gap:8px;font-size:13px;color:#303030}' +
  '.wa-dot{width:8px;height:8px;border-radius:50%;background:#d1d5db;flex-shrink:0}' +
  '.wa-dot.is-on{background:#16a34a}.wa-dot.is-err{background:#d72c0d}' +
  '.wa-row{display:flex;gap:10px;align-items:flex-start;padding:6px 0}' +
  '.wa-row>div{flex:1;min-width:0}' +
  '.wa-row input[type=checkbox]{margin-top:3px;width:16px;height:16px;accent-color:#303030}' +
  '.wa-row label{font-size:13px;color:#303030;font-weight:550}' +
  '.wa-row .wa-p{margin:0}' +
  '.wa-field{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}' +
  '.wa-field label{font-size:13px;color:#303030;font-weight:550}' +
  '.wa-field input{height:34px;border:1px solid #8A8A8A;border-radius:8px;padding:0 10px;font-size:13px;font-family:inherit;max-width:360px}' +
  '.wa-inline{display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
  '.wa-inline input{height:34px;border:1px solid #8A8A8A;border-radius:8px;padding:0 10px;font-size:13px;font-family:inherit;width:220px}' +
  '.wa-ok{font-size:13px;color:#0C5132;margin:8px 0 0}' +
  '.wa-row .wa-note{margin:4px 0 0}' +
  '.wa-err{font-size:13px;color:#8E1F0B;background:#FEE9E8;border-radius:8px;padding:8px 12px;margin:8px 0 0;overflow-wrap:anywhere}' +
  '.wa-link{background:none;border:0;padding:0;font:inherit;font-size:13px;color:#005BD3;text-decoration:underline;cursor:pointer}' +
  '.wa-line{font-size:13px;line-height:20px;color:#303030;margin:0 0 8px}' +
  '.wa-inline input.wa-code{width:120px;letter-spacing:2px}' +
  '.wa-verify{margin:0 0 12px}' +
  '.wa-inline .wa-flex{margin:0}';

// Phase W4c: when "Resend code" shows after a code was sent (the backend allows one per 30 s).
const RESEND_AFTER_MS = 30 * 1000;

/**
 * Phase W4c: Meta's popup did not verify the number. `verify` comes from the backend: { phone (masked),
 * codeSent, codeSentAt }. Before a code is sent: Send code. After: the code field, Verify, and Resend code
 * once 30 s have passed. `onDone` reloads the status (Connected after a right code).
 */
export function VerifyNumber({ shop, verify, onDone }) {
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

  if (!verify.codeSent) {
    return (
      <div className="wa-verify">
        <div className="wa-inline">
          <span className="wa-line" style={{ margin: 0 }}>Verify {verify.phone}</span>
          <Button variant="primary" onClick={send} loading={busy === 'send'}>Send code</Button>
        </div>
        {err ? <p className="wa-err" role="alert">{err}</p> : null}
      </div>
    );
  }

  return (
    <form className="wa-verify" onSubmit={check} autoComplete="off">
      <p className="wa-line">Enter the code sent to {verify.phone}</p>
      <div className="wa-inline">
        <label htmlFor="wa-code" style={{ position: 'absolute', left: -9999 }}>Code</label>
        <input
          id="wa-code"
          className="wa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button submit variant="primary" loading={busy === 'verify'} disabled={code.replace(/\D/g, '').length !== 6}>
          Verify
        </Button>
        {canResend ? (
          <button type="button" className="wa-link" onClick={send} disabled={busy !== ''}>Resend code</button>
        ) : null}
      </div>
      {err ? <p className="wa-err" role="alert">{err}</p> : null}
    </form>
  );
}

// After the sign-in window closes without a reply, how long a reply already on its way may still take.
const CLOSED_GRACE_MS = 1500;
const CLOSED_TEXT = 'The WhatsApp setup was closed before the end. Nothing changed.';

/**
 * Phase W4: the Connect WhatsApp button. Opens Meta's Embedded Signup window itself (our configuration,
 * returning to our fixed page app/whatsapp-connected with a random state), takes the code from that page's
 * reply, waits briefly for the popup's account and number, then hands everything to the backend, which
 * swaps the code for a token and checks it all with Meta.
 */
export function ConnectWhatsAppButton({ shop, config, label = 'Connect WhatsApp', primary = true, onDone }) {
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

  return (
    <div>
      <Button variant={primary ? 'primary' : undefined} onClick={start} loading={busy} disabled={!ready}>
        {label}
      </Button>
      {err ? <p className="wa-err" role="alert">{err}</p> : null}
    </div>
  );
}

export function WhatsAppSettingsCard({ shop, data, reload, setData }) {
  const account = (data && data.account) || {};
  const connected = account.status === 'connected';
  const messages = (data && data.messages) || {};
  const templates = (data && data.templates) || {};
  const stats = (data && data.stats) || {};
  const customs = (data && data.custom) || {}; // W8: the seller's own versions, per message

  const [toggleErr, setToggleErr] = useState('');
  const [editing, setEditing] = useState(''); // W8: the message whose editor is open
  const [resetting, setResetting] = useState('');
  const [savingKey, setSavingKey] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testMsg, setTestMsg] = useState({ ok: '', err: '' });
  const [form, setForm] = useState({ wabaId: '', phoneNumberId: '', accessToken: '' });
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectErr, setConnectErr] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnectErr, setDisconnectErr] = useState('');
  const [showTokenForm, setShowTokenForm] = useState(false);
  const es = (data && data.embeddedSignup) || null;
  const expiry = tokenExpiryNote(account);
  // Phase W4c: the number waits for its SMS code (or its registration failed and a code can fix it).
  const verify = !connected && account.verify ? account.verify : null;
  const review = account.status === 'in_review';
  const settingUp = review && Boolean(account.settingUp);
  const testReady = Object.values(templates).some((t) => t && t.status === 'APPROVED');
  const failed = account.status === 'error' && !verify;

  // Meta is still registering the number: look again every few seconds for a while, so Connected shows up.
  useEffect(() => {
    if (!settingUp || !reload) return undefined;
    const timer = setInterval(() => { reload(); }, SETUP_REFRESH_MS);
    const stop = setTimeout(() => clearInterval(timer), SETUP_REFRESH_FOR_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [settingUp, reload]);

  async function toggle(key) {
    const next = !messages[key];
    setSavingKey(key);
    setToggleErr('');
    try {
      const res = await apiSend(`${base(shop)}/messages`, 'PUT', { [key]: next });
      if (setData && res && res.messages) {
        setData((d) => (d ? { ...d, messages: res.messages, ...(res.templates ? { templates: res.templates } : {}) } : d));
      }
      else await reload();
    } catch (err) {
      setToggleErr(err.message || 'Could not save. Try again.');
    } finally {
      setSavingKey('');
    }
  }

  // W8: the backend answers with `custom` for every message.
  function saveCustom(next) {
    if (setData && next) setData((d) => (d ? { ...d, custom: next } : d));
    else reload();
  }

  async function switchToReadyMade(key) {
    setResetting(key);
    setToggleErr('');
    try {
      const res = await apiSend(`${base(shop)}/messages/${key}/custom`, 'DELETE');
      saveCustom(res && res.custom);
    } catch (err) {
      setToggleErr(err.message || 'Could not save. Try again.');
    } finally {
      setResetting('');
    }
  }

  async function sendTest(e) {
    e.preventDefault();
    setTestBusy(true);
    setTestMsg({ ok: '', err: '' });
    try {
      await apiSend(`${base(shop)}/test`, 'POST', { phone: testPhone });
      setTestMsg({ ok: 'Sent. Check WhatsApp on that phone.', err: '' });
      reload();
    } catch (err) {
      setTestMsg({ ok: '', err: err.message || 'Could not send. Try again.' });
    } finally {
      setTestBusy(false);
    }
  }

  async function connect(e) {
    e.preventDefault();
    setConnectBusy(true);
    setConnectErr('');
    try {
      await apiSend(`${base(shop)}/connect-token`, 'POST', form);
      await reload();
    } catch (err) {
      setConnectErr(err.message || 'Could not connect. Check the IDs and the token.');
    } finally {
      // The token never stays in the page after an attempt.
      setForm((f) => ({ ...f, accessToken: '' }));
      setConnectBusy(false);
    }
  }

  async function disconnect() {
    setDisconnectErr('');
    try {
      await apiSend(`${base(shop)}/disconnect`, 'POST', {});
      setConfirmDisconnect(false);
      await reload();
    } catch (err) {
      setDisconnectErr(err.message || 'Could not disconnect. Try again.');
    }
  }

  const statusText = connected
    ? `Connected: ${account.displayPhoneNumber || 'your number'}${account.verifiedName ? ` (${account.verifiedName})` : ''}`
    : review
      ? settingUp ? SETUP_TEXT : REVIEW_TEXT
      : verify
      ? 'Not connected yet'
      : failed
        ? 'Needs attention'
        : 'Not connected';

  return (
    <div>
      <InlineStyle css={CSS + CUSTOM_CSS} />

      <div className="wa-block">
        <div className="wa-status" role="status">
          <span className={`wa-dot${connected ? ' is-on' : failed ? ' is-err' : ''}`} aria-hidden="true" />
          <span>{statusText}</span>
        </div>
        {failed ? (
          <div style={{ marginTop: 10 }}>
            <Banner tone="critical" title="WhatsApp stopped sending">
              <p>{account.lastError || 'Meta rejected the access token.'} Connect again to keep sending.</p>
            </Banner>
          </div>
        ) : null}
        {expiry ? (
          <div style={{ marginTop: 10 }}>
            <Banner tone={expiry.tone} title={expiry.ended ? 'WhatsApp stopped sending' : 'Reconnect WhatsApp soon'}>
              <p>{expiry.text}</p>
            </Banner>
            {es ? (
              <div style={{ marginTop: 10 }}>
                <ConnectWhatsAppButton shop={shop} config={es} label="Reconnect WhatsApp" onDone={reload} />
              </div>
            ) : null}
          </div>
        ) : null}
        {connected ? (
          <p className="wa-p" style={{ marginTop: 8 }}>
            Last 30 days: {stats.sent || 0} sent · {stats.delivered || 0} delivered · {stats.read || 0} read ·{' '}
            {stats.failed || 0} failed · {data.optOuts || 0} replied STOP
          </p>
        ) : null}
        {connected && (data.failures || []).length ? (
          <div className="wa-p" data-testid="wa-failures">
            <strong>Why messages failed</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {data.failures.map((f) => <li key={f.text}>{f.count} × {f.text}</li>)}
            </ul>
          </div>
        ) : null}
      </div>

      {connected ? (
        <>
          <div className="wa-block">
            <h3 className="wa-h">Automatic messages</h3>
            <p className="wa-p">
              Sent from your number, only to customers who ticked the WhatsApp box on your store. Anyone who replies STOP gets
              nothing more. Meta must approve each message once before it goes out.
            </p>
            {WA_MESSAGE_TYPES.map((m) => {
              const id = `wa-msg-${m.key}`;
              const on = !m.soon && !!messages[m.key];
              const mine = m.soon ? null : customs[m.key] || null;
              // W8: the seller's approved version sends in place of the ready-made one.
              const note = m.soon ? '' : mine && mine.sending
                ? (on ? 'Your own message is approved by Meta. Sending.' : 'Your own message is approved by Meta.')
                : templateStatusText(templates[m.key], on);
              const tone = mine && mine.sending ? 'wa-ok' : templateTone(templates[m.key]);
              const later = customStatusText(mine);
              const open = editing === m.key;
              return (
                <div className="wa-row" key={m.key}>
                  <input
                    id={id}
                    type="checkbox"
                    checked={on}
                    disabled={m.soon || savingKey !== ''}
                    onChange={() => toggle(m.key)}
                  />
                  <div>
                    <label htmlFor={id}>{m.label}</label>
                    <p className="wa-p">{m.help}</p>
                    {note ? (
                      <p className={`${tone} wa-note`} data-testid={`wa-template-${m.key}`}>
                        {note}
                      </p>
                    ) : null}
                    {later ? (
                      <p className={`${later.tone} wa-note`} data-testid={`wa-custom-${m.key}`}>{later.text}</p>
                    ) : null}
                    {mine && !open ? (
                      <div className="wa-links">
                        <button type="button" className="wa-link" onClick={() => setEditing(m.key)} disabled={resetting !== ''}>
                          Customise
                        </button>
                        {mine.sending || mine.latest ? (
                          <button type="button" className="wa-link" onClick={() => switchToReadyMade(m.key)} disabled={resetting !== ''}>
                            Use ready-made
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                    {mine && open ? (
                      <CustomMessageEditor
                        shop={shop}
                        setting={m.key}
                        custom={mine}
                        onSaved={saveCustom}
                        onClose={() => setEditing('')}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
            {toggleErr ? <p className="wa-err" role="alert">{toggleErr}</p> : null}
          </div>

          <form className="wa-block" onSubmit={sendTest}>
            <h3 className="wa-h">Send a test message</h3>
            <div className="wa-inline">
              {testReady ? (
                <>
                  <label htmlFor="wa-test-phone" style={{ position: 'absolute', left: -9999 }}>Your WhatsApp number</label>
                  <input
                    id="wa-test-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+91 98765 43210"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                  />
                </>
              ) : (
                <span className="wa-p wa-flex">{NO_TEST_TEXT}</span>
              )}
              <Button submit loading={testBusy} disabled={!testReady || !testPhone.trim()}>Send test</Button>
            </div>
            {testMsg.ok ? <p className="wa-ok" role="status">{testMsg.ok}</p> : null}
            {testMsg.err ? <p className="wa-err" role="alert">{testMsg.err}</p> : null}
          </form>

          <div className="wa-block">
            {confirmDisconnect ? (
              <>
                <p className="wa-p">Disconnect WhatsApp? Messages stop at once and the access token is deleted.</p>
                <div className="wa-inline">
                  <Button tone="critical" onClick={disconnect}>Yes, disconnect</Button>
                  <Button onClick={() => setConfirmDisconnect(false)}>Cancel</Button>
                </div>
              </>
            ) : (
              <Button onClick={() => setConfirmDisconnect(true)}>Disconnect</Button>
            )}
            {disconnectErr ? <p className="wa-err" role="alert">{disconnectErr}</p> : null}
          </div>
        </>
      ) : null}

      {review && es ? (
        <div className="wa-block">
          <ConnectWhatsAppButton shop={shop} config={es} onDone={reload} primary={false} label="Connect a different number" />
        </div>
      ) : null}

      {!connected && !review && es ? (
        <div className="wa-block">
          <h3 className="wa-h">Connect your WhatsApp number</h3>
          {verify ? (
            <VerifyNumber shop={shop} verify={verify} onDone={reload} />
          ) : (
            <p className="wa-p">
              Log in with Facebook and choose your number. A number on the WhatsApp Business app stays on your phone. On
              normal WhatsApp? Move the number to the WhatsApp Business app first. Add a payment method in WhatsApp Manager
              when Meta asks.
            </p>
          )}
          <ConnectWhatsAppButton
            shop={shop}
            config={es}
            onDone={reload}
            primary={!verify}
            label={verify ? 'Connect a different number' : 'Connect WhatsApp'}
          />
          {data.connectWithToken && !showTokenForm && !verify ? (
            <p className="wa-p" style={{ marginTop: 10 }}>
              <button type="button" className="wa-link" onClick={() => setShowTokenForm(true)}>
                Connect with an access token instead
              </button>
            </p>
          ) : null}
        </div>
      ) : null}

      {!connected && data && data.connectWithToken && (!es || showTokenForm) ? (
        <form className="wa-block" onSubmit={connect} autoComplete="off">
          <h3 className="wa-h">Connect with an access token</h3>
          <p className="wa-p">
            {es ? 'For testing. ' : 'For testing until the "Connect WhatsApp" button is ready. '}
            Find these in your Meta app under WhatsApp &gt; API Setup.
          </p>
          <div className="wa-field">
            <label htmlFor="wa-waba">WhatsApp Business Account ID</label>
            <input id="wa-waba" inputMode="numeric" value={form.wabaId} onChange={(e) => setForm({ ...form, wabaId: e.target.value })} />
          </div>
          <div className="wa-field">
            <label htmlFor="wa-pnid">Phone number ID</label>
            <input id="wa-pnid" inputMode="numeric" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} />
          </div>
          <div className="wa-field">
            <label htmlFor="wa-token">Access token</label>
            <input
              id="wa-token"
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              value={form.accessToken}
              onChange={(e) => setForm({ ...form, accessToken: e.target.value })}
            />
          </div>
          <Button
            submit
            variant="primary"
            loading={connectBusy}
            disabled={!form.wabaId.trim() || !form.phoneNumberId.trim() || !form.accessToken.trim()}
          >
            Connect
          </Button>
          {connectErr ? <p className="wa-err" role="alert">{connectErr}</p> : null}
        </form>
      ) : null}
    </div>
  );
}
