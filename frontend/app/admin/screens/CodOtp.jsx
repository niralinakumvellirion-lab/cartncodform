'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';

/**
 * Phase 113 — Phone OTP & saved address (COD form). The seller turns it on and picks when to ask:
 * every COD order, or orders of ₹X and above. SMS are included in the plan (no cost per SMS for the seller).
 * Renders only; rules live in backend/utils/codOtp.js.
 */

const ACCENT = '#303030';

function plansHref() {
  if (typeof window === 'undefined') return '/admin/plans';
  return `/admin/plans${window.location.search || ''}`;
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

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      apply(await apiSend(`/api/cod-otp/${encodeURIComponent(shop)}`, 'PUT', {
        enabled: !!form.enabled, mode: form.mode, above: Number(form.above),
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

  const on = data.settings.enabled && data.allowed && data.smsReady;
  const header = (
    <div style={ui.header}>
      <div>
        {title}
        <p style={ui.sub}>
          Shoppers verify their phone with a code by SMS. Fewer fake COD orders, and shoppers who ordered before
          get their address filled in. Addresses stay on your store only.
        </p>
      </div>
      <span style={{ ...ui.pill, ...(on ? ui.pillOn : null) }}>{on ? 'Live on COD form' : 'Off'}</span>
    </div>
  );

  if (!data.allowed) {
    return (
      <div style={ui.page}>
        {back}
        {header}
        <div role="status" style={ui.locked}>
          Phone OTP is included in the {data.upgradePlanName} plan and above. You are on the {data.planName} plan.{' '}
          <a href={plansHref()} style={ui.link}>See plans</a>
        </div>
      </div>
    );
  }

  const dirty = otpChanged(form, data.settings);
  const left = Math.max(0, data.quota - data.used);

  return (
    <div style={ui.page}>
      {back}
      {header}
      {!data.smsReady ? (
        <p role="status" style={ui.note}>SMS sending is being set up. You can save your choice now: it starts working on your COD form soon.</p>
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
            <span style={ui.switchText}>Ask shoppers to verify their phone with an OTP</span>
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
                  <span style={ui.affixSign}>₹</span>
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
            <p style={ui.hint}>Small orders stay quick. If the SMS does not arrive, shoppers can still order: you see “Phone not verified” on the order, so call first.</p>
          </section>
        ) : null}

        <section style={ui.section}>
          <h2 style={ui.h2}>SMS this month</h2>
          <p style={ui.usage} data-testid="otp-usage">
            <strong>{data.used}</strong> of {data.quota} used · {left} left · included in your {data.planName} plan
          </p>
          <div style={ui.bar} aria-hidden="true">
            <span style={{ ...ui.barFill, width: `${Math.min(100, Math.round((data.used / Math.max(1, data.quota)) * 100))}%` }} />
          </div>
          <p style={ui.hint}>When none are left, the form stops asking until next month. Orders never stop.</p>
        </section>

        <div style={ui.footer}>
          <div style={{ minHeight: 20 }}>
            {error ? <p role="alert" style={ui.error}>{error}</p> : null}
            {saved ? <p role="status" style={ui.ok}>Saved.</p> : null}
            {!error && !saved && dirty ? <p style={ui.unsaved}>Unsaved changes.</p> : null}
          </div>
          <button type="button" onClick={save} disabled={saving} style={ui.save}>{saving ? 'Saving…' : 'Save'}</button>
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
  affix: { display: 'inline-flex', alignItems: 'center', height: 34, border: '1px solid #D1D5DB', borderRadius: 8, background: '#fff', overflow: 'hidden', width: 130 },
  affixSign: { padding: '0 8px', color: '#6B7280', fontSize: 14, background: '#F9FAFB', alignSelf: 'stretch', display: 'flex', alignItems: 'center' },
  affixInput: { flex: 1, minWidth: 0, height: '100%', border: 'none', outline: 'none', padding: '0 8px', fontSize: 14, fontFamily: 'inherit' },
  hint: { fontSize: 12.5, color: '#6B7280', margin: '10px 0 0', lineHeight: 1.5 },
  usage: { fontSize: 14, margin: 0 },
  bar: { height: 6, background: '#F3F4F6', borderRadius: 999, overflow: 'hidden', marginTop: 8 },
  barFill: { display: 'block', height: '100%', background: '#29845A' },
  footer: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 20px', background: '#FAFAFA' },
  error: { background: '#FFF4F4', border: '1px solid #FED3D1', color: '#8E1F0B', borderRadius: 8, padding: '8px 12px', fontSize: 13.5, margin: 0 },
  ok: { color: '#0C5132', fontSize: 14, fontWeight: 600, margin: 0 },
  unsaved: { color: '#8A6116', fontSize: 13, fontWeight: 600, margin: 0 },
  save: { height: 38, padding: '0 22px', borderRadius: 10, border: 'none', background: ACCENT, color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' },
};
