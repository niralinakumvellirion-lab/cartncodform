'use client';
import { useState } from 'react';
import { RTO_INPUTS, RTO_FACTS, rtoMonth, inr } from './content';

const START = Object.fromEntries(RTO_INPUTS.map((i) => [i.key, i.start]));

export function RtoCalculator() {
  const [v, setV] = useState(START);
  const r = rtoMonth(v);
  return (
    <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-[0_30px_80px_-50px_rgba(11,11,18,0.35)] sm:p-8">
      <div className="space-y-5 lg:space-y-6">
        {RTO_INPUTS.map((i) => (
          <label key={i.key} className="block">
            <span className="flex items-baseline justify-between text-[14px] text-stone-600 lg:text-[15px]">
              {i.label}
              <span className="font-medium tabular-nums text-[#0B0B12]">{i.show(v[i.key])}</span>
            </span>
            <input
              type="range"
              name={i.key}
              min={i.min}
              max={i.max}
              step={i.step}
              value={v[i.key]}
              onChange={(e) => setV((o) => ({ ...o, [i.key]: Number(e.target.value) }))}
              className="mt-2 w-full cursor-pointer accent-[#4F46E5]"
            />
          </label>
        ))}
      </div>
      <div className="mt-7 border-t border-stone-100 pt-6" aria-live="polite">
        <p className="flex items-baseline gap-2">
          <span data-rto="month" className="font-display text-[40px] font-semibold leading-none tracking-[-0.035em] text-[#B91C1C] lg:text-[52px]">
            {inr(r.month)}
          </span>
          <span className="text-[15px] text-stone-500">a month</span>
        </p>
        <p className="mt-2 text-[14px] text-stone-600 lg:text-[15px]">
          {r.parcels.toLocaleString('en-IN')} parcels back · {inr(r.year)} a year
        </p>
      </div>
    </div>
  );
}

export default function RtoSection() {
  return (
    <section id="rto" className="scroll-mt-16 bg-white">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-5 py-12 sm:px-8 lg:grid-cols-2 lg:items-center lg:gap-20 lg:py-14">
        <div>
          <h2 className="text-balance font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#0B0B12] sm:text-[46px] lg:text-[52px]">
            COD returns cost you twice. <span className="text-stone-400">See your month.</span>
          </h2>
          {/* Desktop: the two figures behind it, each with its source */}
          <dl className="mt-12 hidden gap-10 lg:grid lg:grid-cols-2">
            {RTO_FACTS.map((f) => (
              <div key={f.figure}>
                <dt className="font-display text-[44px] font-semibold leading-none tracking-[-0.035em] text-[#0B0B12]">{f.figure}</dt>
                <dd className="mt-3 text-[15px] leading-relaxed text-stone-600">{f.text}</dd>
                <dd className="mt-2 text-[12px]">
                  <a href={f.href} target="_blank" rel="noopener noreferrer" className="text-stone-400 underline-offset-2 hover:text-stone-600 hover:underline">
                    {f.source}
                  </a>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <RtoCalculator />
      </div>
    </section>
  );
}
