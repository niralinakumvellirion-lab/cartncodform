'use client';

import { useEffect, useRef, useState } from 'react';
import { TIMELINE } from './content';

// One shopper's profile as the admin shows it (admin/screens/CustomerDetail.jsx), played as a live feed:
// the events arrive oldest first, each new one on top, the way they come in for a real shopper. The app
// records events, not screens. It plays while the card is on screen and starts over each time it comes back.
// Without JavaScript, or with reduced motion, the whole timeline shows at once.
// Desktop gets the roomy size, so the card fills its stacked card (Stack.jsx); phone gets the compact one.

const FIRST_MS = 500;
const STEP_MS = 1100;
const HOLD_MS = 4000;
const FADE_MS = 400;

function Event({ e, newest, roomy }) {
  return (
    <div className={`relative flex gap-4 rounded-xl px-3 ${roomy ? 'py-[22px]' : 'py-3'} ${newest ? 'srb-feed-flash' : ''}`}>
      <span className="relative mt-[7px] h-[11px] w-[11px] shrink-0">
        {newest && <span className="srb-feed-ping absolute inset-0 rounded-full" style={{ background: e.dot }} aria-hidden="true" />}
        <span className="absolute inset-0 rounded-full ring-4 ring-white" style={{ background: e.dot }} />
      </span>
      <div className="flex min-w-0 flex-1 items-baseline justify-between gap-4">
        <p className={`truncate text-[#0B0B12] ${roomy ? 'text-[16px] leading-6' : 'text-[14px]'}`}>
          <span className="font-medium">{e.what}</span>
          <span className="hidden text-stone-500 sm:inline"> · {e.detail}</span>
        </p>
        <p className={`shrink-0 text-stone-400 ${roomy ? 'text-[13px]' : 'text-[12px]'}`}>{e.when}</p>
      </div>
    </div>
  );
}

export default function LiveProfile({ compact = false }) {
  const all = compact ? TIMELINE.slice(0, 4) : TIMELINE; // newest first, as the admin lists them
  const roomy = !compact;
  const oldestFirst = [...all].reverse();
  const [shown, setShown] = useState(all.length);
  const [fading, setFading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const io = new IntersectionObserver(([entry]) => setPlaying(entry.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Start from an empty card each time it comes into view.
  useEffect(() => {
    if (playing) {
      setShown(0);
      setFading(false);
    }
  }, [playing]);

  useEffect(() => {
    if (!playing) return undefined;
    let t;
    if (fading) {
      t = setTimeout(() => {
        setShown(0);
        setFading(false);
      }, FADE_MS);
    } else if (shown < oldestFirst.length) {
      t = setTimeout(() => setShown((s) => s + 1), shown === 0 ? FIRST_MS : STEP_MS);
    } else {
      t = setTimeout(() => setFading(true), HOLD_MS);
    }
    return () => clearTimeout(t);
  }, [playing, shown, fading, oldestFirst.length]);

  const visible = oldestFirst.slice(0, shown).reverse(); // newest on top
  const ordered = visible.some((e) => e.what === 'Placed an order');

  return (
    <div ref={ref} className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-[0_30px_80px_-50px_rgba(11,11,18,0.35)]">
      <div className={`flex items-center gap-3 border-b border-stone-200 px-5 sm:px-6 ${roomy ? 'py-6' : 'py-4'}`}>
        <span
          className={`flex items-center justify-center rounded-full bg-[#EEF2FF] font-semibold text-[#4F46E5] ${roomy ? 'h-12 w-12 text-[15px]' : 'h-10 w-10 text-[13px]'}`}
        >
          PS
        </span>
        <div className="leading-tight">
          <p className={`font-semibold text-[#0B0B12] ${roomy ? 'text-[17px]' : 'text-[15px]'}`}>Priya S.</p>
          <p className="text-[12px] text-stone-500">
            {ordered ? 'Bought once' : 'No orders yet'}
            <span className="hidden sm:inline"> · WhatsApp opted in</span>
          </p>
        </div>
        <span className="ml-auto text-[11px] text-stone-400">Example shopper</span>
      </div>

      {/* The hidden full list keeps the card's height fixed while events arrive, so nothing around it moves. */}
      <div className="grid">
        <ol aria-hidden="true" className="invisible col-start-1 row-start-1 px-2 py-2 sm:px-3">
          {all.map((e) => (
            <li key={`${e.what}-${e.when}`}>
              <Event e={e} roomy={roomy} />
            </li>
          ))}
        </ol>
        <ol
          className={`relative col-start-1 row-start-1 self-start px-2 py-2 transition-opacity duration-[400ms] sm:px-3 ${fading ? 'opacity-0' : ''}`}
        >
          {visible.length > 1 && (
            // the line joins the first and last dots: list padding 8 + row padding + dot centre 12.5
            <span
              aria-hidden="true"
              className={`absolute left-[25px] w-px bg-stone-200 sm:left-[29px] ${roomy ? 'bottom-[41px] top-[42px]' : 'bottom-[28px] top-[32px]'}`}
            />
          )}
          {visible.map((e, i) => (
            <li key={`${e.what}-${e.when}`} className={playing ? 'srb-feed-in grid' : 'grid'}>
              <div className="min-h-0 overflow-hidden">
                <Event e={e} newest={playing && i === 0} roomy={roomy} />
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
