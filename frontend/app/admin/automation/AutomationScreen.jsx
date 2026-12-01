'use client';

import { useState, useEffect } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { ShimmerCard } from '../components/Shimmer';

/**
 * Automation — one list, one row per event (Phase 32).
 * Data: GET/PUT /api/automation/:shop/events. The backend maps each row to the saved settings, so on/off
 * here is the only switch (What to Act On only shows it).
 */

function ToggleSwitch({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        width: 40, height: 22, borderRadius: 11, border: 'none', padding: 0,
        cursor: disabled ? 'default' : 'pointer', background: checked ? '#303030' : '#CCCCCC',
        position: 'relative', transition: 'background 0.2s', flexShrink: 0,
      }}
    >
      <span style={{
        position: 'absolute', top: 3, left: checked ? 21 : 3, width: 16, height: 16, borderRadius: '50%',
        background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
      }} />
    </button>
  );
}

/** minutes → { amount, unit } for the wait inputs. */
export function splitMinutes(m) {
  const v = Math.max(1, Math.round(Number(m) || 60));
  return v % 60 === 0 ? { amount: v / 60, unit: 'hrs' } : { amount: v, unit: 'min' };
}

/** Plain words for a row's timing, e.g. "1 hr after it happens". */
export function whenText(row) {
  if (!row.canSendSoon || row.when !== 'after') return 'At the best time for each customer';
  const { amount, unit } = splitMinutes(row.minutes);
  const u = unit === 'hrs' ? (amount === 1 ? 'hr' : 'hrs') : 'min';
  return `${amount} ${u} after it happens`;
}

function WaitInput({ minutes, onChange, label }) {
  const init = splitMinutes(minutes);
  const [amount, setAmount] = useState(String(init.amount));
  const [unit, setUnit] = useState(init.unit);
  const push = (a, u) => {
    const n = Math.max(1, parseInt(a, 10) || 1);
    onChange(u === 'hrs' ? n * 60 : n);
  };
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <input
        type="number" min="1" max={unit === 'hrs' ? 168 : 999} aria-label={`${label}: wait`}
        value={amount}
        onChange={(e) => { setAmount(e.target.value); push(e.target.value, unit); }}
        style={ui.num}
      />
      <select aria-label={`${label}: unit`} value={unit} onChange={(e) => { setUnit(e.target.value); push(amount, e.target.value); }} style={ui.select}>
        <option value="min">min</option>
        <option value="hrs">hrs</option>
      </select>
    </span>
  );
}

function EventRow({ row, onChange, disabled, highlight, isMobile }) {
  return (
    <div
      id={`event-${row.key}`}
      data-testid="event-row"
      style={{
        ...ui.row,
        flexDirection: isMobile ? 'column' : 'row',
        alignItems: isMobile ? 'stretch' : 'center',
        background: highlight ? '#F1F1F1' : '#fff',
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
        <ToggleSwitch checked={row.on} label={row.label} disabled={disabled} onChange={(v) => onChange({ on: v })} />
        <div style={{ minWidth: 0 }}>
          <div style={ui.label}>{row.label}</div>
          <div style={ui.desc}>{row.desc}</div>
          <div style={ui.meta}>
            {row.channel}
            {row.waiting > 0 ? ` · ${row.waiting} ${row.waiting === 1 ? 'person' : 'people'} waiting now` : ''}
          </div>
        </div>
      </div>
      <div style={{ ...ui.when, justifyContent: isMobile ? 'flex-start' : 'flex-end', paddingLeft: isMobile ? 52 : 0 }}>
        {row.canSendSoon ? (
          <>
            <select
              aria-label={`${row.label}: when to send`}
              value={row.when}
              disabled={disabled || !row.on}
              onChange={(e) => onChange({ when: e.target.value })}
              style={ui.select}
            >
              <option value="best">Best time for each customer</option>
              <option value="after">Soon after it happens</option>
            </select>
            {row.when === 'after' && (
              <WaitInput minutes={row.minutes} label={row.label} onChange={(m) => onChange({ minutes: m })} />
            )}
          </>
        ) : (
          <span style={ui.fixed}>Best time for each customer</span>
        )}
      </div>
    </div>
  );
}

export default function AutomationScreen({ shop }) {
  const [isMobile, setIsMobile] = useState(false);
  const [data, setData] = useState(null); // { enabled, rows }
  const [saved, setSaved] = useState(null); // last saved copy, to know if anything changed
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [focus, setFocus] = useState('');

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768);
    check();
    window.addEventListener('resize', check);
    const ev = new URLSearchParams(window.location.search).get('event');
    if (ev) setFocus(ev);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    apiGet(`/api/automation/${encodeURIComponent(shop)}/events`)
      .then((d) => { if (!cancelled) { setData(d); setSaved(d); } })
      .catch((e) => { if (!cancelled) setLoadError(e.message || 'Could not load your automations'); });
    return () => { cancelled = true; };
  }, [shop]);

  // Linked from What to Act On (?event=…): bring that row into view.
  useEffect(() => {
    if (!data || !focus || typeof document === 'undefined') return;
    const el = document.getElementById(`event-${focus}`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
  }, [data, focus]);

  const dirty = !!data && JSON.stringify(data) !== JSON.stringify(saved);

  function setRow(key, patch) {
    setResult(null);
    setData((d) => ({ ...d, rows: d.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
  }

  async function save() {
    setSaving(true);
    setResult(null);
    try {
      const body = {
        enabled: data.enabled,
        rows: data.rows.map(({ key, on, when, minutes, canSendSoon }) => (canSendSoon ? { key, on, when, minutes } : { key, on })),
      };
      const d = await apiSend(`/api/automation/${encodeURIComponent(shop)}/events`, 'PUT', body);
      setData(d);
      setSaved(d);
      setResult({ ok: true, msg: 'Saved' });
    } catch (e) {
      setResult({ ok: false, msg: e.message || 'Could not save' });
    } finally {
      setSaving(false);
    }
  }

  const page = { padding: isMobile ? '16px 12px 24px' : '20px 24px 24px', maxWidth: 900, margin: '0 auto' };

  if (loadError) {
    return (
      <div style={page}>
        <h1 style={ui.title}>Automation</h1>
        <div role="alert" style={ui.error}>{loadError}. Refresh the page to try again.</div>
      </div>
    );
  }
  if (!data) {
    return (
      <div style={page}>
        <ShimmerCard rows={2} />
        <ShimmerCard rows={6} />
      </div>
    );
  }

  const onCount = data.rows.filter((r) => r.on).length;

  return (
    <div style={page}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 20 }}>
        <div>
          <h1 style={ui.title}>Automation</h1>
          <p style={ui.subtitle}>Messages the app sends by itself when a customer does something. Turn each one on or off and choose when it goes.</p>
        </div>
      </div>

      <div style={{ ...ui.card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={ui.label}>Automatic messages</div>
          <div style={ui.desc}>
            {data.enabled
              ? `On · ${onCount} of ${data.rows.length} events send messages`
              : 'Paused · nothing below is sent until you turn this on'}
          </div>
        </div>
        <ToggleSwitch
          checked={data.enabled}
          label="Automatic messages"
          onChange={(v) => { setResult(null); setData((d) => ({ ...d, enabled: v })); }}
        />
      </div>

      <div style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        <div style={ui.cardHead}>
          <span>Event</span>
          {!isMobile && <span>When to send</span>}
        </div>
        {data.rows.map((row) => (
          <EventRow
            key={row.key}
            row={row}
            isMobile={isMobile}
            disabled={!data.enabled}
            highlight={focus === row.key}
            onChange={(patch) => setRow(row.key, patch)}
          />
        ))}
      </div>
      <p style={ui.note}>
        Each customer gets at most one message per event every 6 hours, and never during your quiet hours.
        &quot;Best time&quot; plans the send for a good hour for that customer.
      </p>

      <div style={ui.saveBar}>
        <span role="status" style={{ fontSize: 13, color: result && !result.ok ? '#8E1F0B' : '#616161' }}>
          {result ? result.msg : dirty ? 'You have unsaved changes' : 'All changes saved'}
        </span>
        <button type="button" onClick={save} disabled={saving || !dirty} style={{ ...ui.btn, opacity: saving || !dirty ? 0.5 : 1, cursor: saving || !dirty ? 'default' : 'pointer' }}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}

const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const ui = {
  title: { fontSize: 20, fontWeight: 650, color: '#303030', margin: 0, fontFamily: font },
  subtitle: { fontSize: 13, color: '#616161', margin: '4px 0 0', maxWidth: 560, lineHeight: 1.5 },
  card: { background: '#fff', border: '1px solid #E3E3E3', borderRadius: 12, padding: '14px 16px', marginBottom: 12, fontFamily: font },
  cardHead: {
    display: 'flex', justifyContent: 'space-between', padding: '10px 16px', background: '#F7F7F7',
    borderBottom: '1px solid #E3E3E3', fontSize: 12, fontWeight: 600, color: '#616161',
  },
  row: { display: 'flex', gap: 12, padding: '14px 16px', borderBottom: '1px solid #EBEBEB' },
  label: { fontSize: 14, fontWeight: 600, color: '#303030' },
  desc: { fontSize: 13, color: '#616161', marginTop: 2 },
  meta: { fontSize: 12, color: '#8A8A8A', marginTop: 4 },
  when: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flexShrink: 0 },
  fixed: { fontSize: 13, color: '#616161' },
  select: { padding: '6px 8px', borderRadius: 8, border: '1px solid #8A8A8A', fontSize: 13, background: '#fff', color: '#303030' },
  num: { width: 72, padding: '6px 4px 6px 10px', borderRadius: 8, border: '1px solid #8A8A8A', fontSize: 13, textAlign: 'center', color: '#303030' },
  note: { fontSize: 12, color: '#616161', margin: '4px 2px 16px', lineHeight: 1.5 },
  error: { marginTop: 16, background: '#FEE9E8', border: '1px solid #FECDC9', borderRadius: 10, padding: '12px 14px', fontSize: 13, color: '#8E1F0B' },
  saveBar: {
    position: 'sticky', bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    background: 'rgba(255,255,255,0.96)', borderTop: '1px solid #E3E3E3', padding: '12px 4px',
  },
  btn: { background: '#303030', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 18px', fontSize: 13, fontWeight: 600 },
};
