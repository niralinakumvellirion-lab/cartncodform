'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PhoneFrame from './PhoneFrame';
import { GameScreen, SizeScreen, OfferScreen, CodScreen, LockScreen } from './screens';

// Phase 98: the hero's phones moving right to left without stopping, on a wave path.
// The places along the row alternate up, down, up, down; a phone rises or drops as it travels, so the 2nd
// phone arrives up where the 1st was, the 3rd arrives down where the 2nd was, and so on. Phones stay
// upright (no tilt, no bobbing). The five phones are drawn twice so the line never runs out.
// Same priority order as the feature chapters (Journey.jsx); each phone links to its chapter.
// No numbers: the shopper timeline (chapter 04) has no phone, so they would skip one.
export const STEPS = [
  { href: '#cod', label: 'Cash on Delivery', Screen: CodScreen },
  { href: '#comes-back', label: 'Cart reminders', Screen: LockScreen, lock: true },
  { href: '#offers', label: 'Quantity offers', Screen: OfferScreen },
  { href: '#size-finder', label: 'Size finder', Screen: SizeScreen },
  { href: '#first-visits', label: 'Play and win', Screen: GameScreen },
];
const PHONE_W = 196;
const GAP = 40;
const SLOT = PHONE_W + GAP;
const DROP = 46; // the low places sit this much lower than the high ones
// Plain band at each edge, then an eased haze. Sized for a 1280px screen and scaled down on narrower ones.
const FADE_STOPS = [[50, 0], [75, 0.06], [100, 0.18], [125, 0.36], [150, 0.56], [175, 0.74], [200, 0.88], [225, 0.96], [250, 1]];
function fadeFor(w) {
  const k = Math.min(1, Math.max(0.3, w / 1280));
  const left = FADE_STOPS.map(([x, a]) => `rgba(0,0,0,${a}) ${Math.round(x * k)}px`).join(', ');
  const right = [...FADE_STOPS].reverse().map(([x, a]) => `rgba(0,0,0,${a}) calc(100% - ${Math.round(x * k)}px)`).join(', ');
  return `linear-gradient(to right, rgba(0,0,0,0) 0, ${left}, ${right}, rgba(0,0,0,0) 100%)`;
}

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// `steps`: the phones in order ({ label, Screen, href?, lock?, kind? }); without href a phone is not a link.
// The games strip (Journey.jsx, chapter 06) uses it with the seven games (gameScreens.jsx).
export default function WaveStream({ speed = 30, steps = STEPS, label }) {
  const ITEMS = [...steps, ...steps];
  const TRACK = ITEMS.length * SLOT;
  const box = useRef(null);
  const cards = useRef([]);
  const speedRef = useRef(speed);
  const [itemH, setItemH] = useState(470);
  const [fade, setFade] = useState(() => fadeFor(1280));
  speedRef.current = speed;

  useIsoLayout(() => {
    if (cards.current[0]) setItemH(cards.current[0].offsetHeight);
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setFade(fadeFor(el.clientWidth));
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let offset = 0;
    let last = performance.now();
    let raf;
    // Only move while on screen.
    let visible = true;
    const io = typeof IntersectionObserver === 'undefined' || !box.current
      ? null
      : new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    if (io) io.observe(box.current);
    const place = () => {
      const w = box.current ? box.current.clientWidth : 0;
      cards.current.forEach((el, i) => {
        if (!el) return;
        let x = (((i * SLOT - offset) % TRACK) + TRACK) % TRACK;
        if (x > w + SLOT) x -= TRACK;
        // Up at every even place (x = 0, 2·SLOT, ...), down at every odd one, smooth in between.
        const y = (DROP * (1 - Math.cos((Math.PI * x) / SLOT))) / 2;
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      });
    };
    const tick = (t) => {
      const dt = Math.min(64, t - last);
      last = t;
      if (visible) {
        offset += (speedRef.current * dt) / 1000;
        place();
      }
      raf = requestAnimationFrame(tick);
    };
    place();
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (io) io.disconnect(); };
  }, [TRACK]);

  return (
    <div
      ref={box}
      role={label ? 'region' : undefined}
      aria-label={label}
      className="relative overflow-hidden"
      style={{
        height: itemH + DROP + 24,
        // Phones fade in on the right and fade out on the left (a see-through edge, not a shadow).
        WebkitMaskImage: fade,
        maskImage: fade,
      }}
    >
      {ITEMS.map((s, i) => {
        const { Screen } = s;
        const Tag = s.href ? 'a' : 'div';
        const copy = i >= steps.length;
        return (
          <Tag
            key={i}
            ref={(el) => { cards.current[i] = el; }}
            href={s.href}
            aria-hidden={copy ? 'true' : undefined}
            tabIndex={copy && s.href ? -1 : undefined}
            className="group absolute left-0 top-3 will-change-transform"
            style={{ width: PHONE_W, transform: `translate3d(${i * SLOT}px, 0, 0)` }}
          >
            <PhoneFrame width={PHONE_W} mode={s.lock ? 'lock' : 'browser'}>
              <Screen />
            </PhoneFrame>
            <p className="mt-3 text-[14px] text-stone-900">
              <span className={s.href ? 'underline-offset-4 group-hover:underline' : ''}>{s.label}</span>
              {s.kind && <span className="ml-2 text-[12px] text-stone-500">{s.kind}</span>}
            </p>
          </Tag>
        );
      })}
    </div>
  );
}
