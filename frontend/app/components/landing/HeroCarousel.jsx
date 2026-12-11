'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PhoneFrame from './PhoneFrame';
import { GameScreen, SizeScreen, OfferScreen, CodScreen, LockScreen } from './screens';

// The hero's phones stream from right to left without stopping, edge to edge of the screen, riding a gentle
// wave (up and down, with a small lean as they climb or drop). The five phones are drawn twice so the line
// never runs out; every phone keeps playing its own screen animation (screens.jsx).
// Slows down (never stops) while the pointer is over it; reduced motion keeps it still.
const STEPS = [
  { n: '01', label: 'Arrives', Screen: GameScreen },
  { n: '02', label: 'Picks a size', Screen: SizeScreen },
  { n: '03', label: 'Adds one more', Screen: OfferScreen },
  { n: '04', label: 'Orders', Screen: CodScreen },
  { n: '05', label: 'Comes back', Screen: LockScreen, lock: true },
];
const ITEMS = [...STEPS, ...STEPS];
const PHONE_W = 196;
const GAP = 44;
const SLOT = PHONE_W + GAP;
const TRACK = ITEMS.length * SLOT;
const SPEED = 95; // px per second
const WAVE = 26; // px up and down
const WAVE_LEN = SLOT * 2; // one up and one down every two phones
const LEAN = 3; // degrees at the steepest point

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function HeroCarousel() {
  const box = useRef(null);
  const cards = useRef([]);
  const [itemH, setItemH] = useState(470);
  const hover = useRef(false);

  useIsoLayout(() => {
    if (cards.current[0]) setItemH(cards.current[0].offsetHeight);
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let offset = 0;
    let speed = reduced ? 0 : SPEED;
    let last = performance.now();
    let raf;
    const place = () => {
      const w = box.current ? box.current.clientWidth : 0;
      cards.current.forEach((el, i) => {
        if (!el) return;
        // Position along the loop, wrapped so it re-enters on the right once it has left on the left.
        let x = ((i * SLOT - offset) % TRACK + TRACK) % TRACK;
        if (x > w + SLOT) x -= TRACK;
        const phase = ((x + SLOT / 2) / WAVE_LEN) * Math.PI * 2;
        const y = WAVE + Math.sin(phase) * WAVE;
        const deg = Math.cos(phase) * LEAN;
        el.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${deg}deg)`;
      });
    };
    const tick = (t) => {
      const dt = Math.min(64, t - last);
      last = t;
      if (!reduced) {
        const target = hover.current ? SPEED * 0.25 : SPEED;
        speed += (target - speed) * Math.min(1, dt / 250); // ease between full and slow speed
        offset += (speed * dt) / 1000;
      }
      place();
      raf = requestAnimationFrame(tick);
    };
    place();
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={box}
      className="relative overflow-hidden"
      style={{ height: itemH + WAVE * 2 + 24 }}
      onMouseEnter={() => { hover.current = true; }}
      onMouseLeave={() => { hover.current = false; }}
    >
      {ITEMS.map((s, i) => {
        const { Screen } = s;
        const copy = i >= STEPS.length;
        return (
          <a
            key={i}
            ref={(el) => { cards.current[i] = el; }}
            href={`#chapter-${(i % STEPS.length) + 1}`}
            aria-hidden={copy ? 'true' : undefined}
            tabIndex={copy ? -1 : undefined}
            className="group absolute left-0 top-3 will-change-transform"
            style={{ width: PHONE_W, transform: `translate3d(${i * SLOT}px, ${WAVE}px, 0)` }}
          >
            <PhoneFrame width={PHONE_W} mode={s.lock ? 'lock' : 'browser'}>
              <Screen />
            </PhoneFrame>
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
