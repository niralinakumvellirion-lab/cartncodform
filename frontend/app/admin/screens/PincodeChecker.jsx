'use client';

/**
 * Pincode checker settings (phase 130, approved preview docs/previews/pincode-checker-preview.html).
 * One list of delivery areas: All India first, then exceptions by state or pincode, each with its days,
 * Cash on Delivery and deliver on or off. Desktop is a table edited in place next to a live preview; a
 * phone gets one line per area that opens in place (phase 191: the Automation page's look). Rules, dates and checks are in
 * backend/utils/pincodeChecker.js: the preview asks the backend, nothing is worked out here.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import { useMoney } from '../components/money';
import { Button, Empty, Icon as LookIcon, Loading, Note, Page, Section, Side, Switch } from '../look';
import { AddToPage, Line, OnStore, SaveFoot, ShopPage, WidgetStyle, useStoreFace } from './widgetParts';

const WEEK = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const NEW_AREA = { places: [], days: 5, cod: true, deliver: true };
const CHIPS_SHOWN = 30;
const NAME = 'Pincode checker';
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

/** Whole days, 1 to max. The box may be empty while typing; leaving it puts the last good number back. */
function DaysInput({ value, onChange, max, disabled, label }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  return (
    <input
      className="lo-i pcx-days"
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
            <button type="button" aria-label={`Remove ${p}`} onClick={() => onChange(places.filter((x) => x !== p))}><LookIcon name="close" /></button>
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
      {error ? <p className="lo-er" role="alert">{error}</p> : null}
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
function LivePreview({ shop, settings, store, product, price }) {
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
    <section className="pcx-pv" aria-label="Preview">
      <ShopPage name={store.name} product={product} price={price}>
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
      </ShopPage>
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
  const [justOn, setJustOn] = useState(false); // turned on in this visit: say where to put it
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
  const store = useStoreFace(shop);
  const product = useStoreProduct(shop);
  const money = useMoney();

  if (loadError) return <Page title={NAME}><Note bad action={<Button kind="l" small onClick={load}>Try again</Button>}>{loadError}</Note></Page>;
  if (!settings) return <Page title={NAME}><Loading /></Page>;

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
  async function save(next = settings) {
    setSaving(true);
    setError('');
    try {
      const d = await apiSend(`${base}/config`, 'PUT', { settings: forServer(next) });
      setJustOn(!!d.settings.enabled && (justOn || !saved.enabled));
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
    <div className="pcx-add"><Button kind="l" small onClick={addArea}>Add states or pincodes</Button></div>
  ) : null;

  const table = (
    <>
      <table className="lo-t pcx-t">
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
                <td><Switch label={`Cash on Delivery, ${name}`} on={r.deliver && r.cod} disabled={!r.deliver} onChange={(cod) => changeRule(key, { cod })} /></td>
                <td><Switch label={`Deliver, ${name}`} on={r.deliver} onChange={(deliver) => changeRule(key, { deliver })} /></td>
                <td>{a === null ? null : <button type="button" className="lo-xx" aria-label={`Remove ${name}`} onClick={() => removeArea(key)}><LookIcon name="bin" /></button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {addButton}
    </>
  );

  const list = (
    <>
      <ul className="pcx-l" aria-label="Delivery areas">
        {rows.map(([key, a, r]) => (
          <li key={key} className={`lo-ro${open === key ? ' is-now' : ''}`}>
            <button type="button" className="lo-rw pcx-line" aria-expanded={open === key} onClick={() => openArea(open === key ? null : key)}>
              <span className="lo-nm">{areaName(a)}</span><span className="lo-co">{areaSummary(r)}</span>
            </button>
            {open === key ? (
              <div className="pcx-form">
                {a === null ? null : picker(key, a)}
                <Line name="Deliver here"><Switch label="Deliver here" on={r.deliver} onChange={(deliver) => changeRule(key, { deliver })} /></Line>
                {r.deliver ? (
                  <>
                    <Line name="Days to deliver"><DaysInput value={r.days} max={limits.maxDays} label="Days to deliver" onChange={(days) => changeRule(key, { days })} /></Line>
                    <Line name="Cash on Delivery"><Switch label="Cash on Delivery" on={r.cod} onChange={(cod) => changeRule(key, { cod })} /></Line>
                  </>
                ) : null}
                {a === null ? null : <div><Button kind="l" small onClick={() => removeArea(key)}>Remove</Button></div>}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {addButton}
    </>
  );

  const hours = [];
  for (let h = limits.cutoffMin; h <= limits.cutoffMax; h += 1) hours.push(h);
  const blockUrl = addProductBlockUrl(shop, 'pincode-checker');
  const on = settings.enabled;

  return (
    <Page
      title={NAME}
      beside={!dirty && justSaved ? <span className="lo-ch is-ok" role="status">Saved</span> : null}
      right={<OnStore name={NAME} on={on} disabled={saving} onChange={(enabled) => save({ ...settings, enabled })} />}
      note={on && justOn && blockUrl ? <AddToPage href={blockUrl} what="the pincode checker" where="Put it above Add to cart" quiet={dirty} /> : null}
      side={wide ? (
        <Side auto><LivePreview shop={shop} settings={settings} store={store} product={product} price={money((product && product.price) || 999)} /></Side>
      ) : null}
    >
      <WidgetStyle />
      <InlineStyle css={CSS} />
      {on ? (
        <>
          {wide ? table : list}
          <Section>
            <div className="wg-li pcx-off" role="group" aria-label="Days off">
              <span>Days off</span>
              <div className="pcx-week">
                {WEEK.map(([d, label]) => (
                  <label key={d} className="lo-rd"><input type="checkbox" checked={settings.daysOff.includes(d)} onChange={() => toggleDay(d)} /><span>{label}</span></label>
                ))}
              </div>
            </div>
            <Line name={<label htmlFor="pcx-cutoff">Same-day dispatch until</label>}>
              <select id="pcx-cutoff" className="lo-i pcx-cut" value={settings.cutoffHour} onChange={(e) => change({ cutoffHour: Number(e.target.value) })}>
                {hours.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </select>
            </Line>
          </Section>
          {blockUrl && !justOn ? <Section><Line name="On your product page"><Button kind="l" small href={blockUrl} external>Add to product page</Button></Line></Section> : null}
        </>
      ) : <Empty title="Pincode checker is off">Shoppers type their pincode on the product page and see the delivery date, and whether they can pay cash on delivery.</Empty>}
      <SaveFoot dirty={dirty} saving={saving} error={error} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

const CSS = `
.pcx-t{table-layout:fixed}.pcx-t th:nth-child(2){width:88px}.pcx-t th:nth-child(3){width:140px}.pcx-t th:nth-child(4){width:84px}.pcx-t thead td{width:58px;border:0;height:auto}.pcx-t td:last-child{padding-right:12px}.pcx-t tbody tr:first-child td{border-top:0}
.pcx-t .lo-sw{display:block}.pcx-t .lo-xx .lo-ic{width:17px;height:17px}
.lo-i.pcx-days{width:58px;height:36px;padding:0;text-align:center}.lo-i.pcx-days:disabled{border-color:#EFEDE9;background:#FAFAF9}
.pcx-area{display:block;width:100%;padding:8px 0;font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}button.pcx-area:hover{text-decoration:underline;text-underline-offset:3px}
.pcx-add{padding:12px 12px 18px;border-top:1px solid #EFEDE9}.pcx-add+.lo-se{border-top:1px solid #EFEDE9}
.pcx-pick{position:relative}.pcx-pick>.lo-er{margin-top:6px;font-weight:400}
.pcx-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:40px;padding:5px 8px;border:1px solid #D6D3CE;border-radius:12px;background:#fff;cursor:text}.pcx-chips:focus-within{outline:2px solid var(--ac);outline-offset:1px}
.pcx-chip{display:inline-flex;align-items:center;gap:2px;height:28px;padding:0 4px 0 10px;border-radius:99px;background:#F1F0ED;font-size:13.5px;font-weight:500;color:#1C1917;white-space:nowrap}.pcx-more{padding-right:10px}.pcx-chip button{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;color:#57534E}.pcx-chip .lo-ic{width:13px;height:13px}
.pcx-chips input{flex:1;min-width:120px;height:28px;padding:0 4px;border:0;outline:0;background:none;font-weight:400}
.lo-b:has(.pcx-sug){overflow:visible!important}.lo-b:has(.pcx-sug) .lo-foot::after{display:none}.pcx-sug{position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:10;overflow:hidden;padding:5px;border-radius:14px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.1),0 18px 36px -12px rgba(28,25,23,.28)}.pcx-sug button{display:block;width:100%;padding:8px 12px;border-radius:9px;font-weight:500;color:#1C1917}.pcx-sug button:hover,.pcx-sug button.is-hot{background:#F1F0ED}
.pcx-week{display:flex;gap:18px}.pcx-week .lo-rd{gap:7px}.lo-i.pcx-cut{width:140px}
.pcx-l>li+li{border-top:1px solid #F3F1EE}.pcx-l>.is-now,.pcx-l>.is-now+li{border-color:transparent}.pcx-line{width:100%}.pcx-form{padding:4px 10px 12px 8px}.pcx-form>.pcx-pick{margin-bottom:12px}.pcx-form>div:last-child{margin-top:10px}.pcx-form .lo-i.pcx-days{height:40px}
.pcx-pv{display:contents}.pcx-shop{margin-top:14px;color:#1A1A1A}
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
@media (max-width:1619px){.pcx-off{display:block;padding-bottom:6px}.pcx-week{flex-wrap:wrap;gap:10px 16px;margin-top:10px}.pcx-t th:nth-child(2){width:76px}.pcx-t th:nth-child(3){width:124px}.pcx-t th:nth-child(4){width:64px}.pcx-t thead td{width:46px}}
@media (max-width:759px){.pcx-week{flex-wrap:nowrap;justify-content:space-between;gap:0}.pcx-week .lo-rd{flex-direction:column-reverse;align-items:center;gap:6px}.pcx-week .lo-rd input{width:22px;height:22px;margin:0}.pcx-chips input{font-size:16px}.pcx-add{padding:12px 10px 16px}}
`;
