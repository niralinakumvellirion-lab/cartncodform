'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PhoneFrame from './PhoneFrame';
import { GameScreen, SizeScreen, OfferScreen, CodScreen, LockScreen } from './screens';

// The hero's five phones in a zigzag line (up, down, up, down, up). Every few seconds each phone moves one
// place to the right, tilting as it travels; the last one swings out on the right and comes back in on the
// left. Only the positions move: each phone keeps playing its own screen animation (screens.jsx).
// Pauses while the pointer is over it; reduced motion keeps it still.
const STEPS = [
  { n: '01', label: 'Arrives', Screen: GameScreen },
  { n: '02', label: 'Picks a size', Screen: SizeScreen },
  { n: '03', label: 'Adds one more', Screen: OfferScreen },
  { n: '04', label: 'Orders', Screen: CodScreen },
  { n: '05', label: 'Comes back', Screen: LockScreen, lock: true },
];
const N = STEPS.length;
const PHONE_W = 196;
const MIN_SLOT = 210;
const DROP = 46; // how much lower the "down" places sit
const EVERY_MS = 3600;
const MOVE_MS = 1200;
const TILT = 5; // degrees, halfway through a move

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function HeroCarousel() {
  const box = useRef(null);
  const cards = useRef([]);
  const [slot, setSlot] = useState(MIN_SLOT);
  const [itemH, setItemH] = useState(470);
  const [k, setK] = useState(0); // turns so far: phone i sits at place (i + k) % N
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  // Place width: the box split evenly between the phones that fit (5 on a wide screen).
  useIsoLayout(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => {
      const w = el.clientWidth;
      setSlot(w / Math.max(1, Math.min(N, Math.floor(w / MIN_SLOT))));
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
    if (reduced || paused) return undefined;
    const t = setTimeout(() => setK((x) => x + 1), EVERY_MS);
    return () => clearTimeout(t);
  }, [k, paused, reduced]);

  const x = (p) => p * slot + (slot - PHONE_W) / 2;
  const y = (p) => (((p % 2) + 2) % 2 === 1 ? DROP : 0);
  const at = (px, py, deg = 0) => `translate(${px}px, ${py}px) rotate(${deg}deg)`;

  // Each turn: play the move from the old place to the new one (the new place is already in the style).
  useIsoLayout(() => {
    if (k === 0 || reduced) return;
    cards.current.forEach((el, i) => {
      if (!el || !el.animate) return;
      const from = (i + k - 1) % N;
      const to = (i + k) % N;
      const frames = to === 0
        // The last phone: out to the right, back in from the left.
        ? [
          { transform: at(x(from), y(from)), opacity: 1 },
          { transform: at(x(N), y(N), TILT * 2), opacity: 0, offset: 0.5 },
          { transform: at(x(-1), y(-1), -TILT * 2), opacity: 0, offset: 0.501 },
          { transform: at(x(0), y(0)), opacity: 1 },
        ]
        : [
          { transform: at(x(from), y(from)) },
          { transform: at(x(from + 0.5), (y(from) + y(to)) / 2, TILT), offset: 0.5 },
          { transform: at(x(to), y(to)) },
        ];
      el.animate(frames, { duration: MOVE_MS, easing: 'cubic-bezier(.65,0,.35,1)' });
    });
  }, [k]);

  return (
    <div
      ref={box}
      className="relative overflow-hidden"
      style={{ height: itemH + DROP + 24 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {STEPS.map((s, i) => {
        const { Screen } = s;
        const p = (i + k) % N;
        return (
          <a
            key={s.n}
            ref={(el) => { cards.current[i] = el; }}
            href={`#chapter-${i + 1}`}
            className="group absolute left-0 top-3"
            style={{ width: PHONE_W, transform: at(x(p), y(p)) }}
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
  );
}
