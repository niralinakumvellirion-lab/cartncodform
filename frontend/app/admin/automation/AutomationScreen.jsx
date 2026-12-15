'use client';

import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { ShimmerCard } from '../components/Shimmer';

/**
 * Automation — one row per event (Phase 32), in the simple design (Phase 58): header with On / Paused and the
 * master switch, the dark Unsaved changes bar, and event rows with a plain summary, a switch and Timing.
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
      style={{ ...ui.toggle, background: checked ? '#29845A' : '#B5B5B5', opacity: disabled ? 0.45 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
    >
      <span style={{ ...ui.knob, transform: checked ? 'translateX(14px)' : 'translateX(0)' }} />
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

/** One-line summary under an event's name: channel · timing · people waiting. */
export function rowSummary(row) {
  const parts = [row.channel, whenText(row)];
  if (row.waiting > 0) parts.push(`${row.waiting} ${row.waiting === 1 ? 'person' : 'people'} waiting now`);
  return parts.filter(Boolean).join(' · ');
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

function EventRow({ row, onChange, disabled, highlight, open, onToggleOpen }) {
  return (
    <div id={`event-${row.key}`} data-testid="event-row" className={`au-row${highlight ? ' is-hl' : ''}${open ? ' is-open' : ''}`}>
      <div className="au-rowhead">
        <span className="au-rowcopy">
          <span className="au-rowtitle" style={row.on ? undefined : { color: '#616161' }}>
            {row.label}
            {!row.on && <span className="au-sr"> (off)</span>}
          </span>
          <span className="au-help">{row.desc}</span>
          <span className="au-summary">{rowSummary(row)}</span>
        </span>
        <span className="au-rowctrl">
          {row.canSendSoon && (
            <button type="button" className="au-timing" aria-expanded={open} aria-label={`Timing for ${row.label}`} onClick={onToggleOpen} disabled={disabled}>
              {open ? 'Close' : 'Timing'}
            </button>
          )}
          <ToggleSwitch checked={row.on} label={row.label} disabled={disabled} onChange={(v) => onChange({ on: v })} />
        </span>
      </div>
      {open && row.canSendSoon && (
        <div className="au-rowbody">
          <label className="au-field">When to send
            <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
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
            </span>
            <span className="au-help">“Best time” plans the message for a good hour for that customer.</span>
          </label>
        </div>
      )}
    </div>
  );
}

export default function AutomationScreen({ shop }) {
  const [data, setData] = useState(null); // { enabled, rows }
  const [saved, setSaved] = useState(null); // last saved copy, to know if anything changed
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [focus, setFocus] = useState('');
  const [openKey, setOpenKey] = useState('');

  useEffect(() => {
    const ev = new URLSearchParams(window.location.search).get('event');
    if (ev) { setFocus(ev); setOpenKey(ev); }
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
  function setEnabled(v) {
    setResult(null);
    setData((d) => ({ ...d, enabled: v }));
  }
  function discard() {
    setData(saved);
    setResult(null);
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
      setResult({ ok: true, msg: '✓ Saved' });
    } catch (e) {
      setResult({ ok: false, msg: e.message || 'Could not save' });
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="au-page" style={ui.page}>
        <h1 style={ui.h1}>Automation</h1>
        <div role="alert" style={ui.error}>{loadError}. Refresh the page to try again.</div>
      </div>
    );
  }
  if (!data) {
    return (
      <div style={ui.page}>
        <ShimmerCard rows={2} />
        <ShimmerCard rows={6} />
      </div>
    );
  }

  const onCount = data.rows.filter((r) => r.on).length;
  const waiting = data.rows.reduce((n, r) => n + (r.on && r.waiting > 0 ? r.waiting : 0), 0);

  return (
    <div style={ui.page}>
      <InlineStyle css={CSS} />
      {dirty && (
        <div className="au-unsaved" role="region" aria-label="Unsaved changes">
          <span className="au-unsavedtext">{saving ? 'Saving…' : 'Unsaved changes'}</span>
          {result && !result.ok ? <span className="au-unsavederr" role="alert">{result.msg}</span> : null}
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="au-discard" onClick={discard} disabled={saving}>Discard</button>
            <button type="button" onClick={save} disabled={saving} style={ui.saveLight}>{saving ? 'Saving…' : 'Save'}</button>
          </span>
        </div>
      )}

      <header className="au-head">
        <div style={{ minWidth: 0 }}>
          <div className="au-titlerow">
            <h1 style={ui.h1}>Automation</h1>
            <span className={`au-badge${data.enabled ? ' is-on' : ' is-paused'}`}>{data.enabled ? 'On' : 'Paused'}</span>
            {!dirty && result && result.ok && <span style={ui.ok} role="status">{result.msg}</span>}
          </div>
          <p className="au-help" style={{ marginTop: 2 }}>Messages the app sends by itself when a customer does something. Turn each one on or off and choose when it goes.</p>
        </div>
        <label className="au-switchwrap">
          <span>Send automatically</span>
          <ToggleSwitch checked={data.enabled} label="Automatic messages" onChange={setEnabled} />
        </label>
      </header>

      {!data.enabled && (
        <section style={ui.offCard} aria-label="Automatic messages are paused">
          <p style={ui.offTitle}>Automatic messages are paused</p>
          <p style={ui.offText}>Paused · nothing below is sent until you turn this on. Your choices below are kept.</p>
          <button type="button" style={ui.save} onClick={() => setEnabled(true)}>Turn on automatic messages</button>
        </section>
      )}

      <section style={{ ...ui.card, padding: 0 }} aria-label="Events">
        <div className="au-cardhead">
          <h2 className="au-cardtitle">Events</h2>
          <span className="au-help">{onCount} of {data.rows.length} on{waiting ? ` · ${waiting} ${waiting === 1 ? 'person' : 'people'} waiting now` : ''}</span>
        </div>
        {data.rows.map((row) => (
          <EventRow
            key={row.key}
            row={row}
            disabled={!data.enabled}
            highlight={focus === row.key}
            open={openKey === row.key}
            onToggleOpen={() => setOpenKey(openKey === row.key ? '' : row.key)}
            onChange={(patch) => setRow(row.key, patch)}
          />
        ))}
      </section>
      <p style={ui.tip}>
        Each customer gets at most one message per event every 6 hours, and never during your quiet hours.
        &quot;Best time&quot; plans the send for a good hour for that customer.
      </p>
    </div>
  );
}

const CSS = `
.au-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:4px 2px 0}
.au-titlerow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.au-help{display:block;font-size:13px;line-height:20px;color:#616161;margin:0;font-weight:450}
.au-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;background:#E3E3E3;color:#303030;font-size:12px;font-weight:550}
.au-badge.is-on{background:#CDFEE1;color:#0C5132}
.au-badge.is-paused{background:#FFD6A4;color:#5E4200}
.au-switchwrap{display:inline-flex;align-items:center;gap:10px;font-size:13px;color:#303030;flex-shrink:0;margin-top:4px;cursor:pointer}
.au-unsaved{position:sticky;top:8px;z-index:5;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px 10px 16px;border-radius:12px;background:#1A1A1A;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18)}
.au-unsavedtext{font-size:13px;font-weight:600;flex:1}
.au-unsavederr{font-size:13px;color:#FEC1B5;flex-basis:100%;order:3}
.au-discard{height:32px;padding:0 12px;border-radius:8px;border:1px solid #4A4A4A;background:transparent;color:#fff;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.au-unsaved button:focus-visible{outline:2px solid #8CC4FF;outline-offset:2px}
.au-cardhead{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:14px 16px 10px}
.au-cardtitle{font-size:14px;line-height:20px;font-weight:650;margin:0;color:#303030}
.au-row{border-top:1px solid #EBEBEB}
.au-row.is-hl{background:#F7F7F7}
.au-rowhead{display:flex;align-items:center;gap:12px;padding:14px 16px}
.au-rowcopy{display:flex;flex-direction:column;flex:1;min-width:0}
.au-rowtitle{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;line-height:20px;font-weight:600;color:#303030}
.au-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.au-summary{font-size:12.5px;line-height:18px;color:#8A8A8A;margin-top:2px}
.au-rowctrl{display:flex;align-items:center;gap:12px;flex-shrink:0}
.au-timing{height:30px;padding:0 12px;border-radius:8px;border:0;background:#fff;color:#303030;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3}
.au-row.is-open .au-timing{box-shadow:none;background:transparent;color:#616161}
.au-timing:disabled{opacity:.5;cursor:not-allowed}
.au-timing:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.au-rowbody{padding:0 16px 16px}
.au-field{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:550;color:#303030;border:1px solid #EBEBEB;border-radius:10px;padding:12px 14px}
@media (max-width:640px){.au-head{flex-direction:column}.au-rowhead{flex-wrap:wrap}.au-rowctrl{width:100%;justify-content:flex-end}}
`;

const ui = {
  page: { fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif", WebkitFontSmoothing: 'antialiased', color: '#303030', maxWidth: 900, margin: '0 auto', padding: '16px 16px 40px', display: 'flex', flexDirection: 'column', gap: 16 },
  h1: { fontSize: 20, lineHeight: '28px', fontWeight: 650, color: '#303030', margin: 0, letterSpacing: '-0.01em' },
  card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)', overflow: 'hidden' },
  offCard: { background: '#fff', borderRadius: 12, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 0 0 1px rgba(0,0,0,.06)', padding: '24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 },
  offTitle: { fontSize: 16, fontWeight: 600, margin: 0, color: '#303030' },
  offText: { fontSize: 13.5, color: '#616161', margin: '0 0 6px', maxWidth: 440, lineHeight: 1.5 },
  save: { background: '#303030', color: '#fff', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 550, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' },
  saveLight: { background: '#fff', color: '#1A1A1A', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' },
  ok: { fontSize: 13, color: '#0C5132' },
  tip: { fontSize: 12.5, color: '#616161', background: '#F7F7F7', borderRadius: 8, padding: '8px 12px', margin: 0, lineHeight: 1.5 },
  error: { marginTop: 16, background: '#FEE9E8', borderRadius: 10, padding: '12px 14px', fontSize: 13, color: '#8E1F0B' },
  toggle: { position: 'relative', display: 'inline-flex', alignItems: 'center', width: 32, height: 18, borderRadius: 9, border: 'none', padding: 0, flexShrink: 0 },
  knob: { position: 'absolute', left: 2, width: 14, height: 14, background: '#fff', borderRadius: '50%', transition: 'transform 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,.2)' },
  select: { height: 32, padding: '0 8px', borderRadius: 8, border: '1px solid #D4D4D4', fontSize: 13, background: '#fff', color: '#303030', fontFamily: 'inherit' },
  num: { width: 72, height: 32, padding: '0 4px 0 10px', borderRadius: 8, border: '1px solid #D4D4D4', fontSize: 13, textAlign: 'center', color: '#303030', fontFamily: 'inherit' },
};
