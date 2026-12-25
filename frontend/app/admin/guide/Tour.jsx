'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import InlineStyle from '../../components/InlineStyle';
import { displayFont, landingFont } from '../../components/landing/font';
import { adminHref } from '../components/EmptyState';
import { tourStops } from './guideData';
import { Glyph, Pill } from './parts';
import { SHARED_CSS, TOUR_CSS } from './styles';

const START = 'srb:tour';
const GAP = 14;
const SETTLE_MS = 2500; // the page above can still grow while its data loads: keep the part at the top
const SIDEKICK = 72; // Shopify's "Work with Sidekick" bar floats over the bottom of the app on a desktop
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Starts the walkthrough. It lives in the admin layout, so it stays open while the pages change under it. */
export function startTour(guide) {
  window.dispatchEvent(new CustomEvent(START, { detail: tourStops(guide) }));
}

/**
 * Where the light and the card go. box: the marked part (viewport px), tip: the card's size, win: the window's.
 * The part is cut to what fits next to the card; the card goes below it, or above when there is no room.
 */
export function placeTour(box, tip, win) {
  const left = Math.max(6, box.left - 6);
  const right = Math.min(win.width - 6, box.right + 6);
  const top = Math.max(6, box.top - 6);
  const room = win.height - top - tip.height - GAP * 3;
  const height = Math.max(60, Math.min(box.bottom + 6 - top, Math.max(room, 160)));
  const below = top + height + GAP;
  const above = top - tip.height - GAP;
  const tipTop = below + tip.height <= win.height - GAP ? below : above >= GAP ? above : win.height - tip.height - GAP;
  // A part on the right side: the card lines up with its right edge.
  const onRight = left > win.width * 0.45;
  const tipLeft = Math.min(Math.max(GAP, onRight ? right - tip.width : left), Math.max(GAP, win.width - tip.width - GAP));
  return { hole: { left, top, width: Math.max(0, right - left), height }, tip: { left: tipLeft, top: tipTop } };
}

/** In the admin layout: nothing at all until startTour(). */
export default function Tour() {
  const [run, setRun] = useState(null); // { stops, n }: n makes a second start begin at the first stop again
  const onEnd = useCallback(() => setRun(null), []);
  useEffect(() => {
    const start = (e) => { if (Array.isArray(e.detail) && e.detail.length) setRun((was) => ({ stops: e.detail, n: (was ? was.n : 0) + 1 })); };
    window.addEventListener(START, start);
    return () => window.removeEventListener(START, start);
  }, []);
  return run ? <Walk key={run.n} stops={run.stops} onEnd={onEnd} /> : null;
}

function Walk({ stops, onEnd }) {
  const router = useRouter();
  const pathname = usePathname() || '';
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState(null); // null while the page or its part is not there yet
  const tip = useRef(null);
  const go = useRef(null);

  const open = useCallback((path) => {
    if (typeof window === 'undefined') return;
    const [p, q] = path.split('?');
    const same = window.location.pathname.replace(/\/+$/, '') === p && (!q || window.location.search.includes(q));
    if (!same) router.push(adminHref(path, window.location.search));
  }, [router]);

  const stop = stops[at];
  const close = useCallback(() => { onEnd(); open('/admin/dashboard'); }, [onEnd, open]);
  const step = (by) => {
    const to = stops[at + by];
    if (!to) { close(); return; }
    if (to.path !== stop.path) setPlace(null);
    setAt(at + by);
  };

  useEffect(() => { open(stop.path); }, [stop, open]);

  // Find the marked part of the page, bring it into view, and keep the light on it while the page moves.
  useIsoLayoutEffect(() => {
    let live = true;
    let el = null;
    let since = 0;
    let last = '';
    const look = () => {
      if (!live || !tip.current) return;
      const found = document.querySelector(`[data-tour="${stop.mark}"]`);
      if (!found || !found.offsetHeight) { el = null; return; }
      if (found !== el) { el = found; since = Date.now(); }
      if (Date.now() - since < SETTLE_MS) {
        const from = window.scrollY;
        const to = Math.max(0, from + el.getBoundingClientRect().top - Math.max(28, parseFloat(getComputedStyle(el).scrollMarginTop) || 0));
        if (Math.abs(to - from) > 1) window.scrollTo({ top: to, behavior: 'instant' }); // the page itself scrolls smoothly, too slow here
      }
      const r = el.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const next = placeTour(r, { width: tip.current.offsetWidth, height: tip.current.offsetHeight }, { width, height: window.innerHeight - (width > 760 ? SIDEKICK : 0) });
      const key = JSON.stringify(next);
      if (key !== last) { last = key; setPlace(next); }
    };
    look();
    const t = setInterval(look, 150); // the page's data can come late and move the part
    window.addEventListener('resize', look);
    window.addEventListener('scroll', look, true);
    return () => { live = false; clearInterval(t); window.removeEventListener('resize', look); window.removeEventListener('scroll', look, true); };
  }, [stop, pathname]);

  useEffect(() => { if (go.current) { const b = go.current.querySelector('.g-pill'); if (b) b.focus({ preventScroll: true }); } }, [stop]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'Tab' || !tip.current) return;
      const all = [...tip.current.querySelectorAll('button:not(:disabled)')];
      const i = all.indexOf(document.activeElement);
      const to = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : (i === all.length - 1 ? 0 : i + 1);
      e.preventDefault();
      if (all[to]) all[to].focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [close]);

  const n = stops.length;
  return (
    <div className={`gt ${landingFont.className} ${displayFont.variable}${place ? '' : ' is-looking'}`}>
      <InlineStyle css={SHARED_CSS + TOUR_CSS} />
      {place ? <div className="gt-hole" style={place.hole} /> : null}
      <div ref={tip} className="gt-tip" role="dialog" aria-modal="true" aria-label={stop.h.join(' ')} style={place ? place.tip : { left: 'calc(50% - 190px)', top: '40%' }}>
        <h2>{stop.h[0]} <span>{stop.h[1]}</span></h2>
        <button type="button" className="gt-x" aria-label="Close" onClick={close}><Glyph name="close" /></button>
        <div className="gt-foot" ref={go}>
          <button type="button" className="g-ghost" disabled={at === 0} onClick={() => step(-1)}>Back</button>
          <span className="gt-pts" role="img" aria-label={`${at + 1} of ${n}`}>{stops.map((s, i) => <i key={s.mark} className={i === at ? 'is-on' : ''} />)}</span>
          <Pill onClick={() => step(1)}>{at === n - 1 ? 'Done' : 'Next'}</Pill>
        </div>
      </div>
    </div>
  );
}
