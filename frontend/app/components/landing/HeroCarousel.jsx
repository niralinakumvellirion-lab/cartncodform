'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PhoneFrame from './PhoneFrame';
import { GameScreen, SizeScreen, OfferScreen, CodScreen, LockScreen } from './screens';

// The hero's five phones on a moving line: every few seconds they all slide one place to the left, and the
// first phone comes back in on the right. The phones are reordered (same keys), so each keeps playing its own
// animation where it was. Pauses while the pointer is over it; reduced motion keeps it still.
const STEPS = [
  { n: '01', label: 'Arrives', Screen: GameScreen },
  { n: '02', label: 'Picks a size', Screen: SizeScreen },
  { n: '03', label: 'Adds one more', Screen: OfferScreen },
  { n: '04', label: 'Orders', Screen: CodScreen },
  { n: '05', label: 'Comes back', Screen: LockScreen, lock: true },
];
const PHONE_W = 196;
const MIN_SLOT = 210;
const EVERY_MS = 3600;
const MOVE_MS = 1100;

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function HeroCarousel() {
  const box = useRef(null);
  const [slot, setSlot] = useState(MIN_SLOT);
  const [order, setOrder] = useState(() => STEPS.map((_, i) => i));
  const [moving, setMoving] = useState(false);
  const [entered, setEntered] = useState(-1); // the phone that just came back in on the right
  const [turns, setTurns] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  // Slot width: the box split evenly between the phones that fit (5 on a wide screen).
  useIsoLayout(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => {
      const w = el.clientWidth;
      const n = Math.max(1, Math.min(STEPS.length, Math.floor(w / MIN_SLOT)));
      setSlot(w / n);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(m.matches);
  }, []);

  useEffect(() => {
    if (reduced || paused || moving) return undefined;
    const t = setTimeout(() => setMoving(true), EVERY_MS);
    return () => clearTimeout(t);
  }, [order, paused, reduced, moving]);

  // Once the slide ends: the first phone goes to the end, and the line snaps back with no animation.
  useEffect(() => {
    if (!moving) return undefined;
    const t = setTimeout(() => {
      setOrder((o) => { setEntered(o[0]); return [...o.slice(1), o[0]]; });
      setTurns((x) => x + 1);
      setMoving(false);
    }, MOVE_MS);
    return () => clearTimeout(t);
  }, [moving]);

  return (
    <div
      ref={box}
      className="relative overflow-hidden pb-4 pt-3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className="flex"
        style={{
          transform: `translateX(${moving ? -slot : 0}px)`,
          transition: moving ? `transform ${MOVE_MS}ms cubic-bezier(.65,0,.25,1)` : 'none',
        }}
      >
        {order.map((i) => {
          const s = STEPS[i];
          const { Screen } = s;
          return (
            <a
              key={s.n}
              href={`#chapter-${i + 1}`}
              className="group flex shrink-0 flex-col items-center"
              style={{ width: slot }}
            >
              {/* Two same keyframes, swapped each turn, replay the slide-in without remounting the phone. */}
              <div
                className="lp-anim"
                style={i === entered ? { animation: `slideInRight${turns % 2 ? 'A' : 'B'} .8s cubic-bezier(.2,.8,.2,1) both` } : undefined}
              >
              <div className="lp-anim" style={{ animation: `phoneFloat 6s ease-in-out ${i * 0.7}s infinite` }}>
                <PhoneFrame width={PHONE_W} mode={s.lock ? 'lock' : 'browser'}>
                  <Screen />
                </PhoneFrame>
              </div>
              </div>
              <p className="mt-3 flex items-baseline gap-2 text-[14px] text-stone-900" style={{ width: PHONE_W }}>
                <span className="font-display text-[18px] text-stone-400">{s.n}</span>
                <span className="underline-offset-4 group-hover:underline">{s.label}</span>
              </p>
            </a>
          );
        })}
      </div>
      {/* soft edges so phones slide in and out instead of being cut */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#FBFAF8] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#FBFAF8] to-transparent" />
    </div>
  );
}
