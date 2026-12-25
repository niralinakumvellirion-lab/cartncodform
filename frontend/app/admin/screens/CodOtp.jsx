'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useCurrency, currencySymbol } from '../components/money';

/**
 * Phase 113 — Phone OTP & saved address (COD form). The seller turns it on and picks when to ask:
 * every COD order, or orders of ₹X and above. SMS are included in the plan (no cost per SMS for the seller).
 * Phase W6c — the code goes on WhatsApp from the seller's own number when WhatsApp is connected (Meta bills the
 * seller, about ₹0.12 a code); the screen shows the number, Meta's review of the code message and the cost.
 * Phase W6f — until Meta approves that message, the shopper sends the code to the seller's number instead
 * (channel whatsapp_in): the screen shows that, the number and that it's free.
 * Phase 178 — SMS comes first and WhatsApp is the backup, so the screen shows the way in use (`way`), and the SMS
 * count also once the month's SMS are used up.
 * Renders only; rules live in backend/utils/codOtp.js.
 */

const ACCENT = '#303030';

function plansHref() {
  if (typeof window === 'undefined') return '/admin/plans';
  return `/admin/plans${window.location.search || ''}`;
}

function whatsappHref() {
  if (typeof window === 'undefined') return '/admin/whatsapp';
  return `/admin/whatsapp${window.location.search || ''}`;
}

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
    || (form.mode === 'above' && Number(form.above) !== Number(saved.above));
}

export default function CodOtp({ shop, onBack = null }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function apply(d) {
    setData(d);
    setForm({ ...d.settings });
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
      apply(await apiSend(`/api/cod-otp/${encodeURIComponent(shop)}`, 'PUT', {
        enabled: !!values.enabled, mode: values.mode, above: Number(values.above),
      }));
      setSaved(true);
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const back = onBack ? <button type="button" onClick={onBack} style={ui.back}>← Cash on delivery</button> : null;
  const title = <h1 style={ui.title}>Phone OTP &amp; saved address</h1>;

  if (!data || !form) {
    return (
      <div style={ui.page}>
        {back}
        {title}
        {error ? <p role="alert" style={ui.error}>{error}</p> : <p style={ui.sub} role="status">Loading…</p>}
      </div>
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
  const header = (
    <div style={ui.header}>
      {title}
      <span style={{ ...ui.pill, ...(on ? ui.pillOn : waiting || paused ? ui.pillWait : null) }}>
        {on ? 'Live on COD form' : waiting ? 'Waiting for Meta' : paused ? 'Paused' : 'Off'}
      </span>
    </div>
  );

  if (!data.allowed) {
    return (
      <div style={ui.page}>
        {back}
        {header}
        <div role="status" style={ui.locked}>
          Phone OTP is included in the {data.upgradePlanName} plan. You are on the {data.planName} plan.{' '}
          <a href={plansHref()} style={ui.link}>See plan</a>
        </div>
      </div>
    );
  }

  const dirty = otpChanged(form, data.settings);
  const left = Math.max(0, data.quota - data.used);
  const tpl = templateLine(wa.template, wa.reason);

  return (
    <div style={ui.page}>
      {back}
      {header}
      {!wa.connected && !viaSms ? (
        <p role="status" style={ui.note}>
          WhatsApp is not connected. <a href={whatsappHref()} style={ui.link}>Connect WhatsApp</a>
        </p>
      ) : null}

      <div style={ui.card} aria-label="Phone OTP settings">
        <section style={ui.section}>
          <h2 style={ui.h2}>On or off</h2>
          <label style={ui.switchRow}>
            <input
              type="checkbox"
              role="switch"
              aria-checked={!!form.enabled}
              checked={!!form.enabled}
              onChange={(e) => set('enabled', e.target.checked)}
              style={ui.srOnly}
            />
            <span aria-hidden="true" style={{ ...ui.switchTrack, ...(form.enabled ? { background: '#29845A' } : null) }}>
              <span style={{ ...ui.switchKnob, ...(form.enabled ? { transform: 'translateX(18px)' } : null) }} />
            </span>
            <span style={ui.switchText}>{showSms ? 'Ask shoppers to verify their phone with an OTP' : 'Ask for a WhatsApp code before COD orders'}</span>
          </label>
        </section>

        {form.enabled ? (
          <section style={ui.section}>
            <h2 style={ui.h2}>When to ask</h2>
            <div role="radiogroup" aria-label="When to ask for the OTP" style={ui.radios}>
              <label style={ui.radio}>
                <input type="radio" name="otp-mode" checked={form.mode === 'above'} onChange={() => set('mode', 'above')} />
                <span>Orders of</span>
                <span style={ui.affix}>
                  <span style={ui.affixSign}>{sym}</span>
                  <input
                    aria-label="Order amount"
                    type="number"
                    min="1"
                    step="1"
                    value={form.above}
                    onChange={(e) => { set('above', e.target.value); if (form.mode !== 'above') set('mode', 'above'); }}
                    style={ui.affixInput}
                  />
                </span>
                <span>and above</span>
              </label>
              <label style={ui.radio}>
                <input type="radio" name="otp-mode" checked={form.mode === 'all'} onChange={() => set('mode', 'all')} />
                <span>All COD orders</span>
              </label>
            </div>
          </section>
        ) : null}

        {wa.connected && !viaSms && inbound ? (
          <section style={ui.section}>
            <h2 style={ui.h2}>WhatsApp</h2>
            <dl style={ui.list} data-testid="otp-whatsapp">
              <div style={ui.listRow}><dt style={ui.dt}>Code</dt><dd style={ui.dd}>Sent by the shopper on WhatsApp</dd></div>
              <div style={ui.listRow}><dt style={ui.dt}>Sent to</dt><dd style={ui.dd}>{wa.number || 'Your WhatsApp number'}</dd></div>
              <div style={ui.listRow}><dt style={ui.dt}>Cost</dt><dd style={ui.dd}>Free</dd></div>
            </dl>
          </section>
        ) : wa.connected && !viaSms ? (
          <section style={ui.section}>
            <h2 style={ui.h2}>WhatsApp</h2>
            <dl style={ui.list} data-testid="otp-whatsapp">
              <div style={ui.listRow}><dt style={ui.dt}>Sent from</dt><dd style={ui.dd}>{wa.number || 'Your WhatsApp number'}</dd></div>
              <div style={ui.listRow}>
                <dt style={ui.dt}>Code message</dt>
                <dd style={ui.dd}>
                  {tpl.text}
                  {tpl.retry && data.settings.enabled ? (
                    <button type="button" onClick={() => save(data.settings)} disabled={saving} style={ui.inlineBtn}>Try again</button>
                  ) : null}
                </dd>
              </div>
              <div style={ui.listRow}><dt style={ui.dt}>Cost</dt><dd style={ui.dd}>About ₹0.12 a code, billed to you by Meta</dd></div>
            </dl>
          </section>
        ) : null}

        {showSms ? (
          <section style={ui.section}>
            <h2 style={ui.h2}>SMS this month</h2>
            <p style={ui.usage} data-testid="otp-usage">
              <strong>{data.used}</strong> of {data.quota} used · {left} left · included in your {data.planName} plan
            </p>
            <div style={ui.bar} aria-hidden="true">
              <span style={{ ...ui.barFill, width: `${Math.min(100, Math.round((data.used / Math.max(1, data.quota)) * 100))}%` }} />
            </div>
          </section>
        ) : null}

        <div style={ui.footer}>
          <div style={{ minHeight: 20 }}>
            {error ? <p role="alert" style={ui.error}>{error}</p> : null}
            {saved ? <p role="status" style={ui.ok}>Saved.</p> : null}
            {!error && !saved && dirty ? <p style={ui.unsaved}>Unsaved changes.</p> : null}
          </div>
          <button type="button" onClick={() => save()} disabled={saving} style={ui.save}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const ui = {
  page: { maxWidth: 760, margin: '0 auto', padding: '20px 20px 64px', fontFamily: FONT, color: '#111827' },
  back: { background: 'none', border: 'none', padding: '4px 0', marginBottom: 8, color: '#005BD3', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 16 },
  title: { fontSize: 20, fontWeight: 650, margin: 0, letterSpacing: '-.01em' },
  sub: { margin: '4px 0 0', fontSize: 13.5, color: '#6B7280', maxWidth: 560, lineHeight: 1.6 },
  pill: { fontSize: 12.5, fontWeight: 700, borderRadius: 999, padding: '5px 12px', background: '#F3F4F6', color: '#4B5563', whiteSpace: 'nowrap' },
  pillOn: { background: '#DCFCE7', color: '#166534' },
  pillWait: { background: '#FFF1D6', color: '#8A6116' },
  locked: { background: '#F2F7FE', border: '1px solid #C6DCF8', color: '#13315C', borderRadius: 10, padding: '12px 14px', fontSize: 14 },
  note: { background: '#F2F7FE', border: '1px solid #C6DCF8', color: '#13315C', borderRadius: 10, padding: '10px 14px', fontSize: 13.5, margin: '0 0 14px' },
  link: { color: ACCENT, fontWeight: 700, textDecoration: 'underline' },
  card: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 14, overflow: 'hidden' },
  section: { padding: '16px 20px', borderBottom: '1px solid #F3F4F6' },
  h2: { fontSize: 15, fontWeight: 700, margin: '0 0 12px' },
  srOnly: { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 },
  switchRow: { display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', position: 'relative' },
  switchTrack: { width: 40, height: 22, borderRadius: 999, background: '#D1D5DB', position: 'relative', flex: '0 0 auto', transition: 'background .15s' },
  switchKnob: { position: 'absolute', top: 2, left: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.2)', transition: 'transform .15s' },
  switchText: { fontSize: 14, fontWeight: 600 },
  radios: { display: 'flex', flexDirection: 'column', gap: 10 },
  radio: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, flexWrap: 'wrap', cursor: 'pointer' },
  affix: { display: 'inline-flex', alignItems: 'center', height: 34, border: '1px solid #D1D5DB', borderRadius: 8, background: '#fff', overflow: 'hidden', width: 104 },
  affixSign: { padding: '0 8px', color: '#6B7280', fontSize: 14, background: '#F9FAFB', alignSelf: 'stretch', display: 'flex', alignItems: 'center' },
  affixInput: { flex: 1, minWidth: 0, height: '100%', border: 'none', outline: 'none', padding: '0 8px', fontSize: 14, fontFamily: 'inherit' },
  usage: { fontSize: 14, margin: 0 },
  list: { margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  listRow: { display: 'flex', gap: 12, alignItems: 'baseline', fontSize: 14, flexWrap: 'wrap' },
  dt: { width: 104, flex: '0 0 auto', color: '#6B7280', margin: 0 },
  dd: { margin: 0, flex: '1 1 140px', minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  inlineBtn: { background: 'none', border: 'none', padding: 0, color: '#005BD3', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' },
  bar: { height: 6, background: '#F3F4F6', borderRadius: 999, overflow: 'hidden', marginTop: 8 },
  barFill: { display: 'block', height: '100%', background: '#29845A' },
  footer: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 20px', background: '#FAFAFA' },
  error: { background: '#FFF4F4', border: '1px solid #FED3D1', color: '#8E1F0B', borderRadius: 8, padding: '8px 12px', fontSize: 13.5, margin: 0 },
  ok: { color: '#0C5132', fontSize: 14, fontWeight: 600, margin: 0 },
  unsaved: { color: '#8A6116', fontSize: 13, fontWeight: 600, margin: 0 },
  save: { height: 38, padding: '0 22px', borderRadius: 10, border: 'none', background: ACCENT, color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' },
};
