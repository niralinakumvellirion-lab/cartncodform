'use client';

import { useState } from 'react';

// Demo only: spins in the page and always lands on 10% off. No code is created.
const SLICES = [
  { label: '5% off', color: '#F3E3C3' },
  { label: '10% off', color: '#4F46E5', text: '#fff' },
  { label: 'Free gift', color: '#F0DDD3' },
  { label: '15% off', color: '#2F5D50', text: '#fff' },
  { label: 'Try again', color: '#E7E5E4' },
  { label: '₹100 off', color: '#B4532A', text: '#fff' },
];
const WIN = 1; // index of "10% off"
const SLICE_DEG = 360 / SLICES.length;

export default function SpinWheel() {
  const [turns, setTurns] = useState(0);
  const [state, setState] = useState('idle'); // idle | spinning | won

  // The pointer sits at the top; rotate so the winning slice's centre ends under it.
  const target = turns * 360 + (360 - (WIN * SLICE_DEG + SLICE_DEG / 2));

  function spin() {
    if (state === 'spinning') return;
    setState('spinning');
    setTurns((t) => t + 5);
    setTimeout(() => setState('won'), 3200);
  }

  const gradient = `conic-gradient(${SLICES.map((s, i) => `${s.color} ${i * SLICE_DEG}deg ${(i + 1) * SLICE_DEG}deg`).join(', ')})`;

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[260px] w-[260px] sm:h-[300px] sm:w-[300px]">
        {/* pointer */}
        <div className="absolute left-1/2 top-[-6px] z-10 -translate-x-1/2">
          <div className="h-0 w-0 border-x-[10px] border-t-[16px] border-x-transparent border-t-stone-900" />
        </div>
        <div
          className="h-full w-full rounded-full border-[6px] border-white shadow-[0_20px_40px_-24px_rgba(28,25,23,0.6)]"
          style={{
            background: gradient,
            transform: `rotate(${turns === 0 ? 0 : target}deg)`,
            transition: state === 'spinning' ? 'transform 3.1s cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
          }}
        >
          {SLICES.map((s, i) => (
            <div
              key={s.label}
              className="absolute left-1/2 top-1/2 h-1/2 w-0 origin-top"
              style={{ transform: `rotate(${i * SLICE_DEG + SLICE_DEG / 2 + 180}deg)` }}
            >
              <span
                className="absolute left-1/2 top-[58%] -translate-x-1/2 whitespace-nowrap text-[12px] font-medium sm:text-[13px]"
                style={{ color: s.text || '#1C1917', transform: 'translateX(-50%) rotate(180deg)' }}
              >
                {s.label}
              </span>
            </div>
          ))}
        </div>
        <div className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-stone-900" />
      </div>

      <div className="mt-6 h-[72px] text-center">
        {state === 'won' ? (
          <div>
            <p className="text-[15px] text-stone-900">
              You won <span className="font-medium">10% off</span>
            </p>
            <p className="mt-1.5 inline-block rounded-md border border-dashed border-stone-400 bg-white px-3 py-1 font-mono text-[13px] tracking-wider text-stone-800">
              SPIN10
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={spin}
            disabled={state === 'spinning'}
            className="rounded-lg bg-stone-900 px-6 py-2.5 text-[14px] font-medium text-white hover:bg-stone-800 disabled:opacity-60 transition-colors"
          >
            {state === 'spinning' ? 'Spinning…' : 'Spin the wheel'}
          </button>
        )}
      </div>
    </div>
  );
}
