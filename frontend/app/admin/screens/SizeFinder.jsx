'use client';

import InlineStyle from '../../components/InlineStyle';
import { useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { seenLabel } from '../components/CodButtonSetup';
import ThemeBlockSetup from '../components/ThemeBlockSetup';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import SizeFinderPreview, { ADVISOR_TEXT_DEFAULTS, ADVISOR_TEXT_MAX, ADVISOR_OPTION_DEFAULTS } from './SizeFinderPreview';
import StoreTypePicker, { StoreTypeCard, NotNeededCard } from './StoreTypePicker';
import TryOnPictures from './TryOnPictures';

const CM_PER_IN = 2.54;
const CLOTHING_CAPTION = '3 quick questions · takes 20 seconds';
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
export const AREAS = [
  { key: 'chest', label: 'Chest' },
  { key: 'waist', label: 'Waist' },
  { key: 'length', label: 'Length' },
];

// Show a cm value in the chosen unit (1 decimal for inches), and back.
// Phase 41 — a Free Size lehenga / chaniya choli as a starting row (cm): 40" bust, 28–42" waist, 42" length, 4 m flare.
export const LEHENGA_FREE_SIZE = { size: 'Free Size', bust: 101.6, waistMin: 71.1, waistMax: 106.7, hips: 0, length: 106.7, flare: 4, semiStitched: true };

export function toUnit(cm, unit) {
  const n = Number(cm) || 0;
  if (!n) return '';
  return unit === 'in' ? String(Math.round((n / CM_PER_IN) * 10) / 10) : String(n);
}
export function fromUnit(value, unit) {
  if (value === '' || value == null) return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return unit === 'in' ? Math.round(n * CM_PER_IN * 10) / 10 : n;
}

/**
 * Zoom for the pinned preview so ALL of it fits on screen (16px gap top and bottom): 1 when it
 * already fits, smaller when it is taller than the screen, never below 0.85 (text stays readable). The preview then stays
 * fixed while the settings scroll — no scrolling of its own.
 */
export function fitScale(previewHeight, viewportHeight) {
  const avail = viewportHeight - 32;
  if (!(previewHeight > 0) || previewHeight <= avail) return 1;
  return Math.max(0.85, Math.round((avail / previewHeight) * 1000) / 1000);
}

/**
 * "Find my size" settings: on/off, which products, button text and colour, unit, and the
 * Women / Men size charts (body measurements, stored in cm).
 */
export default function SizeFinderScreen({ shop }) {
  const [seenAt, setSeenAt] = useState(null); // phase 158: the block was seen on the store
  const [settings, setSettings] = useState(null);
  // From the backend with the settings: search words per store type, and each measure type's words/ranges.
  const [meta, setMeta] = useState({ storeTypes: [], measureTypes: {}, babyType: null });
  const [choosing, setChoosing] = useState(false); // the store-type search is open
  const [lastQuery, setLastQuery] = useState('');
  const [gender, setGender] = useState('women');
  const [previewView, setPreviewView] = useState(5);
  // The section open on the left ('' = none): chart · button · features · live.
  const [tab, setTab] = useState('');
  const [pmode, setPmode] = useState('result'); // the preview shows the button, the questions or the result
  const [wordsOpen, setWordsOpen] = useState(false); // "Shopper text" fields shown
  const [savedJson, setSavedJson] = useState(''); // the settings as last loaded / saved, to spot unsaved changes
  const [otherOpen, setOtherOpen] = useState(''); // the "Other products" chart that is open for editing
  const [highlight, setHighlight] = useState(null); // { key, label } of the field being edited
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const fitRef = useRef(null);
  const layoutRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  const loaded = settings !== null;
  const enabled = !!(settings && settings.enabled);

  // Keep the whole preview on screen and still (see fitScale). offsetHeight ignores the CSS zoom,
  // so it is the preview's natural height even while scaled.
  useEffect(() => {
    const el = fitRef.current;
    if (!el || typeof window === 'undefined') return undefined;
    const update = () => {
      const height = el.offsetHeight;
      // Space the page has below our layout (Shopify reserves room for its Sidekick bar). The pinned
      // preview cannot go lower than the layout's end, so it must also fit above that space.
      const layout = layoutRef.current;
      const below = layout
        ? Math.max(0, document.documentElement.scrollHeight - (layout.getBoundingClientRect().bottom + window.scrollY))
        : 0;
      const scale = fitScale(height, window.innerHeight - below);
      setFit((f) => (f.scale === scale && f.height === height ? f : { scale, height }));
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [loaded, enabled]); // the preview only exists while Find my size is on

  useEffect(() => {
    if (!shop) return;
    apiGet(`/api/size-finder/${shop}/config`)
      .then((d) => {
        setSettings(d.settings);
        setSavedJson(JSON.stringify(d.settings));
        setSeenAt(d.seenAt || null);
        setMeta({ storeTypes: d.storeTypes || [], measureTypes: d.measureTypes || {}, babyType: d.babyType || null, productWords: d.productWords || {}, kindNames: d.kindNames || {} });
      })
      .catch((e) => setLoadError(e.message || 'Could not load the size finder settings'));
  }, [shop]);

  if (loadError) return <p style={ui.error} role="alert">{loadError}</p>;
  if (!settings) return <p style={ui.muted}>Loading…</p>;

  const unit = settings.unit;
  const rows = settings.charts[gender] || [];
  // Settings saved before store types existed have none → clothing.
  const storeType = settings.storeType === undefined ? 'clothing' : settings.storeType;
  const typeInfo = meta.storeTypes.find((t) => t.id === storeType) || null;
  // "Other products" being edited (e.g. Shoes in a clothing store): every step, chart and the preview follow it
  // until the seller goes back. Button, features and words are shared by all products.
  const editKind = otherOpen && otherOpen !== storeType && meta.measureTypes[otherOpen] ? otherOpen : '';
  const vt = editKind || storeType; // the kind on screen
  const kindName = (t) => (meta.kindNames && meta.kindNames[t]) || t;
  const measure = meta.measureTypes[vt] || null; // shoes / rings / bangles
  const isOn = storeType !== '' && storeType !== 'none';
  const showPicker = storeType === '' || choosing;
  const measureRows = (measure && settings.measureCharts && settings.measureCharts[vt]) || [];
  // Baby & kids clothes: length + weight (or age) → a size; its own 3-column chart.
  const baby = vt === 'baby' ? meta.babyType : null;
  const babyRows = (baby && settings.babyChart) || [];
  const twoStep = !!(measure || baby); // Measure → Result, instead of the 4-step avatar flow
  // Shoes / rings / bangles other than the store's own type: those products still get their own finder.
  const otherKinds = Object.keys(meta.measureTypes).filter((t) => t !== storeType);
  // The live preview shows the kind on screen, on every step.
  const pv = { type: vt, measure, chart: measureRows, baby, subject: editKind ? `${kindName(editKind).toLowerCase()} products` : '' };
  function toggleOther(t) {
    setOtherOpen(t);
    setHighlight(null);
    // Opening a kind shows its result; going back shows the store's own result screen.
    const ownTwoStep = !!(meta.measureTypes[storeType] || storeType === 'baby');
    setPreviewView(t || ownTwoStep ? 2 : 5);
    setPmode('result');
  }
  // Preview screens: clothing 1–5; measure and baby types 1 Measure · 2 Result.
  const mv = (v) => (twoStep ? (v >= 4 ? 2 : 1) : v);

  function pickType(id, query) {
    const first = storeType === '';
    // The caption follows the kind of store while the seller hasn't written their own.
    const babyCaption = meta.babyType ? meta.babyType.caption : null;
    const captions = [CLOTHING_CAPTION, babyCaption, ...Object.values(meta.measureTypes).map((m) => m.caption)].filter(Boolean);
    const nextCaption = meta.measureTypes[id] ? meta.measureTypes[id].caption : id === 'baby' && babyCaption ? babyCaption : CLOTHING_CAPTION;
    setSettings((s) => ({
      ...s,
      storeType: id,
      enabled: id === 'none' ? false : (first ? true : s.enabled),
      cardText: !s.cardText || captions.includes(s.cardText) ? nextCaption : s.cardText,
    }));
    setChoosing(false);
    setOtherOpen(''); // a new store type starts on its own settings
    setLastQuery(query || '');
    setMessage('');
    setPreviewView(meta.measureTypes[id] || id === 'baby' ? 2 : 5);
    setPmode('result');
    setHighlight(null);
  }
  function setBabyRows(next) {
    setSettings((s) => ({ ...s, babyChart: next }));
    setMessage('');
  }
  function setMeasureRows(next) {
    setChartRows(vt, next);
  }
  function setChartRows(type, next) {
    setSettings((s) => ({ ...s, measureCharts: { ...(s.measureCharts || {}), [type]: next } }));
    setMessage('');
  }

  // One measure chart (shoes / rings / bangles) as an editable table: the store's own chart, and the charts
  // used by other products in the store. prefix ('' or e.g. 'Rings') keeps each table's field names apart.
  function measureTable(m, list, onRows, label, prefix) {
    const row = (i) => (prefix ? `${prefix} row ${i + 1}` : `Row ${i + 1}`);
    const hl = prefix ? {} : { 'data-hl': 'chart', 'data-hl-label': 'Size chart' }; // only the own chart drives the preview
    return (
      <>
        <table style={ui.table} aria-label={label} {...hl}>
          <thead>
            <tr>
              <th style={ui.th}>Size</th>
              <th style={ui.th}>{m.value} ({m.unit})</th>
              <th style={ui.th} />
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={i}>
                <td style={ui.td}>
                  <input value={r.size} maxLength={10} onChange={(e) => onRows(list.map((x, idx) => (idx === i ? { ...x, size: e.target.value } : x)))} style={ui.cell} aria-label={`${row(i)} size`} />
                </td>
                <td style={ui.td}>
                  <input
                    type="number"
                    step={m.step}
                    min={m.min}
                    max={m.max}
                    value={r.value === '' || r.value == null ? '' : r.value}
                    onChange={(e) => onRows(list.map((x, idx) => (idx === i ? { ...x, value: e.target.value === '' ? '' : Number(e.target.value) } : x)))}
                    style={{ ...ui.cell, maxWidth: 150 }}
                    aria-label={`${row(i)} ${m.value}`}
                  />
                </td>
                <td style={ui.td}>
                  <button type="button" onClick={() => onRows(list.filter((_, idx) => idx !== i))} style={ui.remove} aria-label={`Remove ${row(i).toLowerCase().replace(/^row/, 'row')}`}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length < 30 && (
          <button type="button" style={ui.add} {...hl} onClick={() => onRows([...list, { size: '', value: '' }])}>
            + Add a size
          </button>
        )}
      </>
    );
  }

  // Lehenga / chaniya choli chart (phase 41): bust, waist range (drawstring), hips, chaniya length, flare, semi-stitched.
  function setLehengaRows(next) {
    setSettings((s) => ({ ...s, lehengaChart: next }));
    setMessage('');
  }
  // One card per size (phase 43): big labelled boxes with their unit, the waist as one "from – to" range, and a
  // line saying what shoppers will see. Same data as before.
  function lehengaTable(list) {
    const edit = (i, patch) => setLehengaRows(list.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
    const shown = (cm) => (cm ? toUnit(cm, unit) : '');
    const u = unit === 'in' ? '″' : ' cm';
    const nice = (cm) => (cm ? `${Math.round(Number(toUnit(cm, unit)))}${u}` : '');
    const num = (r, i, key, label, opts = {}) => (
      <label className="sf-lh-field">
        <span className="sf-lh-label">{label}{opts.optional ? <em> optional</em> : null}</span>
        <span className="sf-lh-input">
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            value={opts.metres ? (r[key] || '') : shown(r[key])}
            placeholder={opts.placeholder || ''}
            onChange={(e) => {
              const v = e.target.value;
              edit(i, { [key]: v === '' ? 0 : opts.metres ? Number(v) : fromUnit(v, unit) });
            }}
            aria-label={`Lehenga row ${i + 1} ${opts.aria || label.toLowerCase()}`}
          />
          <span className="sf-lh-unit">{opts.metres ? 'm' : unit}</span>
        </span>
      </label>
    );
    return (
      <>
        <div className="sf-lh-unitrow">
          <span className="sf-help">Measurements in</span>
          <span style={ui.seg} role="group" aria-label="Lehenga unit">
            {['in', 'cm'].map((x) => (
              <button key={x} type="button" aria-pressed={unit === x} onClick={() => set({ unit: x })} style={unit === x ? ui.segOn : ui.segOff}>
                {x === 'in' ? 'inches' : 'cm'}
              </button>
            ))}
          </span>
        </div>
        <div className="sf-lh-list" aria-label="Lehenga / Chaniya choli size chart">
          {list.map((r, i) => {
            const summary = [
              r.bust ? `bust up to ${nice(r.bust)}` : '',
              r.waistMin && r.waistMax ? `waist ${nice(r.waistMin)}–${nice(r.waistMax)}` : '',
              r.length ? `${nice(r.length)} long` : '',
              r.flare ? `${r.flare} m flare` : '',
            ].filter(Boolean).join(' · ');
            return (
              <div key={i} className="sf-lh-card">
                <div className="sf-lh-top">
                  <label className="sf-lh-field sf-lh-size">
                    <span className="sf-lh-label">Size name</span>
                    <input value={r.size} maxLength={12} placeholder="Free Size" onChange={(e) => edit(i, { size: e.target.value })} aria-label={`Lehenga row ${i + 1} size`} />
                  </label>
                  <button type="button" className="sf-lh-remove" onClick={() => setLehengaRows(list.filter((_, idx) => idx !== i))} aria-label={`Remove lehenga row ${i + 1}`}>Remove</button>
                </div>
                <div className="sf-lh-grid">
                  {num(r, i, 'bust', 'Blouse bust', { aria: 'blouse bust' })}
                  <div className="sf-lh-field sf-lh-wide">
                    <span className="sf-lh-label">Waist (drawstring range)</span>
                    <span className="sf-lh-range">
                      <span className="sf-lh-input">
                        <input type="number" inputMode="decimal" step="0.5" value={shown(r.waistMin)} placeholder="from"
                          onChange={(e) => edit(i, { waistMin: e.target.value === '' ? 0 : fromUnit(e.target.value, unit) })}
                          aria-label={`Lehenga row ${i + 1} waist from`} />
                      </span>
                      <span className="sf-lh-dash">to</span>
                      <span className="sf-lh-input">
                        <input type="number" inputMode="decimal" step="0.5" value={shown(r.waistMax)} placeholder="to"
                          onChange={(e) => edit(i, { waistMax: e.target.value === '' ? 0 : fromUnit(e.target.value, unit) })}
                          aria-label={`Lehenga row ${i + 1} waist to`} />
                        <span className="sf-lh-unit">{unit}</span>
                      </span>
                    </span>
                  </div>
                  {num(r, i, 'length', 'Chaniya length', { aria: 'chaniya length' })}
                  {num(r, i, 'hips', 'Hips', { optional: true, placeholder: '—', aria: 'hips' })}
                  {num(r, i, 'flare', 'Flare', { optional: true, metres: true, placeholder: '—', aria: 'flare' })}
                </div>
                <label className="sf-lh-check">
                  <input type="checkbox" checked={!!r.semiStitched} onChange={(e) => edit(i, { semiStitched: e.target.checked })} aria-label={`Lehenga row ${i + 1} semi-stitched blouse`} />
                  <span><b>Semi-stitched blouse</b> — the shopper can get it stitched to their bust</span>
                </label>
                {summary && <p className="sf-lh-summary"><span>Shoppers will see:</span> {r.size || 'This size'} fits {summary}</p>}
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!list.length && (
            <button type="button" style={ui.add} onClick={() => setLehengaRows([{ ...LEHENGA_FREE_SIZE }])}>
              + Add Free Size (semi-stitched)
            </button>
          )}
          {list.length < 12 && (
            <button type="button" style={ui.add} onClick={() => setLehengaRows([...list, { size: '', bust: 0, waistMin: 0, waistMax: 0, hips: 0, length: 0, flare: 0, semiStitched: false }])}>
              + Add a size
            </button>
          )}
        </div>
      </>
    );
  }

  function set(patch) {
    setSettings((s) => ({ ...s, ...patch }));
    setMessage('');
  }
  function setRows(next) {
    setSettings((s) => ({ ...s, charts: { ...s.charts, [gender]: next } }));
    setMessage('');
  }
  function editCell(i, key, value) {
    setRows(rows.map((r, idx) => (idx === i ? { ...r, [key]: key === 'size' ? value : fromUnit(value, unit) } : r)));
  }

  async function save() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const d = await apiSend(`/api/size-finder/${shop}/config`, 'PUT', { settings });
      setSettings(d.settings);
      setSavedJson(JSON.stringify(d.settings));
      setMessage('Saved');
    } catch (e) {
      setError(e.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  }

  // Unsaved changes: the settings differ from what was last loaded or saved.
  const dirty = savedJson !== '' && JSON.stringify(settings) !== savedJson;
  function discard() {
    setSettings(JSON.parse(savedJson));
    setError('');
    setMessage('');
  }

  // Clicking or typing anywhere in a section shows that section's preview on the right.
  // The field (data-hl) being edited is highlighted in the preview, which also jumps to its screen.
  function focusArea() {
    const pick = (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-hl]') : null;
      if (!el) { setHighlight(null); return; }
      const key = el.getAttribute('data-hl');
      setHighlight({ key, label: el.getAttribute('data-hl-label') || '' });
      if (BUTTON_KEYS.includes(key)) setPmode('button');
      else if (HL_VIEW[key]) showView(mv(HL_VIEW[key]));
    };
    return { onFocusCapture: pick, onMouseDownCapture: pick };
  }

  const texts = { ...ADVISOR_TEXT_DEFAULTS, ...(settings.texts || {}) };
  const options = { ...ADVISOR_OPTION_DEFAULTS, ...(settings.options || {}) };
  function setText(k, v) { set({ texts: { ...(settings.texts || {}), [k]: v } }); }
  function setOption(k, v) { set({ options: { ...options, [k]: v } }); }

  // ── Phase 48: one simple page — a setup checklist, four sections (one open at a time), one preview. ──
  const ownMeasureRows = (meta.measureTypes[storeType] && settings.measureCharts && settings.measureCharts[storeType]) || [];
  const ownCount = storeType === 'baby' ? (settings.babyChart || []).length : meta.measureTypes[storeType] ? ownMeasureRows.length
    : (settings.charts.women || []).length + (settings.charts.men || []).length;
  const lehengaCount = (settings.lehengaChart || []).length;
  const featuresOn = Object.keys(ADVISOR_OPTION_DEFAULTS).filter((k) => options[k]).length;
  const wordsChanged = Object.keys(ADVISOR_TEXT_DEFAULTS).filter((k) => settings.texts && typeof settings.texts[k] === 'string'
    && settings.texts[k].trim() && settings.texts[k].trim() !== ADVISOR_TEXT_DEFAULTS[k]).length;
  const STYLE_NAME = { filled: 'Filled', outline: 'Outline', soft: 'Soft' };
  const sizes = (n) => `${n} size${n === 1 ? '' : 's'}`;
  const ownName = storeType === 'clothing' ? 'Clothing' : (typeInfo && typeInfo.name) || kindName(storeType);
  const chartSummary = [
    ownCount ? `${ownName} · ${sizes(ownCount)}` : `${ownName} · no sizes yet`,
    lehengaCount && storeType !== 'lehenga' ? `Lehenga / Chaniya choli · ${sizes(lehengaCount)}` : '',
  ].filter(Boolean).join('   ·   ');
  const sections = [
    { id: 'chart', title: 'Size charts', icon: 'chart', summary: chartSummary },
    { id: 'button', title: 'Button and text', icon: 'card', summary: `“${settings.buttonText || 'Find my size'}” · ${STYLE_NAME[settings.buttonStyle || 'filled']} · ${cornerName(settings.buttonRadius)}${wordsChanged ? ' · shopper text edited' : ''}` },
    { id: 'features', title: 'Shopper extras', icon: 'spark', summary: `${featuresOn} of 4 extras on${!measure && !baby ? ' · try-on pictures' : ''}` },
    { id: 'live', title: 'Where it shows', icon: 'pin', summary: settings.productTag ? `Only products tagged “${settings.productTag}”` : 'All products that have sizes' },
  ];
  // The preview follows what the seller is doing: the button, the questions, or the result.
  const resultView = mv(5);
  function showView(v) {
    setPreviewView(v);
    setPmode(v === resultView ? 'result' : 'questions');
  }
  function openSection(id) {
    const next = tab === id ? '' : id;
    setTab(next);
    setHighlight(null);
    if (next === 'button' || next === 'live') setPmode('button');
    if (next === 'chart' || next === 'features') showView(resultView);
  }
  function openChart(key) {
    // 'own' = the store's own chart; a kind = that product type's chart (the preview follows it).
    const next = otherOpen === key ? '' : key;
    if (meta.measureTypes[next] && next !== storeType) toggleOther(next);
    else { setOtherOpen(next); setHighlight(null); }
    setPmode('result');
  }
  const previewShow = pmode === 'button' ? 'card' : 'advisor';

  // A feature the shopper sees, as a row with its switch.
  function featureTile(k, view, title, text, icon) {
    const on = options[k];
    const name = title.replace(/[“”]/g, '');
    return (
      <div key={k} className="sf-feature" data-hl={k} data-hl-label={name}>
        <span className="sf-featureicon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{FEATURE_ICONS[icon]}</svg>
        </span>
        <span className="sf-featurecopy"><span className="sf-featurename">{title}</span><span className="sf-help">{text}</span></span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`Show ${name}`}
          onClick={() => { setOption(k, !on); showView(mv(view)); }}
          style={{ ...ui.toggle, background: on ? '#29845A' : '#B5B5B5', flexShrink: 0 }}
        >
          <span style={{ ...ui.knob, transform: on ? 'translateX(14px)' : 'translateX(0)' }} />
        </button>
      </div>
    );
  }

  // Shopper text fields; focusing one shows that screen in the preview.
  function textField(label, k, view, hint) {
    return (
      <label key={k} style={ui.field} data-hl={k} data-hl-label={label}>{label}
        <input
          type="text"
          maxLength={ADVISOR_TEXT_MAX[k]}
          value={(settings.texts && settings.texts[k] != null) ? settings.texts[k] : ADVISOR_TEXT_DEFAULTS[k]}
          onChange={(e) => setText(k, e.target.value)}
          onFocus={() => showView(mv(view))}
          placeholder={ADVISOR_TEXT_DEFAULTS[k]}
          style={ui.input}
          aria-label={label}
        />
        {hint && <span style={{ ...ui.muted, margin: 0, fontWeight: 400 }}>{hint}</span>}
      </label>
    );
  }

  const resetWords = wordsChanged > 0 && (
    <button type="button" className="sf-reset" onClick={() => set({ texts: {} })}>Reset to default words</button>
  );

  // One row in the "Size charts" list: name, a plain line, its size count, and Edit / Done.
  function chartRow(key, name, line, count, emptyLabel, body) {
    const open = otherOpen === key;
    return (
      <div key={key} className={`sf-other${open ? ' is-open' : ''}`}>
        <button type="button" className="sf-otherhead" aria-expanded={open} aria-label={`${name} chart`} onClick={() => openChart(key)}>
          <span className="sf-othercopy">
            <span className="sf-othername">{name}</span>
            {line && <span className="sf-help">{line}</span>}
          </span>
          <span className={`sf-otherstate${count ? '' : ' is-off'}`}>{count ? sizes(count) : emptyLabel}</span>
          <span className="sf-otheraction">{open ? 'Done' : 'Edit'}</span>
        </button>
        {open && <div className="sf-otherbody">{body}</div>}
      </div>
    );
  }
  const usedFor = (t) => {
    const words = ((meta.productWords && meta.productWords[t]) || []).slice(0, 3);
    return words.length ? `For products with “${words.join('”, “')}” in the name` : '';
  };

  // The store's own chart editor (clothing Women / Men, a measure chart, or the baby chart).
  const ownChart = baby && !editKind ? (
    <>
      <p style={ui.tip}>
        Up to this length, weight and age, smallest first. Size names must match your products, for example “0-3 M”.
      </p>
      <table style={ui.table} aria-label="Size chart" data-hl="chart" data-hl-label="Size chart">
        <thead>
          <tr>
            <th style={ui.th}>Size</th>
            {BABY_COLS.map(([, label]) => <th key={label} style={ui.th}>{label}</th>)}
            <th style={ui.th} />
          </tr>
        </thead>
        <tbody>
          {babyRows.map((r, i) => (
            <tr key={i}>
              <td style={ui.td}>
                <input value={r.size} maxLength={10} onChange={(e) => setBabyRows(babyRows.map((x, idx) => (idx === i ? { ...x, size: e.target.value } : x)))} style={ui.cell} aria-label={`Row ${i + 1} size`} />
              </td>
              {BABY_COLS.map(([key, label, step]) => (
                <td key={key} style={ui.td}>
                  <input
                    type="number"
                    step={step}
                    value={r[key] === '' || r[key] == null ? '' : r[key]}
                    onChange={(e) => setBabyRows(babyRows.map((x, idx) => (idx === i ? { ...x, [key]: e.target.value === '' ? '' : Number(e.target.value) } : x)))}
                    style={ui.cell}
                    aria-label={`Row ${i + 1} ${label}`}
                  />
                </td>
              ))}
              <td style={ui.td}>
                <button type="button" onClick={() => setBabyRows(babyRows.filter((_, idx) => idx !== i))} style={ui.remove} aria-label={`Remove row ${i + 1}`}>✕</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {babyRows.length < 20 && (
        <button type="button" style={ui.add} data-hl="chart" data-hl-label="Size chart" onClick={() => setBabyRows([...babyRows, { size: '', maxLength: '', maxWeight: '', maxAge: '' }])}>
          + Add a size
        </button>
      )}
    </>
  ) : meta.measureTypes[storeType] ? (
    <>
      <p style={ui.tip}>
        {meta.measureTypes[storeType].value} for each size, in {meta.measureTypes[storeType].unit}, smallest first. Size names must match
        your products (for example “7” or “UK 7”).
      </p>
      {measureTable(meta.measureTypes[storeType], ownMeasureRows, (next) => setChartRows(storeType, next), 'Size chart', '')}
    </>
  ) : (
    <>
      <div style={ui.row}>
        <span className="sf-help" style={{ margin: 0 }}>Body measurements for each size. Leave one empty to hide it from shoppers.</span>
        <span style={ui.seg} role="group" aria-label="Unit" data-hl="unit" data-hl-label="Unit (cm / in)">
          {['cm', 'in'].map((u) => (
            <button key={u} type="button" aria-pressed={unit === u} onClick={() => set({ unit: u })} style={unit === u ? ui.segOn : ui.segOff}>
              {u}
            </button>
          ))}
        </span>
      </div>
      <div style={ui.row} role="group" aria-label="Chart" data-hl="chart" data-hl-label="Size chart">
        {[{ v: 'women', l: texts.womenLabel }, { v: 'men', l: texts.menLabel }].map((g) => (
          <button key={g.v} type="button" aria-pressed={gender === g.v} onClick={() => setGender(g.v)} style={gender === g.v ? ui.segOn : ui.segOff}>
            {g.l} ({(settings.charts[g.v] || []).length})
          </button>
        ))}
      </div>
      <table style={ui.table} aria-label={`${gender} size chart`} data-hl="chart" data-hl-label="Size chart">
        <thead>
          <tr>
            <th style={ui.th}>Size</th>
            {AREAS.map((a) => <th key={a.key} style={ui.th}>{a.label} ({unit})</th>)}
            <th style={ui.th} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td style={ui.td}>
                <input value={r.size} maxLength={10} onChange={(e) => editCell(i, 'size', e.target.value)} style={ui.cell} aria-label={`Row ${i + 1} size`} />
              </td>
              {AREAS.map((a) => (
                <td key={a.key} style={ui.td}>
                  <input
                    type="number"
                    step="0.1"
                    value={toUnit(r[a.key], unit)}
                    onChange={(e) => editCell(i, a.key, e.target.value)}
                    style={ui.cell}
                    aria-label={`Row ${i + 1} ${a.label}`}
                  />
                </td>
              ))}
              <td style={ui.td}>
                <button type="button" onClick={() => setRows(rows.filter((_, idx) => idx !== i))} style={ui.remove} aria-label={`Remove row ${i + 1}`}>✕</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length < 12 && (
        <button type="button" style={ui.add} data-hl="chart" data-hl-label="Size chart" onClick={() => setRows([...rows, { size: '', chest: '', waist: '', length: '' }])}>
          + Add a size
        </button>
      )}
    </>
  );
  const lehengaRow = chartRow('lehenga', 'Lehenga / Chaniya choli', storeType === 'clothing' ? 'Blouse bust, waist range and chaniya length' : usedFor('lehenga'),
    lehengaCount, 'Uses the clothing chart',
    <>
      <p style={ui.tip}>Copy the measurements from your product description. Shoppers then see if it fits and if the chaniya touches the floor.</p>
      {lehengaTable(settings.lehengaChart || [])}
    </>);
  const otherRows = otherKinds.map((t) => {
    const m = meta.measureTypes[t];
    const name = kindName(t);
    const list = (settings.measureCharts && settings.measureCharts[t]) || [];
    return chartRow(t, name, usedFor(t), list.length, 'Off',
      <>
        <p style={ui.tip}>
          {m.value} for each size, in {m.unit}, smallest first. Remove all sizes to turn it off for {name.toLowerCase()}.
        </p>
        {measureTable(m, list, (next) => setChartRows(t, next), `${name} size chart`, name)}
      </>);
  });

  const sectionBody = {
    chart: (
      <div {...focusArea()} aria-label="Size charts" role="group">
        <p className="sf-sublabel">Your charts</p>
        <div className="sf-others">
          {chartRow('own', ownName, storeType === 'clothing' ? `${texts.womenLabel} and ${texts.menLabel}, chest · waist · length` : '', ownCount, 'No sizes yet', ownChart)}
          {storeType === 'clothing' && lehengaRow}
        </div>
        <p className="sf-sublabel">Other product types <span>optional</span></p>
        <p className="sf-help" style={{ margin: '0 0 8px' }}>Selling these too? Add a chart and those products get their own size helper.</p>
        <div className="sf-others" aria-label="Other products" role="group">
          {otherRows}
          {storeType !== 'clothing' && lehengaRow}
        </div>
      </div>
    ),
    button: (
      <div {...focusArea()} aria-label="Button on the product page" role="group">
        <div className="sf-grid2">
          <label style={ui.field} data-hl="buttonText" data-hl-label="Button text">Button text
            <input type="text" maxLength={40} value={settings.buttonText} onChange={(e) => set({ buttonText: e.target.value })} style={ui.input} aria-label="Button text" />
          </label>
          <label style={ui.field} data-hl="cardText" data-hl-label="Caption under the button"><span>Small text under it <span className="sf-opt">optional</span></span>
            <input type="text" maxLength={80} value={settings.cardText ?? ''} onChange={(e) => set({ cardText: e.target.value })} placeholder="3 quick questions · takes 20 seconds" style={ui.input} aria-label="Caption under the button" />
          </label>
        </div>
        <div className="sf-btnrow">
          <div style={ui.field} data-hl="accentColor" data-hl-label="Button colour">
            <span>Colour</span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="color" value={HEX_RE.test(settings.accentColor) ? settings.accentColor : '#111827'} onChange={(e) => set({ accentColor: e.target.value })} style={ui.color} aria-label="Button colour picker" />
              <input type="text" maxLength={7} value={settings.accentColor} onChange={(e) => set({ accentColor: e.target.value })} style={{ ...ui.input, width: 96 }} aria-label="Button colour hex" />
            </span>
          </div>
          <div style={ui.field} data-hl="buttonStyle" data-hl-label="Button style">
            <span>Style</span>
            <span style={{ ...ui.seg, marginLeft: 0, alignSelf: 'flex-start' }} role="group" aria-label="Button style">
              {[['filled', 'Filled'], ['outline', 'Outline'], ['soft', 'Soft']].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={(settings.buttonStyle || 'filled') === v} onClick={() => set({ buttonStyle: v })} style={(settings.buttonStyle || 'filled') === v ? ui.segOn : ui.segOff}>{l}</button>
              ))}
            </span>
          </div>
          <div style={ui.field} data-hl="buttonRadius" data-hl-label="Button corners">
            <span>Corners</span>
            <span style={{ ...ui.seg, marginLeft: 0, alignSelf: 'flex-start' }} role="group" aria-label="Button corners">
              {CORNERS.map(([v, l]) => (
                <button key={v} type="button" aria-pressed={radiusValue(settings.buttonRadius) === v} onClick={() => set({ buttonRadius: v })} style={radiusValue(settings.buttonRadius) === v ? ui.segOn : ui.segOff}>{l}</button>
              ))}
            </span>
          </div>
        </div>
        <div className="sf-words">
          <button type="button" className="sf-wordstoggle" aria-expanded={wordsOpen} onClick={() => setWordsOpen(!wordsOpen)}>
            <span>
              <span className="sf-featurename">Shopper text <span className="sf-opt">optional</span></span>
              <span className="sf-help">{wordsChanged ? `${wordsChanged} line${wordsChanged === 1 ? '' : 's'} changed` : 'The default words already work well.'}</span>
            </span>
            <span className="sf-otheraction">{wordsOpen ? 'Hide' : 'Change'}</span>
          </button>
          {wordsOpen && (twoStep ? (
            <div className="sf-wordsbody" aria-label="Size helper" role="group">
              <div className="sf-grid2">
                {textField('Panel title', 'advisorTitle', 1)}
                {textField('Privacy note', 'privacyText', 1)}
                {textField('Result heading', 'resultTitle', 5)}
                {textField('Add to cart button', 'addToBagText', 5, '{size} becomes the size, e.g. 7')}
              </div>
              {resetWords}
            </div>
          ) : (
            <div className="sf-wordsbody" aria-label="Size advisor" role="group">
              <p style={{ ...ui.group, borderTop: 0, paddingTop: 0 }}>Window</p>
              <div className="sf-grid2">
                {textField('Panel title', 'advisorTitle', 1)}
                {textField('Privacy note', 'privacyText', 1)}
              </div>
              <p style={ui.group}>Question 1 · Who is it for</p>
              <div className="sf-grid2">
                {textField('Step 1 heading', 'step1Title', 1)}
                {textField('Step 1 small text', 'step1Text', 1)}
                {textField('Woman label', 'womenLabel', 1)}
                {textField('Man label', 'menLabel', 1)}
              </div>
              <p style={ui.group}>Question 2 · Height and weight</p>
              <div className="sf-grid2">
                {textField('Step 2 heading', 'step2Title', 2)}
                {textField('Step 2 small text', 'step2Text', 2)}
              </div>
              <p style={ui.group}>Question 3 · Build</p>
              <div className="sf-grid2">
                {textField('Step 3 heading', 'step3Title', 3)}
                {textField('Step 3 small text', 'step3Text', 3)}
              </div>
              <p style={ui.group}>Result</p>
              <div className="sf-grid2">
                {textField('Creating heading', 'creatingTitle', 4)}
                {textField('Result heading', 'resultTitle', 5)}
                {textField('Add to cart button', 'addToBagText', 5, '{size} becomes the size, e.g. M')}
              </div>
              {resetWords}
            </div>
          ))}
        </div>
      </div>
    ),
    features: (
      <div {...focusArea()} aria-label="Shopper features" role="group">
        <div className="sf-features">
          {featureTile('liveEstimate', twoStep ? 1 : 2, 'Likely size', baby ? 'Shows a size while parents move the sliders.' : measure ? 'Shows a size while shoppers move the slider.' : 'Shows a size while shoppers move the height and weight sliders.', 'eye')}
          {featureTile('rememberSize', twoStep ? 1 : 3, '“Remember my size”', 'Saves the size for next time, never the measurements.', 'save')}
          {featureTile('addToBag', 5, 'Add to cart button', 'Picks the size and adds it to the cart in one tap.', 'cart')}
          {featureTile('sizeChart', 5, '“View size chart” link', 'Shows your size chart under the result.', 'table')}
        </div>
        {/* Phase 47 — the seller's own try-on photos (clothing and lehenga only). */}
        {!measure && !baby && <TryOnPictures shop={shop} cardStyle={ui.inner} />}
      </div>
    ),
    live: (
      <div {...focusArea()} aria-label="Where it shows" role="group">
        <label style={ui.field} data-hl="productTag" data-hl-label="Product tag"><span>Only on products with this tag <span className="sf-opt">optional</span></span>
          <input type="text" maxLength={60} value={settings.productTag} onChange={(e) => set({ productTag: e.target.value })} placeholder="size-finder" style={ui.input} aria-label="Product tag" />
          <span className="sf-help">Leave empty to show it on every product that has a Size option.</span>
        </label>
        <ThemeBlockSetup
          shop={shop}
          handle="size-finder"
          blockName="Find My Size"
          place="under the size picker"
          whenLive="Shoppers see the button once Find my size is turned on and saved."
        />
      </div>
    ),
  };

  const themeHref = addProductBlockUrl(shop, 'size-finder');
  const checks = [
    { done: ownCount + lehengaCount > 0, label: 'Add your size chart', action: () => { if (tab !== 'chart') openSection('chart'); } },
    { done: !!settings.enabled, label: 'Turn on Find my size' },
  ];

  return (
    <div style={ui.page}>
      <InlineStyle css={LAYOUT_CSS} />
      <div className={`sf-layout${settings.enabled && isOn && !showPicker ? '' : ' is-off'}`} ref={layoutRef}>
      <div className="sf-main">
      {storeType !== '' && !choosing && dirty && (
        <div className="sf-unsaved" role="region" aria-label="Unsaved changes">
          <span className="sf-unsavedtext">Unsaved changes</span>
          {error && <span className="sf-unsavederr" role="alert">{error}</span>}
          <span className="sf-unsavedbtns">
            <button type="button" className="sf-discard" onClick={discard} disabled={saving}>Discard</button>
            <button type="button" onClick={save} disabled={saving} style={ui.saveLight}>{saving ? 'Saving…' : 'Save'}</button>
          </span>
        </div>
      )}
      <header className="sf-pagehead">
        <div style={{ minWidth: 0 }}>
          <div className="sf-titlerow">
            <h1 className="sf-h1">Find my size</h1>
            {isOn && !showPicker && (
              <span className={`sf-badge${settings.enabled ? ' is-on' : ''}`}>{settings.enabled ? 'On' : 'Off'}</span>
            )}
            {!dirty && message && <span style={ui.ok} role="status">✓ {message}</span>}
          </div>
          <p className="sf-subtitle">
            {showPicker
              ? 'Help shoppers pick the right size before they buy, set up for what your store sells.'
              : baby
              ? 'Parents enter their baby’s length and weight, or the age, and get the right size from your chart.'
              : measure && !editKind
              ? `Shoppers measure their ${measure.value.toLowerCase()} and get the right size from your chart.`
              : 'Shoppers answer a few quick questions and get the right size from your chart.'}
          </p>
        </div>
        {isOn && !showPicker && (
        <label className="sf-switchwrap">
          <span>Show on store</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            aria-label="Turn on Find my size"
            onClick={() => set({ enabled: !settings.enabled })}
            style={{ ...ui.toggle, background: settings.enabled ? '#29845A' : '#B5B5B5' }}
          >
            <span style={{ ...ui.knob, transform: settings.enabled ? 'translateX(14px)' : 'translateX(0)' }} />
          </button>
        </label>
        )}
      </header>
      {!showPicker && <StoreTypeCard type={typeInfo} onChange={() => setChoosing(true)} />}
      {showPicker ? (
        <StoreTypePicker
          catalog={meta.storeTypes}
          current={storeType}
          onPick={pickType}
          onCancel={storeType !== '' ? () => setChoosing(false) : null}
        />
      ) : (<>
      {storeType === 'none' ? (
        <NotNeededCard shop={shop} query={lastQuery} />
      ) : !settings.enabled ? (
        <section style={ui.offCard} aria-label="Find my size is off">
          <span style={ui.offIcon} aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 15.5 15.5 3 21 8.5 8.5 21z" /><path d="m7 12 2 2M10 9l2 2M13 6l2 2" /></svg>
          </span>
          <p style={ui.offTitle}>Find my size is off</p>
          <p style={ui.offText}>
            Turn it on to set up your size chart and the button, with a live preview.
            Shoppers don&apos;t see anything while it&apos;s off.
          </p>
          <button type="button" style={ui.save} onClick={() => set({ enabled: true })}>Turn on Find my size</button>
        </section>
      ) : (<>
      <section style={ui.card} aria-label="Setup checklist">
        <h2 className="sf-cardtitle">Set up in 3 steps</h2>
        <ol className="sf-checks">
          {checks.map((c, i) => (
            <li key={c.label} className={c.done ? 'is-done' : ''}>
              <span className="sf-checkmark" aria-hidden="true">{c.done ? '✓' : i + 1}</span>
              <span className="sf-checklabel">{c.label}{c.done ? <span className="sf-sr"> (done)</span> : null}</span>
              {!c.done && c.action && <button type="button" className="sf-checkbtn" onClick={c.action}>Start</button>}
            </li>
          ))}
          <li className={seenAt ? 'is-done' : ''}>
            <span className="sf-checkmark" aria-hidden="true">{seenAt ? '✓' : 3}</span>
            <span className="sf-checklabel">
              Add the button to your product page{seenAt ? <span className="sf-sr"> (done)</span> : null}
              <span className="sf-help">{seenAt ? `On your store · seen ${seenLabel(seenAt)}.` : 'Do this once in your theme editor, then click Save there. The tick comes when the page is next opened.'}</span>
            </span>
            {themeHref && !seenAt && <a href={themeHref} target="_blank" rel="noreferrer" className="sf-checkbtn is-primary">Add to product page ↗</a>}
          </li>
        </ol>
      </section>
      {editKind && (
        <div className="sf-editing" role="status" aria-label="Editing other products">
          <span className="sf-editingcopy">
            <span className="sf-editingtitle">Editing the {kindName(editKind).toLowerCase()} chart</span>
            <span className="sf-help">The preview shows what shoppers see on {kindName(editKind).toLowerCase()} products.</span>
          </span>
          <button type="button" className="sf-editingback" onClick={() => toggleOther('')}>Done</button>
        </div>
      )}
      <section style={{ ...ui.card, padding: 0 }} aria-label="Settings">
        {sections.map((s) => {
          const open = tab === s.id;
          return (
            <div key={s.id} className={`sf-section${open ? ' is-open' : ''}`}>
              <button type="button" className="sf-sectionhead" aria-expanded={open} aria-label={s.title} onClick={() => openSection(s.id)}>
                <span className="sf-sectionicon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{SECTION_ICONS[s.icon]}</svg>
                </span>
                <span className="sf-sectioncopy">
                  <span className="sf-sectiontitle">{s.title}</span>
                  <span className="sf-sectionsummary">{s.summary}</span>
                </span>
                <span className="sf-sectionaction">{open ? 'Close' : 'Edit'}</span>
              </button>
              {open && <div className="sf-sectionbody">{sectionBody[s.id]}</div>}
            </div>
          );
        })}
      </section>
      </>)}
      </>)}
      </div>
      {settings.enabled && isOn && !showPicker && (
      <aside className="sf-side" style={fit.height ? { height: Math.ceil(fit.height * fit.scale) } : undefined}>
        <div
          ref={fitRef}
          className="sf-fit"
          style={{ transform: `scale(${fit.scale})`, width: `${100 / fit.scale}%` }}
        >
          <SizeFinderPreview
            shop={shop}
            settings={settings}
            gender={gender}
            view={previewView}
            onViewChange={setPreviewView}
            show={previewShow}
            highlight={highlight}
            storeType={pv.type}
            measure={pv.measure}
            measureChart={pv.chart}
            baby={pv.baby}
            babyChart={babyRows}
            subject={pv.subject}
            simple
            toolbar={(
              <div className="sfp-modes" role="group" aria-label="What shoppers see">
                {[['button', 'Button'], ['questions', 'Questions'], ['result', 'Result']].map(([m, l]) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={pmode === m}
                    onClick={() => {
                      if (m === 'button') setPmode('button');
                      else showView(m === 'result' ? resultView : mv(twoStep ? 1 : 2));
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            )}
          />
        </div>
      </aside>
      )}
      </div>
    </div>
  );
}

// Fields whose preview part lives on one step: editing them opens that step.
const HL_VIEW = { chart: 5, unit: 2 };
// Fields of the product-page button: editing them shows the button in the preview.
const BUTTON_KEYS = ['buttonText', 'cardText', 'accentColor', 'buttonStyle', 'buttonRadius'];
// Button corners as three plain choices (the stored value is still 0–24 px).
export const CORNERS = [[0, 'Square'], [8, 'Rounded'], [24, 'Pill']];
export function cornerName(v) {
  const n = radiusValue(v);
  const hit = CORNERS.find(([c]) => c === n);
  return hit ? hit[1] : `${n} px corners`;
}

const SECTION_ICONS = {
  chart: <><path d="M3 15.5 15.5 3 21 8.5 8.5 21z" /><path d="m7 12 2 2M10 9l2 2M13 6l2 2" /></>,
  card: <><rect x="3" y="8" width="18" height="8" rx="4" /><path d="M8 12h8" /></>,
  spark: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
};

// Baby chart columns: [field, label, step].
const BABY_COLS = [['maxLength', 'Up to length (cm)', 0.5], ['maxWeight', 'Up to weight (kg)', 0.1], ['maxAge', 'Up to age (months)', 1]];

const FEATURE_ICONS = {
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  save: <><path d="M5 3h11l3 3v15H5z" /><path d="M8 3v6h8V3M8 21v-7h8v7" /></>,
  cart: <><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 8H6" /></>,
  table: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 4v16" /></>,
};

// Settings on the left, live preview pinned on the right; stacked on narrow screens.
const LAYOUT_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap');
.sf-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:20px;align-items:start}
.sf-layout{min-height:100vh}
.sf-layout.is-off{grid-template-columns:minmax(0,1fr);min-height:0}
.sf-main{display:flex;flex-direction:column;gap:16px;min-width:0;padding-bottom:40px}
.sf-side{position:sticky;top:16px;min-width:0;overflow:visible}
.sf-fit{transform-origin:top left}
.sf-main input[type=text],.sf-main input[type=number],.sf-main input[type=search]{transition:border-color .12s,box-shadow .12s}
.sf-main input[type=text]:hover,.sf-main input[type=number]:hover{border-color:#616161}
.sf-main input[type=text]:focus,.sf-main input[type=number]:focus{outline:none;border-color:#303030;box-shadow:0 0 0 1px #303030}
.sf-main tbody tr:hover td{background:#F7F7F7}
.sf-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}
@media (max-width:640px){.sf-grid2{grid-template-columns:minmax(0,1fr)}}
.sf-pagehead{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:4px 2px 0}
.sf-titlerow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sf-h1{font-size:20px;line-height:28px;font-weight:650;margin:0;color:#303030;letter-spacing:-.01em}
.sf-subtitle{font-size:13px;line-height:20px;font-weight:450;color:#616161;margin:2px 0 0}
.sf-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;background:#E3E3E3;color:#303030;font-size:12px;font-weight:550}
.sf-badge.is-on{background:#CDFEE1;color:#0C5132}
.sf-switchwrap{display:inline-flex;align-items:center;gap:10px;font-size:13px;font-weight:450;color:#303030;flex-shrink:0;margin-top:4px;cursor:pointer}
.sf-cardtitle{font-size:14px;line-height:20px;font-weight:650;margin:0;color:#303030}
.sf-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.sf-opt{font-weight:400;color:#8A8A8A;margin-left:4px;font-size:12px}
.sf-unsaved{position:sticky;top:8px;z-index:5;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px 10px 16px;border-radius:12px;background:#1A1A1A;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18)}
.sf-unsavedtext{font-size:13px;font-weight:600;flex:1}
.sf-unsavederr{font-size:13px;color:#FEC1B5;flex-basis:100%;order:3}
.sf-unsavedbtns{display:flex;gap:8px}
.sf-discard{height:32px;padding:0 12px;border-radius:8px;border:1px solid #4A4A4A;background:transparent;color:#fff;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.sf-discard:hover{background:#303030}
.sf-unsaved button:focus-visible{outline:2px solid #8CC4FF;outline-offset:2px}
.sf-checks{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:2px}
.sf-checks li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid #F1F1F1}
.sf-checks li:first-child{border-top:0}
.sf-checkmark{width:24px;height:24px;border-radius:50%;border:1.5px solid #B5B5B5;color:#616161;font-size:12px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.sf-checks li.is-done .sf-checkmark{border-color:#0C5132;background:#CDFEE1;color:#0C5132}
.sf-checks li.is-done .sf-checklabel{color:#616161}
.sf-checklabel{flex:1;min-width:0;font-size:13px;line-height:20px;font-weight:550;color:#303030}
.sf-checklabel .sf-help{font-weight:450;margin:0}
.sf-checkbtn{height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;border:0;background:#fff;color:#303030;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit;text-decoration:none;white-space:nowrap;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3}
.sf-checkbtn:hover{background:#F7F7F7}
.sf-checkbtn.is-primary{background:#303030;color:#fff;box-shadow:none}
.sf-checkbtn.is-primary:hover{background:#1A1A1A}
.sf-checkbtn:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
@media (max-width:640px){.sf-checks li{flex-wrap:wrap}.sf-checklabel{flex-basis:calc(100% - 40px)}.sf-checks .sf-checkbtn{margin-left:36px}}
.sf-section{border-top:1px solid #EBEBEB}
.sf-section:first-child{border-top:0}
.sf-sectionhead{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;border-radius:12px}
.sf-sectionhead:hover{background:#FAFAFA}
.sf-sectionhead:focus-visible{outline:2px solid #005BD3;outline-offset:-2px}
.sf-sectionicon{width:32px;height:32px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.sf-section.is-open .sf-sectionicon{background:#303030;color:#fff}
.sf-sectioncopy{display:flex;flex-direction:column;flex:1;min-width:0}
.sf-sectiontitle{font-size:14px;line-height:20px;font-weight:650;color:#303030}
.sf-sectionsummary{font-size:13px;line-height:20px;color:#616161;white-space:pre-wrap}
.sf-sectionaction{font-size:13px;font-weight:550;color:#303030;flex-shrink:0;height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3;background:#fff}
.sf-section.is-open .sf-sectionaction{box-shadow:none;background:transparent;color:#616161}
.sf-sectionbody{padding:0 16px 16px 60px}
@media (max-width:640px){.sf-sectionbody{padding:0 12px 14px}.sf-sectionhead{padding:12px}}
.sf-sublabel{font-size:12px;font-weight:650;color:#616161;text-transform:none;margin:4px 0 6px}
.sf-sublabel span{font-weight:400;color:#8A8A8A;margin-left:4px}
.sf-others + .sf-sublabel{margin-top:16px}
.sf-btnrow{display:flex;gap:16px 24px;flex-wrap:wrap}
.sf-words{border:1px solid #EBEBEB;border-radius:10px;margin-top:4px}
.sf-wordstoggle{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit}
.sf-wordstoggle > span:first-child{display:flex;flex-direction:column;flex:1;min-width:0}
.sf-wordstoggle .sf-help{margin:0}
.sf-wordstoggle:hover{background:#FAFAFA}
.sf-wordstoggle:focus-visible{outline:2px solid #005BD3;outline-offset:-2px}
.sf-wordsbody{padding:4px 14px 14px;border-top:1px solid #EBEBEB}
.sf-help{display:block;font-size:13px;line-height:20px;font-weight:450;color:#616161;margin:2px 0 0}
.sf-features{border:1px solid #EBEBEB;border-radius:10px;overflow:hidden}
.sf-feature{display:flex;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid #EBEBEB;background:#fff}
.sf-feature:first-child{border-top:0}
.sf-featureicon{width:28px;height:28px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.sf-featurecopy{display:flex;flex-direction:column;flex:1;min-width:0}
.sf-featurename{font-size:13px;line-height:20px;font-weight:550;color:#303030}
.sf-featurecopy .sf-help{margin:0}
.sf-editing{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:12px;background:#EAF4FF;border:1px solid #B7D7FF}
.sf-editingcopy{display:flex;flex-direction:column;flex:1;min-width:0}
.sf-editingtitle{font-size:13px;line-height:20px;font-weight:650;color:#00274D}
.sf-editing .sf-help{margin:0;color:#24496E}
.sf-editingback{height:32px;padding:0 12px;border-radius:8px;border:0;background:#303030;color:#fff;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit;flex-shrink:0;box-shadow:0 1px 0 rgba(0,0,0,.2)}
.sf-editingback:hover{background:#1A1A1A}
.sf-editingback:focus-visible{outline:2px solid #005BD3;outline-offset:1px}
.sf-others{border:1px solid #EBEBEB;border-radius:10px;overflow:hidden}
.sf-other{border-top:1px solid #EBEBEB;background:#fff}
.sf-other:first-child{border-top:0}
.sf-otherhead{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit}
.sf-otherhead:hover{background:#F7F7F7}
.sf-otherhead:focus-visible{outline:2px solid #005BD3;outline-offset:-2px}
.sf-othercopy{display:flex;flex-direction:column;flex:1;min-width:0}
.sf-othername{font-size:13px;line-height:20px;font-weight:550;color:#303030}
.sf-othercopy .sf-help{margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sf-otherstate{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;background:#CDFEE1;color:#0C5132;font-size:12px;font-weight:550;flex-shrink:0}
.sf-otherstate.is-off{background:#E3E3E3;color:#4A4A4A}
.sf-otheraction{font-size:13px;font-weight:550;color:#005BD3;flex-shrink:0}
.sf-other.is-open .sf-otheraction{color:#303030}
.sf-otherbody{padding:0 14px 14px}
.sf-lh-unitrow{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px}
.sf-lh-list{display:flex;flex-direction:column;gap:12px;margin-bottom:12px}
.sf-lh-card{border:1px solid #E3E3E3;border-radius:12px;padding:14px;background:#fff}
.sf-lh-top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:12px}
.sf-lh-size{flex:1;max-width:260px}
.sf-lh-size input{width:100%;box-sizing:border-box;height:36px;border:1px solid #8A8A8A;border-radius:8px;padding:0 10px;font-size:15px;font-weight:600;color:#303030}
.sf-lh-remove{background:none;border:none;color:#8E1F0B;font-size:13px;font-weight:550;cursor:pointer;padding:6px 4px}
.sf-lh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px 14px}
.sf-lh-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.sf-lh-label{font-size:12.5px;font-weight:600;color:#303030}
.sf-lh-label em{font-style:normal;font-weight:400;color:#8A8A8A;margin-left:4px}
.sf-lh-input{display:flex;align-items:center;border:1px solid #8A8A8A;border-radius:8px;background:#fff;height:36px;padding:0 10px;gap:6px;min-width:0}
.sf-lh-input:focus-within{border-color:#005BD3;box-shadow:0 0 0 1px #005BD3}
.sf-lh-input input{border:none;outline:none;width:100%;min-width:0;font-size:14px;color:#303030;background:transparent}
.sf-lh-unit{font-size:12.5px;color:#616161;flex:none}
.sf-lh-range{display:flex;align-items:center;gap:6px}
.sf-lh-wide{grid-column:span 2}
@media (max-width:520px){.sf-lh-wide{grid-column:auto}}
.sf-lh-input input::-webkit-outer-spin-button,.sf-lh-input input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.sf-lh-input input[type=number]{-moz-appearance:textfield;appearance:textfield}
.sf-lh-range .sf-lh-input{flex:1}
.sf-lh-dash{font-size:12.5px;color:#616161}
.sf-lh-check{display:flex;align-items:flex-start;gap:8px;margin-top:12px;font-size:13px;color:#303030;cursor:pointer}
.sf-lh-check input{margin-top:2px}
.sf-lh-summary{margin:12px 0 0;padding:8px 10px;border-radius:8px;background:#F1F1F1;font-size:12.5px;color:#303030}
.sf-lh-summary span{color:#616161}
.sf-reset{height:32px;border-radius:8px;padding:0 12px;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit;background:#fff;border:0;color:#303030;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3;margin-top:4px}
.sf-reset:hover{background:#F7F7F7}
@media (max-width:1100px){.sf-layout{grid-template-columns:minmax(0,1fr)}.sf-side{position:static;height:auto!important}.sf-fit{transform:none!important;width:100%!important}}
`;

/** Corner slider: 0 = square … 24 = fully round (the default). */
export function radiusValue(v) {
  const n = Number(v);
  return v === undefined || v === null || v === '' || !Number.isFinite(n) ? 24 : Math.min(24, Math.max(0, Math.round(n)));
}
export function radiusLabel(v) {
  const n = radiusValue(v);
  return n === 0 ? 'Square' : n >= 24 ? 'Round' : `${n} px`;
}

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const CARD_SHADOW = '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)';
const ui = {
  page: { fontFamily: FONT, WebkitFontSmoothing: 'antialiased', color: '#303030', fontSize: 13, fontWeight: 450, maxWidth: 1280, margin: '0 auto', padding: '16px 16px 0', display: 'flex', flexDirection: 'column', gap: 16 },
  card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: CARD_SHADOW },
  muted: { fontSize: 13, color: '#616161', margin: '4px 0 12px', fontWeight: 450 },
  field: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, lineHeight: '20px', color: '#303030', fontWeight: 450, marginBottom: 14 },
  input: { height: 32, padding: '0 12px', border: '1px solid #8A8A8A', borderRadius: 8, fontSize: 13, fontWeight: 450, width: '100%', maxWidth: 420, background: '#FDFDFD', color: '#303030', fontFamily: 'inherit' },
  color: { width: 32, height: 32, border: '1px solid #8A8A8A', borderRadius: 8, padding: 2, background: '#fff' },
  row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 },
  seg: { display: 'inline-flex', gap: 0, marginLeft: 'auto', background: '#F1F1F1', borderRadius: 8, padding: 2 },
  segOn: { background: '#fff', color: '#303030', border: 0, borderRadius: 6, padding: '0 12px', height: 28, fontSize: 13, fontWeight: 550, cursor: 'pointer', boxShadow: '0 1px 0 rgba(26,26,26,.07), 0 0 0 1px #E3E3E3', fontFamily: 'inherit' },
  segOff: { background: 'transparent', color: '#616161', border: 0, borderRadius: 6, padding: '0 12px', height: 28, fontSize: 13, fontWeight: 550, cursor: 'pointer', fontFamily: 'inherit' },
  table: { width: '100%', borderCollapse: 'collapse', marginBottom: 8 },
  th: { textAlign: 'left', padding: '8px 6px', fontSize: 12, color: '#616161', fontWeight: 550, borderBottom: '1px solid #E3E3E3', background: '#F7F7F7' },
  td: { padding: '6px', borderBottom: '1px solid #F1F1F1' },
  cell: { width: '100%', maxWidth: 110, height: 32, padding: '0 10px', border: '1px solid #8A8A8A', borderRadius: 8, fontSize: 13, background: '#FDFDFD', fontFamily: 'inherit' },
  remove: { background: 'none', border: 'none', color: '#8A8A8A', cursor: 'pointer', fontSize: 13, width: 28, height: 28, borderRadius: 6 },
  add: { background: '#fff', border: 0, borderRadius: 8, color: '#303030', cursor: 'pointer', fontSize: 13, fontWeight: 550, height: 32, padding: '0 12px', marginTop: 6, boxShadow: '0 1px 0 #E3E3E3, inset 0 -1px 0 #B5B5B5, 0 0 0 1px #E3E3E3', fontFamily: 'inherit' },
  save: { background: 'linear-gradient(180deg,#3B3B3B,#303030)', color: '#fff', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 550, fontSize: 13, cursor: 'pointer', boxShadow: '0 -1px 0 1px rgba(0,0,0,.8) inset, 0 0 0 1px #303030 inset, 0 .5px 0 1.5px rgba(255,255,255,.25) inset', fontFamily: 'inherit' },
  saveLight: { background: '#fff', color: '#1A1A1A', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' },
  inner: { border: '1px solid #EBEBEB', borderRadius: 10, padding: 14, marginTop: 12, background: '#fff' },
  ok: { fontSize: 13, color: '#0C5132', fontWeight: 450 },
  error: { fontSize: 13, color: '#8E1F0B', fontWeight: 450 },
  group: { fontSize: 13, lineHeight: '20px', fontWeight: 650, color: '#303030', margin: '6px 0 8px', paddingTop: 12, borderTop: '1px solid #EBEBEB' },
  offCard: { background: '#fff', borderRadius: 12, padding: '32px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, boxShadow: CARD_SHADOW },
  offIcon: { width: 44, height: 44, borderRadius: 12, background: '#F1F1F1', color: '#4A4A4A', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  offTitle: { fontSize: 14, fontWeight: 650, margin: 0, color: '#303030' },
  offText: { fontSize: 13, color: '#616161', margin: '0 0 8px', maxWidth: 440, lineHeight: '20px' },
  tip: { fontSize: 13, lineHeight: '20px', color: '#616161', background: '#F7F7F7', borderRadius: 8, padding: '8px 12px', margin: '0 0 14px' },
  toggle: { position: 'relative', display: 'inline-flex', alignItems: 'center', width: 32, height: 18, borderRadius: 9, border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0 },
  knob: { position: 'absolute', left: 2, width: 14, height: 14, background: '#fff', borderRadius: '50%', transition: 'transform 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,.2)' },
};

