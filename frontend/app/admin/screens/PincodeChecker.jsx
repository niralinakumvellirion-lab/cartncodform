'use client';

/**
 * Pincode checker settings (phase 130, approved preview docs/previews/pincode-checker-preview.html).
 * One list of delivery areas: All India first, then exceptions by state or pincode, each with its days,
 * Cash on Delivery and deliver on or off. Desktop is a table edited in place next to a live preview; a
 * phone gets one line per area that opens in place. Rules, dates and checks are in
 * backend/utils/pincodeChecker.js: the preview asks the backend, nothing is worked out here.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { ShimmerCard } from '../components/Shimmer';
import { apiGet, apiSend } from '../../../lib/api';
import { addProductBlockUrl } from '../../../lib/themeEditor';

const WEEK = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const NEW_AREA = { places: [], days: 5, cod: true, deliver: true };
const CHIPS_SHOWN = 30;
const ALL = 'all';

const clone = (o) => JSON.parse(JSON.stringify(o));
export const hourLabel = (h) => `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`;
export const areaName = (a) => (a === null ? 'All India' : a.places.slice(0, 12).join(', ') || 'New area');
/** The right side of an area's line on a phone. */
export function areaSummary(r) {
  if (!r.deliver) return 'Not delivered';
  return `${r.days} day${r.days === 1 ? '' : 's'}${r.cod ? '' : ' · No COD'}`;
}
/** Areas still being typed (no state or pincode yet) are not sent. */
export const forServer = (s) => ({ ...s, areas: s.areas.filter((a) => a.places.length) });

/**
 * Pasted or typed pincodes -> which to add and what to say about the rest. Whether a pincode is real is
 * checked by the backend (preview and Save).
 */
export function readPincodes(text, usedHere, usedElsewhere) {
  const add = [];
  const bad = [];
  const taken = [];
  String(text || '').split(/[\s,;]+/).filter(Boolean).forEach((p) => {
    if (!/^[1-9]\d{5}$/.test(p)) bad.push(p);
    else if (usedElsewhere.has(p)) taken.push(p);
    else if (!usedHere.has(p) && !add.includes(p)) add.push(p);
  });
  const first = (l) => l.slice(0, 5).join(', ') + (l.length > 5 ? '…' : '');
  const error = bad.length ? `Not a pincode: ${first(bad)}` : taken.length ? `Already in another area: ${first(taken)}` : '';
  return { add, error };
}

/** true on a tablet or computer. Also true where the browser can't say (first server render). */
function useWide(query = '(min-width: 760px)') {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}

function Switch({ checked, onChange, label }) {
  return (
    <span className="pcx-sw">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </span>
  );
}

/** Whole days, 1 to max. The box may be empty while typing; leaving it puts the last good number back. */
function DaysInput({ value, onChange, max, disabled, label }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  return (
    <input
      className="pcx-in pcx-days"
      inputMode="numeric"
      aria-label={label}
      disabled={disabled}
      value={disabled ? '' : text}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').slice(0, 2);
        setText(t);
        const n = Number(t);
        if (n >= 1 && n <= max) onChange(n);
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

/** States and pincodes of one area: type a state, or type / paste pincodes. */
function PlacePicker({ places, onChange, states, usedElsewhere, onDone }) {
  const [text, setText] = useState('');
  const [hot, setHot] = useState(0);
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const here = useMemo(() => new Set(places), [places]);
  const q = text.trim().toLowerCase();
  const hits = q && !/\d/.test(q)
    ? states.filter((s) => s.toLowerCase().includes(q) && !here.has(s) && !usedElsewhere.has(s))
      .sort((a, b) => Number(b.toLowerCase().startsWith(q)) - Number(a.toLowerCase().startsWith(q))).slice(0, 5)
    : [];

  useEffect(() => { if (inputRef.current) inputRef.current.focus(); }, []);

  function pick(state) {
    onChange([...places, state]);
    setText('');
    setHot(0);
    setError('');
  }
  function addPincodes(raw) {
    const r = readPincodes(raw, here, usedElsewhere);
    if (r.add.length) onChange([...places, ...r.add]);
    setText('');
    setError(r.error);
  }
  function onKeyDown(e) {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      e.preventDefault();
      setHot((h) => (h + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (hits.length) pick(hits[Math.min(hot, hits.length - 1)]);
      else if (/\d/.test(text)) addPincodes(text);
      else if (q) setError('Choose a state from the list, or type a pincode.');
      else if (onDone) onDone();
    } else if (e.key === 'Backspace' && !text && places.length) {
      onChange(places.slice(0, -1));
    } else if (e.key === 'Escape' && onDone) onDone();
  }

  return (
    <div className="pcx-pick">
      <div className="pcx-chips" onClick={() => inputRef.current && inputRef.current.focus()}>
        {places.slice(0, CHIPS_SHOWN).map((p) => (
          <span key={p} className="pcx-chip">{p}
            <button type="button" aria-label={`Remove ${p}`} onClick={() => onChange(places.filter((x) => x !== p))}>×</button>
          </span>
        ))}
        {places.length > CHIPS_SHOWN ? <span className="pcx-chip pcx-more">+{places.length - CHIPS_SHOWN}</span> : null}
        <input
          ref={inputRef}
          aria-label="States or pincodes"
          placeholder={places.length ? '' : 'State or pincodes'}
          autoComplete="off"
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            setError('');
            setHot(0);
            if (/\d{6}[\s,;]*$/.test(v)) addPincodes(v);
            else setText(v);
          }}
          onPaste={(e) => {
            const t = e.clipboardData ? e.clipboardData.getData('text') : '';
            if (/\d{6}/.test(t)) { e.preventDefault(); addPincodes(t); }
          }}
          onBlur={() => { if (/\d/.test(text)) addPincodes(text); }}
          onKeyDown={onKeyDown}
        />
      </div>
      {hits.length ? (
        <div className="pcx-sug" role="listbox" aria-label="States">
          {hits.map((s, i) => (
            <button key={s} type="button" role="option" aria-selected={i === hot} className={i === hot ? 'is-hot' : ''}
              onMouseDown={(e) => { e.preventDefault(); pick(s); }}>{s}</button>
          ))}
        </div>
      ) : null}
      {error ? <p className="pcx-err" role="alert">{error}</p> : null}
    </div>
  );
}

const ICONS = {
  pin: <><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  truck: <><path d="M3 6h11v10H3zM14 9.5h4l3 3.5v3h-7z" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17.5" cy="17.5" r="1.8" /></>,
  cash: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6.5 12h.01M17.5 12h.01" /></>,
  stop: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></>,
};
function Icon({ name }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
  );
}

/** The shopper's box with the settings on screen, saved or not. Mirrors ccf-pincode.js. */
function LivePreview({ shop, settings }) {
  const [pin, setPin] = useState('');
  const [result, setResult] = useState(null);
  const digits = pin.replace(/\D/g, '');
  const body = JSON.stringify(forServer(settings));

  useEffect(() => {
    if (digits.length !== 6) { setResult(null); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      apiSend(`/api/pincode-checker/${encodeURIComponent(shop)}/preview`, 'POST', { settings: JSON.parse(body), pincode: digits })
        .then((d) => { if (live) setResult(d); })
        .catch((e) => { if (live) setResult({ found: false, error: e.message }); });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [shop, digits, body]);

  const r = result;
  const place = r && r.found ? [r.city, r.state].filter((v, i, l) => v && l.indexOf(v) === i).join(', ') : '';
  const problem = r && (r.found ? (!r.deliver && r.message) : r.error);
  return (
    <section className="pcx-card pcx-side" aria-label="Preview">
      <h2 className="pcx-h">Preview</h2>
      <div className="pcx-shop">
        <label htmlFor="pcx-try">Check delivery date</label>
        <div className="pcx-field">
          <Icon name="pin" />
          <input id="pcx-try" inputMode="numeric" autoComplete="off" maxLength={7} placeholder="Enter pincode" value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^\d ]/g, ''))} />
          <span className="pcx-city">{place}</span>
        </div>
        <div className="pcx-out" aria-live="polite">
          {problem ? <div className="pcx-row pcx-bad"><Icon name="stop" /><span>{problem}</span></div> : null}
          {r && r.found && r.deliver ? (
            <>
              <div className="pcx-row pcx-yes"><Icon name="truck" /><span>Estimated delivery by <b>{r.dateText}</b></span></div>
              <div className={`pcx-row ${r.cod ? 'pcx-yes' : 'pcx-no'}`}><Icon name="cash" /><span>Cash on Delivery {r.cod ? 'available' : 'not available'}</span></div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export default function PincodeCheckerScreen({ shop }) {
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(null);
  const [states, setStates] = useState([]);
  const [limits, setLimits] = useState({ maxDays: 30, maxAreas: 50, cutoffMin: 8, cutoffMax: 22 });
  const [open, setOpen] = useState(null); // area being edited: its index, or 'all' (phone), or null
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const wide = useWide();
  const base = `/api/pincode-checker/${encodeURIComponent(shop)}`;

  const load = useCallback(() => {
    if (!shop) return;
    setLoadError('');
    apiGet(`${base}/config`)
      .then((d) => {
        setSettings(d.settings);
        setSaved(clone(d.settings));
        setStates(d.states || []);
        if (d.limits) setLimits(d.limits);
      })
      .catch((e) => setLoadError(e.message || 'Could not load the pincode checker.'));
  }, [base, shop]);
  useEffect(() => { load(); }, [load]);

  if (loadError) {
    return (
      <div className="pcx">
        <InlineStyle css={CSS} />
        <p className="pcx-err" role="alert">{loadError}</p>
        <button type="button" className="pcx-btn" onClick={load}>Try again</button>
      </div>
    );
  }
  if (!settings) {
    return (
      <div className="pcx" aria-busy="true" aria-label="Loading">
        <InlineStyle css={CSS} />
        <ShimmerCard rows={2} /><ShimmerCard rows={4} />
      </div>
    );
  }

  const dirty = JSON.stringify(forServer(settings)) !== JSON.stringify(saved);

  function change(patch) {
    setSettings((s) => ({ ...s, ...patch }));
    setError('');
    setJustSaved(false);
  }
  /** key: an area's index, or 'all' for the All India rule. */
  function changeRule(key, patch) {
    if (key === ALL) change({ everywhere: { ...settings.everywhere, ...patch } });
    else change({ areas: settings.areas.map((a, i) => (i === key ? { ...a, ...patch } : a)) });
  }
  /** Opens one area (or none). An area left without a state or pincode goes away. */
  function openArea(key) {
    const kept = settings.areas.filter((a, i) => a.places.length || i === key);
    if (kept.length !== settings.areas.length) {
      const target = typeof key === 'number' ? settings.areas[key] : null;
      setSettings((s) => ({ ...s, areas: kept }));
      setOpen(target ? kept.indexOf(target) : key);
      return;
    }
    setOpen(key);
  }
  function addArea() {
    const kept = settings.areas.filter((a) => a.places.length);
    change({ areas: [...kept, { ...NEW_AREA, places: [] }] });
    setOpen(kept.length);
  }
  function removeArea(i) {
    change({ areas: settings.areas.filter((_, x) => x !== i) });
    setOpen(null);
  }
  function toggleDay(d) {
    const next = settings.daysOff.includes(d) ? settings.daysOff.filter((x) => x !== d) : [...settings.daysOff, d].sort((a, b) => a - b);
    if (next.length < 7) change({ daysOff: next }); // at least one working day
  }
  function discard() {
    setSettings(clone(saved));
    setOpen(null);
    setError('');
  }
  async function save() {
    setSaving(true);
    setError('');
    try {
      const d = await apiSend(`${base}/config`, 'PUT', { settings: forServer(settings) });
      setSettings(d.settings);
      setSaved(clone(d.settings));
      setOpen(null);
      setJustSaved(true);
    } catch (e) {
      setError(e.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const usedElsewhere = (key) => new Set(settings.areas.flatMap((a, i) => (i === key ? [] : a.places)));
  const rows = [[ALL, null, settings.everywhere], ...settings.areas.map((a, i) => [i, a, a])];
  const picker = (key, a, onDone) => (
    <PlacePicker places={a.places} states={states} usedElsewhere={usedElsewhere(key)} onDone={onDone}
      onChange={(places) => changeRule(key, { places })} />
  );
  const addButton = settings.areas.length < limits.maxAreas ? (
    <div className="pcx-add"><button type="button" className="pcx-link" onClick={addArea}>Add states or pincodes</button></div>
  ) : null;

  const table = (
    <>
      <table className="pcx-table">
        <colgroup><col /><col style={{ width: 96 }} /><col style={{ width: 136 }} /><col style={{ width: 88 }} /><col style={{ width: 52 }} /></colgroup>
        <thead><tr><th scope="col">Delivery area</th><th scope="col">Days</th><th scope="col">Cash on Delivery</th><th scope="col">Deliver</th><td /></tr></thead>
        <tbody>
          {rows.map(([key, a, r]) => {
            const name = areaName(a);
            return (
              <tr key={key}>
                <td>
                  {a === null ? <span className="pcx-area">{name}</span> : open === key ? picker(key, a, () => openArea(null))
                    : <button type="button" className="pcx-area" title={name} onClick={() => openArea(key)}>{name}</button>}
                </td>
                <td><DaysInput value={r.days} max={limits.maxDays} disabled={!r.deliver} label={`Days to deliver, ${name}`} onChange={(days) => changeRule(key, { days })} /></td>
                <td><input type="checkbox" aria-label={`Cash on Delivery, ${name}`} checked={r.deliver && r.cod} disabled={!r.deliver} onChange={(e) => changeRule(key, { cod: e.target.checked })} /></td>
                <td><input type="checkbox" aria-label={`Deliver, ${name}`} checked={r.deliver} onChange={(e) => changeRule(key, { deliver: e.target.checked })} /></td>
                <td>{a === null ? null : <button type="button" className="pcx-x" aria-label={`Remove ${name}`} onClick={() => removeArea(key)}>×</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {addButton}
    </>
  );

  const list = (
    <div className="pcx-list">
      <h2 className="pcx-h pcx-listh">Delivery areas</h2>
      {rows.map(([key, a, r]) => (
        <div key={key} className="pcx-item">
          <button type="button" className="pcx-line" aria-expanded={open === key} onClick={() => openArea(open === key ? null : key)}>
            <span>{areaName(a)}</span><span>{areaSummary(r)}</span>
          </button>
          {open === key ? (
            <div className="pcx-form">
              {a === null ? null : picker(key, a)}
              <div className="pcx-between"><span className="pcx-h">Deliver here</span><Switch label="Deliver here" checked={r.deliver} onChange={(deliver) => changeRule(key, { deliver })} /></div>
              {r.deliver ? (
                <>
                  <div className="pcx-between"><span className="pcx-h">Days to deliver</span><DaysInput value={r.days} max={limits.maxDays} label="Days to deliver" onChange={(days) => changeRule(key, { days })} /></div>
                  <div className="pcx-between"><span className="pcx-h">Cash on Delivery</span><Switch label="Cash on Delivery" checked={r.cod} onChange={(cod) => changeRule(key, { cod })} /></div>
                </>
              ) : null}
              {a === null ? null : <button type="button" className="pcx-link pcx-remove" onClick={() => removeArea(key)}>Remove</button>}
            </div>
          ) : null}
        </div>
      ))}
      {addButton}
    </div>
  );

  const hours = [];
  for (let h = limits.cutoffMin; h <= limits.cutoffMax; h += 1) hours.push(h);
  const blockUrl = addProductBlockUrl(shop, 'pincode-checker');

  return (
    <div className={`pcx ${wide ? 'is-wide' : 'is-phone'}`}>
      <InlineStyle css={CSS} />
      <header className="pcx-head">
        <h1>Pincode checker</h1>
        {blockUrl ? <a className="pcx-btn" href={blockUrl} target="_blank" rel="noreferrer">Add to product page</a> : null}
      </header>
      <div className={wide && settings.enabled ? 'pcx-cols' : undefined}>
        <section className="pcx-card" aria-label="Pincode checker settings">
          <div className="pcx-sec pcx-between">
            <span className="pcx-h">Show on product pages</span>
            <Switch label="Show on product pages" checked={settings.enabled} onChange={(enabled) => change({ enabled })} />
          </div>
          {settings.enabled ? (
            <>
              {wide ? table : list}
              <div className={`pcx-sec ${wide ? 'pcx-between' : ''}`} role="group" aria-label="Days off">
                <span className="pcx-h">Days off</span>
                <div className="pcx-week">
                  {WEEK.map(([d, label]) => (
                    <label key={d}><span>{label}</span><input type="checkbox" checked={settings.daysOff.includes(d)} onChange={() => toggleDay(d)} /></label>
                  ))}
                </div>
              </div>
              <div className="pcx-sec pcx-between">
                <label className="pcx-h" htmlFor="pcx-cutoff">Same-day dispatch until</label>
                <select id="pcx-cutoff" className="pcx-in" value={settings.cutoffHour} onChange={(e) => change({ cutoffHour: Number(e.target.value) })}>
                  {hours.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
                </select>
              </div>
            </>
          ) : null}
          {error ? <p className="pcx-err pcx-sec" role="alert">{error}</p> : null}
          <div className="pcx-foot">
            <span>{dirty ? <button type="button" className="pcx-btn" onClick={discard} disabled={saving}>Discard</button> : null}</span>
            <button type="button" className="pcx-btn pcx-pri" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : justSaved && !dirty ? 'Saved' : 'Save'}</button>
          </div>
        </section>
        {wide && settings.enabled ? <LivePreview shop={shop} settings={settings} /> : null}
      </div>
    </div>
  );
}

const CSS = `
.pcx{max-width:1200px;margin:0 auto;padding:20px 20px 48px;color:#303030;font:14px/1.4 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.pcx *{box-sizing:border-box}
.pcx button,.pcx input,.pcx select{font:inherit;color:inherit}
.pcx input[type=checkbox]{accent-color:#303030}
.pcx-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
.pcx-head h1{margin:0;font-size:20px;font-weight:650;line-height:1.3}
.pcx-card{background:#fff;border:1px solid #E3E3E3;border-radius:12px}
.pcx-cols{display:grid;gap:20px;align-items:start}
@media(min-width:1000px){.pcx-cols{grid-template-columns:minmax(0,1fr) 340px}}
.pcx-sec{padding:14px 20px;border-bottom:1px solid #EBEBEB}
.pcx-between{display:flex;align-items:center;justify-content:space-between;gap:16px}
.pcx-h{margin:0;font-size:14px;font-weight:650;line-height:1.4}
.pcx-foot{display:flex;align-items:center;justify-content:space-between;padding:14px 20px;min-height:62px}
.pcx .pcx-btn{display:inline-flex;align-items:center;justify-content:center;height:34px;padding:0 14px;border:1px solid #BABABA;border-radius:8px;background:#fff;color:#303030;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap;cursor:pointer}
.pcx .pcx-pri{background:#303030;border-color:#303030;color:#fff}
.pcx .pcx-pri:disabled{background:#D4D4D4;border-color:#D4D4D4;color:#fff;cursor:default}
.pcx .pcx-link{padding:0;border:0;background:none;color:#005BD3;font-size:13px;font-weight:600;cursor:pointer}
.pcx .pcx-remove{justify-self:start;color:#B42318}
.pcx-btn:focus-visible,.pcx-link:focus-visible,.pcx-area:focus-visible,.pcx-x:focus-visible,.pcx-line:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.pcx-err{margin:0;color:#B42318;font-size:13px}
.pcx-sw{position:relative;display:inline-block;flex:none;width:40px;height:22px}
.pcx-sw input{position:absolute;inset:0;z-index:1;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.pcx-sw i{position:absolute;inset:0;border-radius:99px;background:#C9C9C9;transition:background .15s}
.pcx-sw i::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s}
.pcx-sw input:checked+i{background:#29845A}
.pcx-sw input:checked+i::after{transform:translateX(18px)}
.pcx-sw input:focus-visible+i{outline:2px solid #005BD3;outline-offset:2px}
.pcx-in{height:34px;padding:0 10px;border:1px solid #8A8A8A;border-radius:8px;background:#fff}
.pcx-in:focus{outline:2px solid #005BD3}
.pcx-in:disabled{border-color:#E3E3E3}
.pcx-days{width:58px;text-align:center}
.pcx-table{width:100%;border-collapse:collapse;table-layout:fixed}
.pcx-table th{padding:12px 0 8px;font-size:13px;font-weight:500;color:#616161;text-align:center}
.pcx-table tbody td{height:49px;padding:7px 0;border-top:1px solid #EBEBEB;text-align:center}
.pcx-table th:first-child,.pcx-table tbody td:first-child{padding-left:20px;padding-right:16px;text-align:left}
.pcx-table input[type=checkbox]{width:17px;height:17px;margin:0;vertical-align:middle;cursor:pointer}
.pcx-area{display:block;width:100%;padding:6px 0;border:0;border-radius:4px;background:none;font-weight:500;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.pcx-area{cursor:pointer}
button.pcx-area:hover{text-decoration:underline}
.pcx .pcx-x{width:30px;height:30px;border:0;border-radius:8px;background:none;color:#616161;font-size:18px;line-height:1;cursor:pointer}
.pcx .pcx-x:hover{background:#F1F1F1}
.pcx-add{padding:12px 20px 14px;border-top:1px solid #EBEBEB;border-bottom:1px solid #EBEBEB}
.pcx-pick{position:relative}
.pcx-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:36px;padding:4px 8px;border:1px solid #8A8A8A;border-radius:8px;background:#fff;cursor:text}
.pcx-chips:focus-within{outline:2px solid #005BD3}
.pcx-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 8px;border-radius:6px;background:#EBEBEB;font-size:13px}
.pcx-more{padding-right:8px}
.pcx .pcx-chip button{padding:0 4px;border:0;background:none;color:#616161;cursor:pointer}
.pcx-chips input{flex:1;min-width:48px;height:26px;padding:0;border:0;outline:0;background:none}
.pcx-sug{position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:10;overflow:hidden;border:1px solid #E3E3E3;border-radius:8px;background:#fff;box-shadow:0 6px 20px rgba(0,0,0,.14)}
.pcx-sug button{display:block;width:100%;padding:8px 12px;border:0;background:#fff;text-align:left;cursor:pointer}
.pcx-sug button:hover,.pcx-sug button.is-hot{background:#F1F1F1}
.pcx-pick .pcx-err{margin-top:6px}
.pcx-week{display:flex;gap:16px}
.pcx-week label{display:flex;flex-direction:row-reverse;align-items:center;gap:6px;cursor:pointer}
.pcx-week input{width:17px;height:17px;margin:0}
.pcx-side{padding:20px}
.pcx-shop{margin-top:14px;color:#1A1A1A}
.pcx-shop label{display:block;margin-bottom:8px;font-weight:600}
.pcx-field{display:flex;align-items:center;gap:10px;height:46px;padding:0 14px;border:1px solid #D4D4D4;border-radius:8px}
.pcx-field:focus-within{border-color:#1A1A1A}
.pcx-field svg{flex:none;color:#555}
.pcx-field input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;background:none;font-size:16px;letter-spacing:.02em}
.pcx-field input::placeholder{color:#767676;letter-spacing:0}
.pcx-city{max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#555}
.pcx-out{display:grid;gap:8px;margin-top:12px}
.pcx-out:empty{display:none}
.pcx-row{display:flex;align-items:center;gap:10px}
.pcx-row svg{flex:none}
.pcx-yes svg{color:#15803D}
.pcx-no svg{color:#6B6B6B}
.pcx-bad{color:#B42318}
.pcx.is-phone{padding:16px 12px 32px}
.is-phone .pcx-sec,.is-phone .pcx-foot{padding:14px 16px}
.is-phone .pcx-btn{height:40px;font-size:14px}
.is-phone .pcx-in{height:40px;font-size:16px}
.is-phone .pcx-chips input{font-size:16px}
.is-phone .pcx-listh{padding:14px 16px}
.is-phone .pcx-item{border-top:1px solid #EBEBEB}
.pcx .pcx-line{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:13px 16px;border:0;background:none;text-align:left;cursor:pointer}
.pcx-line span:first-child{overflow:hidden;font-weight:500;text-overflow:ellipsis;white-space:nowrap}
.pcx-line span:last-child{flex:none;color:#616161;white-space:nowrap}
.pcx-form{display:grid;gap:14px;padding:2px 16px 16px}
.is-phone .pcx-add{padding:13px 16px}
.is-phone .pcx-week{justify-content:space-between;gap:0;margin-top:12px}
.is-phone .pcx-week label{flex-direction:column;gap:6px;font-size:13px}
.is-phone .pcx-week input{width:20px;height:20px}
`;
