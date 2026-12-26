'use client';

import InlineStyle from '../../components/InlineStyle';
import { useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { seenLabel } from '../components/CodButtonSetup';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import SizeFinderPreview, { ADVISOR_TEXT_DEFAULTS, ADVISOR_TEXT_MAX, ADVISOR_OPTION_DEFAULTS } from './SizeFinderPreview';
import StoreTypePicker, { StoreTypeCard, NotNeededCard, TypeIcon } from './StoreTypePicker';
import TryOnPictures from './TryOnPictures';
import { Button, Empty, Field, Icon, Loading, Note, Option, Page, SaveBar, Section, Seg, Side, Switch } from '../look';
import { AddToPage, Colour, Line, OnPage, OnStore, States, WidgetStyle } from './widgetParts';

const CM_PER_IN = 2.54;
const CLOTHING_CAPTION = '3 quick questions · takes 20 seconds';
const NAME = 'Find my size';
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
 * "Find my size" settings (phase 191: the Automation page's look): on/off, the size charts (body
 * measurements, stored in cm), the button and which products, the words, the extras; what shoppers see beside them.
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
  const [tab, setTab] = useState('chart'); // chart · button · words · features
  const [pmode, setPmode] = useState('result'); // the preview shows the button, the questions or the result
  const [savedJson, setSavedJson] = useState(''); // the settings as last loaded / saved, to spot unsaved changes
  const [otherOpen, setOtherOpen] = useState('own'); // the chart that is open: 'own', another kind, or '' (none)
  const [highlight, setHighlight] = useState(null); // { key, label } of the field being edited
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const fitRef = useRef(null);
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
      const scale = fitScale(height, window.innerHeight - 30); // the dark side's own padding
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

  if (loadError) return <Page title={NAME}><Note bad>{loadError}</Note></Page>;
  if (!settings) return <Page title={NAME}><Loading /></Page>;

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
    const other = meta.measureTypes[t] && t !== storeType; // not its own chart, not the lehenga one
    // Opening a kind shows its result; going back shows the store's own result screen.
    const ownTwoStep = !!(meta.measureTypes[storeType] || storeType === 'baby');
    setPreviewView(other || ownTwoStep ? 2 : 5);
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
    setOtherOpen('own'); // a new store type starts on its own settings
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
      <SizeTable label={label} heads={[`${m.value} (${m.unit})`]} hl={hl} rows={list} max={30} row={row}
        onRemove={(i) => onRows(list.filter((_, idx) => idx !== i))} onAdd={() => onRows([...list, { size: '', value: '' }])}
        onSize={(i, size) => onRows(list.map((x, idx) => (idx === i ? { ...x, size } : x)))}
        cells={(r, i) => [
          <input
            key="v"
            type="number"
            className="lo-i"
            step={m.step}
            min={m.min}
            max={m.max}
            value={r.value === '' || r.value == null ? '' : r.value}
            onChange={(e) => onRows(list.map((x, idx) => (idx === i ? { ...x, value: e.target.value === '' ? '' : Number(e.target.value) } : x)))}
            aria-label={`${row(i)} ${m.value}`}
          />,
        ]}
      />
    );
  }

  // Lehenga / chaniya choli chart (phase 41): bust, waist range (drawstring), hips, chaniya length, flare, semi-stitched.
  function setLehengaRows(next) {
    setSettings((s) => ({ ...s, lehengaChart: next }));
    setMessage('');
  }
  // One block per size (phase 43): big labelled boxes with their unit, the waist as one "from – to" range, and a
  // line saying what shoppers will see. Same data as before.
  function lehengaTable(list) {
    const edit = (i, patch) => setLehengaRows(list.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
    const shown = (cm) => (cm ? toUnit(cm, unit) : '');
    const u = unit === 'in' ? '″' : ' cm';
    const nice = (cm) => (cm ? `${Math.round(Number(toUnit(cm, unit)))}${u}` : '');
    const box = (value, onValue, aria, unitName, placeholder = '') => (
      <span className="lo-ix sf-nb"><input type="number" className="lo-i" inputMode="decimal" step="0.5" value={value} placeholder={placeholder} aria-label={aria} onChange={(e) => onValue(e.target.value)} />{unitName ? <span>{unitName}</span> : null}</span>
    );
    const num = (r, i, key, label, opts = {}) => (
      <div className="lo-f"><span>{label}</span>
        {box(opts.metres ? (r[key] || '') : shown(r[key]), (v) => edit(i, { [key]: v === '' ? 0 : opts.metres ? Number(v) : fromUnit(v, unit) }),
          `Lehenga row ${i + 1} ${opts.aria || label.toLowerCase()}`, opts.metres ? 'm' : unit, opts.placeholder)}
      </div>
    );
    return (
      <>
        <div className="sf-bar"><Seg label="Lehenga unit" value={unit} list={[['in', 'inches'], ['cm', 'cm']]} onChange={(x) => set({ unit: x })} /></div>
        <div aria-label="Lehenga / Chaniya choli size chart">
          {list.map((r, i) => {
            const summary = [
              r.bust ? `bust up to ${nice(r.bust)}` : '',
              r.waistMin && r.waistMax ? `waist ${nice(r.waistMin)}–${nice(r.waistMax)}` : '',
              r.length ? `${nice(r.length)} long` : '',
              r.flare ? `${r.flare} m flare` : '',
            ].filter(Boolean).join(' · ');
            return (
              <div key={i} className="sf-lh">
                <div className="sf-lt">
                  <Field label="Size name"><input className="lo-i" value={r.size} maxLength={12} placeholder="Free Size" onChange={(e) => edit(i, { size: e.target.value })} aria-label={`Lehenga row ${i + 1} size`} /></Field>
                  <button type="button" className="lo-xx" onClick={() => setLehengaRows(list.filter((_, idx) => idx !== i))} aria-label={`Remove lehenga row ${i + 1}`}><Icon name="bin" /></button>
                </div>
                <div className="sf-lg">
                  {num(r, i, 'bust', 'Blouse bust', { aria: 'blouse bust' })}
                  <div className="lo-f is-2"><span>Waist, from and to (drawstring)</span>
                    <div className="sf-rg">
                      {box(shown(r.waistMin), (v) => edit(i, { waistMin: v === '' ? 0 : fromUnit(v, unit) }), `Lehenga row ${i + 1} waist from`, unit)}
                      {box(shown(r.waistMax), (v) => edit(i, { waistMax: v === '' ? 0 : fromUnit(v, unit) }), `Lehenga row ${i + 1} waist to`, unit)}
                    </div>
                  </div>
                  {num(r, i, 'length', 'Chaniya length', { aria: 'chaniya length' })}
                  {num(r, i, 'hips', 'Hips (optional)', { placeholder: '—', aria: 'hips' })}
                  {num(r, i, 'flare', 'Flare (optional)', { metres: true, placeholder: '—', aria: 'flare' })}
                </div>
                <Option type="checkbox" checked={!!r.semiStitched} onChange={(e) => edit(i, { semiStitched: e.target.checked })} aria-label={`Lehenga row ${i + 1} semi-stitched blouse`}>
                  Semi-stitched blouse: the shopper can get it stitched to their bust
                </Option>
                {summary && <p className="lo-q"><span>Shoppers will see:</span> {r.size || 'This size'} fits {summary}</p>}
              </div>
            );
          })}
        </div>
        <div className="sf-add">
          {!list.length && <Button kind="l" small onClick={() => setLehengaRows([{ ...LEHENGA_FREE_SIZE }])}>Add Free Size (semi-stitched)</Button>}
          {list.length < 12 && (
            <Button kind="l" small onClick={() => setLehengaRows([...list, { size: '', bust: 0, waistMin: 0, waistMax: 0, hips: 0, length: 0, flare: 0, semiStitched: false }])}>Add a size</Button>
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

  async function save(next = settings) {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const d = await apiSend(`/api/size-finder/${shop}/config`, 'PUT', { settings: next });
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

  const ownMeasureRows = (meta.measureTypes[storeType] && settings.measureCharts && settings.measureCharts[storeType]) || [];
  const ownCount = storeType === 'baby' ? (settings.babyChart || []).length : meta.measureTypes[storeType] ? ownMeasureRows.length
    : (settings.charts.women || []).length + (settings.charts.men || []).length;
  const lehengaCount = (settings.lehengaChart || []).length;
  const wordsChanged = Object.keys(ADVISOR_TEXT_DEFAULTS).filter((k) => settings.texts && typeof settings.texts[k] === 'string'
    && settings.texts[k].trim() && settings.texts[k].trim() !== ADVISOR_TEXT_DEFAULTS[k]).length;
  const sizes = (n) => `${n} size${n === 1 ? '' : 's'}`;
  const ownName = storeType === 'clothing' ? 'Clothing' : (typeInfo && typeInfo.name) || kindName(storeType);
  // The preview follows what the seller is doing: the button, the questions, or the result.
  const resultView = mv(5);
  function showView(v) {
    setPreviewView(v);
    setPmode(v === resultView ? 'result' : 'questions');
  }
  function openTab(id) {
    setTab(id);
    setHighlight(null);
    if (id === 'button') setPmode('button');
    else showView(id === 'words' ? mv(twoStep ? 1 : 2) : resultView);
  }
  function openChart(key) {
    // 'own' = the store's own chart; a kind = that product type's chart (the preview follows it).
    const next = otherOpen === key ? '' : key;
    toggleOther(next);
  }
  const previewShow = pmode === 'button' ? 'card' : 'advisor';

  // A feature the shopper sees, as a line with its switch.
  function feature(k, view, title, text) {
    const name = title.replace(/[“”]/g, '');
    return (
      <Line key={k} name={title} note={text} data-hl={k} data-hl-label={name}>
        <Switch on={!!options[k]} label={`Show ${name}`} onChange={(on) => { setOption(k, on); showView(mv(view)); }} />
      </Line>
    );
  }

  // Shopper text fields; focusing one shows that screen in the preview.
  function textField(label, k, view, hint, name = label) {
    return (
      <Field key={k} label={label} hint={hint} data-hl={k} data-hl-label={name}>
        <input
          type="text"
          className="lo-i"
          maxLength={ADVISOR_TEXT_MAX[k]}
          value={(settings.texts && settings.texts[k] != null) ? settings.texts[k] : ADVISOR_TEXT_DEFAULTS[k]}
          onChange={(e) => setText(k, e.target.value)}
          onFocus={() => showView(mv(view))}
          placeholder={ADVISOR_TEXT_DEFAULTS[k]}
          aria-label={name}
        />
      </Field>
    );
  }

  // One line in the list of charts: name and its size count; the chart opens under it.
  function chartRow(key, icon, name, count, emptyLabel, body) {
    const open = otherOpen === key;
    return (
      <li key={key} className={`lo-ro${open ? ' is-now' : ''}`}>
        <div className="lo-rw">
          <TypeIcon id={icon} />
          <button type="button" className="lo-nm" aria-expanded={open} aria-label={`${name} chart`} onClick={() => openChart(key)}>{name}</button>
          <span className={`lo-co${!count && key === 'lehenga' ? ' sf-none' : ''}`}>{count ? sizes(count) : emptyLabel}</span>
          <span className="sf-ar" aria-hidden="true"><Icon name="next" /></span>
        </div>
        {open && <div className="sf-bd">{body}</div>}
      </li>
    );
  }
  const usedFor = (t) => {
    const words = ((meta.productWords && meta.productWords[t]) || []).slice(0, 3);
    return words.length ? `For products with “${words.join('”, “')}” in the name. ` : '';
  };
  const chartHl = { 'data-hl': 'chart', 'data-hl-label': 'Size chart' };

  // The store's own chart editor (clothing Women / Men, a measure chart, or the baby chart).
  const ownChart = baby && !editKind ? (
    <>
      <p className="lo-q">Up to this length, weight and age, smallest first. Size names must match your products, for example “0-3 M”.</p>
      <SizeTable label="Size chart" heads={BABY_COLS.map(([, label]) => label)} hl={chartHl} rows={babyRows} max={20} row={(i) => `Row ${i + 1}`}
        onRemove={(i) => setBabyRows(babyRows.filter((_, idx) => idx !== i))}
        onAdd={() => setBabyRows([...babyRows, { size: '', maxLength: '', maxWeight: '', maxAge: '' }])}
        onSize={(i, size) => setBabyRows(babyRows.map((x, idx) => (idx === i ? { ...x, size } : x)))}
        cells={(row, i) => BABY_COLS.map(([key, label, step]) => (
          <input
            key={key}
            type="number"
            className="lo-i"
            step={step}
            value={row[key] === '' || row[key] == null ? '' : row[key]}
            onChange={(e) => setBabyRows(babyRows.map((x, idx) => (idx === i ? { ...x, [key]: e.target.value === '' ? '' : Number(e.target.value) } : x)))}
            aria-label={`Row ${i + 1} ${label}`}
          />
        ))}
      />
    </>
  ) : meta.measureTypes[storeType] ? (
    <>
      <p className="lo-q">
        {meta.measureTypes[storeType].value} for each size, in {meta.measureTypes[storeType].unit}, smallest first. Size names must match
        your products (for example “7” or “UK 7”).
      </p>
      {measureTable(meta.measureTypes[storeType], ownMeasureRows, (next) => setChartRows(storeType, next), 'Size chart', '')}
    </>
  ) : (
    <>
      <div className="sf-bar">
        <div {...chartHl}><Seg label="Chart" value={gender} onChange={setGender} list={['women', 'men'].map((g) => [g, `${g === 'men' ? texts.menLabel : texts.womenLabel} (${(settings.charts[g] || []).length})`])} /></div>
        <div data-hl="unit" data-hl-label="Unit (cm / in)"><Seg label="Unit" value={unit} list={[['cm', 'cm'], ['in', 'in']]} onChange={(u) => set({ unit: u })} /></div>
      </div>
      <p className="lo-q">Body measurements for each size. Leave one empty to hide it from shoppers.</p>
      <SizeTable label={`${gender} size chart`} heads={AREAS.map((a) => `${a.label} (${unit})`)} hl={chartHl} rows={rows} max={12} row={(i) => `Row ${i + 1}`}
        onRemove={(i) => setRows(rows.filter((_, idx) => idx !== i))}
        onAdd={() => setRows([...rows, { size: '', chest: '', waist: '', length: '' }])}
        onSize={(i, size) => editCell(i, 'size', size)}
        cells={(row, i) => AREAS.map((a) => (
          <input key={a.key} type="number" className="lo-i" step="0.1" value={toUnit(row[a.key], unit)} onChange={(e) => editCell(i, a.key, e.target.value)} aria-label={`Row ${i + 1} ${a.label}`} />
        ))}
      />
    </>
  );
  const lehengaRow = chartRow('lehenga', 'lehenga', 'Lehenga / Chaniya choli', lehengaCount, 'Uses the clothing chart',
    <>
      <p className="lo-q">{storeType === 'clothing' ? '' : usedFor('lehenga')}Copy the measurements from your product description. Shoppers then see if it fits and if the chaniya touches the floor.</p>
      {lehengaTable(settings.lehengaChart || [])}
    </>);
  const otherRows = otherKinds.map((t) => {
    const m = meta.measureTypes[t];
    const name = kindName(t);
    const list = (settings.measureCharts && settings.measureCharts[t]) || [];
    return chartRow(t, t, name, list.length, 'Off',
      <>
        <p className="lo-q">
          {usedFor(t)}{m.value} for each size, in {m.unit}, smallest first. Remove all sizes to turn it off for {name.toLowerCase()}.
        </p>
        {measureTable(m, list, (next) => setChartRows(t, next), `${name} size chart`, name)}
      </>);
  });

  const themeHref = addProductBlockUrl(shop, 'size-finder');
  const words = (title, ...fields) => <Section title={title}><div className={`lo-g${fields.filter(Boolean).length === 4 ? ' sf-2' : ''}`}>{fields}</div></Section>;
  const body = {
    chart: (
      <div {...focusArea()} aria-label="Size charts" role="group">
        <StoreTypeCard type={typeInfo} onChange={() => setChoosing(true)} />
        <ul className="sf-l">
          {chartRow('own', storeType, ownName, ownCount, 'No sizes yet', ownChart)}
          {storeType === 'clothing' && lehengaRow}
        </ul>
        <div className="sf-ot" aria-label="Other products" role="group">
          <h2 className="lo-h">Other products you sell</h2>
          <ul className="sf-l">
            {otherRows}
            {storeType !== 'clothing' && lehengaRow}
          </ul>
        </div>
      </div>
    ),
    button: (
      <div {...focusArea()} aria-label="Button on the product page" role="group">
        <Section>
          <div className="lo-g">
            <Field label="Button text" data-hl="buttonText" data-hl-label="Button text">
              <input type="text" className="lo-i" maxLength={40} value={settings.buttonText} onChange={(e) => set({ buttonText: e.target.value })} aria-label="Button text" />
            </Field>
            <Field label="Small text under it" data-hl="cardText" data-hl-label="Caption under the button">
              <input type="text" className="lo-i" maxLength={80} value={settings.cardText ?? ''} onChange={(e) => set({ cardText: e.target.value })} placeholder="3 quick questions · takes 20 seconds" aria-label="Caption under the button" />
            </Field>
          </div>
          <div className="lo-g sf-g">
            <Colour value={settings.accentColor} onChange={(v) => set({ accentColor: v })} picker="Button colour picker" hex="Button colour hex" data-hl="accentColor" data-hl-label="Button colour" />
            <div className="lo-f" data-hl="buttonStyle" data-hl-label="Button style">Style
              <Seg label="Button style" value={settings.buttonStyle || 'filled'} list={[['filled', 'Filled'], ['outline', 'Outline'], ['soft', 'Soft']]} onChange={(v) => set({ buttonStyle: v })} />
            </div>
            <div className="lo-f" data-hl="buttonRadius" data-hl-label="Button corners">Corners
              <Seg label="Button corners" value={radiusValue(settings.buttonRadius)} list={CORNERS} onChange={(v) => set({ buttonRadius: v })} />
              {CORNERS.some(([v]) => v === radiusValue(settings.buttonRadius)) ? null : <small>{cornerName(settings.buttonRadius)}</small>}
            </div>
          </div>
        </Section>
        <Section>
          <Field label="Only on products with this tag" hint="Empty: every product that has a Size option" data-hl="productTag" data-hl-label="Product tag">
            <input type="text" className="lo-i" maxLength={60} value={settings.productTag} onChange={(e) => set({ productTag: e.target.value })} placeholder="size-finder" aria-label="Product tag" />
          </Field>
        </Section>
        {seenAt ? <Section><OnPage href={themeHref} when={seenLabel(seenAt)} /></Section> : null}
      </div>
    ),
    words: (
      <div {...focusArea()} aria-label={twoStep ? 'Size helper' : 'Size advisor'} role="group">
        {twoStep ? (
          words(null, textField('Panel title', 'advisorTitle', 1), textField('Privacy note', 'privacyText', 1),
            textField('Result heading', 'resultTitle', 5), textField('Add to cart button', 'addToBagText', 5, '{size} becomes the size, e.g. 7'))
        ) : (
          <>
            {words('On every step', textField('Title', 'advisorTitle', 1, null, 'Panel title'), textField('Privacy note', 'privacyText', 1))}
            {words('1. Who is it for', textField('Heading', 'step1Title', 1, null, 'Step 1 heading'), textField('Small text', 'step1Text', 1, null, 'Step 1 small text'),
              textField('Woman', 'womenLabel', 1, null, 'Woman label'), textField('Man', 'menLabel', 1, null, 'Man label'))}
            {words('2. Height and weight', textField('Heading', 'step2Title', 2, null, 'Step 2 heading'), textField('Small text', 'step2Text', 2, null, 'Step 2 small text'))}
            {words('3. Build', textField('Heading', 'step3Title', 3, null, 'Step 3 heading'), textField('Small text', 'step3Text', 3, null, 'Step 3 small text'))}
            {words('Result', textField('While it works', 'creatingTitle', 4, null, 'Creating heading'), textField('Heading', 'resultTitle', 5, null, 'Result heading'),
              textField('Add to cart button', 'addToBagText', 5, '{size} becomes the size, e.g. M'))}
          </>
        )}
        {wordsChanged > 0 ? <Section><Button kind="l" small onClick={() => set({ texts: {} })}>Reset to default words</Button></Section> : null}
      </div>
    ),
    features: (
      <div {...focusArea()} aria-label="Shopper features" role="group">
        <Section>
          <div className="sf-fe">
            {feature('liveEstimate', twoStep ? 1 : 2, 'Likely size', baby ? 'Shows a size while parents move the sliders' : measure ? 'Shows a size while shoppers move the slider' : 'Shows a size while shoppers move the height and weight sliders')}
            {feature('rememberSize', twoStep ? 1 : 3, '“Remember my size”', 'Saves the size for next time, never the measurements')}
            {feature('addToBag', 5, 'Add to cart button', 'Picks the size and adds it to the cart in one tap')}
            {feature('sizeChart', 5, '“View size chart” link', 'Shows your size chart under the result')}
          </div>
        </Section>
        {/* Phase 47 — the seller's own try-on photos (clothing and lehenga only). */}
        {!measure && !baby && <TryOnPictures shop={shop} />}
      </div>
    ),
  };

  const live = isOn && !showPicker;
  const on = live && !!settings.enabled;
  const noChart = ownCount + lehengaCount === 0;
  // On top: the last step in the theme. In the sheet: what only the open tab is about (phase 193).
  const note = on && !editKind && !noChart && !seenAt && themeHref
    ? <AddToPage href={themeHref} what="the Find my size button" where="Put it under the size picker" quiet={dirty} /> : null;
  const tabNote = !on ? null : (
    <>
      {editKind && tab !== 'chart' ? (
        <div role="status" aria-label="Editing other products">
          <Note icon="look" action={<Button kind="l" small onClick={() => toggleOther('own')}>Back to {ownName.toLowerCase()}</Button>}><b>The preview shows {kindName(editKind).toLowerCase()}.</b> These settings are the same for every product.</Note>
        </div>
      ) : noChart ? (
        <Note icon="stock" action={tab === 'chart' ? null : <Button small onClick={() => openTab('chart')}>Add sizes</Button>}><b>Add your size chart.</b> Shoppers see the button once it has sizes.</Note>
      ) : null}
    </>
  );

  return (
    <Page
      title={NAME}
      beside={!dirty && message ? <span className="lo-ch is-ok" role="status">{message}</span> : null}
      right={live ? <OnStore name={NAME} on={!!settings.enabled} disabled={saving} onChange={(enabled) => save({ ...settings, enabled })} /> : null}
      note={note}
      tabs={on ? [
        { id: 'chart', name: 'Size charts', icon: 'stock', tone: 'cart' },
        { id: 'button', name: 'Button', icon: 'look' },
        { id: 'words', name: 'Words', icon: 'mail', tone: 'back' },
        { id: 'features', name: 'Extras', icon: 'gift', tone: 'offer' },
      ] : undefined}
      tab={tab} onTab={openTab}
      side={live ? (
        <Side auto>
          <div className="sf-side" style={fit.height ? { height: Math.ceil(fit.height * fit.scale) } : undefined}>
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
                show={on ? previewShow : 'card'}
                highlight={highlight}
                storeType={pv.type}
                measure={pv.measure}
                measureChart={pv.chart}
                baby={pv.baby}
                babyChart={babyRows}
                subject={pv.subject}
                simple
                toolbar={on ? (
                  <States label="What shoppers see" value={pmode} list={[['button', 'Button'], ['questions', 'Questions'], ['result', 'Result']]}
                    onChange={(m) => {
                      if (m === 'button') setPmode('button');
                      else showView(m === 'result' ? resultView : mv(twoStep ? 1 : 2));
                    }} />
                ) : null}
              />
            </div>
          </div>
        </Side>
      ) : null}
    >
      <WidgetStyle />
      <InlineStyle css={CSS} />
      {tabNote}
      {showPicker ? (
        <StoreTypePicker
          catalog={meta.storeTypes}
          current={storeType}
          onPick={pickType}
          onCancel={storeType !== '' ? () => setChoosing(false) : null}
        />
      ) : on ? body[tab] : (
        <>
          <StoreTypeCard type={typeInfo} onChange={() => setChoosing(true)} />
          {storeType === 'none' ? <NotNeededCard shop={shop} query={lastQuery} />
            : <Empty title="Find my size is off">Shoppers answer a few quick questions and get the right size from your chart, so fewer orders come back.</Empty>}
        </>
      )}
      {storeType !== '' && !choosing ? <SaveBar dirty={dirty} saving={saving} error={error} onSave={() => save()} onDiscard={discard} /> : null}
    </Page>
  );
}

/** A size chart: the size's name, its numbers, and a bin. */
function SizeTable({ label, heads, hl, rows, max, row, cells, onSize, onRemove, onAdd }) {
  return (
    <>
      {rows.length ? (
        <table className="lo-t sf-t" aria-label={label} {...hl}>
          <thead><tr><th>Size</th>{heads.map((h) => <th key={h}>{h}</th>)}<th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><input className="lo-i" value={r.size} maxLength={10} onChange={(e) => onSize(i, e.target.value)} aria-label={`${row(i)} size`} /></td>
                {cells(r, i).map((c, k) => <td key={k}>{c}</td>)}
                <td><button type="button" className="lo-xx" onClick={() => onRemove(i)} aria-label={`Remove ${row(i).charAt(0).toLowerCase()}${row(i).slice(1)}`}><Icon name="bin" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {rows.length < max ? <div className="sf-add"><Button kind="l" small {...hl} onClick={onAdd}>Add a size</Button></div> : null}
    </>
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

// Baby chart columns: [field, label, step].
const BABY_COLS = [['maxLength', 'Up to length (cm)', 0.5], ['maxWeight', 'Up to weight (kg)', 0.1], ['maxAge', 'Up to age (months)', 1]];

const CSS = `
.lo-b .stp-chosen{padding:6px 12px 12px}.sf-l>li+li:not(.is-now){box-shadow:none}
.sf-l .lo-co{color:#6B6560}.sf-ar{display:grid;color:#A8A29E;transition:transform .2s}.sf-ar .lo-ic{width:16px;height:16px}.is-now>.lo-rw .sf-ar{transform:rotate(90deg)}
.sf-bd{padding:4px 16px 18px 56px;animation:lo-in .26s var(--ease)}.sf-bd>.lo-q{margin-bottom:12px}.sf-ot{padding-top:22px}.sf-ot>.lo-h{margin:0 12px 6px}
.sf-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:2px 0 12px}
.lo-t.sf-t{max-width:680px;table-layout:fixed}.sf-t th{padding:0 10px 4px 2px;white-space:normal;vertical-align:bottom;line-height:18px}.sf-t td{height:auto;padding:5px 10px 5px 0;border:0}.sf-t td:last-child,.sf-t th:last-child{width:34px;padding-right:0}.sf-t .lo-i{height:38px;padding:0 12px}.sf-t .lo-xx .lo-ic,.sf-lt .lo-xx .lo-ic{width:17px;height:17px}
.sf-t input[type=number],.sf-nb input{appearance:textfield;-moz-appearance:textfield}.sf-t input::-webkit-inner-spin-button,.sf-nb input::-webkit-inner-spin-button{display:none}
.sf-add{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.sf-lh{display:grid;gap:14px;padding:14px 0 18px}.sf-lh+.sf-lh{border-top:1px solid #EFEDE9}.sf-lt{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}.sf-lt .lo-f{width:min(100%,220px)}.sf-lg{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px}.sf-lg .is-2{grid-column:span 2}.sf-rg{display:grid;grid-template-columns:1fr 1fr;gap:8px}.sf-nb>.lo-i{height:38px}
.sf-g{margin-top:16px}@media (min-width:560px){.lo-g.sf-2{grid-template-columns:1fr 1fr}}.sf-fe>.wg-li{min-height:58px;margin:0}.sf-fe>.wg-li+.wg-li{border-top:1px solid #EFEDE9}
.sf-side{align-self:stretch;overflow:visible}.sf-fit{transform-origin:top left}
@media (max-width:1099px){.sf-bd{padding-left:12px;padding-right:12px}}
@media (max-width:759px){.lo-b section.stp-chosen{padding:6px 8px 12px}.lo-b section.stp-chosen .stp-rcopy{flex-direction:column;align-items:flex-start;gap:0}.sf-ot>.lo-h{margin:0 8px 6px}.sf-l .lo-rw .sf-none{display:none}.sf-side{height:auto!important}.sf-fit{transform:none!important;width:100%!important}.sf-bd{padding:4px 8px 16px}.sf-t th:first-child{width:29%}.sf-t th,.sf-t td{padding-right:6px}.sf-t .lo-i{height:42px;padding:0 8px}.sf-t td:last-child,.sf-t th:last-child{width:30px}.sf-t .lo-xx{width:30px}.sf-lg{grid-template-columns:1fr 1fr}.sf-bar .lo-seg button{padding:0 12px}}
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
