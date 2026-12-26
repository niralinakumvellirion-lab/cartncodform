'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import { useCurrency, currencySymbol } from '../components/money';
import InlineStyle from '../../components/InlineStyle';
import { Button, Foot, Loading, Note, Option, Page, SaveBar, Section, Side, Switch, TabSwitch } from '../look';
import { FormPreview } from './CodFormDesign';
import { CodStyle, Off, PlanNote, TITLE, useFormDesign } from './CodParts';
import { copyText } from './OrderTracking';

/**
 * Phase 113 — Phone OTP & saved address (COD form). The seller turns it on and picks when to ask:
 * every COD order, or orders of ₹X and above. SMS are included in the plan (no cost per SMS for the seller).
 * Phase W6c — the code goes on WhatsApp from the seller's own number when WhatsApp is connected (Meta bills the
 * seller, about ₹0.12 a code); the screen shows the number, Meta's review of the code message and the cost.
 * Phase W6f — until Meta approves that message, the shopper sends the code to the seller's number instead
 * (channel whatsapp_in): the screen shows that, the number and that it's free.
 * Phase 178 — SMS comes first and WhatsApp is the backup, so the screen shows the way in use (`way`), and the SMS
 * count also once the month's SMS are used up.
 * Phase 179 — more SMS than the plan's (`extra`): early access stores buy a pack by UPI and we add it once the money
 * came; Shopify stores switch on "Keep sending" with a monthly limit, on their Shopify bill. Always in rupees.
 * Renders only; rules live in backend/utils/codOtp.js. Phase 191: a tab of the Cash on delivery page.
 */

const inr = (n) => {
  const v = Number(n) || 0;
  return `₹${v.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
};
const count = (n) => (Number(n) || 0).toLocaleString('en-IN');

/** W6c: Meta's review of the OTP message -> { text, retry } (retry: a create that can be tried again). */
export function templateLine(status, reason) {
  const why = reason ? `: ${reason}` : '';
  switch (status) {
    case 'APPROVED': return { text: 'Approved by Meta', retry: false };
    case 'PENDING':
    case 'IN_APPEAL': return { text: 'Waiting for Meta', retry: false };
    case 'REJECTED': return { text: `Rejected by Meta${why}`, retry: false };
    case 'PAUSED': return { text: 'Paused by Meta', retry: false };
    case 'DISABLED': return { text: 'Turned off by Meta', retry: false };
    case 'CREATE_FAILED': return { text: `Could not add${why}`, retry: true };
    default: return { text: 'Not added yet', retry: true };
  }
}

/** Changed since the last save? */
export function otpChanged(form, saved) {
  if (!form || !saved) return false;
  return !!form.enabled !== !!saved.enabled || form.mode !== saved.mode
    || (form.mode === 'above' && Number(form.above) !== Number(saved.above))
    || !!form.overOn !== !!saved.overOn || (!!form.overOn && Number(form.overLimit) !== Number(saved.overLimit));
}

/** Phase 179: the saved settings, with "Keep sending" for a store that pays on its Shopify bill. */
function settingsOf(d) {
  const e = d.extra;
  return { ...d.settings, ...(e && e.way === 'shopify' ? { overOn: !!e.on, overLimit: e.limit } : null) };
}

/** The code step on the COD form, as in backend/routes/proxy.js. way: sms | whatsapp | whatsapp_in, '' = no code is asked. */
function Preview({ way, shop }) {
  const product = useStoreProduct(shop);
  const design = useFormDesign(shop);
  return (
    <div className="lo-win cf-win">
      <FormPreview design={design} product={product}>
        {way ? (
          <>
            <p className="cfd-sec">Delivery details</p>
            <label>Phone number <i className="req">*</i></label>
            <span className="cfd-in is-big">98765 43210</span>
            {way === 'whatsapp_in' ? (
              <span className="cfd-btn is-line">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 12a8.500 8.500 0 0 1-12.600 7.400L3 21l1.600-5.200A8.500 8.500 0 1 1 21 12z" /></svg>
                Verify on WhatsApp
              </span>
            ) : (
              <>
                <label>{way === 'whatsapp' ? 'Code from WhatsApp' : 'Code from the SMS'}</label>
                <span className="otp-bx" aria-hidden="true">{['4', '8', '2', '9', '', ''].map((n, k) => <i key={k} className={k === 4 ? 'at' : ''}>{n}</i>)}</span>
                <span className="cfd-btn is-line">Verify</span>
              </>
            )}
          </>
        ) : null}
      </FormPreview>
    </div>
  );
}

export default function CodOtp({ shop, frame = {}, onSaved = null }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pack, setPack] = useState(null); // phase 179: the SMS pack being bought (null: not buying)
  const [copied, setCopied] = useState(false);

  function apply(d) {
    setData(d);
    setForm(settingsOf(d));
  }

  useEffect(() => {
    if (!shop) return;
    apiGet(`/api/cod-otp/${encodeURIComponent(shop)}`)
      .then(apply)
      .catch((err) => setError(err.message || 'Could not load the OTP settings.'));
  }, [shop]);

  const sym = currencySymbol(useCurrency()); // the store's currency

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function save(values = form) {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const d = await apiSend(`/api/cod-otp/${encodeURIComponent(shop)}`, 'PUT', {
        enabled: !!values.enabled, mode: values.mode, above: Number(values.above),
        ...(values.overOn === undefined ? null : { overOn: !!values.overOn, overLimit: Number(values.overLimit) }),
      });
      apply(d);
      setSaved(true);
      if (onSaved) onSaved(d);
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setForm(settingsOf(data));
    setError('');
    setSaved(false);
  }

  /** Phase 179: the seller paid for the pack; we check the payment and add the SMS. */
  async function paid() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      setData(await apiSend(`/api/cod-otp/${encodeURIComponent(shop)}/topup`, 'POST', { sms: pack }));
      setPack(null);
    } catch (err) {
      setError(err.message || 'Could not send this. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  if (!data || !form) {
    return (
      <Page title={TITLE} {...frame} side={<Side />}>
        <CodStyle />{error ? <Note bad>{error}</Note> : <Loading label="Loading the OTP settings" />}
      </Page>
    );
  }

  const wa = data.whatsapp || { connected: false };
  // Phase 178: `way` says how the code goes (an older backend has none: SMS only without WhatsApp).
  const viaSms = data.way === undefined ? !wa.connected && !!data.smsReady : data.way === 'sms';
  const smsUsedUp = !!data.smsReady && data.quota > 0 && data.used >= data.quota;
  const showSms = viaSms || smsUsedUp;
  const enabledNow = !!(data.settings.enabled && data.allowed);
  // An older backend has no `channel`: fall back to the SMS rule.
  const on = enabledNow && (data.channel === undefined ? !!data.smsReady : !!data.channel);
  const waiting = enabledNow && !on && wa.connected && ['PENDING', 'IN_APPEAL', 'NOT_CREATED'].includes(wa.template);
  const paused = enabledNow && !on && smsUsedUp;
  // W6f: the shopper sends the code to the seller's number. No Meta template is needed, so its review isn't shown.
  // `way` is the way it would use with the switch on (an older backend only has `channel`).
  const inbound = (data.way === undefined ? data.channel : data.way) === 'whatsapp_in';
  const off = (
    <Off title="Real phone numbers, faster orders">Customers verify their phone on the COD form, and their address fills in by itself next time.</Off>
  );

  if (!data.allowed) {
    return (
      <Page title={TITLE} {...frame} side={<Side><Preview way="sms" shop={shop} /></Side>}>
        <CodStyle /><InlineStyle css={CSS} /><PlanNote name="Phone OTP" data={data} />{off}
      </Page>
    );
  }

  const dirty = otpChanged(form, settingsOf(data));
  const left = Math.max(0, data.quota - data.used);
  const tpl = templateLine(wa.template, wa.reason);
  const extra = data.extra || null;
  const packs = (extra && extra.packs) || [];
  const buying = pack ? packs.find((p) => p.sms === pack) || null : null;

  const money = (value, onChange, more) => (
    <span className="lo-ix otp-n"><span>{more.sign}</span><input className="lo-i" type="number" step="1" min={more.min} aria-label={more.name} value={value} onChange={onChange} /></span>
  );

  return (
    <Page
      title={TITLE}
      {...frame}
      side={<Side><Preview shop={shop} way={!form.enabled ? '' : inbound ? 'whatsapp_in' : viaSms || (smsUsedUp && !wa.connected) ? 'sms' : 'whatsapp'} /></Side>}
    >
      <CodStyle />
      <InlineStyle css={CSS} />
      {!wa.connected && !viaSms ? (
        <Note icon="wa" action={<Button small href="/admin/whatsapp">Connect WhatsApp</Button>}>WhatsApp is not connected.</Note>
      ) : null}
      <TabSwitch status={!enabledNow || on ? '' : waiting ? 'Waiting for Meta' : paused ? 'Paused' : 'Not live yet'}
        on={form.enabled} disabled={saving} onChange={(v) => save({ ...form, enabled: v })}
        name={showSms ? 'Ask shoppers to verify their phone with an OTP' : 'Ask for a WhatsApp code before COD orders'}>Ask for a phone OTP</TabSwitch>
      {form.enabled ? (
        <Section title="When to ask">
          <div role="radiogroup" aria-label="When to ask for the OTP" className="cf-ops is-col">
            <div className="otp-ab">
              <Option name="otp-mode" checked={form.mode === 'above'} onChange={() => set('mode', 'above')}>Orders of</Option>
              {money(form.above, (e) => { set('above', e.target.value); if (form.mode !== 'above') set('mode', 'above'); }, { sign: sym, min: '1', name: 'Order amount' })}
              <span>and above</span>
            </div>
            <Option name="otp-mode" checked={form.mode === 'all'} onChange={() => set('mode', 'all')}>All COD orders</Option>
          </div>
        </Section>
      ) : off}

      {wa.connected && !viaSms ? (
        <Section title="WhatsApp">
          <dl className="otp-dl" data-testid="otp-whatsapp">
            {inbound ? (
              <>
                <div><dt>Code</dt><dd>Sent by the shopper on WhatsApp</dd></div>
                <div><dt>Sent to</dt><dd>{wa.number || 'Your WhatsApp number'}</dd></div>
                <div><dt>Cost</dt><dd>Free</dd></div>
              </>
            ) : (
              <>
                <div><dt>Sent from</dt><dd>{wa.number || 'Your WhatsApp number'}</dd></div>
                <div>
                  <dt>Code message</dt>
                  <dd>
                    {tpl.text}
                    {tpl.retry && data.settings.enabled ? <button type="button" className="lo-a" onClick={() => save(data.settings)} disabled={saving}>Try again</button> : null}
                  </dd>
                </div>
                <div><dt>Cost</dt><dd>About ₹0.12 a code, billed to you by Meta</dd></div>
              </>
            )}
          </dl>
        </Section>
      ) : null}

      {showSms ? (
        <Section title="SMS this month">
          <p className="cf-p" data-testid="otp-usage">
            <b>{data.used}</b> of {data.quota} used · {left} left · included in your {data.planName} plan
          </p>
          <div className="otp-br" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.round((data.used / Math.max(1, data.quota)) * 100))}%` }} />
          </div>

          {extra && (extra.left > 0 || extra.pending || packs.length) ? (
            <div className="otp-ex" data-testid="otp-extra">
              <span>
                {extra.pending
                  ? `${count(extra.pending.sms)} SMS · ${inr(extra.pending.amount)} · checking your payment`
                  : <><b>{count(extra.left)}</b> extra SMS left</>}
              </span>
              {packs.length && !buying ? (
                <Button kind="l" small onClick={() => { setPack(packs[0].sms); setCopied(false); setError(''); }}>Get more SMS</Button>
              ) : null}
            </div>
          ) : null}

          {buying ? (
            <div data-testid="otp-buy">
              <div role="radiogroup" aria-label="How many SMS" className="cf-ops is-col otp-pk">
                {packs.map((p) => (
                  <Option key={p.sms} name="otp-pack" checked={p.sms === buying.sms} onChange={() => setPack(p.sms)}>{count(p.sms)} SMS · {inr(p.amount)}</Option>
                ))}
              </div>
              <div className="otp-pay">
                <img className="otp-qr" src={buying.qr} alt={`UPI QR code for ${inr(buying.amount)}`} width={132} height={132} />
                <dl className="otp-dl">
                  <div>
                    <dt>UPI ID</dt>
                    <dd>
                      {extra.upiId}
                      <button type="button" className="lo-a" onClick={async () => setCopied(await copyText(extra.upiId))}>{copied ? 'Copied' : 'Copy'}</button>
                    </dd>
                  </div>
                  <div><dt>Amount</dt><dd>{inr(buying.amount)}</dd></div>
                  <div><dt>Note</dt><dd>{extra.note}</dd></div>
                </dl>
                <a className="lo-btn is-l otp-open" href={buying.link} target="_top">Open UPI app</a>
              </div>
            </div>
          ) : null}

          {extra && extra.way === 'shopify' ? (
            <div className="otp-ov" data-testid="otp-over">
              <div>
                <span>Keep sending after {count(data.quota)} · about {inr(extra.price)} each on your Shopify bill</span>
                <Switch on={form.overOn} label={`Keep sending after ${count(data.quota)} · about ${inr(extra.price)} each on your Shopify bill`} onChange={(v) => set('overOn', v)} />
              </div>
              {form.overOn ? (
                <div className="otp-ab">
                  <span>Up to</span>
                  {money(form.overLimit, (e) => set('overLimit', e.target.value), { sign: '₹', min: '60', name: 'Monthly limit in rupees' })}
                  <span>a month</span>
                  {extra.used > 0 ? <span className="lo-q">{count(extra.used)} SMS, {inr(extra.used * extra.price)} so far</span> : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </Section>
      ) : null}

      {buying ? (
        <Foot stick>
          <Button kind="l" onClick={() => { setPack(null); setError(''); }} disabled={saving}>Back</Button>
          {error ? <p role="alert" className="lo-er">{error}</p> : null}
          <Button onClick={paid} disabled={saving}>{saving ? 'Sending…' : `I have paid ${inr(buying.amount)}`}</Button>
        </Foot>
      ) : <SaveBar error={error} saved={saved} dirty={dirty} saving={saving} onSave={() => save()} onDiscard={discard} />}
    </Page>
  );
}

// The QR is for a computer (scan it with the phone); on the phone itself a link opens the UPI app.
const CSS = `
.otp-ab{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;font-weight:500;color:#0B0B12}.otp-n{width:132px}.otp-n>.lo-i{height:38px;padding:0 10px 0 8px}
.otp-dl{display:grid;gap:10px}.otp-dl>div{display:flex;flex-wrap:wrap;gap:2px 16px}.otp-dl dt{flex:none;width:104px;color:#6B6560}.otp-dl dd{display:flex;flex-wrap:wrap;gap:2px 12px;flex:1 1 180px;font-weight:550;color:#0B0B12}
.otp-br{height:6px;margin-top:10px;border-radius:99px;background:#EFEDE9;overflow:hidden}.otp-br span{display:block;height:100%;border-radius:99px;background:#29845A}
.lo-se b{font-weight:600;color:#0B0B12}.otp-ex{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:34px;margin-top:14px;color:#57534E}
.otp-pk{margin-top:12px}.otp-pay{display:flex;align-items:center;gap:22px;flex-wrap:wrap;margin-top:18px}.otp-pay .otp-dl{flex:1 1 220px}.otp-pay dt{width:62px}.otp-qr{border-radius:12px}
.otp-ov{display:grid;gap:14px;margin-top:16px;padding-top:16px;border-top:1px solid #EFEDE9}.otp-ov>div:first-child{display:flex;align-items:center;justify-content:space-between;gap:16px;font-weight:550;color:#1C1917}
.otp-bx{display:flex;gap:6px;margin-top:4px}.otp-bx i{display:grid;place-items:center;flex:1;height:44px;border:1px solid #71717A;border-radius:9px;font-size:17px;font-weight:600}.otp-bx i:empty{border-color:#D4D4D8}.otp-bx i.at{border-color:#18181B;box-shadow:0 0 0 1px #18181B}
.lo-btn.otp-open{display:none}@media (max-width:640px){.otp-qr{display:none}.lo-btn.otp-open{display:inline-flex}}
`;
