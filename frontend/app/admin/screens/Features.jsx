'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import InlineStyle from '../../components/InlineStyle';
import { adminHref } from '../components/EmptyState';
import { useWhatsAppAvailable } from '../components/AdminNav';
import { apiGet } from '../../../lib/api';
import { DESC, POPULAR, SWITCH_IDS, featureById, listGroups } from '../components/featureCatalog';
import { searchFeatures, EXAMPLES } from '../lib/featureSearch';
import { V, S, svg, VISUAL_CSS, setStoreProducts, withStoreProducts } from '../components/featureVisuals';
import { useStoreProducts } from '../../../lib/storeProduct';

/**
 * Phase 123 — Features: every feature as a list in groups (approved design). Each row shows whether the feature
 * is on, a short line, Preview and Manage. Preview opens right under the feature with the moving picture and the
 * steps, and the other features are lightly shaded (phase 154).
 * Right side: Quick stats and Most popular. The only things fetched: the On/Off of each switch, and whether
 * WhatsApp sending is on for the store.
 */

const Icon = ({ name, sw }) => <span className="ft-i" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg(name, sw) }} />;
const CHECK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const DASH = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>;
const CLOSE = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;

/** The moving picture: a 360×220 canvas scaled to fit its box. */
function Stage({ html }) {
  const ref = useRef(null);
  const cv = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      const w = el.clientWidth; const h = el.clientHeight;
      if (!w || !h) return;
      el.style.setProperty('--k', Math.min(Math.min(w / 360, h / 220) * 0.98, 1.55).toFixed(3));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    // Markup from featureVisuals.js. The only shop data in it is the store's product name (escaped) and its
    // Shopify https picture URL (phase 139).
    if (cv.current) cv.current.innerHTML = html;
  }, [html]);
  return <div ref={ref} className="ft-stg"><div ref={cv} className="cv" /></div>;
}

const picture = (f, step) => withStoreProducts(S[f.id] && S[f.id][step] ? S[f.id][step]() : V[f.id]());

function Mark({ f, state }) {
  if (state === true) return <span className="ft-mark is-on">{CHECK}</span>;
  if (state === false) return <span className="ft-mark is-off">{DASH}</span>;
  return <span className="ft-mark is-page"><Icon name={f.ic} /></span>;
}

/** The name or subtitle with the typed letters marked, at the start of a word. */
function Name({ text, mark }) {
  const m = mark.trim().toLowerCase();
  if (!m) return text;
  const low = text.toLowerCase();
  let at = low.startsWith(m) ? 0 : low.indexOf(` ${m}`) + 1;
  if (!at && !low.startsWith(m)) at = -1;
  if (at < 0) return text;
  return <span>{text.slice(0, at)}<mark>{text.slice(at, at + m.length)}</mark>{text.slice(at + m.length)}</span>;
}

/** The line above the results: what was understood, and how many features. */
function resultTitle(found, q) {
  if (found.kind === 'letter') return `Features with “${q.trim().toUpperCase()}”`;
  if (found.kind === 'problem') return 'Features that can help';
  return 'Search results';
}

function Row({ f, state, href, onPreview, isOpen = false, dim = false, panel = null, mark = '', helps = '' }) {
  return (
    <div className={`ft-item${isOpen ? ' is-open' : ''}${dim ? ' is-dim' : ''}`} data-id={f.id}>
      <div className="ft-row">
        <button type="button" className="ft-main" onClick={onPreview} aria-expanded={isOpen}
          aria-controls={isOpen ? `ft-prev-${f.id}` : undefined} aria-label={`Preview ${f.name}`}>
          <Mark f={f} state={state} />
          <span className="ft-txt">
            <span className="ft-name"><Name text={f.name} mark={mark} />{f.isNew ? <span className="ft-badge">New</span> : null}</span>
            <span className="ft-desc"><Name text={DESC[f.id]} mark={mark.trim().length > 1 ? mark : ''} /></span>
            {helps ? <span className="ft-helps">Helps with: {helps}</span> : null}
          </span>
        </button>
        {state === true ? <span className="ft-pill is-on"><i />On</span> : null}
        {state === false ? <span className="ft-pill is-off"><i />Off</span> : null}
        <button type="button" className="ft-link" onClick={onPreview} tabIndex={-1} aria-hidden="true">{isOpen ? 'Close' : 'Preview'}</button>
        <Link className="ft-btn ft-2" href={href} aria-label={`Manage ${f.name}`}>Manage</Link>
      </div>
      {panel}
    </div>
  );
}

/** Brings a just-opened preview into view, below the search strip that stays at the top. */
function showPanel(panel) {
  const item = panel.closest('.ft-item');
  const page = panel.closest('.ft-page');
  const head = page && page.querySelector('.ft-head');
  if (!item || !head || !head.offsetHeight) return;
  const line = head.offsetHeight + (parseFloat(window.getComputedStyle(head).top) || 0) + 8;
  const top = item.getBoundingClientRect().top;
  if (top >= line && panel.getBoundingClientRect().bottom <= window.innerHeight) return;
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (Math.abs(top - line) > 1) window.scrollTo({ top: window.scrollY + top - line, behavior: calm ? 'auto' : 'smooth' });
}

function PreviewPanel({ f, step, setStep, onClose }) {
  const box = useRef(null);
  const last = step >= f.steps.length - 1;
  useEffect(() => {
    if (box.current) showPanel(box.current);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div ref={box} className="ft-panel" id={`ft-prev-${f.id}`} role="group" aria-label={`${f.name} preview`} data-xp={f.id}>
      <Stage key={`${f.id}-${step}`} html={picture(f, step)} />
      <div className="ft-side">
        <div className="ft-xhead">
          <h3 className="ft-h3">How it works</h3>
          <button type="button" className="ft-x" onClick={onClose} aria-label="Close preview">{CLOSE}</button>
        </div>
        <ol className="ft-steps">
          {f.steps.map((t, i) => (
            <li key={t}>
              <button type="button" className={`ft-step${i < step ? ' is-done' : i === step ? ' is-on' : ''}`}
                aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
                <span className="ft-mk">{i < step ? '✓' : i + 1}</span><span>{t}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="ft-foot">
          {step > 0 ? <button type="button" className="ft-btn ft-2" onClick={() => setStep(step - 1)}>Back</button> : null}
          {last
            ? <button type="button" className="ft-btn ft-1" onClick={onClose}>Done</button>
            : <button type="button" className="ft-btn ft-1" onClick={() => setStep(step + 1)}>Next</button>}
        </div>
      </div>
    </div>
  );
}

export default function Features({ shop, search = '' }) {
  const whatsappAvailable = useWhatsAppAvailable(shop);
  // The store's own products in the pictures (sample kurta until it loads, or when there is none).
  setStoreProducts(useStoreProducts(shop));
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // { id, step }
  const [status, setStatus] = useState(null); // { [id]: true|false } once loaded

  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    apiGet(`/api/feature-status/${encodeURIComponent(shop)}`)
      .then((d) => { if (live && d && d.status) setStatus(d.status); })
      .catch(() => { /* no On/Off labels; everything else still works */ });
    return () => { live = false; };
  }, [shop]);

  const groups = useMemo(() => listGroups({ whatsappAvailable }), [whatsappAvailable]);
  const searching = !!q.trim();
  const found = useMemo(() => searchFeatures(q, { whatsappAvailable }), [q, whatsappAvailable]);
  const box = useRef(null);
  const searchFor = (text) => { setQ(text); if (box.current) box.current.focus(); };
  const shown = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const hrefOf = (f) => adminHref(f.to, search);
  const stateOf = (f) => (status && SWITCH_IDS.includes(f.id) && typeof status[f.id] === 'boolean' ? status[f.id] : null);
  const switches = shown.filter((f) => SWITCH_IDS.includes(f.id));
  const onCount = switches.filter((f) => stateOf(f) === true).length;
  // Clicking the open feature closes it; another one moves the preview there.
  const preview = (id) => setOpen((o) => (o && o.id === id ? null : { id, step: 0 }));
  const root = useRef(null);
  const openId = open ? open.id : null;
  const close = React.useCallback(() => {
    // Closed from inside the preview: the keyboard goes back to the feature's row.
    const panel = openId && document.getElementById(`ft-prev-${openId}`);
    if (panel && panel.contains(document.activeElement)) {
      const btn = root.current && root.current.querySelector(`[data-id="${openId}"] .ft-main`);
      if (btn) btn.focus({ preventScroll: true });
    }
    setOpen(null);
  }, [openId]);
  const listed = searching ? found.items.map((x) => x.f.id) : shown.map((f) => f.id);
  const current = openId && listed.includes(openId) ? featureById[openId] : null;
  // From Most popular: a search that hides the feature is cleared first.
  const previewPopular = (id) => {
    if (!listed.includes(id)) setQ('');
    setOpen({ id, step: 0 });
  };
  const rowProps = (f) => ({
    f,
    state: stateOf(f),
    href: hrefOf(f),
    onPreview: () => preview(f.id),
    isOpen: !!current && current.id === f.id,
    dim: !!current && current.id !== f.id,
    panel: current && current.id === f.id ? (
      <PreviewPanel f={f} step={open.step} onClose={close} setStep={(i) => setOpen((o) => (o ? { ...o, step: i } : o))} />
    ) : null,
  });

  return (
    <div className="ccf-ft" ref={root}>
      <InlineStyle css={CSS + VISUAL_CSS} />
      <div className="ft-page">
        <div className="ft-head">
          <div>
            <h1 className="ft-h1">Features</h1>
            <p className="ft-sub">Turn on and set up everything the app does</p>
          </div>
          <label className="ft-search">
            <Icon name="search" />
            <input ref={box} type="search" placeholder="Search a feature or a problem" autoComplete="off" spellCheck={false} aria-label="Search features" value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (window.scrollY > 0) window.scrollTo(0, 0); // matches start at the top of the list
              }} />
          </label>
        </div>

        <div className="ft-cols">
          <div className="ft-main-col">
            {!searching ? groups.map((g) => (
              <section key={g.key} className="ft-card" data-sec={g.key} data-tour={g === groups[0] ? 'features' : undefined} aria-labelledby={`ft-h-${g.key}`}>
                <div className="ft-ch">
                  <h2 className="ft-h2" id={`ft-h-${g.key}`}>{g.label}</h2>
                  <p className="ft-chs">{g.sub}</p>
                </div>
                {g.items.map((f) => (
                  <Row key={f.id} {...rowProps(f)} />
                ))}
              </section>
            )) : found.items.length ? (
              <section className="ft-card" data-sec="results" aria-labelledby="ft-h-results">
                <div className="ft-ch">
                  <h2 className="ft-h2" id="ft-h-results">{resultTitle(found, q)}</h2>
                  <p className="ft-chs" role="status">
                    {found.corrected ? <>Showing results for <b>{found.corrected}</b> · </> : null}
                    {found.problem ? <>{found.problem} · </> : null}
                    {found.items.length === 1 ? '1 feature' : `${found.items.length} features`}
                  </p>
                </div>
                {found.items.map(({ f, helps }) => (
                  <Row key={f.id} {...rowProps(f)}
                    mark={found.corrected || q} helps={helps && helps !== found.problem ? helps : ''} />
                ))}
              </section>
            ) : (
              <div className="ft-card ft-empty">
                <h2 className="ft-h2" role="status">No features match “{q.trim()}”</h2>
                <p className="ft-chs">Try a feature name, or say the problem in your own words.</p>
                <div className="ft-tries">
                  {EXAMPLES.map((t) => <button key={t} type="button" className="ft-try" onClick={() => searchFor(t)}>{t}</button>)}
                </div>
                <button type="button" className="ft-btn ft-2" onClick={() => searchFor('')}>Clear search</button>
              </div>
            )}
          </div>

          <aside className="ft-aside">
            <section className="ft-card ft-pad" aria-labelledby="ft-h-stats">
              <h2 className="ft-h2" id="ft-h-stats">Quick stats</h2>
              <div className="ft-stat"><span>Turned on</span><b>{status ? onCount : '–'}</b></div>
              <div className="ft-stat"><span>Can be turned on</span><b>{switches.length}</b></div>
              <div className="ft-stat"><span>All features</span><b>{shown.length}</b></div>
              <div className="ft-meter" aria-hidden="true"><i style={{ width: `${status && switches.length ? Math.round((onCount / switches.length) * 100) : 0}%` }} /></div>
            </section>
            <section className="ft-card ft-pad" aria-labelledby="ft-h-pop">
              <h2 className="ft-h2" id="ft-h-pop">Most popular</h2>
              <p className="ft-chs">The features that bring in or save the most money.</p>
              <ul className="ft-pop">
                {POPULAR.map((id) => shown.find((f) => f.id === id)).filter(Boolean).map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => previewPopular(f.id)}><span>{f.name}</span><Icon name="chevR" sw={2} /></button>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

const CARD_SHADOW = '0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04)';

const CSS = `
.ccf-ft{font-family:Inter,-apple-system,BlinkMacSystemFont,'San Francisco','Segoe UI',Roboto,'Helvetica Neue',sans-serif;-webkit-font-smoothing:antialiased;color:#303030}
.ccf-ft .ft-page{max-width:1120px;margin:0 auto;padding:8px 20px 48px}
/* Title left, search in the middle; the whole strip stays at the top while the list scrolls. */
.ccf-ft .ft-card{scroll-margin-top:84px}
.ccf-ft .ft-head{position:sticky;top:0;z-index:20;display:grid;grid-template-columns:1fr minmax(0,420px) 1fr;align-items:center;gap:16px;margin:0 -20px;padding:12px 20px;background:#F1F1F1}
.ccf-ft .ft-h1{font-size:20px;line-height:28px;font-weight:650;margin:0;letter-spacing:-.01em}
.ccf-ft .ft-sub{margin:2px 0 0;font-size:13px;color:#616161}
.ccf-ft .ft-search{width:100%;height:36px;border-radius:8px;background:#fff;box-shadow:inset 0 0 0 1px #8A8A8A33,0 1px 0 #E3E3E3;display:flex;align-items:center;gap:6px;padding:0 10px;color:#8A8A8A;box-sizing:border-box}
.ccf-ft .ft-search input{border:0;outline:0;background:transparent;font:inherit;font-size:13px;color:#303030;flex:1;min-width:0;padding:0}
.ccf-ft .ft-search:focus-within{box-shadow:inset 0 0 0 2px #005BD3}
.ccf-ft .ft-i{display:inline-flex}
.ccf-ft .ft-i svg{width:16px;height:16px}
.ccf-ft .ft-cols{display:flex;flex-wrap:wrap;gap:20px;margin-top:8px;align-items:flex-start}
.ccf-ft .ft-main-col{flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:16px}
.ccf-ft .ft-aside{flex:1 1 260px;min-width:0;display:flex;flex-direction:column;gap:16px;position:sticky;top:84px}
.ccf-ft .ft-card{background:#fff;border-radius:12px;box-shadow:${CARD_SHADOW};overflow:hidden}
.ccf-ft .ft-pad{padding:16px}
.ccf-ft .ft-ch{padding:16px 16px 10px}
.ccf-ft .ft-h2{font-size:14px;line-height:20px;font-weight:650;margin:0}
.ccf-ft .ft-chs{margin:2px 0 0;font-size:13px;color:#616161}
.ccf-ft .ft-item{border-top:1px solid #EBEBEB;transition:opacity .2s ease}
.ccf-ft .ft-row{display:flex;align-items:center;gap:12px;padding:10px 16px}
.ccf-ft .ft-row:hover{background:#FAFAFA}
/* One preview is open: the others stay readable and usable, just lighter. */
.ccf-ft .ft-item.is-dim{opacity:.55}
.ccf-ft .ft-item.is-dim:hover,.ccf-ft .ft-item.is-dim:focus-within{opacity:1}
.ccf-ft .ft-item.is-open .ft-row{background:#F7F7F7}
.ccf-ft .ft-main{flex:1;min-width:0;display:flex;align-items:center;gap:12px;min-height:40px;padding:0;border:0;background:none;text-align:left;cursor:pointer;font:inherit;color:inherit}
.ccf-ft .ft-mark{width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.ccf-ft .ft-mark svg{width:13px;height:13px}
.ccf-ft .ft-mark.is-on{background:#29845A;color:#fff}
.ccf-ft .ft-mark.is-off{background:#E3E3E3;color:#616161}
.ccf-ft .ft-mark.is-page{background:#F1F1F1;color:#4A4A4A}
.ccf-ft .ft-mark.is-page svg{width:14px;height:14px}
.ccf-ft .ft-txt{min-width:0;display:flex;flex-direction:column}
.ccf-ft .ft-name{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;line-height:20px}
.ccf-ft .ft-desc{font-size:13px;color:#616161;line-height:18px}
.ccf-ft .ft-name mark,.ccf-ft .ft-desc mark{background:#FFEF9D;color:inherit;border-radius:3px;padding:0 1px;margin:0 -1px}
.ccf-ft .ft-helps{font-size:12px;line-height:18px;color:#0C5132}
.ccf-ft .ft-chs b{color:#303030;font-weight:600}
.ccf-ft .ft-tries{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.ccf-ft .ft-try{height:32px;padding:0 12px;border:0;border-radius:16px;background:#F1F1F1;color:#303030;font:inherit;font-size:13px;font-weight:500;cursor:pointer}
.ccf-ft .ft-try:hover{background:#E3E3E3}
.ccf-ft .ft-try:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.ccf-ft .ft-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;font-size:12px;font-weight:550;white-space:nowrap;background:#E0F0FF;color:#00527C}
.ccf-ft .ft-pill{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border-radius:8px;font-size:12px;font-weight:600;white-space:nowrap;flex-shrink:0}
.ccf-ft .ft-pill i{width:6px;height:6px;border-radius:50%}
.ccf-ft .ft-pill.is-on{background:#CDFEE1;color:#0C5132}.ccf-ft .ft-pill.is-on i{background:#29845A}
.ccf-ft .ft-pill.is-off{background:#F1F1F1;color:#616161}.ccf-ft .ft-pill.is-off i{background:#8A8A8A}
.ccf-ft .ft-link{border:0;background:none;padding:6px 4px;font:inherit;font-size:13px;font-weight:500;color:#005BD3;cursor:pointer;flex-shrink:0}
.ccf-ft .ft-link:hover{text-decoration:underline}
.ccf-ft .ft-btn{height:32px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 12px;border-radius:8px;border:0;font-family:inherit;font-size:13px;font-weight:550;cursor:pointer;white-space:nowrap;text-decoration:none;box-sizing:border-box;flex-shrink:0}
.ccf-ft .ft-1{background:linear-gradient(180deg,#3A3A3A,#262626);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 1px 0 #000}
.ccf-ft .ft-1:hover{background:#1A1A1A}
.ccf-ft .ft-2{background:#fff;color:#303030;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3}
.ccf-ft .ft-2:hover{background:#F7F7F7}
.ccf-ft .ft-btn:focus-visible,.ccf-ft .ft-main:focus-visible,.ccf-ft .ft-step:focus-visible,.ccf-ft .ft-pop button:focus-visible,.ccf-ft .ft-x:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.ccf-ft .ft-stat{display:flex;justify-content:space-between;font-size:13px;padding:6px 0;color:#616161}
.ccf-ft .ft-stat:first-of-type{margin-top:8px}
.ccf-ft .ft-stat b{color:#303030}
.ccf-ft .ft-meter{height:8px;border-radius:4px;background:#F1F1F1;margin-top:8px;overflow:hidden}
.ccf-ft .ft-meter i{display:block;height:100%;background:#29845A;border-radius:4px;transition:width .4s}
.ccf-ft .ft-pop{list-style:none;margin:8px 0 0;padding:0}
.ccf-ft .ft-pop button{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:40px;padding:0;border:0;border-top:1px solid #F1F1F1;background:none;font:inherit;font-size:13px;color:#303030;cursor:pointer;text-align:left}
.ccf-ft .ft-pop button .ft-i{color:#8A8A8A}
.ccf-ft .ft-pop button:hover span:first-child{text-decoration:underline}
.ccf-ft .ft-empty{padding:40px 16px;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center}

.ccf-ft .ft-panel{display:flex;border-top:1px solid #EBEBEB;background:#fff;animation:ccfft-open .22s ease}
.ccf-ft .ft-panel .ft-stg{position:relative;overflow:hidden;flex:0 0 54%;min-height:320px;background:linear-gradient(180deg,#F7F7F7 0%,#F0F0F0 100%)}
.ccf-ft .ft-side{flex:1;display:flex;flex-direction:column;padding:16px;min-width:0}
.ccf-ft .ft-xhead{display:flex;align-items:center;gap:8px}
.ccf-ft .ft-h3{font-size:14px;line-height:20px;font-weight:650;margin:0}
.ccf-ft .ft-x{margin-left:auto;width:32px;height:32px;border:0;border-radius:8px;background:none;color:#616161;display:flex;align-items:center;justify-content:center;cursor:pointer}
.ccf-ft .ft-x:hover{background:#F1F1F1}
.ccf-ft .ft-x svg{width:16px;height:16px}
.ccf-ft .ft-steps{list-style:none;margin:6px 0 0;padding:0;flex:1}
.ccf-ft .ft-step{display:flex;align-items:flex-start;gap:12px;padding:10px 0;border:0;border-top:1px solid #F1F1F1;cursor:pointer;color:#8A8A8A;font-family:inherit;font-size:13px;line-height:20px;width:100%;background:none;text-align:left;font-weight:450}
.ccf-ft .ft-mk{width:24px;height:24px;border-radius:50%;border:1.5px solid #CCCCCC;color:#8A8A8A;font-size:12px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:-2px;box-sizing:border-box}
.ccf-ft .ft-step.is-done{color:#616161}
.ccf-ft .ft-step.is-done .ft-mk{border-color:#0C5132;background:#CDFEE1;color:#0C5132}
.ccf-ft .ft-step.is-on{color:#303030;font-weight:600}
.ccf-ft .ft-step.is-on .ft-mk{border-color:#303030;background:#303030;color:#fff}
.ccf-ft .ft-foot{display:flex;justify-content:flex-end;gap:8px;padding-top:16px;margin-top:12px;border-top:1px solid #EBEBEB}
@keyframes ccfft-open{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}

@media (max-width:719px){
  .ccf-ft .ft-page{padding:0 12px 32px}
  /* Phones: the title scrolls away and only the search stays. */
  .ccf-ft .ft-head{top:-60px;grid-template-columns:minmax(0,1fr);gap:12px;margin:0 -12px;padding:12px}
  .ccf-ft .ft-aside{position:static}
  .ccf-ft .ft-row{flex-wrap:wrap;gap:8px 12px}
  .ccf-ft .ft-main{flex-basis:100%}
  .ccf-ft .ft-row .ft-pill{margin-left:36px}
  .ccf-ft .ft-link{display:none}
  .ccf-ft .ft-row .ft-btn{margin-left:auto}
  .ccf-ft .ft-panel{flex-direction:column}
  .ccf-ft .ft-panel .ft-stg{flex-basis:auto;min-height:220px;height:220px}
}
@media (prefers-reduced-motion:reduce){
  .ccf-ft .ft-panel{animation:none}
  .ccf-ft .ft-item{transition:none}
  .ccf-ft .ft-meter i{transition:none}
}
`;
