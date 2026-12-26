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
import { Page, Side, Window } from '../look';

/**
 * Features: every feature of the app, a tab per group, the ones that earn the most first. The picked one plays on
 * the dark side with its steps (in a window on a phone); Manage goes to its page. The search takes a feature's name
 * or a problem. Fetched: the On/Off of each switch, and whether WhatsApp sending is on for the store.
 */

const GROUP = { cod: ['Cash on delivery', 'cart'], offers: ['Offers', 'offer'], messages: ['Messages', 'done'], widgets: ['Store widgets', 'look'], reports: ['Customers', 'back'], settings: ['Settings', ''] };
const TAB_ICON = { popular: 'star', cod: 'cod', offers: 'price', messages: 'mail', widgets: 'look', reports: 'people', settings: 'sliders' };

const Icon = ({ name }) => <span className="lo-sq" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg(name) }} />;

/** The moving picture: a 360×220 canvas scaled to fit its box. */
function Stage({ html }) {
  const ref = useRef(null);
  const cv = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => { if (el.clientWidth) el.style.setProperty('--k', (el.clientWidth / 360).toFixed(3)); };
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

/** The name or the line under it with the typed letters marked, at the start of a word. */
function Marked({ text, mark }) {
  const m = mark.trim().toLowerCase();
  if (!m) return text;
  const low = text.toLowerCase();
  let at = low.startsWith(m) ? 0 : low.indexOf(` ${m}`) + 1;
  if (!at && !low.startsWith(m)) at = -1;
  if (at < 0) return text;
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + m.length)}</mark>{text.slice(at + m.length)}</>;
}

/** The line above the results: what was understood. */
function resultTitle(found, q) {
  if (found.kind === 'letter') return `Features with “${q.trim().toUpperCase()}”`;
  if (found.kind === 'problem') return 'Features that can help';
  return 'Search results';
}

function Row({ f, tone, state, href, on, onPick, mark = '', helps = '' }) {
  return (
    <li className={`lo-ro${on ? ' is-now' : ''}`} data-id={f.id}>
      <div className={`lo-rw${tone ? ` t-${tone}` : ''}`}>
        <Icon name={f.ic} />
        <button type="button" className="lo-nm" aria-label={`Preview ${f.name}`} aria-pressed={on} onClick={onPick}>
          <Marked text={f.name} mark={mark} />
          <small>{helps ? `Helps with: ${helps}` : <Marked text={DESC[f.id]} mark={mark.trim().length > 1 ? mark : ''} />}</small>
        </button>
        {state === null ? null : <span className={`lo-ch${state ? ' is-ok' : ''}`}>{state ? 'On' : 'Off'}</span>}
        <Link className="lo-btn is-l is-s" href={href} aria-label={`Manage ${f.name}`}>Manage</Link>
      </div>
    </li>
  );
}

function Preview({ f, step, setStep }) {
  return (
    <div className="ccf-ft" role="group" aria-label={`${f.name} preview`}>
      <Stage key={`${f.id}-${step}`} html={picture(f, step)} />
      <ol>
        {f.steps.map((t, i) => (
          <li key={t}><button type="button" className={i === step ? 'on' : ''} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}><i>{i + 1}</i>{t}</button></li>
        ))}
      </ol>
    </div>
  );
}

export default function Features({ shop, search = '' }) {
  const whatsappAvailable = useWhatsAppAvailable(shop);
  // The store's own products in the pictures (sample kurta until it loads, or when there is none).
  setStoreProducts(useStoreProducts(shop));
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('popular');
  const [open, setOpen] = useState(null); // { id, step }
  const [status, setStatus] = useState(null); // { [id]: true|false } once loaded
  const [phone, setPhone] = useState(false);

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia('(max-width: 759px)');
    const set = () => setPhone(m.matches);
    set();
    m.addEventListener('change', set);
    return () => m.removeEventListener('change', set);
  }, []);

  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    apiGet(`/api/feature-status/${encodeURIComponent(shop)}`)
      .then((d) => { if (live && d && d.status) setStatus(d.status); })
      .catch(() => { /* no On/Off; everything else still works */ });
    return () => { live = false; };
  }, [shop]);

  const box = useRef(null);
  const groups = useMemo(() => listGroups({ whatsappAvailable }), [whatsappAvailable]);
  const all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const toneOf = useMemo(() => Object.fromEntries(groups.flatMap((g) => g.items.map((f) => [f.id, GROUP[g.key][1]]))), [groups]);
  const tabs = [{ id: 'popular', name: 'Most popular', icon: TAB_ICON.popular }, ...groups.map((g) => ({ id: g.key, name: GROUP[g.key][0], icon: TAB_ICON[g.key], tone: GROUP[g.key][1] }))];
  const searching = !!q.trim();
  const found = useMemo(() => searchFeatures(q, { whatsappAvailable }), [q, whatsappAvailable]);
  const rows = searching ? found.items
    : (tab === 'popular' ? POPULAR.map((id) => all.find((f) => f.id === id)).filter(Boolean) : groups.find((g) => g.key === tab).items).map((f) => ({ f }));

  const stateOf = (f) => (status && SWITCH_IDS.includes(f.id) && typeof status[f.id] === 'boolean' ? status[f.id] : null);
  const switches = all.filter((f) => SWITCH_IDS.includes(f.id));
  const searchFor = (text) => { setQ(text); if (box.current) box.current.focus(); };

  const picked = open && rows.some((r) => r.f.id === open.id) ? featureById[open.id] : null;
  const now = picked || (phone || !rows.length ? null : rows[0].f);
  const step = picked ? open.step : 0;
  const seen = now ? <Preview f={now} step={step} setStep={(i) => setOpen({ id: now.id, step: i })} /> : null;

  return (
    <Page title="Features" tabs={tabs} tab={searching ? '' : tab} onTab={(id) => { setQ(''); setOpen(null); setTab(id); }}
      beside={(
        <label className="ft-q">
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg('search') }} />
          <input ref={box} type="search" placeholder="Search a feature or a problem" autoComplete="off" spellCheck={false} aria-label="Search features" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      )}
      right={status ? <span className="ft-on">{switches.filter((f) => stateOf(f)).length} of {switches.length} turned on</span> : null}
      side={!phone && seen ? <Side auto>{seen}</Side> : null}>
      <InlineStyle css={CSS + VISUAL_CSS} />
      {searching && rows.length ? (
        <p className="lo-hd" role="status"><span>
          {resultTitle(found, q)}{found.corrected ? <> · Showing results for <b>{found.corrected}</b></> : null}{found.problem ? ` · ${found.problem}` : null}
        </span></p>
      ) : null}
      {rows.length ? (
        <ul data-sec={searching ? 'results' : tab} data-tour="features">
          {rows.map(({ f, helps }) => (
            <Row key={f.id} f={f} tone={toneOf[f.id]} state={stateOf(f)} href={adminHref(f.to, search)} on={!!now && now.id === f.id} onPick={() => setOpen({ id: f.id, step: 0 })}
              mark={searching ? found.corrected || q : ''} helps={searching && helps && helps !== found.problem ? helps : ''} />
          ))}
        </ul>
      ) : (
        <div className="lo-no">
          <b role="status">No features match “{q.trim()}”</b>
          <p>Say the problem in your own words, or try one of these.</p>
          <div className="ft-try">{EXAMPLES.map((t) => <button key={t} type="button" className="lo-ch" onClick={() => searchFor(t)}>{t}</button>)}</div>
          <button type="button" className="lo-btn is-l" onClick={() => searchFor('')}>Clear search</button>
        </div>
      )}
      {phone && picked ? <Window title={picked.name} onClose={() => setOpen(null)}><div className="ft-w"><Side auto>{seen}</Side></div></Window> : null}
    </Page>
  );
}

const CSS = `
.ft-q{display:flex;align-items:center;gap:9px;width:300px;height:38px;padding:0 16px 0 14px;border-radius:99px;background:#fff;color:#78716C;box-shadow:0 0 0 1px rgba(28,25,23,.1)}.ft-q:focus-within{box-shadow:0 0 0 2px var(--ac)}.ft-q svg{display:block;width:16px;height:16px}
.ft-q input{flex:1;min-width:0;border:0;outline:0!important;background:none;color:#0B0B12;font-size:14px}.ft-q input::placeholder{color:#78716C}.ft-on{color:#57534E;font-weight:500;white-space:nowrap}
.lo-sq>svg{width:17px;height:17px}.lo [data-id] mark{border-radius:3px;background:#FFEF9D;color:inherit}.lo-hd b{font-weight:550;color:#0B0B12}
.ft-try{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:6px}.ft-try .lo-ch{line-height:32px;padding:0 14px}
.lo-dk .ccf-ft{width:100%}.ccf-ft .ft-stg{position:relative;overflow:hidden;aspect-ratio:360/220;border-radius:16px;background:linear-gradient(180deg,#FAFAF9,#F1F0ED);box-shadow:0 0 0 1px rgba(255,255,255,.16),0 40px 80px -20px rgba(0,0,0,.75)}
.ccf-ft ol{margin-top:20px}.ccf-ft ol button{display:flex;align-items:flex-start;gap:14px;width:100%;padding:11px 6px;color:rgba(255,255,255,.72);font-size:14.5px;line-height:22px;transition:color .16s}.ccf-ft ol button:hover,.ccf-ft ol button.on{color:#fff}.ccf-ft ol button.on{font-weight:550}
.ccf-ft ol i{display:grid;place-items:center;flex:none;width:24px;height:24px;margin-top:-1px;border-radius:50%;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.4);font-style:normal;font-size:12.5px;font-weight:600;transition:background .16s}.ccf-ft ol .on i{background:#fff;color:#0B0B12}
.ft-w .lo-dk{position:relative;margin:0;min-height:0}
@media (min-width:1620px){.ft-q{width:360px}.ccf-ft ol{margin-top:26px}.ccf-ft ol button{padding:13px 8px;font-size:16px;line-height:24px}}
@media (max-width:1099px){.ft-on{display:none}}
@media (max-width:759px){.ft-q{width:100%;height:44px}.lo [data-id] .lo-nm small{display:none}.ft-q input{font-size:16px}}
`;
