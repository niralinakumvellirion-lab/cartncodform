'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';

/**
 * Phase 117 — Fake order check (COD). The seller marks "Parcel refused" / "Fake order" on a COD order;
 * a later order from the same phone or address is flagged, and the seller picks what happens to it.
 * Renders only; rules live in backend/utils/fakeOrderCheck.js.
 */

export const ACTIONS = [
  ['warn', 'Only warn me', 'The order is placed. You see a red “Refused before” label on it, so call first.'],
  ['online', 'Ask them to pay online', 'Cash on delivery is turned off for them. The form shows a Pay online button.'],
  ['block', 'Block cash on delivery', 'They can’t place a COD order. They can still buy with your normal checkout.'],
];

export function actionLabel(action) {
  const a = ACTIONS.find(([k]) => k === action);
  return a ? a[1] : ACTIONS[0][1];
}

function fmtDate(d) {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); } catch (_) { return ''; }
}

export default function FakeOrderCheck({ shop, onBack = null }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState('');

  const url = `/api/fake-order-check/${encodeURIComponent(shop || '')}`;
  function apply(d) {
    setData(d);
    setForm({ ...d.settings });
  }

  useEffect(() => {
    if (!shop) return;
    apiGet(url).then(apply).catch((err) => setError(err.message || 'Could not load the fake order check.'));
  }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      apply(await apiSend(url, 'PUT', { enabled: !!form.enabled, action: form.action }));
      setSaved(true);
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function unblock(key) {
    setBusy(key);
    setError('');
    try {
      const d = await apiSend(`${url}/unblock`, 'POST', { key });
      setData((old) => ({ ...old, flagged: d.flagged }));
    } catch (err) {
      setError(err.message || 'Could not unblock. Please try again.');
    } finally {
      setBusy('');
    }
  }

  const back = onBack ? <button type="button" onClick={onBack} style={ui.back}>← Cash on delivery</button> : null;
  const title = <h1 style={ui.title}>Fake order check</h1>;

  if (!data || !form) {
    return (
      <div style={ui.page}>
        {back}
        {title}
        {error ? <p role="alert" style={ui.error}>{error}</p> : <p style={ui.sub} role="status">Loading…</p>}
      </div>
    );
  }

  const on = data.settings.enabled;
  const dirty = !!form.enabled !== !!data.settings.enabled || form.action !== data.settings.action;

  return (
    <div style={ui.page}>
      {back}
      <div style={ui.header}>
        <div>
          {title}
          <p style={ui.sub}>
            When a parcel comes back unpaid, tap <b>Parcel refused</b> on that order below the settings. Next time the
            same phone number or address orders, you’ll know.
          </p>
        </div>
        <span style={{ ...ui.pill, ...(on ? ui.pillOn : null) }}>{on ? 'On' : 'Off'}</span>
      </div>

      <div style={ui.card} aria-label="Fake order check settings">
        <section style={ui.section}>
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
            <span style={ui.switchText}>Check new COD orders for refused or fake orders before</span>
          </label>
        </section>

        {form.enabled ? (
          <section style={ui.section}>
            <h2 style={ui.h2}>When a risky phone or address orders again</h2>
            <div role="radiogroup" aria-label="When a risky phone or address orders again" style={ui.radios}>
              {ACTIONS.map(([key, label, help]) => (
                <label key={key} style={{ ...ui.radio, ...(form.action === key ? ui.radioOn : null) }}>
                  <input type="radio" name="fake-action" checked={form.action === key} onChange={() => set('action', key)} style={{ marginTop: 3 }} />
                  <span>
                    <span style={ui.radioTitle}>{label}</span>
                    <span style={ui.radioHelp}>{help}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>
        ) : null}

        <div style={ui.footer}>
          <div style={{ minHeight: 20 }}>
            {error ? <p role="alert" style={ui.error}>{error}</p> : null}
            {saved ? <p role="status" style={ui.ok}>Saved.</p> : null}
            {!error && !saved && dirty ? <p style={ui.unsaved}>Unsaved changes.</p> : null}
          </div>
          <button type="button" onClick={save} disabled={saving} style={ui.save}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>

      <div style={{ ...ui.card, marginTop: 16 }} aria-label="Flagged phones">
        <section style={{ ...ui.section, borderBottom: data.flagged.length ? ui.section.borderBottom : 'none' }}>
          <h2 style={{ ...ui.h2, margin: 0 }}>Flagged phones <span style={ui.count}>{data.flagged.length}</span></h2>
          {!data.flagged.length ? (
            <p style={ui.hint}>No one yet. Tap Parcel refused or Fake order on a COD order to add them here.</p>
          ) : null}
        </section>
        {data.flagged.length ? (
          <ul style={ui.list}>
            {data.flagged.map((f) => (
              <li key={f.key} style={ui.row}>
                <span style={{ minWidth: 0 }}>
                  <span style={ui.name}>{f.name}</span>
                  <span style={ui.meta}>{f.phone}{f.city ? ` · ${f.city}` : ''} · {[
                    f.refused ? `Refused ${f.refused}×` : '',
                    f.fake ? `Fake ${f.fake}×` : '',
                  ].filter(Boolean).join(' · ')} · {fmtDate(f.lastAt)}</span>
                </span>
                <button type="button" style={ui.btn} disabled={busy === f.key} onClick={() => unblock(f.key)} aria-label={`Unblock ${f.name}`}>
                  {busy === f.key ? 'Unblocking…' : 'Unblock'}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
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
  card: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 14, overflow: 'hidden' },
  section: { padding: '16px 20px', borderBottom: '1px solid #F3F4F6' },
  h2: { fontSize: 15, fontWeight: 700, margin: '0 0 12px' },
  count: { fontSize: 12, fontWeight: 650, background: '#F1F1F1', color: '#4A4A4A', borderRadius: 999, padding: '1px 8px', marginLeft: 4 },
  srOnly: { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 },
  switchRow: { display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', position: 'relative' },
  switchTrack: { width: 40, height: 22, borderRadius: 999, background: '#D1D5DB', position: 'relative', flex: '0 0 auto', transition: 'background .15s' },
  switchKnob: { position: 'absolute', top: 2, left: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.2)', transition: 'transform .15s' },
  switchText: { fontSize: 14, fontWeight: 600 },
  radios: { display: 'flex', flexDirection: 'column', gap: 8 },
  radio: { display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px', border: '1px solid #E5E7EB', borderRadius: 10, cursor: 'pointer' },
  radioOn: { borderColor: '#303030', background: '#FAFAFA' },
  radioTitle: { display: 'block', fontSize: 14, fontWeight: 600 },
  radioHelp: { display: 'block', fontSize: 12.5, color: '#6B7280', marginTop: 2, lineHeight: 1.5 },
  hint: { fontSize: 12.5, color: '#6B7280', margin: '8px 0 0', lineHeight: 1.5 },
  list: { listStyle: 'none', margin: 0, padding: 0 },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 20px', borderTop: '1px solid #F3F4F6' },
  name: { display: 'block', fontSize: 14, fontWeight: 600 },
  meta: { display: 'block', fontSize: 12.5, color: '#6B7280' },
  btn: { height: 30, padding: '0 12px', borderRadius: 8, border: '1px solid #D1D5DB', background: '#fff', color: '#303030', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 },
  footer: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 20px', background: '#FAFAFA' },
  error: { background: '#FFF4F4', border: '1px solid #FED3D1', color: '#8E1F0B', borderRadius: 8, padding: '8px 12px', fontSize: 13.5, margin: 0 },
  ok: { color: '#0C5132', fontSize: 14, fontWeight: 600, margin: 0 },
  unsaved: { color: '#8A6116', fontSize: 13, fontWeight: 600, margin: 0 },
  save: { height: 38, padding: '0 22px', borderRadius: 10, border: 'none', background: '#303030', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' },
};
