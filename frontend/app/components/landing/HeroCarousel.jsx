'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PhoneFrame from './PhoneFrame';
import { GameScreen, SizeScreen, OfferScreen, CodScreen, LockScreen } from './screens';

// The hero's five phones in their row (every other one sits lower and each bobs gently). Every 1.4s two
// phones swap places, passing each other on an arc: one over the top, one underneath, like turning around
// the point between them. Only their positions move: the phones never tilt or turn, and each keeps playing
// its own screen animation (screens.jsx). Reduced motion keeps them still.
const STEPS = [
  { n: '01', label: 'Arrives', Screen: GameScreen },
  { n: '02', label: 'Picks a size', Screen: SizeScreen },
  { n: '03', label: 'Adds one more', Screen: OfferScreen },
  { n: '04', label: 'Orders', Screen: CodScreen },
  { n: '05', label: 'Comes back', Screen: LockScreen, lock: true },
];
const N = STEPS.length;
const PHONE_W = 196;
const MIN_SLOT = 216;
const DROP = 40; // the lower places, when all five fit in one row
const EVERY_MS = 1400;
const MOVE_MS = 750;
const ARC = 70; // how far the two phones bow apart while passing
// Places that swap, in turn (0 = first place): 1st↔2nd, 1st↔3rd, 2nd↔4th, 3rd↔5th, 4th↔1st, 5th↔2nd, ...
const SWAPS = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 0], [4, 1]];

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function HeroCarousel() {
  const box = useRef(null);
  const cards = useRef([]);
  const [slot, setSlot] = useState(MIN_SLOT);
  const [fitsAll, setFitsAll] = useState(false);
  const [itemH, setItemH] = useState(470);
  const [place, setPlace] = useState(() => STEPS.map((_, i) => i)); // place[i] = where phone i is
  const [turn, setTurn] = useState(0);
  const [reduced, setReduced] = useState(false);
  const moved = useRef(null); // the swap to animate after the next render

  useIsoLayout(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const all = w >= MIN_SLOT * N;
      setFitsAll(all);
      setSlot(all ? w / N : MIN_SLOT);
      if (cards.current[0]) setItemH(cards.current[0].offsetHeight);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    if (reduced) return undefined;
    const t = setTimeout(() => {
      const [a, b] = SWAPS[turn % SWAPS.length];
      setPlace((pl) => {
        const pa = pl.indexOf(a);
        const pb = pl.indexOf(b);
        moved.current = { pa, pb, a, b };
        const next = pl.slice();
        next[pa] = b;
        next[pb] = a;
        return next;
      });
      setTurn((x) => x + 1);
    }, EVERY_MS);
    return () => clearTimeout(t);
  }, [turn, reduced]);

  const x = (p) => p * slot + (slot - PHONE_W) / 2;
  const y = (p) => (fitsAll && p % 2 === 1 ? DROP : 0);
  const at = (px, py) => `translate(${px}px, ${py}px)`;

  // Play the swap: both phones are already at their new places in the style; animate from the old ones.
  useIsoLayout(() => {
    const m = moved.current;
    if (!m) return;
    moved.current = null;
    const go = (phone, from, to, side) => {
      const el = cards.current[phone];
      if (!el || !el.animate) return;
      el.animate([
        { transform: at(x(from), y(from)) },
        { transform: at((x(from) + x(to)) / 2, (y(from) + y(to)) / 2 + side * ARC), offset: 0.5 },
        { transform: at(x(to), y(to)) },
      ], { duration: MOVE_MS, easing: 'cubic-bezier(.45,0,.25,1)' });
    };
    go(m.pa, m.a, m.b, -1); // over the top
    go(m.pb, m.b, m.a, 1); // underneath
  }, [place]);

  return (
    <div ref={box} className="overflow-x-auto overflow-y-hidden px-5 sm:px-8 lg:overflow-visible">
      <div className="relative" style={{ width: slot * N, height: itemH + (fitsAll ? DROP : 0) + ARC }}>
        {STEPS.map((s, i) => {
          const { Screen } = s;
          const p = place[i];
          return (
            <a
              key={s.n}
              ref={(el) => { cards.current[i] = el; }}
              href={`#chapter-${i + 1}`}
              className="group absolute left-0"
              style={{ top: ARC / 2, width: PHONE_W, transform: at(x(p), y(p)) }}
            >
              <div className="lp-anim" style={{ animation: `phoneFloat 6s ease-in-out ${i * 0.7}s infinite` }}>
                <PhoneFrame width={PHONE_W} mode={s.lock ? 'lock' : 'browser'}>
                  <Screen />
                </PhoneFrame>
              </div>
              <p className="mt-3 flex items-baseline gap-2 text-[14px] text-stone-900">
                <span className="font-display text-[18px] text-stone-400">{s.n}</span>
                <span className="underline-offset-4 group-hover:underline">{s.label}</span>
              </p>
            </a>
          );
        })}
      </div>
    </div>
  );
}
