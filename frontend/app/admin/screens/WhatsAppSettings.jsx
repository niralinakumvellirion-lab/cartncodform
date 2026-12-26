'use client';

// Messages > WhatsApp (phases W2 to W8; the Automation page's look since phase 191). Shows the seller's WhatsApp Cloud API connection, the Connect
// WhatsApp button (Meta Embedded Signup, W4), a test message, which automatic messages are on and whether
// Meta approved each one's template, and (W8) "Customise" for each message (WhatsAppCustomMessage.jsx).
// The backend decides everything (routes/whatsappCloud.js);
// this file only fetches and renders. Hidden unless the backend says `available` (beta shops).
import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import { Button, Field, Foot, Icon, MessagePhone, Note, Numbers, Page, Side, Switch, Window } from '../look';
import { CustomMessageEditor, customStatusText, previewText, CUSTOM_CSS } from './WhatsAppCustomMessage';
import { tokenExpiryNote } from '../lib/whatsappEmbeddedSignup';
import { useNumberCode, useWhatsAppConnect } from '../lib/useWhatsAppConnect';

// Named as on the Automation page (messageNames.js).
export const WA_MESSAGE_TYPES = [
  { key: 'orderConfirmation', label: 'Order placed', help: 'They place an order', icon: 'done' },
  { key: 'orderShipped', label: 'Shipped', help: 'You ship the order', icon: 'truck' }, // phase 185
  { key: 'orderArriving', label: 'Out for delivery', help: 'The courier takes it out', icon: 'near' },
  { key: 'orderDelivered', label: 'Delivered', help: 'The courier delivers it', icon: 'home' },
  { key: 'abandonedCart', label: 'Checkout left behind', help: 'They leave checkout', icon: 'checkout' },
  { key: 'backInStock', label: 'Back in stock', help: 'You send these by hand for now', icon: 'stock', soon: true },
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

const CHIP = {
  PENDING: ['With Meta', 'is-wait'], IN_APPEAL: ['With Meta', 'is-wait'], REJECTED: ['Refused', 'is-bad'], PAUSED: ['Paused', 'is-bad'],
  DISABLED: ['Stopped', 'is-bad'], CREATE_FAILED: ['Not added', 'is-bad'],
};
/** The same in one or two words for the row: [text, chip class] or null. */
export function templateChip(t, on, own) {
  const status = t && t.status ? t.status : 'NOT_CREATED';
  if (own || status === 'APPROVED') return on ? ['Sending', 'is-ok'] : ['Approved', ''];
  if (status === 'NOT_CREATED') return on ? CHIP.CREATE_FAILED : null;
  return CHIP[status] || ['With Meta', 'is-wait'];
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
  orderShipped: 'delivery updates',
  orderArriving: 'delivery updates',
  orderDelivered: 'delivery updates',
};
/** "a, b and c", each once. */
const listed = (words) => [...new Set(words)].join(', ').replace(/, ([^,]*)$/, ' and $1');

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
  return `${lead} Those who agree get ${listed(sending)} on WhatsApp automatically. You can also message them yourself from Customers.`;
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

const CSS = `
.wa-sy{flex:1;min-width:0;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wa-l .lo-nm{flex:0 1 210px}.wa-l .lo-nm small{display:none}.wa-ch{display:flex;width:104px;flex:none}
.wa-hd>:nth-child(1){flex:0 1 254px}.wa-hd>:nth-child(2){flex:1}.wa-hd>:nth-child(3){width:152px}
.wa-l .lo-sub>li,.wa-l .lo-sub>div{padding:10px 0;align-items:flex-start}.wa-l .lo-sub p{flex:1;min-width:0}.wa-b{display:flex;flex:none;gap:8px}
.wa-t{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.wa-t .lo-i{width:230px}.wa-t .wa-code{width:140px;letter-spacing:3px}.wa-t+p,.wa-m{margin-top:10px}
.wa-ok{color:#15703A}.wa-err{color:#B42318;overflow-wrap:anywhere}.wa-sr{position:absolute;left:-9999px}
.wa-w{padding:0 12px 12px;color:#6B6560;font-size:13.5px}.wa-f{padding:0 12px 14px;color:#57534E}.wa-f b{font-weight:550;color:#0B0B12}
.wa-c{display:flex;flex-direction:column;justify-content:center;flex:1;width:100%;max-width:520px;margin:0 auto;padding:26px 20px 30px}
.wa-c h2{font-family:var(--disp);font-weight:600;font-size:30px;line-height:36px;letter-spacing:-.035em;color:#0B0B12;text-wrap:balance}
.wa-c dl{margin:22px 0 24px}.wa-c dl>div{display:flex;gap:18px;padding:12px 0;border-top:1px solid #EFEDE9}.wa-c dt{flex:0 0 190px;font-weight:550;color:#0B0B12}.wa-c dd{flex:1;color:#57534E}
.wa-c>p{margin:12px 0 0;color:#57534E}.wa-c form{display:grid;gap:14px;margin-top:20px}
@media (max-width:1619px){.wa-l .lo-nm{flex:1}.wa-l .lo-nm small{display:block}.wa-sy,.wa-hd>:nth-child(2){display:none}.wa-hd>:nth-child(1){flex:1}.wa-c h2{font-size:26px;line-height:32px}.wa-ch{width:88px}.wa-hd>:nth-child(3){width:136px}}
@media (max-width:759px){.wa-l .lo-nm small{white-space:normal}.wa-c{padding:18px 12px 24px}.wa-c dl>div{display:block}.wa-l .lo-sub{padding:0 10px 8px 12px}.wa-l .lo-sub>li{display:block}.wa-b{margin-top:10px}.wa-t .lo-i{flex:1}.wa-num{display:none}}
`;

/**
 * Phase W4c: Meta's popup did not verify the number. `verify` comes from the backend: { phone (masked),
 * codeSent, codeSentAt }. Before a code is sent: Send code. After: the code field, Verify, and Resend code
 * once 30 s have passed. `onDone` reloads the status (Connected after a right code).
 */
export function VerifyNumber({ shop, verify, onDone }) {
  const { code, setCode, busy, err, canResend, send, check } = useNumberCode({ shop, verify, onDone });

  if (!verify.codeSent) {
    return (
      <div className="wa-m">
        <div className="wa-t"><b>Verify {verify.phone}</b><Button onClick={send} disabled={busy === 'send'}>Send code</Button></div>
        {err ? <p className="wa-err" role="alert">{err}</p> : null}
      </div>
    );
  }

  return (
    <form onSubmit={check} autoComplete="off">
      <p>Enter the code sent to {verify.phone}</p>
      <div className="wa-t">
        <label htmlFor="wa-code" className="wa-sr">Code</label>
        <input id="wa-code" className="lo-i wa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} />
        <Button type="submit" disabled={busy === 'verify' || code.replace(/\D/g, '').length !== 6}>Verify</Button>
        {canResend ? <button type="button" className="lo-a" onClick={send} disabled={busy !== ''}>Resend code</button> : null}
      </div>
      {err ? <p className="wa-err" role="alert">{err}</p> : null}
    </form>
  );
}

/**
 * Phase W4: the Connect WhatsApp button. Opens Meta's Embedded Signup window itself (our configuration,
 * returning to our fixed page app/whatsapp-connected with a random state), takes the code from that page's
 * reply, waits briefly for the popup's account and number, then hands everything to the backend, which
 * swaps the code for a token and checks it all with Meta.
 */
export function ConnectWhatsAppButton({ shop, config, label = 'Connect WhatsApp', primary = true, onDone }) {
  const { start, busy, err, ready } = useWhatsAppConnect({ shop, config, onDone });

  return (
    <div>
      <Button kind={primary ? '' : 'l'} onClick={start} disabled={busy || !ready} aria-busy={busy}>{label}</Button>
      {err ? <p className="wa-err wa-m" role="alert">{err}</p> : null}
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
  const [draft, setDraft] = useState(null); // what is typed there, for the phone beside it
  const [picked, setPicked] = useState('');
  const product = useStoreProduct(shop);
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

  // The row that is open: the one picked, else one that needs a look, else the first one sending.
  const mineOf = (key) => customs[key] || null;
  const chipOf = (m) => (m.soon ? null : templateChip(templates[m.key], !!messages[m.key], mineOf(m.key) && mineOf(m.key).sending));
  const now = LIVE_TYPES.find((m) => m.key === (editing || picked))
    || (connected && LIVE_TYPES.find((m) => messages[m.key] && /is-(wait|bad)/.test((chipOf(m) || [])[1])))
    || LIVE_TYPES.find((m) => messages[m.key]) || LIVE_TYPES[0];
  const pick = (key) => { setPicked(key); setEditing(''); setDraft(null); };

  const own = mineOf(now.key);
  const seen = own ? (editing && draft) || own.sending || { text: own.readyMade, header: own.readyMadeHeader } : null;
  const photo = seen ? (seen.header === 'offer' ? seen.offerImageUrl : seen.header === 'product' ? product && product.image : null) : null;
  const storeName = account.verifiedName || (own && own.examples && own.examples['Store name']) || 'Your store';
  const side = (
    <Side>
      {seen ? <MessagePhone way="whatsapp" body={previewText(seen.text, own.examples)} photo={photo} store={{ name: storeName }} buttons={own.buttons} off={connected && !messages[now.key] && !editing} /> : null}
    </Side>
  );

  const alerts = (
    <>
      {failed ? <Note bad><b>WhatsApp stopped sending</b> {account.lastError || 'Meta rejected the access token.'} Connect again to keep sending.</Note> : null}
      {expiry ? <Note bad><b>{expiry.ended ? 'WhatsApp stopped sending' : 'Reconnect WhatsApp soon'}</b> <span>{expiry.text}</span></Note> : null}
      {expiry && es ? <div style={{ marginBottom: 14 }}><ConnectWhatsAppButton shop={shop} config={es} label="Reconnect WhatsApp" onDone={reload} /></div> : null}
    </>
  );
  const page = (body, more = {}) => (
    <Page title="WhatsApp" note={alerts} side={side} {...more}>
      <InlineStyle css={CSS + CUSTOM_CSS} />
      {body}
    </Page>
  );

  if (connected) {
    const failures = data.failures || [];
    return page(
      <>
        <Numbers items={[
          { name: 'Sent in 30 days', value: stats.sent || 0 }, { name: 'Delivered', value: stats.delivered || 0 }, { name: 'Read', value: stats.read || 0 },
          { name: 'Failed', value: stats.failed || 0 }, { name: 'Replied STOP', value: data.optOuts || 0 },
        ]} />
        {failures.length ? <div className="wa-f" data-testid="wa-failures"><b>Why messages failed</b><ul>{failures.map((f) => <li key={f.text}>{f.count} × {f.text}</li>)}</ul></div> : null}
        <div className="lo-hd wa-hd"><span>Message</span><span>Goes out when</span><span>Meta</span></div>
        <ul className="wa-l">
          {WA_MESSAGE_TYPES.map((m) => {
            const on = !m.soon && !!messages[m.key];
            const mine = m.soon ? null : mineOf(m.key);
            const isNow = now.key === m.key;
            const chip = chipOf(m);
            // W8: the seller's approved version sends in place of the ready-made one.
            const status = m.soon ? '' : mine && mine.sending
              ? (on ? 'Your own message is approved by Meta. Sending.' : 'Your own message is approved by Meta.')
              : templateStatusText(templates[m.key], on);
            const later = customStatusText(mine);
            const open = editing === m.key;
            return (
              <li className={`lo-ro${isNow ? ' is-now' : ''}`} key={m.key}>
                <div className="lo-rw">
                  <span className="lo-sq t-done"><Icon name={m.icon} /></span>
                  {m.soon ? <span className="lo-nm">{m.label}<small>{m.help}</small></span>
                    : <button type="button" className="lo-nm" aria-pressed={isNow} onClick={() => pick(m.key)}>{m.label}<small>{m.help}</small></button>}
                  <span className="wa-sy">{m.help}</span>
                  <span className="wa-ch">{chip ? <span className={`lo-ch ${chip[1]}`}>{chip[0]}</span> : null}</span>
                  <Switch on={on} label={m.label} disabled={m.soon || savingKey !== ''} onChange={() => toggle(m.key)} />
                </div>
                {isNow ? (
                  <ul className="lo-sub">
                    {status || later || (mine && !open) ? (
                      <li>
                        <p>
                          {status ? <span data-testid={`wa-template-${m.key}`}>{status}</span> : null}
                          {later ? <span className={later.tone === 'wa-err' ? 'wa-err' : ''} data-testid={`wa-custom-${m.key}`}>{status ? ' ' : ''}{later.text}</span> : null}
                        </p>
                        {mine && !open ? (
                          <span className="wa-b">
                            {mine.sending || mine.latest ? <Button kind="l" small onClick={() => switchToReadyMade(m.key)} disabled={resetting !== ''}>Use ready-made</Button> : null}
                            <Button kind="l" small onClick={() => { setPicked(m.key); setEditing(m.key); }} disabled={resetting !== ''}>Customise</Button>
                          </span>
                        ) : null}
                      </li>
                    ) : null}
                    {mine && open ? (
                      <li style={{ display: 'block' }}>
                        <CustomMessageEditor shop={shop} setting={m.key} custom={mine} onDraft={setDraft} onSaved={saveCustom} onClose={() => { setEditing(''); setDraft(null); }} />
                      </li>
                    ) : null}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
        {toggleErr ? <p className="wa-err wa-w" role="alert">{toggleErr}</p> : null}
        <Foot>
          <form className="wa-t" onSubmit={sendTest} style={{ width: '100%' }}>
            {testReady ? (
              <>
                <label htmlFor="wa-test-phone" className="wa-sr">Your WhatsApp number</label>
                <input id="wa-test-phone" className="lo-i" type="tel" inputMode="tel" autoComplete="tel" placeholder="Your WhatsApp number" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} />
              </>
            ) : <span className="lo-q">{NO_TEST_TEXT}</span>}
            <Button type="submit" kind="l" disabled={testBusy || !testReady || !testPhone.trim()}>Send test</Button>
            {testMsg.ok ? <span className="wa-ok" role="status">{testMsg.ok}</span> : null}
            {testMsg.err ? <span className="wa-err" role="alert">{testMsg.err}</span> : null}
          </form>
        </Foot>
        <p className="wa-w">Only customers who ticked the WhatsApp box get these. Meta bills you for each message.</p>
        {confirmDisconnect ? (
          <Window title="Disconnect WhatsApp?" onClose={() => setConfirmDisconnect(false)}
            footer={<><Button kind="l" onClick={() => setConfirmDisconnect(false)}>Cancel</Button><Button kind="bad" onClick={disconnect}>Yes, disconnect</Button></>}>
            <p>Messages stop at once and the access token is deleted.</p>
            {disconnectErr ? <p className="wa-err wa-m" role="alert">{disconnectErr}</p> : null}
          </Window>
        ) : null}
      </>,
      {
        beside: <span className="lo-ch is-ok wa-num" role="status">{`Connected: ${account.displayPhoneNumber || account.verifiedName || 'your number'}`}</span>,
        right: <Button kind="l" small onClick={() => setConfirmDisconnect(true)}>Disconnect</Button>,
      },
    );
  }

  const waiting = review ? (settingUp ? SETUP_TEXT : REVIEW_TEXT) : '';
  return page(
    <div className="wa-c">
      {waiting ? <h2 role="status">{waiting}</h2> : verify ? <h2 role="status">Not connected yet</h2> : es ? <h2>Connect your WhatsApp number</h2> : null}
      {es && verify ? <VerifyNumber shop={shop} verify={verify} onDone={reload} /> : null}
      {es && !verify && !review ? (
        <dl>
          <div><dt>WhatsApp Business app</dt><dd>Your number stays on your phone. Log in with Facebook and choose it.</dd></div>
          <div><dt>Normal WhatsApp</dt><dd>Move the number to the WhatsApp Business app first.</dd></div>
          <div><dt>Cost</dt><dd>Meta bills you for each message. Add a payment method when Meta asks.</dd></div>
        </dl>
      ) : null}
      {es ? <div className={verify || review ? 'wa-m' : undefined}><ConnectWhatsAppButton shop={shop} config={es} onDone={reload} primary={!verify && !review} label={verify || review ? 'Connect a different number' : 'Connect WhatsApp'} /></div> : null}
      {es && data.connectWithToken && !showTokenForm && !verify && !review
        ? <p><button type="button" className="lo-a" onClick={() => setShowTokenForm(true)}>Connect with an access token instead</button></p> : null}
      {data && data.connectWithToken && (!es || showTokenForm) ? (
        <form onSubmit={connect} autoComplete="off">
          <h2 className="lo-h" style={{ margin: 0 }}>Connect with an access token</h2>
          <Field label="WhatsApp Business Account ID"><input className="lo-i" inputMode="numeric" value={form.wabaId} onChange={(e) => setForm({ ...form, wabaId: e.target.value })} /></Field>
          <Field label="Phone number ID"><input className="lo-i" inputMode="numeric" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} /></Field>
          <Field label="Access token"><input className="lo-i" type="password" autoComplete="new-password" spellCheck={false} value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} /></Field>
          <div><Button type="submit" disabled={connectBusy || !form.wabaId.trim() || !form.phoneNumberId.trim() || !form.accessToken.trim()}>Connect</Button></div>
          {connectErr ? <p className="wa-err" role="alert">{connectErr}</p> : null}
        </form>
      ) : null}
    </div>,
  );
}
