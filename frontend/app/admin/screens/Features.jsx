'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import InlineStyle from '../../components/InlineStyle';
import { adminHref } from '../components/EmptyState';
import { useWhatsAppAvailable } from '../components/AdminNav';
import { featureSections, featureById } from '../components/featureCatalog';
import { V, S, svg, VISUAL_CSS } from '../components/featureVisuals';

/**
 * Phase F1 — Features: every feature in the app on one page, with a picture, How it works and an Open link.
 * Most popular first, then the menu's groups. Desktop: cards; the picture plays on hover and a click opens the
 * steps inline beside it. Phone: one line per feature; a tap opens the steps inline, swipeable.
 * Static content only: nothing here is fetched except whether WhatsApp sending is on for the store.
 */

const NARROW = '(max-width: 639px)';
const POSTER_MS = 7000; // a still card shows its picture as it looks once everything has appeared

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(NARROW);
    const on = () => setNarrow(!!mq.matches);
    on();
    if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else if (mq.removeListener) mq.removeListener(on); };
  }, []);
  return narrow;
}

function seek(el, ms) {
  if (!el || typeof el.getAnimations !== 'function') return;
  el.getAnimations({ subtree: true }).forEach((a) => { try { a.currentTime = ms; } catch (e) { /* finished or idle */ } });
}

const Icon = ({ name, sw }) => <span className="ft-i" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg(name, sw) }} />;

/**
 * The picture: a 360×220 canvas scaled to fit. `still` = rest on the poster frame (cards).
 * The markup is written here, not by React, so the poster frame is set right after the elements (and their
 * CSS animations) exist and nothing re-creates them afterwards.
 */
function Stage({ html, still = false }) {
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
    if (!cv.current) return;
    cv.current.innerHTML = html; // static markup from featureVisuals.js, never shop or user data
    if (still) seek(ref.current, POSTER_MS);
  }, [html, still]);
  return (
    <div ref={ref} className="ft-stg">
      <div ref={cv} className="cv" />
    </div>
  );
}

const picture = (f, step) => (step != null && S[f.id] && S[f.id][step] ? S[f.id][step]() : V[f.id]());
const NewBadge = ({ f }) => (f.isNew ? <span className="ft-badge">New</span> : null);

function Footer({ f, step, href, onClose, onNext }) {
  const last = step >= f.steps.length - 1;
  return (
    <div className="ft-foot">
      <button type="button" className="ft-btn ft-plain" onClick={onClose}>{last ? 'Done' : 'Skip'}</button>
      <span className="ft-r">
        {last ? (
          <Link className="ft-btn ft-1" href={href}>Open</Link>
        ) : (
          <>
            <Link className="ft-btn ft-2" href={href}>Open</Link>
            <button type="button" className="ft-btn ft-1" onClick={onNext}>Next</button>
          </>
        )}
      </span>
    </div>
  );
}

/* Desktop */
function Card({ f, href, onHow }) {
  const ref = useRef(null);
  const stage = () => ref.current && ref.current.querySelector('.ft-stg');
  return (
    <article ref={ref} className="ft-card" data-id={f.id}
      onMouseEnter={() => seek(stage(), 0)} onMouseLeave={() => seek(stage(), POSTER_MS)}>
      <button type="button" className="ft-stgbtn" onClick={onHow} aria-label={`How ${f.name} works`}>
        <Stage html={picture(f)} still />
        <span className="ft-hint"><Icon name="play" />How it works</span>
      </button>
      <div className="ft-cb">
        <div className="ft-name"><span>{f.name}</span><NewBadge f={f} /></div>
        <Link className="ft-btn ft-plain ft-open" href={href}>Open</Link>
      </div>
    </article>
  );
}

function Expanded({ f, step, href, setStep, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && ref.current.scrollIntoView) ref.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  return (
    <article ref={ref} className="ft-card ft-xp" data-xp={f.id}>
      <Stage key={`${f.id}-${step}`} html={picture(f, step)} />
      <div className="ft-side">
        <div className="ft-xhead"><h3 className="ft-h3">{f.name}</h3><NewBadge f={f} /></div>
        <div className="ft-bar"><i style={{ width: `${((step + 1) / f.steps.length) * 100}%` }} /></div>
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
        <Footer f={f} step={step} href={href} onClose={onClose} onNext={() => setStep(Math.min(step + 1, f.steps.length - 1))} />
      </div>
    </article>
  );
}

/* Phone */
function PhoneSteps({ f, step, href, setStep, onClose }) {
  const slides = useRef(null);
  const quiet = useRef(false);
  const timer = useRef(null);
  const first = useRef(true);
  // Step → slide (Next, or opening on a step).
  useEffect(() => {
    const el = slides.current;
    if (!el || !el.clientWidth) return;
    const left = step * (el.clientWidth + 16);
    if (Math.abs(el.scrollLeft - left) < 4) { first.current = false; return; }
    quiet.current = true;
    if (el.scrollTo) el.scrollTo({ left, behavior: first.current ? 'auto' : 'smooth' }); else el.scrollLeft = left;
    first.current = false;
    const t = setTimeout(() => { quiet.current = false; }, 450);
    return () => clearTimeout(t);
  }, [step]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Swipe → step.
  const onScroll = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = slides.current;
      if (!el || quiet.current || !el.clientWidth) return;
      const i = Math.round(el.scrollLeft / (el.clientWidth + 16));
      if (i !== step && i >= 0 && i < f.steps.length) setStep(i);
    }, 90);
  };
  return (
    <div className="ft-pxp">
      <Stage key={`${f.id}-${step}`} html={picture(f, step)} />
      <div className="ft-slides" ref={slides} onScroll={onScroll}>
        {f.steps.map((t, i) => (
          <div key={t} className="ft-slide" aria-hidden={i !== step}><span className="ft-mk">{i + 1}</span><span>{t}</span></div>
        ))}
      </div>
      <div className="ft-dots" aria-label={`Step ${step + 1} of ${f.steps.length}`}>
        {f.steps.map((t, i) => <i key={t} className={i === step ? 'is-on' : ''} />)}
      </div>
      <Footer f={f} step={step} href={href} onClose={onClose} onNext={() => setStep(Math.min(step + 1, f.steps.length - 1))} />
    </div>
  );
}

function Row({ f, open, step, href, onToggle, setStep }) {
  return (
    <div className={`ft-item${open ? ' is-open' : ''}`} data-xp={open ? f.id : undefined}>
      <button type="button" className="ft-row" aria-expanded={open} onClick={onToggle}>
        <span className="ft-ico"><Icon name={f.ic} /></span>
        <span className="ft-nm">{f.name}</span>
        <NewBadge f={f} />
        <span className="ft-chev"><Icon name="chevR" sw={2} /></span>
      </button>
      {open ? <PhoneSteps f={f} step={step} href={href} setStep={setStep} onClose={onToggle} /> : null}
    </div>
  );
}

export default function Features({ shop, search = '' }) {
  const narrow = useNarrow();
  const whatsappAvailable = useWhatsAppAvailable(shop);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // { id, step } — the feature showing How it works
  const sections = useMemo(() => featureSections({ q, whatsappAvailable }), [q, whatsappAvailable]);

  const hrefOf = (f) => adminHref(f.to, search);
  const openHow = (id) => setOpen({ id, step: 0 });
  const close = () => setOpen(null);
  const setStep = (i) => setOpen((o) => (o ? { ...o, step: i } : o));
  const isOpen = (f) => !!open && open.id === f.id && !!featureById[f.id];

  return (
    <div className="ccf-ft">
      <InlineStyle css={CSS + VISUAL_CSS} />
      <div className="ft-page">
        <div className="ft-head">
          <h1 className="ft-h1">Features</h1>
          <label className="ft-search">
            <Icon name="search" />
            <input type="search" placeholder="Search features" aria-label="Search features" value={q}
              onChange={(e) => { setQ(e.target.value); setOpen(null); }} />
          </label>
        </div>

        {sections.length ? sections.map((sec) => (
          <section key={sec.key} className="ft-sec" data-sec={sec.key} aria-labelledby={`ft-h-${sec.key}`}>
            <h2 className="ft-h2" id={`ft-h-${sec.key}`}>{sec.label}</h2>
            {narrow ? (
              <div className="ft-list">
                {sec.items.map((f) => (
                  <Row key={f.id} f={f} open={isOpen(f)} step={isOpen(f) ? open.step : 0} href={hrefOf(f)}
                    onToggle={() => (isOpen(f) ? close() : openHow(f.id))} setStep={setStep} />
                ))}
              </div>
            ) : (
              <div className="ft-grid">
                {sec.items.map((f) => (isOpen(f)
                  ? <Expanded key={f.id} f={f} step={open.step} href={hrefOf(f)} setStep={setStep} onClose={close} />
                  : <Card key={f.id} f={f} href={hrefOf(f)} onHow={() => openHow(f.id)} />))}
              </div>
            )}
          </section>
        )) : (
          <div className="ft-empty" role="status">
            <svg viewBox="0 0 120 96" fill="none" aria-hidden="true"><rect x="14" y="14" width="76" height="60" rx="10" fill="#F1F1F1" /><rect x="26" y="28" width="40" height="6" rx="3" fill="#E3E3E3" /><rect x="26" y="42" width="52" height="6" rx="3" fill="#E3E3E3" /><rect x="26" y="56" width="30" height="6" rx="3" fill="#E3E3E3" /><circle cx="84" cy="60" r="16" fill="#fff" stroke="#303030" strokeWidth="3" /><path d="M96 72l12 12" stroke="#303030" strokeWidth="4" strokeLinecap="round" /></svg>
            <h2 className="ft-h2 ft-h2-lg">No features match “{q.trim()}”</h2>
            <button type="button" className="ft-btn ft-2" onClick={() => setQ('')}>Clear search</button>
          </div>
        )}
      </div>
    </div>
  );
}

const CARD_SHADOW = '0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04)';

const CSS = `
.ccf-ft{font-family:Inter,-apple-system,BlinkMacSystemFont,'San Francisco','Segoe UI',Roboto,'Helvetica Neue',sans-serif;-webkit-font-smoothing:antialiased;color:#303030}
.ccf-ft .ft-page{max-width:1200px;margin:0 auto;padding:20px 20px 48px}
.ccf-ft .ft-head{display:flex;align-items:center;gap:16px}
.ccf-ft .ft-h1{font-size:20px;line-height:28px;font-weight:650;margin:0;letter-spacing:-.01em}
.ccf-ft .ft-search{margin-left:auto;width:300px;height:32px;border-radius:8px;background:#fff;box-shadow:inset 0 0 0 1px #8A8A8A33,0 1px 0 #E3E3E3;display:flex;align-items:center;gap:6px;padding:0 10px;color:#8A8A8A;box-sizing:border-box}
.ccf-ft .ft-search input{border:0;outline:0;background:transparent;font:inherit;font-size:13px;color:#303030;flex:1;min-width:0;padding:0}
.ccf-ft .ft-search:focus-within{box-shadow:inset 0 0 0 2px #005BD3}
.ccf-ft .ft-i{display:inline-flex}
.ccf-ft .ft-i svg{width:16px;height:16px}
.ccf-ft .ft-sec{margin-top:28px}
.ccf-ft .ft-head+.ft-sec{margin-top:20px}
.ccf-ft .ft-h2{font-size:14px;line-height:20px;font-weight:650;margin:0 0 12px}
.ccf-ft .ft-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:row dense;gap:20px}
.ccf-ft .ft-card{background:#fff;border-radius:12px;box-shadow:${CARD_SHADOW};overflow:hidden;display:flex;flex-direction:column;transition:box-shadow .15s}
.ccf-ft .ft-card:hover{box-shadow:${CARD_SHADOW},0 8px 24px -12px rgba(0,0,0,.18)}
.ccf-ft .ft-stg{position:relative;overflow:hidden;height:200px;background:linear-gradient(180deg,#F7F7F7 0%,#F0F0F0 100%)}
.ccf-ft .ft-stgbtn{display:block;width:100%;padding:0;border:0;background:none;cursor:pointer;position:relative;text-align:left;font:inherit;color:inherit}
.ccf-ft .ft-stgbtn:focus-visible{outline:2px solid #005BD3;outline-offset:-2px}
.ccf-ft .ft-hint{position:absolute;left:12px;bottom:12px;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border-radius:8px;background:#fff;box-shadow:0 0 0 1px #E3E3E3,0 4px 12px -4px rgba(0,0,0,.25);font-size:13px;font-weight:550;color:#303030;opacity:0;transform:translateY(4px);transition:opacity .15s,transform .15s}
.ccf-ft .ft-card:hover .ft-hint,.ccf-ft .ft-stgbtn:focus-visible .ft-hint{opacity:1;transform:none}
.ccf-ft .ft-card:not(.ft-xp) .cv *,.ccf-ft .ft-card:not(.ft-xp) .cv *::after{animation-play-state:paused!important}
.ccf-ft .ft-card:not(.ft-xp):hover .cv *,.ccf-ft .ft-card:not(.ft-xp):hover .cv *::after{animation-play-state:running!important}
.ccf-ft .ft-cb{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 16px}
.ccf-ft .ft-name{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:650;line-height:20px;min-width:0}
.ccf-ft .ft-name span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ccf-ft .ft-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;font-size:12px;font-weight:550;flex-shrink:0;white-space:nowrap;background:#E0F0FF;color:#00527C}
.ccf-ft .ft-btn{height:32px;display:inline-flex;align-items:center;gap:6px;padding:0 12px;border-radius:8px;border:0;font-family:inherit;font-size:13px;font-weight:550;cursor:pointer;white-space:nowrap;text-decoration:none;box-sizing:border-box}
.ccf-ft .ft-1{background:linear-gradient(180deg,#3A3A3A,#262626);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 1px 0 #000}
.ccf-ft .ft-1:hover{background:#1A1A1A}
.ccf-ft .ft-2{background:#fff;color:#303030;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3}
.ccf-ft .ft-2:hover{background:#F7F7F7}
.ccf-ft .ft-plain{background:transparent;color:#303030;padding:0 8px;margin-left:-8px}
.ccf-ft .ft-plain:hover{background:#F1F1F1}
.ccf-ft .ft-open{margin-left:0;margin-right:-8px}
.ccf-ft .ft-btn:focus-visible,.ccf-ft .ft-row:focus-visible,.ccf-ft .ft-step:focus-visible{outline:2px solid #005BD3;outline-offset:2px}

.ccf-ft .ft-xp{grid-column:1/-1;flex-direction:row;min-height:420px}
.ccf-ft .ft-xp .ft-stg{flex:0 0 58%;height:auto;min-height:420px}
.ccf-ft .ft-side{flex:1;display:flex;flex-direction:column;padding:20px;min-width:0;border-left:1px solid #EBEBEB}
.ccf-ft .ft-xhead{display:flex;align-items:center;gap:8px}
.ccf-ft .ft-h3{font-size:16px;line-height:24px;font-weight:650;margin:0}
.ccf-ft .ft-bar{height:3px;border-radius:2px;background:#EBEBEB;overflow:hidden;margin-top:12px}
.ccf-ft .ft-bar i{display:block;height:100%;background:#303030;border-radius:2px;transition:width .3s}
.ccf-ft .ft-steps{list-style:none;margin:16px 0 0;padding:0;flex:1}
.ccf-ft .ft-step{display:flex;align-items:flex-start;gap:12px;padding:10px 0;border:0;border-top:1px solid #F1F1F1;cursor:pointer;color:#8A8A8A;font-family:inherit;font-size:14px;line-height:20px;width:100%;background:none;text-align:left;font-weight:450}
.ccf-ft .ft-steps li:first-child .ft-step{border-top:0}
.ccf-ft .ft-mk{width:24px;height:24px;border-radius:50%;border:1.5px solid #CCCCCC;color:#8A8A8A;font-size:12px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:-2px;box-sizing:border-box}
.ccf-ft .ft-step.is-done{color:#616161}
.ccf-ft .ft-step.is-done .ft-mk{border-color:#0C5132;background:#CDFEE1;color:#0C5132}
.ccf-ft .ft-step.is-on{color:#303030;font-weight:600}
.ccf-ft .ft-step.is-on .ft-mk{border-color:#303030;background:#303030;color:#fff}
.ccf-ft .ft-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:16px;margin-top:12px;border-top:1px solid #EBEBEB}
.ccf-ft .ft-r{display:flex;gap:8px}

.ccf-ft .ft-empty{background:#fff;border-radius:12px;box-shadow:${CARD_SHADOW};padding:56px 16px;display:flex;flex-direction:column;align-items:center;gap:16px;margin-top:20px;text-align:center}
.ccf-ft .ft-empty svg{width:120px;height:96px}
.ccf-ft .ft-h2-lg{font-size:16px;margin:0}

.ccf-ft .ft-list{background:#fff;border-radius:12px;box-shadow:${CARD_SHADOW};overflow:hidden}
.ccf-ft .ft-item{border-top:1px solid #EBEBEB}
.ccf-ft .ft-item:first-child{border-top:0}
.ccf-ft .ft-row{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:10px 16px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;font-size:14px;font-weight:600;color:#303030}
.ccf-ft .ft-row:active{background:#F7F7F7}
.ccf-ft .ft-ico{width:32px;height:32px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.ccf-ft .ft-ico svg{width:18px;height:18px}
.ccf-ft .ft-item.is-open .ft-ico{background:#303030;color:#fff}
.ccf-ft .ft-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ccf-ft .ft-chev{color:#8A8A8A;display:flex;transition:transform .2s}
.ccf-ft .ft-item.is-open .ft-chev{transform:rotate(90deg)}
.ccf-ft .ft-pxp{padding:0 16px 16px}
.ccf-ft .ft-pxp .ft-stg{height:196px;margin:0 -16px}
.ccf-ft .ft-slides{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;margin:12px -16px 0;padding:0 16px;gap:16px;scroll-padding:0 16px}
.ccf-ft .ft-slides::-webkit-scrollbar{display:none}
.ccf-ft .ft-slide{flex:0 0 100%;scroll-snap-align:start;display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:20px;font-weight:550;min-height:44px}
.ccf-ft .ft-slide .ft-mk{border-color:#303030;background:#303030;color:#fff}
.ccf-ft .ft-dots{display:flex;gap:6px;justify-content:center;margin-top:10px}
.ccf-ft .ft-dots i{width:6px;height:6px;border-radius:3px;background:#D4D4D4;transition:.2s}
.ccf-ft .ft-dots i.is-on{width:18px;background:#303030}
.ccf-ft .ft-pxp .ft-foot{margin-top:12px;padding-top:12px}

@media (max-width:999px){
  .ccf-ft .ft-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ccf-ft .ft-xp .ft-stg{flex-basis:52%}
}
@media (max-width:639px){
  .ccf-ft .ft-page{padding:12px 16px 32px}
  .ccf-ft .ft-head{flex-direction:column;align-items:stretch;gap:12px}
  .ccf-ft .ft-search{margin-left:0;width:100%;height:36px}
  .ccf-ft .ft-sec{margin-top:20px}
  .ccf-ft .ft-h2{margin-bottom:8px}
}
@media (prefers-reduced-motion:reduce){
  .ccf-ft .ft-card,.ccf-ft .ft-hint,.ccf-ft .ft-chev,.ccf-ft .ft-bar i,.ccf-ft .ft-dots i{transition:none}
}
`;
