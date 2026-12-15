'use client';

// Phone screens for the marketing page, drawn at a real 412px phone width (PhoneFrame scales them down).
// Each one plays a storefront block of the app step by step, on a loop, with a finger mark on every tap:
// spin the wheel, find my size, quantity offers, the COD form and web-push alerts on the lock screen.
// With "reduce motion" switched on, each shows one still step instead.
import { useEffect, useRef, useState } from 'react';
import { ProductArt } from './previews';

// ── loop helpers ──
export function useReduced() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return r;
}

/** The current step of a loop: each step lasts durations[i] ms. Reduced motion → the `still` step, no timers. */
export function useLoop(durations, still) {
  const reduced = useReduced();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduced) return undefined;
    const t = setTimeout(() => setI((x) => (x + 1) % durations.length), durations[i]);
    return () => clearTimeout(t);
  }, [i, reduced, durations]);
  return reduced ? still : i;
}

/** Text typed one letter at a time while `on`; empty again when `on` goes false. */
function useTyped(text, on, ms = 65) {
  const reduced = useReduced();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) { setN(0); return undefined; }
    if (reduced || n >= text.length) return undefined;
    const t = setTimeout(() => setN((x) => x + 1), ms);
    return () => clearTimeout(t);
  }, [on, n, text, ms, reduced]);
  if (!on) return '';
  return reduced ? text : text.slice(0, n);
}

/** A number that counts from `from` to `to` over `ms` while `on`. */
function useCount(from, to, on, ms = 1400) {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (!on) { setV(from); return undefined; }
    let raf;
    const t0 = performance.now();
    const f = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(from + (to - from) * (1 - (1 - p) * (1 - p))));
      if (p < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [on, from, to, ms]);
  return v;
}

/** A finger tap: a ring that pops on the parent's centre after `delay` ms. The parent must be relative. */
export function Tap({ on, delay = 0 }) {
  if (!on) return null;
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2">
      <span
        className="block h-[58px] w-[58px] rounded-full border-[3px] border-brand/80 bg-brand/25 opacity-0"
        style={{ animation: `tapRing .8s ease-out ${delay}ms forwards` }}
      />
    </span>
  );
}

// ── shared page parts ──
export function ProductPage({ imageH = 412, tone = 'terracotta', children }) {
  return (
    <div className="bg-white">
      <div className="relative">
        <ProductArt tone={tone} className="w-full" style={{ height: imageH }} />
        <div className="absolute bottom-[14px] left-1/2 flex -translate-x-1/2 gap-[6px]">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`h-[7px] w-[7px] rounded-full ${i === 0 ? 'bg-stone-900' : 'bg-white/80'}`} />
          ))}
        </div>
      </div>
      <div className="px-[18px] pt-[16px]">
        <p className="text-[13px] uppercase tracking-[0.08em] text-stone-500">My store</p>
        <p className="mt-[10px] text-[21px] text-stone-900">
          ₹2,499 <span className="ml-[6px] text-[16px] text-stone-400 line-through">₹2,999</span>
          <span className="ml-[8px] text-[15px] text-[#2F5D50]">17% off</span>
        </p>
        <p className="mt-[4px] text-[13px] text-stone-500">Inclusive of all taxes</p>
        <p className="mt-[10px] text-[14px] text-stone-700"><span className="text-[#C9822B]">★★★★★</span> 4.6 · 41 reviews</p>
        {children}
      </div>
    </div>
  );
}

export function Dim({ show = true }) {
  return <div className={`absolute inset-0 bg-stone-950/45 transition-opacity duration-300 ${show ? 'opacity-100' : 'opacity-0'}`} />;
}

function Sheet({ children, animate = true }) {
  return (
    <div
      className="absolute inset-x-0 bottom-0 z-10 rounded-t-[24px] bg-white pb-[34px] shadow-[0_-10px_30px_rgba(0,0,0,0.15)]"
      style={animate ? { animation: 'sheetUp .45s cubic-bezier(.2,.8,.2,1) both' } : undefined}
    >
      <div className="mx-auto mt-[10px] h-[5px] w-[40px] rounded-full bg-stone-300" />
      {children}
    </div>
  );
}

const BTN = 'relative rounded-[12px] py-[15px] text-center text-[17px] font-medium';

// ── 1. Spin the wheel ──
const SLICES = [
  ['#F3E3C3', '5%', '#5E2A17'],
  ['#4F46E5', '10%', '#fff'],
  ['#F0DDD3', '5%', '#5E2A17'],
  ['#2F5D50', '15%', '#fff'],
  ['#E7E5E4', '5%', '#44403c'],
  ['#B4532A', '10%', '#fff'],
];
const WHEEL_BG = `conic-gradient(${SLICES.map(([c], i) => `${c} ${i * 60}deg ${(i + 1) * 60}deg`).join(', ')})`;
const GAME_STEPS = [1600, 1900, 700, 3500, 3600];
const CONFETTI = ['#4F46E5', '#F5C518', '#B4532A', '#2F5D50', '#E11D48', '#C9822B', '#4F46E5', '#2F5D50', '#F5C518', '#B23A5A'];

export function GameScreen() {
  const step = useLoop(GAME_STEPS, 0);
  const reduced = useReduced();
  const email = useTyped('priya@gmail.com', step >= 1);
  const wheel = useRef(null);
  const angle = useRef(0);
  const spin = useRef(null);
  const settled = useRef(false);

  // The wheel turns slowly while waiting, then spins and stops on "10%".
  useEffect(() => {
    if (reduced) return undefined;
    let raf;
    let last = performance.now();
    const f = (t) => {
      const dt = t - last;
      last = t;
      const s = spin.current;
      if (s) {
        const p = Math.min(1, (t - s.t0) / s.dur);
        angle.current = s.from + (s.to - s.from) * (1 - Math.pow(1 - p, 4));
        if (p >= 1) { spin.current = null; settled.current = true; }
      } else if (!settled.current) {
        angle.current += dt * 0.035;
      }
      if (wheel.current) wheel.current.style.transform = `rotate(${angle.current}deg)`;
      raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);
  useEffect(() => {
    if (step === 0) settled.current = false;
    if (step === 3) {
      const from = angle.current;
      const base = from + 360 * 5;
      // Pointer at the top shows wheel angle (360 - R); slice 1 ("10%") is centred on 90deg → R ≡ 270.
      const to = base + ((((270 - base) % 360) + 360) % 360);
      spin.current = { from, to, t0: performance.now(), dur: 3000 };
    }
  }, [step]);

  const won = step === 4;
  return (
    <div className="lp-anim relative h-full overflow-hidden">
      <ProductPage />
      <Dim />
      <div
        key={won ? 'won' : 'play'}
        className="absolute inset-x-[24px] top-[70px] z-10 rounded-[24px] bg-white px-[24px] pb-[26px] pt-[28px] text-center shadow-xl"
        style={{ animation: 'popIn .35s ease-out both' }}
      >
        {!won ? (
          <>
            <p className="text-[24px] font-medium text-stone-900">Spin to win a discount</p>
            <p className="mt-[6px] text-[15px] text-stone-600">One spin for an extra discount on your order</p>
            <div className="relative mx-auto mt-[22px] h-[230px] w-[230px]">
              <div className="absolute left-1/2 top-[-8px] z-10 h-0 w-0 -translate-x-1/2 border-x-[12px] border-t-[18px] border-x-transparent border-t-stone-900" />
              <div ref={wheel} className="relative h-full w-full rounded-full border-[6px] border-white shadow-[0_10px_24px_-10px_rgba(0,0,0,0.4)]" style={{ background: WHEEL_BG }}>
                {SLICES.map(([, label, ink], i) => {
                  const a = ((i + 0.5) * 60 * Math.PI) / 180;
                  return (
                    <span
                      key={i}
                      className="absolute text-[17px] font-semibold"
                      style={{ color: ink, left: 109 + 74 * Math.sin(a), top: 109 - 74 * Math.cos(a), transform: `translate(-50%,-50%) rotate(${(i + 0.5) * 60}deg)` }}
                    >
                      {label}
                    </span>
                  );
                })}
              </div>
              <div className="absolute left-1/2 top-1/2 h-[36px] w-[36px] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-stone-900" />
            </div>
            <div className={`mt-[22px] rounded-[12px] border px-[16px] py-[13px] text-left text-[16px] transition-colors ${step >= 1 ? 'border-brand text-stone-900' : 'border-stone-300 text-stone-400'}`}>
              {email || 'Your email'}
              {step === 1 && <span className="ml-[1px] inline-block h-[18px] w-[2px] translate-y-[3px] animate-pulse bg-stone-900" />}
            </div>
            <div className={`${BTN} mt-[12px] text-white transition-colors ${step === 3 ? 'bg-stone-500' : 'bg-stone-900'}`}>
              {step === 3 ? 'Spinning…' : 'Spin the wheel'}
              <Tap on={step === 2} delay={100} />
            </div>
            <p className="mt-[14px] text-[14px] text-stone-500">No thanks</p>
          </>
        ) : (
          <>
            {!reduced && CONFETTI.map((c, i) => (
              <span
                key={i}
                className="pointer-events-none absolute top-0 h-[12px] w-[7px] rounded-[2px]"
                style={{ background: c, left: `${8 + i * 9}%`, animation: `confetti ${1.6 + (i % 3) * 0.4}s ease-in ${i * 0.08}s both` }}
              />
            ))}
            <p className="text-[15px] uppercase tracking-[0.12em] text-stone-500">You won</p>
            <p className="mt-[6px] font-display text-[76px] leading-none text-brand">10% off</p>
            <p className="mt-[8px] text-[15px] text-stone-600">on top of the sale price</p>
            <div className="mx-auto mt-[22px] flex items-center justify-between rounded-[14px] border-2 border-dashed border-brand/60 bg-brand/[0.05] px-[18px] py-[14px]">
              <span className="text-[24px] font-semibold tracking-[0.12em] text-stone-900">SPIN10</span>
              <span className="rounded-[8px] bg-stone-900 px-[12px] py-[6px] text-[14px] text-white">Copy</span>
            </div>
            <p className="mt-[12px] text-[14px] text-stone-600">We also emailed it to priya@gmail.com</p>
            <div className={`${BTN} mt-[18px] bg-stone-900 text-white`}>Shop with 10% off</div>
          </>
        )}
      </div>
    </div>
  );
}

// ── 2. Find my size ──
const SIZE_STEPS = [1700, 1700, 2700, 1700, 1700, 3400];

function Stepper({ at }) {
  return (
    <div className="mx-auto mt-[14px] flex w-[230px] items-center">
      {[1, 2, 3, 4].map((n) => (
        <span key={n} className="flex flex-1 items-center last:flex-none">
          <span className={`flex h-[26px] w-[26px] items-center justify-center rounded-full text-[13px] font-semibold transition-colors ${n <= at ? 'bg-stone-900 text-white' : 'bg-stone-200 text-stone-500'}`}>
            {n < at ? '✓' : n}
          </span>
          {n < 4 && <span className={`mx-[4px] h-[2px] flex-1 ${n < at ? 'bg-stone-900' : 'bg-stone-200'}`} />}
        </span>
      ))}
    </div>
  );
}

function Figure({ h = 150, dress = false }) {
  return (
    <svg width={h * 0.45} height={h} viewBox="0 0 45 100" aria-hidden="true">
      <circle cx="22.5" cy="10" r="7" fill="#D6C2B0" />
      <path d="M14 22c2-3 5-4 8.5-4s6.5 1 8.5 4l3 30c.2 2-1 3-2.2 3s-2-1-2.2-2.6L28 33l1 20-2 43c0 2-1.4 3-2.8 3s-2.6-1-2.7-3L20.6 58 19 96c0 2-1.3 3-2.7 3s-2.8-1-2.8-3l-2-43 1-20-1.6 19.4c-.2 1.6-1 2.6-2.2 2.6S6.8 54 7 52z" fill="#D6C2B0" />
      {dress && <path d="M13.5 21c2.5-2.6 5.5-3.4 9-3.4s6.5.8 9 3.4l2 12-2.6 1.4L32 70H13l1.1-35.6-2.6-1.4z" fill="#2F5D50" />}
    </svg>
  );
}

function Slider({ label, value, pct }) {
  return (
    <div className="mt-[16px]">
      <div className="flex justify-between text-[15px]"><span className="text-stone-700">{label}</span><span className="font-semibold text-stone-900">{value}</span></div>
      <div className="relative mt-[10px] h-[6px] rounded-full bg-stone-200">
        <span className="absolute inset-y-0 left-0 rounded-full bg-stone-900" style={{ width: `${pct}%` }} />
        <span className="absolute top-1/2 h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-stone-900 bg-white" style={{ left: `${pct}%` }} />
      </div>
    </div>
  );
}

export function SizeScreen() {
  const step = useLoop(SIZE_STEPS, 5);
  const height = useCount(150, 165, step >= 2, 1500);
  const weight = useCount(50, 62, step >= 2, 1500);
  const likely = height < 158 ? 'S' : height < 163 ? 'M' : 'L';
  return (
    <div className="lp-anim relative h-full overflow-hidden">
      <ProductPage>
        <p className="mt-[16px] text-[14px] font-medium text-stone-900">Size</p>
        <div className="mt-[8px] grid grid-cols-4 gap-[8px] text-center text-[15px]">
          {['S', 'M', 'L', 'XL'].map((s) => (
            <span key={s} className={`rounded-[10px] border py-[10px] transition-all ${step === 0 && s === 'L' ? 'border-stone-300' : ''} ${s === 'L' && step >= 5 ? 'border-stone-900 font-semibold ring-1 ring-stone-900' : 'border-stone-300'}`}>{s}</span>
          ))}
        </div>
        <div className="relative mt-[12px] rounded-[12px] border-[1.5px] border-stone-900 py-[13px] text-center text-[16px] font-medium text-stone-900">
          Find my ideal size
          <Tap on={step === 0} delay={1000} />
        </div>
      </ProductPage>
      <Dim show={step >= 1} />
      {step >= 1 && (
        <Sheet animate={step === 1}>
          <div className="px-[22px] pt-[12px]">
            <div className="flex items-center justify-between text-[15px] text-stone-500"><span className="w-[20px]" /><span>Find my size</span><span className="text-[22px] leading-none">×</span></div>
            {step <= 4 && <Stepper at={Math.min(step, 4)} />}
            <div key={step} style={{ animation: 'fadeUp .35s ease-out both' }}>
              {step === 1 && (
                <>
                  <p className="mt-[16px] text-center text-[22px] font-semibold text-stone-900">Choose your avatar base</p>
                  <p className="mt-[4px] text-center text-[14px] text-stone-500">Pick the one closest to you</p>
                  <div className="mt-[10px] flex justify-center"><Figure h={120} /></div>
                  {['Man', 'Woman'].map((g) => (
                    <div key={g} className="relative mt-[10px] flex items-center justify-between rounded-[12px] border border-stone-200 px-[16px] py-[14px] text-[17px] text-stone-900">
                      {g}<span className="text-stone-400">›</span>
                      <Tap on={g === 'Woman'} delay={1000} />
                    </div>
                  ))}
                </>
              )}
              {step === 2 && (
                <>
                  <p className="mt-[16px] text-center text-[22px] font-semibold text-stone-900">Height and weight</p>
                  <Slider label="Height" value={`${height} cm`} pct={((height - 140) / 70) * 100} />
                  <Slider label="Weight" value={`${weight} kg`} pct={((weight - 40) / 100) * 100} />
                  <div className="mt-[18px] flex items-center justify-between rounded-[12px] bg-stone-100 px-[16px] py-[12px] text-[15px] text-stone-700">
                    Likely size <span key={likely} className="text-[22px] font-semibold text-stone-900" style={{ animation: 'popIn .3s ease-out both' }}>{likely}</span>
                  </div>
                  <div className={`${BTN} mt-[16px] bg-stone-900 text-white`}>Continue<Tap on delay={2000} /></div>
                </>
              )}
              {step === 3 && (
                <>
                  <p className="mt-[16px] text-center text-[22px] font-semibold text-stone-900">Choose your build</p>
                  <div className="mt-[14px] grid grid-cols-2 gap-[10px]">
                    {[['Slim', 'Lean, narrow frame'], ['Athletic', 'Broad chest, fit waist'], ['Balanced', 'Average proportions'], ['Broad', 'Wider, fuller frame']].map(([b, d]) => (
                      <div
                        key={b}
                        className={`relative rounded-[12px] border px-[12px] py-[12px] transition-all ${b === 'Balanced' ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900' : 'border-stone-200'}`}
                        style={b === 'Balanced' ? { transitionDelay: '800ms' } : undefined}
                      >
                        <p className="text-[16px] font-semibold text-stone-900">{b}</p>
                        <p className="text-[13px] text-stone-500">{d}</p>
                        <Tap on={b === 'Balanced'} delay={600} />
                      </div>
                    ))}
                  </div>
                  <div className={`${BTN} mt-[16px] bg-stone-900 text-white`}>Continue<Tap on delay={1250} /></div>
                </>
              )}
              {step === 4 && (
                <div className="py-[34px] text-center">
                  <span className="mx-auto block h-[54px] w-[54px] animate-spin rounded-full border-[4px] border-stone-200 border-t-stone-900" />
                  <p className="mt-[18px] text-[22px] font-semibold text-stone-900">Creating your avatar</p>
                  <p className="mt-[4px] text-[14px] text-stone-500">Matching you to this product’s size chart</p>
                  <div className="mx-auto mt-[18px] h-[6px] w-[220px] overflow-hidden rounded-full bg-stone-200">
                    <span className="block h-full bg-stone-900" style={{ animation: 'fillBar 1.5s ease-in-out both' }} />
                  </div>
                </div>
              )}
              {step === 5 && (
                <>
                  <div className="mt-[14px] flex gap-[14px]">
                    <div className="relative flex w-[130px] shrink-0 items-end justify-center rounded-[14px] bg-[#DDE7DF] pb-[8px] pt-[30px]">
                      <span className="absolute left-[8px] top-[8px] rounded-full bg-stone-900 px-[8px] py-[2px] text-[12px] text-white">Wearing L</span>
                      <Figure h={170} dress />
                    </div>
                    <div className="flex-1">
                      <p className="text-[12px] uppercase tracking-[0.08em] text-stone-500">Recommended size</p>
                      <p className="mt-[2px] font-display text-[64px] leading-none text-stone-900">L</p>
                      <span className="mt-[6px] inline-block rounded-full bg-[#DDE7DF] px-[10px] py-[3px] text-[13px] text-[#1E3B33]">✓ Best match</span>
                      <p className="mt-[8px] text-[13px] leading-snug text-stone-600">Chest just right, waist just right</p>
                    </div>
                  </div>
                  <div className="mt-[14px] grid grid-cols-3 gap-[8px] text-center">
                    {[['M', 'Fits close'], ['L', 'Recommended'], ['XL', 'Roomy fit']].map(([s, l]) => (
                      <div key={s} className={`rounded-[10px] border py-[8px] ${s === 'L' ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 text-stone-700'}`}>
                        <p className="text-[18px] font-semibold">{s}</p><p className="text-[12px]">{l}</p>
                      </div>
                    ))}
                  </div>
                  <div className={`${BTN} mt-[14px] bg-stone-900 text-white`}>Add to cart<Tap on delay={2400} /></div>
                </>
              )}
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

// ── 3. Quantity offers ──
const OFFER_STEPS = [1800, 1900, 2100, 2600];
const TIERS = [
  ['Buy 1', '₹2,499', ''],
  ['Buy 2, save 10%', '₹4,498', 'Most popular'],
  ['Buy 3, save 15%', '₹6,372', 'Best value'],
];
const OFFER_STATE = [
  { picked: 0, pct: 8, msg: <>Add <b>1 more</b> to save 10%</>, total: '₹2,499', save: '', cta: 'Add to cart' },
  { picked: 1, pct: 52, msg: <>Add <b>1 more</b> to save 15%</>, total: '₹4,498', save: 'You save ₹500', cta: 'Add 2 to cart' },
  { picked: 2, pct: 100, msg: <span className="text-[#2F5D50]"><b>15% off unlocked</b> on this order</span>, total: '₹6,372', save: 'You save ₹1,125', cta: 'Add 3 to cart' },
];

export function OfferScreen() {
  const step = useLoop(OFFER_STEPS, 2);
  const s = OFFER_STATE[Math.min(step, 2)];
  return (
    <div className="lp-anim relative h-full overflow-hidden bg-white">
      <ProductPage imageH={250} />
      <div className="px-[18px] pt-[18px]">
        <p className="text-[16px] font-medium text-stone-900">Buy more, save more</p>
        <div className="mt-[10px] overflow-hidden rounded-[12px] border border-stone-200 text-[16px]">
          {TIERS.map(([l, p, tag], i) => {
            const on = i === s.picked;
            return (
              <div
                key={l}
                className={`relative flex items-center justify-between px-[16px] py-[14px] transition-colors duration-300 ${i > 0 ? 'border-t border-stone-200' : ''} ${on ? 'bg-brand/[0.07] font-medium text-stone-900' : 'text-stone-700'}`}
                style={on ? { boxShadow: 'inset 0 0 0 1.5px rgba(79,70,229,.6)' } : undefined}
              >
                <span className="flex items-center gap-[10px]">
                  <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 transition-colors ${on ? 'border-brand' : 'border-stone-300'}`}>
                    {on && <span className="h-[8px] w-[8px] rounded-full bg-brand" />}
                  </span>
                  {l}
                  {tag && <span className="rounded-full bg-[#F3E3C3] px-[8px] py-[1px] text-[11px] font-medium text-[#8C3B1F]">{tag}</span>}
                </span>
                <span>{p}</span>
                <Tap on={(step === 0 && i === 1) || (step === 1 && i === 2)} delay={1050} />
              </div>
            );
          })}
        </div>
        <div className="mt-[16px] rounded-[12px] border border-stone-200 p-[14px] text-[16px]">
          <p key={step} className="text-stone-800" style={{ animation: 'fadeUp .3s ease-out both' }}>{s.msg}</p>
          <div className="relative mt-[10px] h-[8px] rounded-full bg-stone-200">
            <div className="h-full rounded-full bg-brand transition-[width] duration-700 ease-out" style={{ width: `${s.pct}%` }} />
            {[50, 100].map((m) => (
              <span key={m} className={`absolute top-1/2 h-[16px] w-[16px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white transition-colors duration-500 ${s.pct >= m ? 'bg-brand' : 'bg-stone-300'}`} style={{ left: `${Math.min(m, 97)}%` }} />
            ))}
          </div>
          <div className="mt-[8px] flex justify-between text-[13px] text-stone-500">
            <span>1 item</span><span>2 items: 10% off</span><span>3 items: 15% off</span>
          </div>
        </div>
      </div>
      {step === 3 && (
        <div className="absolute inset-x-[16px] top-[16px] z-20 flex items-center gap-[12px] rounded-[16px] bg-stone-900 px-[16px] py-[14px] text-white shadow-xl" style={{ animation: 'noteIn .4s ease-out both' }}>
          <span className="flex h-[32px] w-[32px] items-center justify-center rounded-full bg-[#2F5D50] text-[18px]">✓</span>
          <span><span className="block text-[16px] font-medium">3 added to cart</span><span className="text-[14px] text-white/75">You saved ₹1,125 with Buy 3</span></span>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-stone-200 bg-white px-[18px] pb-[30px] pt-[12px]">
        <div>
          <p key={s.total} className="text-[18px] text-stone-900" style={{ animation: 'popIn .3s ease-out both' }}>{s.total}</p>
          <p className="h-[18px] text-[13px] text-[#2F5D50]">{s.save}</p>
        </div>
        <span className="relative rounded-[12px] bg-brand px-[24px] py-[14px] text-[17px] font-medium text-white">
          {s.cta}
          <Tap on={step === 2} delay={1300} />
        </span>
      </div>
    </div>
  );
}

// ── 4. COD form ──
const COD_STEPS = [1500, 700, 1300, 1200, 900, 1700, 1100, 3300];
const COD_FIELDS = [['Full name', 'Priya Sharma'], ['Phone number', '98250 31847'], ['Pincode', '380015'], ['City', 'Ahmedabad, Gujarat']];

function CodField({ label, value, step, at }) {
  const typed = useTyped(value, step >= at, 55);
  const active = step === at;
  return (
    <div className={`rounded-[12px] border px-[14px] py-[9px] transition-colors ${active ? 'border-brand ring-1 ring-brand/40' : 'border-stone-300'}`}>
      <p className="text-[12px] text-stone-500">{label}</p>
      <p className="h-[24px] text-[17px] text-stone-900">
        {typed}
        {active && <span className="ml-[1px] inline-block h-[18px] w-[2px] translate-y-[3px] animate-pulse bg-stone-900" />}
      </p>
    </div>
  );
}

export function CodScreen() {
  const step = useLoop(COD_STEPS, 5);
  const done = step === 7;
  return (
    <div className="lp-anim relative h-full overflow-hidden">
      <ProductPage>
        <div className="relative mt-[16px] rounded-[12px] bg-stone-900 py-[14px] text-center text-[16px] font-medium text-white">
          Buy with Cash on Delivery
          <Tap on={step === 0} delay={850} />
        </div>
      </ProductPage>
      <Dim show={step >= 1} />
      {step >= 1 && (
        <Sheet animate={step === 1}>
          {!done ? (
            <div className="px-[22px] pt-[18px]">
              <div className="flex items-center justify-between">
                <p className="text-[22px] font-medium text-stone-900">Cash on Delivery</p>
                <span className="text-[26px] leading-none text-stone-400">×</span>
              </div>
              <div className="mt-[14px] space-y-[10px]">
                {COD_FIELDS.map(([l, v], i) => <CodField key={l} label={l} value={v} step={step} at={i + 2} />)}
              </div>
              <div className="mt-[14px] flex items-center justify-between text-[15px] text-stone-700">
                <span>Total, pay on delivery</span>
                <span className="text-[17px] text-stone-900">₹2,499</span>
              </div>
              <div className={`${BTN} mt-[12px] text-white transition-colors ${step === 6 ? 'bg-stone-700' : 'bg-stone-900'}`}>
                {step === 6 ? 'Placing order…' : 'Place order'}
                <Tap on={step === 6} delay={0} />
              </div>
              <p className="mt-[10px] rounded-[10px] bg-[#DDE7DF] py-[10px] text-center text-[15px] text-[#1E3B33]">Pay online instead and save ₹100</p>
            </div>
          ) : (
            <div className="px-[22px] pb-[10px] pt-[30px] text-center" style={{ animation: 'popIn .4s ease-out both' }}>
              <span className="mx-auto flex h-[74px] w-[74px] items-center justify-center rounded-full bg-[#2F5D50] text-[38px] text-white">✓</span>
              <p className="mt-[16px] text-[26px] font-semibold text-stone-900">Order placed</p>
              <p className="mt-[6px] text-[16px] text-stone-600">Thank you, Priya. Order #1043</p>
              <div className="mt-[20px] space-y-[8px] rounded-[14px] bg-stone-100 p-[16px] text-left text-[15px] text-stone-700">
                <p className="flex justify-between"><span>Pay when it arrives</span><b className="text-stone-900">₹2,499</b></p>
                <p className="flex justify-between"><span>Deliver to</span><span>Ahmedabad 380015</span></p>
              </div>
              <div className={`${BTN} mt-[16px] bg-stone-900 text-white`}>Continue shopping</div>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}

// ── 5. Lock screen alerts ──
const NOTES = [
  { title: 'Priya, your size is back', body: 'The mirror-work lehenga in M is in stock again.', art: 'terracotta' },
  { title: 'Price dropped to ₹2,199', body: 'The block-print dupatta you looked at.', art: 'marigold' },
  { title: 'You left something in your cart', body: 'Your kurti set is saved. Finish your order.', art: 'leaf' },
];

function Notice({ title, body, art, fresh }) {
  return (
    <div className="rounded-[26px] bg-white/[0.93] p-[16px] shadow-sm backdrop-blur" style={fresh ? { animation: 'noteIn .55s cubic-bezier(.2,.8,.2,1) both' } : undefined}>
      <div className="flex items-center gap-[8px] text-[13px] text-stone-600">
        {/* Chrome delivers web push on Android */}
        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full" style={{ background: 'conic-gradient(#DB4437 0 120deg, #F4B400 0 240deg, #0F9D58 0)' }}>
          <span className="h-[9px] w-[9px] rounded-full border-2 border-white bg-[#4285F4]" />
        </span>
        Chrome · demostore.shopireachboost.com · now
      </div>
      <div className="mt-[10px] flex gap-[12px]">
        <div className="flex-1">
          <p className="text-[17px] font-medium text-stone-900">{title}</p>
          <p className="mt-[2px] text-[15px] leading-snug text-stone-700">{body}</p>
        </div>
        <ProductArt tone={art} className="h-[60px] w-[60px] shrink-0 rounded-[12px]" />
      </div>
    </div>
  );
}

export function LockScreen() {
  const reduced = useReduced();
  const [n, setN] = useState(1);
  useEffect(() => {
    if (reduced) return undefined;
    const t = setInterval(() => setN((x) => x + 1), 2600);
    return () => clearInterval(t);
  }, [reduced]);
  // Newest on top, at most three.
  const shown = [];
  for (let k = n; k >= Math.max(0, n - 2); k--) shown.push(k);
  return (
    <div className="lp-anim relative h-full overflow-hidden" style={{ background: 'linear-gradient(170deg, #3A3566 0%, #26233F 45%, #1B1930 100%)' }}>
      <div
        className="absolute inset-0 opacity-[0.12]"
        style={{ backgroundImage: 'radial-gradient(circle at 16px 16px, #F3E3C3 2.5px, transparent 3px)', backgroundSize: '32px 32px' }}
      />
      <div className="relative px-[16px] pt-[90px]">
        <p className="text-center text-[16px] text-white/80">Sat, 14 Dec</p>
        <p className="mt-[4px] text-center text-[104px] font-light leading-none tracking-[-0.02em] text-white">7:42</p>
        <div className="mt-[48px] space-y-[10px]">
          {shown.map((k) => <Notice key={k} {...NOTES[k % NOTES.length]} fresh={k === n && !reduced} />)}
        </div>
      </div>
      <div className="absolute bottom-[56px] left-1/2 -translate-x-1/2 text-white/80">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z" /></svg>
      </div>
    </div>
  );
}
