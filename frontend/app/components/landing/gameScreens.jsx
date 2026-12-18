'use client';

// The seven Play & win games as phone screens for the landing page's games strip (GameStream in Journey.jsx).
// Drawn at a real 412px phone width like screens.jsx, in the real game's look (public/landing/ccf-game.js):
// a blue dotted sheet over the product page, cream cards with a thick black outline, the yellow highlight,
// black buttons and black score boxes. Each one plays its game on a loop and ends on the win card.
// With "reduce motion" switched on, each shows its first step, still.
import { useId } from 'react';
import { useLoop, Tap, ProductPage, Dim } from './screens';

const BLUE = '#2347D6';
const YELLOW = '#F5C518';
const CREAM = '#FFFBEA';
const INK = '#111111';
const BTN = 'relative block rounded-[10px] border-2 border-[#111] bg-[#111] py-[14px] text-center text-[16px] font-extrabold tracking-[0.05em] text-white';

// ── shared parts ──
function GameSheet({ children }) {
  return (
    <div
      className="absolute inset-x-0 bottom-0 top-[150px] z-10 rounded-t-[18px] px-[16px] pt-[14px]"
      style={{
        background: BLUE,
        backgroundImage: 'radial-gradient(rgba(255,255,255,.12) 1.5px, transparent 1.5px)',
        backgroundSize: '16px 16px',
        animation: 'sheetUp .45s cubic-bezier(.2,.8,.2,1) both',
      }}
    >
      <span className="absolute right-[12px] top-[12px] z-20 flex h-[34px] w-[34px] items-center justify-center rounded-full bg-white/90 text-[16px] text-[#111]">✕</span>
      {children}
    </div>
  );
}

function Card({ children, className = '', style }) {
  return (
    <div
      className={`relative rounded-[14px] border-2 border-[#111] p-[18px] text-left ${className}`}
      style={{ background: CREAM, boxShadow: `5px 5px 0 ${INK}`, ...style }}
    >
      {children}
    </div>
  );
}

function Title({ a, b }) {
  return (
    <p className="text-[24px] font-extrabold uppercase leading-tight text-[#111]">
      {a} <span className="px-[6px]" style={{ background: YELLOW }}>{b}</span>
    </p>
  );
}

function Hud({ left, right }) {
  return (
    <div className="flex gap-[8px] pr-[46px]">
      {[left, right].map(([label, value]) => (
        <div key={label} className="flex-1 rounded-[10px] bg-[#111] py-[7px] text-center">
          <p className="text-[11px] uppercase tracking-[0.12em] text-stone-400">{label}</p>
          <p className="text-[22px] font-extrabold leading-tight text-white">{value}</p>
        </div>
      ))}
    </div>
  );
}

/** The product as the games show it: the demo store's gift tile (public/landing/play-icon.svg look). */
function Product({ size = 56 }) {
  return (
    <span
      className="flex items-center justify-center rounded-[12px] border-[3px] border-[#111]"
      style={{ width: size, height: size, background: '#4F46E5', boxShadow: `3px 3px 0 ${INK}` }}
    >
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="8" width="18" height="4" rx="1" />
        <path d="M12 8v13M5 12v8a1 1 0 001 1h12a1 1 0 001-1v-8M7.5 8a2.5 2.5 0 010-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 010 5" />
      </svg>
    </span>
  );
}

function Star({ size = 50 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5L2.5 9.3l6.6-.8z" fill={YELLOW} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function Bomb({ size = 50 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <circle cx="11" cy="14" r="7.5" fill={INK} />
      <path d="M15.5 8.5l2-2" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="18.6" cy="5.4" r="2" fill="#E11D48" />
      <circle cx="8.5" cy="11.5" r="1.6" fill="#fff" opacity=".5" />
    </svg>
  );
}

const CONFETTI = ['#4F46E5', YELLOW, '#B4532A', '#2F5D50', '#E11D48', '#C9822B', '#4F46E5', '#2F5D50', YELLOW, '#B23A5A'];

/** The end of every game, as in the real one: the prize, then the email step that gives the code. */
function WinCard({ pct, line }) {
  return (
    <Card className="mt-[46px] overflow-hidden" style={{ animation: 'popIn .35s ease-out both' }}>
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className="pointer-events-none absolute top-0 h-[12px] w-[7px] rounded-[2px]"
          style={{ background: c, left: `${6 + i * 9}%`, animation: `confetti ${1.6 + (i % 3) * 0.4}s ease-in ${i * 0.08}s both` }}
        />
      ))}
      <p className="text-[14px] font-extrabold uppercase tracking-[0.1em] text-stone-600">Reward unlocked</p>
      <div className="mt-[10px] rounded-[10px] px-[14px] py-[12px]" style={{ background: YELLOW }}>
        <p className="text-[34px] font-extrabold leading-none text-[#111]">{pct} off unlocked.</p>
        <p className="mt-[6px] text-[15px] text-[#111]">{line}</p>
      </div>
      <div className="mt-[12px] rounded-[8px] border-[1.5px] border-[#111] bg-white px-[12px] py-[11px] text-[15px] text-stone-400">Your email</div>
      <p className="mt-[10px] flex items-start gap-[8px] text-[14px] leading-snug text-stone-700">
        <span className="mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px] border-[#111] bg-[#111] text-[12px] text-white">✓</span>
        Email me this code and offers from My store
      </p>
      <div className={`${BTN} mt-[12px]`}>GET MY CODE</div>
    </Card>
  );
}

function Frame({ children }) {
  return (
    <div className="lp-anim relative h-full overflow-hidden">
      <ProductPage />
      <Dim />
      <GameSheet>{children}</GameSheet>
    </div>
  );
}

// ── 1. Spin the wheel (luck) ──
const WHEEL = ['10%', '5%', '15%', '5%', '10%', '5%'];
const WHEEL_BG = `conic-gradient(${WHEEL.map((_, i) => `${i % 2 ? CREAM : YELLOW} ${i * 60}deg ${(i + 1) * 60}deg`).join(', ')})`;
const WHEEL_STEPS = [1800, 500, 3400, 3200];

export function WheelGame() {
  const step = useLoop(WHEEL_STEPS, 0);
  if (step === 3) return <Frame><WinCard pct="10%" line="The wheel stopped on 10%." /></Frame>;
  // Slice 0 ("10%") is centred on 30deg; turning the wheel by -30deg (+5 turns) puts it under the pointer.
  const spun = step >= 2;
  return (
    <Frame>
      <Card className="mt-[46px]">
        <Title a="Spin the" b="Wheel" />
        <p className="mt-[6px] text-[15px] text-stone-600">Every spin wins.</p>
        <div className="relative mx-auto mt-[14px] h-[250px] w-[250px]">
          <span className="absolute left-1/2 top-[-10px] z-10 h-0 w-0 -translate-x-1/2 border-x-[13px] border-t-[22px] border-x-transparent border-t-[#E11D48]" />
          <div
            className="relative h-full w-full rounded-full border-[4px] border-[#111]"
            style={{
              background: WHEEL_BG,
              transform: `rotate(${spun ? 1770 : 0}deg)`,
              transition: spun ? 'transform 3s cubic-bezier(.15,.7,.1,1)' : 'none',
            }}
          >
            {WHEEL.map((label, i) => {
              const a = ((i + 0.5) * 60 * Math.PI) / 180;
              return (
                <span
                  key={i}
                  className="absolute text-[18px] font-extrabold text-[#111]"
                  style={{ left: 121 + 80 * Math.sin(a), top: 121 - 80 * Math.cos(a), transform: `translate(-50%,-50%) rotate(${(i + 0.5) * 60}deg)` }}
                >
                  {label}
                </span>
              );
            })}
          </div>
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#111]">
            <Product size={52} />
          </span>
        </div>
        <div className={`${BTN} mt-[16px] ${step === 2 ? 'opacity-70' : ''}`}>
          {step === 2 ? 'SPINNING…' : 'SPIN'}
          <Tap on={step === 1} />
        </div>
      </Card>
    </Frame>
  );
}

// ── 2. Scratch card (luck) ──
const SCRATCH_STEPS = [1500, 500, 2800, 3000];
const SCRATCH_PATH = 'M24 34 L306 44 L30 86 L300 98 L28 138 L304 150 L44 168';

export function ScratchGame() {
  const step = useLoop(SCRATCH_STEPS, 0);
  const id = useId().replace(/:/g, '');
  if (step === 3) return <Frame><WinCard pct="10%" line="You scratched 10% off." /></Frame>;
  return (
    <Frame>
      <Card className="mt-[46px]">
        <Title a="Scratch" b="to win" />
        <p className="mt-[6px] text-[15px] text-stone-600">{step === 2 ? 'Scratch it!' : 'Every card wins.'}</p>
        {step < 2 ? (
          <div className={`${BTN} mt-[16px]`}>
            GET MY CARD
            <Tap on={step === 1} />
          </div>
        ) : (
          <div className="relative mt-[14px] h-[184px] overflow-hidden rounded-[12px] border-[3px] border-[#111]" style={{ background: CREAM, boxShadow: `4px 4px 0 ${INK}` }}>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-[46px] font-extrabold leading-none text-[#111]">10% OFF</p>
              <p className="mt-[6px] text-[14px] text-stone-600">on your order</p>
            </div>
            <svg key={step} className="absolute inset-0 h-full w-full" viewBox="0 0 330 184" preserveAspectRatio="none">
              <defs>
                <pattern id={`${id}s`} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="12" height="12" fill={YELLOW} />
                  <rect width="6" height="12" fill="rgba(0,0,0,.08)" />
                </pattern>
                <mask id={`${id}m`}>
                  <rect width="330" height="184" fill="#fff" />
                  <path d={SCRATCH_PATH} pathLength="1" fill="none" stroke="#000" strokeWidth="58" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1" strokeDashoffset="1">
                    <animate attributeName="stroke-dashoffset" from="1" to="0" dur="2.3s" fill="freeze" />
                  </path>
                </mask>
              </defs>
              <rect width="330" height="184" fill={`url(#${id}s)`} mask={`url(#${id}m)`} />
              <circle r="16" fill="rgba(79,70,229,.35)" stroke="rgba(79,70,229,.8)" strokeWidth="3">
                <animateMotion dur="2.3s" fill="freeze" path={SCRATCH_PATH} />
              </circle>
            </svg>
          </div>
        )}
      </Card>
    </Frame>
  );
}

// ── 3. Pick a gift box (luck) ──
const GIFT_STEPS = [1900, 500, 2000, 3000];

function GiftBox({ wiggle, delay, open, tap }) {
  return (
    <div className="relative h-[104px] w-[104px]" style={wiggle ? { animation: `gwWiggle 1s ease-in-out ${delay}ms infinite` } : undefined}>
      <div className="absolute inset-x-0 bottom-0 top-[26px] overflow-hidden rounded-[12px] border-[3px] border-[#111]" style={{ background: open ? CREAM : YELLOW, boxShadow: `3px 3px 0 ${INK}` }}>
        {open ? (
          <p className="flex h-full items-center justify-center text-[26px] font-extrabold text-[#111]" style={{ animation: 'popIn .35s ease-out both' }}>10%</p>
        ) : (
          <span className="absolute inset-y-0 left-1/2 w-[16px] -translate-x-1/2 bg-[#E11D48]" />
        )}
      </div>
      <div
        className="absolute inset-x-[-4px] top-[10px] h-[24px] rounded-[8px] border-[3px] border-[#111]"
        style={{ background: YELLOW, ...(open ? { animation: 'gwLid .6s ease-out forwards' } : {}) }}
      >
        <span className="absolute inset-y-0 left-1/2 w-[16px] -translate-x-1/2 bg-[#E11D48]" />
        <span className="absolute left-1/2 top-[-16px] h-[16px] w-[30px] -translate-x-1/2 rounded-t-full border-[3px] border-b-0 border-[#111] bg-[#E11D48]" />
      </div>
      <Tap on={tap} />
    </div>
  );
}

export function GiftGame() {
  const step = useLoop(GIFT_STEPS, 0);
  if (step === 3) return <Frame><WinCard pct="10%" line="Your box had 10% off." /></Frame>;
  return (
    <Frame>
      <Card className="mt-[46px]">
        <Title a="Pick a" b="gift box" />
        <p className="mt-[6px] text-[15px] text-stone-600">{step === 2 ? 'Opening your box…' : 'Every box wins.'}</p>
        <div className="mt-[18px] flex justify-center gap-[14px] pb-[6px]">
          {[0, 1, 2].map((i) => (
            <GiftBox key={i} wiggle={step === 0} delay={i * 180} open={step === 2 && i === 1} tap={step === 1 && i === 1} />
          ))}
        </div>
      </Card>
    </Frame>
  );
}

// ── Lantern pop (luck) ── five lanterns rise and sway (gwLantern), one is tapped and bursts into its prize.
const LANTERN_STEPS = [2200, 1400, 1800, 3000];
const LANTERNS = [[22, 150, '#F76B15', 0], [92, 220, '#E5484D', 0.6], [160, 120, '#F5A524', 1.1], [228, 220, '#D6409F', 0.3], [298, 150, '#F76B15', 0.9]];
export function LanternGame() {
  const step = useLoop(LANTERN_STEPS, 0);
  if (step === 3) return <Frame><WinCard pct="10%" line="Your lantern had 10% off." /></Frame>;
  return (
    <Frame>
      <div className="relative mt-[46px] h-[440px] overflow-hidden rounded-[12px] border-[3px] border-[#111]" style={{ background: 'linear-gradient(#0B1240, #3A1D5C)' }}>
        {[[30, 40], [120, 70], [210, 30], [330, 90], [60, 300], [250, 260], [180, 200]].map(([x, y]) => (
          <span key={`${x}-${y}`} className="absolute h-[3px] w-[3px] rounded-full bg-white/80" style={{ left: x, top: y }} />
        ))}
        <span className="absolute right-[34px] top-[30px] h-[40px] w-[40px] rounded-full" style={{ boxShadow: '-10px -6px 0 0 #FFF6D5' }} />
        {LANTERNS.map(([x, y, c, d], i) => {
          const open = step === 2 && i === 2;
          return (
            <div key={i} className="absolute" style={{ left: x, top: y, animation: `gwLantern 3s ease-in-out ${-d}s infinite` }}>
              {open ? (
                <span className="flex h-[58px] w-[86px] flex-col items-center justify-center rounded-[12px] border-[3px] border-[#111]" style={{ background: YELLOW, animation: 'popIn .35s ease-out both' }}>
                  <b className="text-[24px] font-extrabold leading-none text-[#111]">10%</b>
                  <small className="text-[10px] font-extrabold text-[#111]">EXTRA OFF</small>
                </span>
              ) : (
                <span className="block h-[70px] w-[46px] rounded-[40%] border-[3px] border-[#111]" style={{ background: `radial-gradient(ellipse at center, #FFE6A0 0 30%, ${c} 60%)`, boxShadow: '0 0 30px rgba(255,190,80,.55)' }} />
              )}
              {!open && <Tap on={step === 1 && i === 2} delay={200} />}
            </div>
          );
        })}
        <span className="absolute inset-x-0 bottom-0 h-[50px] bg-[#120A2A]" />
        {step === 0 && <p className="absolute inset-x-0 top-[340px] text-center text-[20px] font-extrabold text-white" style={{ textShadow: `2px 2px 0 ${INK}` }}>TAP A LANTERN</p>}
      </div>
    </Frame>
  );
}

// ── 4. Catch the product (skill) ──
// +10 a product, +30 a star (as in the real game); 250 points is the 10% level in the demo prizes.
const CATCH_SCORES = [0, 10, 40, 50, 60, 90, 100, 130, 140, 170, 180, 210, 240, 250];
const CATCH_STEPS = [...CATCH_SCORES.map(() => 650), 3000];
const FALLING = [
  { x: 40, d: 0, t: 2.6, k: 'p' },
  { x: 190, d: 0.9, t: 2.4, k: 'p' },
  { x: 300, d: 1.6, t: 2.8, k: 's' },
  { x: 110, d: 2.2, t: 2.5, k: 'b' },
  { x: 250, d: 3.0, t: 2.3, k: 'p' },
  { x: 20, d: 3.7, t: 2.7, k: 'p' },
];

export function CatchGame() {
  const step = useLoop(CATCH_STEPS, 0);
  const done = step === CATCH_SCORES.length;
  return (
    <Frame>
      <Hud left={['Score', CATCH_SCORES[Math.min(step, CATCH_SCORES.length - 1)]]} right={['Time', Math.max(0, 30 - step * 2)]} />
      {done ? (
        <WinCard pct="10%" line="You scored 250." />
      ) : (
        <div className="relative mt-[10px] h-[560px] overflow-hidden">
          {FALLING.map((f, i) => (
            <span key={i} className="absolute top-0" style={{ left: f.x, animation: `gwFall ${f.t}s linear ${f.d}s infinite both` }}>
              {f.k === 'p' ? <Product size={54} /> : f.k === 's' ? <Star size={52} /> : <Bomb size={54} />}
            </span>
          ))}
          <div className="absolute bottom-[24px] left-1/2 -ml-[50px]" style={{ animation: 'gwBasket 4.4s ease-in-out infinite' }}>
            <span className="absolute left-1/2 top-[-22px] h-[30px] w-[50px] -translate-x-1/2 rounded-t-full border-[3px] border-b-0 border-[#111]" />
            <div className="flex h-[58px] w-[100px] items-center justify-center rounded-b-[18px] rounded-t-[6px] border-[3px] border-[#111] text-[17px] font-extrabold text-[#111]" style={{ background: YELLOW, boxShadow: `3px 3px 0 ${INK}` }}>
              MY
            </div>
          </div>
        </div>
      )}
    </Frame>
  );
}

// ── 5. Tap the product (skill) ──
// Which hole pops on each step, and with what: p = the product (tapped, +10), s = a star (+30), b = a bomb (left alone).
const POPS = [[4, 'p'], [0, 'p'], [7, 's'], [2, 'p'], [5, 'b'], [8, 'p'], [3, 'p'], [1, 's'], [6, 'p']];
const TAP_SCORE = POPS.reduce((acc, [, k]) => [...acc, acc[acc.length - 1] + (k === 'p' ? 10 : k === 's' ? 30 : 0)], [0]);
const TAP_STEPS = [...POPS.map(() => 820), 3000];

export function TapGame() {
  const step = useLoop(TAP_STEPS, 0);
  const done = step === POPS.length;
  const [hole, kind] = POPS[Math.min(step, POPS.length - 1)];
  return (
    <Frame>
      <Hud left={['Score', TAP_SCORE[Math.min(step, POPS.length)]]} right={['Time', Math.max(0, 20 - step * 2)]} />
      {done ? (
        <WinCard pct="5%" line={`You scored ${TAP_SCORE[POPS.length]}.`} />
      ) : (
        <div className="mt-[34px] grid grid-cols-3 gap-[12px]">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="relative aspect-square overflow-hidden rounded-full border-[3px] border-black/35 bg-black/25">
              <span
                key={i === hole ? step : 'idle'}
                className="absolute inset-[12%] flex items-center justify-center rounded-[14px] border-[3px] border-[#111] bg-white"
                style={{ transform: i === hole ? 'translateY(0)' : 'translateY(115%)', boxShadow: `3px 3px 0 ${INK}`, animation: i === hole ? 'gwPop .22s ease-out both' : undefined }}
              >
                {kind === 'b' && i === hole ? <Bomb size={56} /> : kind === 's' && i === hole ? <Star size={56} /> : <Product size={64} />}
              </span>
              <Tap on={i === hole && kind !== 'b'} delay={380} />
            </div>
          ))}
        </div>
      )}
    </Frame>
  );
}

// ── 6. Find the product (skill) ──
// Card 1 holds the product. Each step says which slot every card sits in; the cards slide between slots.
// Steps: 0 shown face up, 1 turned over, 2–8 the 7 shuffles of the Normal level (one swap each), 9 picked,
// 10 turned up, 11 the win card.
const SHUFFLE = [[0, 1, 2], [0, 1, 2], [1, 0, 2], [1, 2, 0], [0, 2, 1], [0, 1, 2], [1, 0, 2], [1, 2, 0], [2, 1, 0], [2, 1, 0], [2, 1, 0]];
const CARD_STEPS = [1500, 700, 460, 460, 460, 460, 460, 460, 460, 1000, 1900, 3000];
const SLOT_X = [6, 128, 250];

function GameCard({ face, product }) {
  if (face) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-[6px] rounded-[12px] border-[3px] border-[#111]" style={{ background: CREAM, boxShadow: `4px 4px 0 ${INK}`, animation: 'popIn .3s ease-out both' }}>
        {product ? <Product size={58} /> : <span className="text-[15px] text-stone-400">Empty</span>}
      </div>
    );
  }
  return (
    <div
      className="flex h-full flex-col items-center justify-center rounded-[12px] border-[3px] border-[#111]"
      style={{ background: YELLOW, backgroundImage: 'repeating-linear-gradient(45deg,rgba(0,0,0,.08) 0 6px,transparent 6px 12px)', boxShadow: `4px 4px 0 ${INK}` }}
    >
      <span className="text-[40px] font-extrabold leading-none text-[#111]">?</span>
      <span className="mt-[6px] text-[12px] font-extrabold tracking-[0.06em] text-[#111]">PICK ME</span>
    </div>
  );
}

export function CardsGame() {
  const step = useLoop(CARD_STEPS, 0);
  if (step === 11) return <Frame><WinCard pct="10%" line="You found the product card!" /></Frame>;
  const slots = SHUFFLE[step];
  const note = step === 0 ? 'Remember it…' : step === 9 ? 'Pick a card!' : step === 10 ? 'You found it!' : 'Watch it!';
  return (
    <Frame>
      <p className="mt-[70px] text-center text-[20px] font-extrabold text-white">{note}</p>
      <div className="relative mx-auto mt-[22px] h-[170px] w-[366px]">
        {[0, 1, 2].map((c) => (
          <div key={c} className="absolute top-0 h-[164px] w-[110px] transition-[left] duration-300 ease-in-out" style={{ left: SLOT_X[slots[c]] }}>
            <GameCard key={`${c}-${step === 0 || (step === 10 && c === 1) ? 'f' : 'b'}`} face={step === 0 || (step === 10 && c === 1)} product={c === 1} />
            <Tap on={step === 9 && c === 1} delay={350} />
          </div>
        ))}
      </div>
      <p className="mt-[26px] text-center text-[14px] text-white/80">Normal level · 7 shuffles · 10% off</p>
    </Frame>
  );
}

// ── 7. Fly the bag (skill) ──
const FLY_STEPS = [1400, 2000, 2000, 2000, 2000, 2000, 2000, 3000];
// Posts every 240px, gaps high (A, centred at 150px) and low (B, at 290px) in turn. They move 480px a loop,
// so the post at 540 ends where the one at 60 starts and the loop has no jump. gwBob (globals.css) keeps the
// 36×62px bag, at x 112–148 and y 196–258, inside each gap while the posts pass it.
const PIPES = [[60, 290], [300, 150], [540, 290], [780, 150], [1020, 290]].map(([x, gap]) => ({ x, gap }));
const GAP_H = 150;

export function FlyGame() {
  const step = useLoop(FLY_STEPS, 0);
  const done = step === 7;
  const gaps = Math.min(step, 6);
  return (
    <Frame>
      <Hud left={['Gaps', gaps]} right={['Discount', gaps >= 5 ? '5%' : '0%']} />
      {done ? (
        <WinCard pct="5%" line="You passed 6 gaps." />
      ) : (
        <div className="relative mt-[10px] h-[440px] overflow-hidden rounded-[12px] border-[3px] border-[#111]" style={{ background: '#8FB3FF' }}>
          {[[60, 0], [190, 3.5], [320, 6.5]].map(([y, d], i) => (
            <span key={i} className="absolute left-0 h-[22px] w-[74px] rounded-full bg-white/85" style={{ top: y, animation: `gwCloud 10s linear ${-d}s infinite` }} />
          ))}
          <div className="absolute inset-y-0 left-0" style={{ animation: 'gwPipes 4s linear infinite' }}>
            {PIPES.map((p) => (
              <div key={p.x}>
                <span className="absolute top-[-4px] w-[56px] rounded-b-[8px] border-[3px] border-[#111] bg-[#0C5132]" style={{ left: p.x, height: p.gap - GAP_H / 2 + 4 }} />
                <span className="absolute bottom-[-4px] w-[56px] rounded-t-[8px] border-[3px] border-[#111] bg-[#0C5132]" style={{ left: p.x, top: p.gap + GAP_H / 2 }} />
              </div>
            ))}
          </div>
          <div className="absolute left-[112px] top-[196px]" style={{ animation: 'gwBob 4s ease-in-out infinite' }}>
            <span className="mx-auto block h-[24px] w-[20px] rounded-full border-[2px] border-[#111] bg-[#E11D48]" />
            <span className="mx-auto block h-[8px] w-[2px] bg-[#111]" />
            <span className="block h-[30px] w-[36px] rounded-[6px] border-[3px] border-[#111]" style={{ background: YELLOW }} />
          </div>
          {step === 0 && <p className="absolute inset-x-0 top-[250px] text-center text-[20px] font-extrabold text-white" style={{ textShadow: `2px 2px 0 ${INK}` }}>TAP TO FLY</p>}
        </div>
      )}
    </Frame>
  );
}

// ── 8. Deliver the order (skill) ──
// The road and the oncoming cars scroll (gwRoad / gwCar in globals.css); the truck slips into a free lane
// before each car reaches it (gwSwerve), and the % delivered climbs to the warehouse.
const TRUCK_STEPS = [1400, 2000, 2000, 2000, 2000, 3000];
export function TruckGame() {
  const step = useLoop(TRUCK_STEPS, 0);
  const done = step === 5;
  const pct = [0, 20, 40, 60, 85, 100][step];
  const off = pct >= 100 ? '15%' : pct >= 50 ? '10%' : pct >= 25 ? '5%' : '0%';
  return (
    <Frame>
      <Hud left={['Delivered', `${pct}%`]} right={['Discount', off]} />
      {done ? (
        <WinCard pct="15%" line="Delivered to the warehouse." />
      ) : (
        <div className="relative mt-[10px] h-[440px] overflow-hidden rounded-[12px] border-[3px] border-[#111]" style={{ background: '#7CC46B' }}>
          <div className="absolute inset-y-0 left-[60px] w-[250px] bg-[#4A4F57]">
            <span className="absolute inset-y-0 left-0 w-[4px] bg-white" />
            <span className="absolute inset-y-0 right-0 w-[4px] bg-white" />
            {[81, 165].map((x) => (
              <span key={x} className="absolute inset-y-[-48px]" style={{ left: x, width: 4, backgroundImage: 'linear-gradient(rgba(255,255,255,.8) 55%, transparent 55%)', backgroundSize: '4px 48px', animation: 'gwRoad .6s linear infinite' }} />
            ))}
          </div>
          {[[103, 0, '#E5484D'], [270, 1.5, '#3E63DD']].map(([x, d, c]) => (
            <span key={x} className="absolute top-0 h-[62px] w-[34px] rounded-[9px] border-[3px] border-[#111]" style={{ left: x, background: c, animation: `gwCar 3s linear ${-d}s infinite` }} />
          ))}
          <span className="absolute top-[110px] text-[24px]" style={{ left: 172, animation: 'gwCar 3s linear -.8s infinite' }}>⭐</span>
          <div className="absolute top-[310px] h-[86px] w-[44px]" style={{ left: 164, animation: 'gwSwerve 3s ease-in-out infinite' }}>
            <span className="absolute left-[4px] top-0 h-[30px] w-[36px] rounded-[8px] border-[3px] border-[#111] bg-white" />
            <span className="absolute left-0 top-[30px] flex h-[56px] w-[44px] items-center justify-center rounded-[6px] border-[3px] border-[#111]" style={{ background: YELLOW }}><Product size={24} /></span>
          </div>
          {step === 0 && <p className="absolute inset-x-0 top-[250px] text-center text-[20px] font-extrabold text-white" style={{ textShadow: `2px 2px 0 ${INK}` }}>DODGE THE CARS</p>}
        </div>
      )}
    </Frame>
  );
}

// ── 9. Pop & pick (skill) ──
// A bubble board; a shot flies up (gwShot) and a group with the product in it pops (gwPopOut), then the win.
const POP_STEPS = [1400, 1800, 1800, 1800, 3000];
const POP_ROWS = [
  ['#E5484D', '#E5484D', '#3E63DD', '#30A46C', '#30A46C', '#F5A524', '#F5A524', '#3E63DD', '#E5484D', '#30A46C'],
  ['#3E63DD', '#F5A524', '#F5A524', '#E5484D', '#3E63DD', '#3E63DD', '#30A46C', '#E5484D', '#E5484D'],
  ['#30A46C', '#30A46C', '#E5484D', '#F5A524', '#F5A524', '#E5484D', '#3E63DD', '#F5A524', '#30A46C', '#3E63DD'],
  ['#F5A524', '#3E63DD', '#30A46C', '#30A46C', '#E5484D', '#F5A524', '#3E63DD', '#3E63DD', '#F5A524'],
];
const POP_PRODUCT = { '1,3': 1, '2,6': 2, '3,1': 3, '3,7': 4 };
export function PopGame() {
  const step = useLoop(POP_STEPS, 0);
  const done = step === 4;
  const got = Math.min(step, 3) * 2;
  return (
    <Frame>
      <Hud left={['Products', `${got}/6`]} right={['Discount', got >= 6 ? '15%' : got >= 4 ? '10%' : got >= 2 ? '5%' : '0%']} />
      {done ? (
        <WinCard pct="15%" line="You picked all 6 products." />
      ) : (
        <div className="relative mt-[10px] h-[440px] overflow-hidden rounded-[12px] border-[3px] border-[#111]" style={{ background: '#1B2A6B' }}>
          {POP_ROWS.map((row, r) => row.map((c, i) => {
            const k = POP_PRODUCT[`${r},${i}`];
            const gone = k && k <= step;
            return (
              <span key={`${r}-${i}`} className="absolute flex h-[34px] w-[34px] items-center justify-center rounded-full border-[2px] border-[#111]" style={{ left: 8 + i * 36 + (r % 2 ? 18 : 0), top: 8 + r * 31, background: c, opacity: gone ? 0 : 1, transform: gone ? 'scale(1.5)' : 'none', transition: 'opacity .3s, transform .3s' }}>
                {k ? <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white"><Product size={16} /></span> : null}
              </span>
            );
          }))}
          <span className="absolute left-[166px] top-[150px] block h-[250px] w-[4px]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.75) 40%, transparent 40%)', backgroundSize: '4px 14px' }} />
          <span key={step} className="absolute left-[150px] top-[368px] h-[34px] w-[34px] rounded-full border-[2px] border-[#111] bg-[#E5484D]" style={{ animation: step > 0 && step < 4 ? 'gwShot 1.8s ease-out both' : 'none' }} />
          <span className="absolute bottom-[-30px] left-[127px] h-[80px] w-[80px] rounded-full bg-[#111]" />
          {step === 0 && <p className="absolute inset-x-0 top-[230px] text-center text-[20px] font-extrabold text-white" style={{ textShadow: `2px 2px 0 ${INK}` }}>AIM AND SHOOT</p>}
        </div>
      )}
    </Frame>
  );
}

// Same order and wording as the real game list (GamesPlayground.jsx GAMES / public/landing/ccf-game.js).
export const GAMES = [
  { key: 'wheel', label: 'Spin the wheel', kind: 'Luck', Screen: WheelGame },
  { key: 'scratch', label: 'Scratch card', kind: 'Luck', Screen: ScratchGame },
  { key: 'gift', label: 'Pick a gift box', kind: 'Luck', Screen: GiftGame },
  { key: 'lantern', label: 'Lantern pop', kind: 'Luck', Screen: LanternGame },
  { key: 'catch', label: 'Catch the product', kind: 'Skill', Screen: CatchGame },
  { key: 'tap', label: 'Tap the product', kind: 'Skill', Screen: TapGame },
  { key: 'cards', label: 'Find the product', kind: 'Skill', Screen: CardsGame },
  { key: 'fly', label: 'Fly the bag', kind: 'Skill', Screen: FlyGame },
  { key: 'truck', label: 'Deliver the order', kind: 'Skill', Screen: TruckGame },
  { key: 'pop', label: 'Pop & pick', kind: 'Skill', Screen: PopGame },
];
