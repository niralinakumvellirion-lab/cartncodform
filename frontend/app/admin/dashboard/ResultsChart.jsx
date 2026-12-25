'use client';

import { useState } from 'react';

const LINE = 'var(--ind)'; // the Dashboard's colour (guide/styles.js)

/** Three even steps above `max`: 48,250 → 20,000 a step, top 60,000. Counts never get half steps. */
export function niceStep(max) {
  if (!(max > 0)) return 1;
  const raw = max / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw - 1e-9);
  return step < 10 ? Math.max(1, Math.ceil(step)) : step;
}

const line = (values, top) => values
  .map((v, i) => `${i ? 'L' : 'M'}${((values.length > 1 ? i / (values.length - 1) : 0) * 1000).toFixed(1)} ${(240 - (v / top) * 240).toFixed(1)}`).join('');

/**
 * Running total of one number: this month (coloured) against the whole of last month (dashed). Point at a day to
 * read it.
 */
export default function ResultsChart({ metric, days, month, isCurrent, format, tick, name }) {
  const [hover, setHover] = useState(null);
  const { days: now, prevDays: prev } = metric;
  const step = niceStep(Math.max(...now, ...prev, 0));
  const top = step * 3;
  const empty = !(Math.max(...now, ...prev, 0) > 0); // phase 158: nothing yet, so no made-up amounts on the side
  // This month's line stops today, so it is drawn on the first now.length days of the month.
  const x = (i) => (days > 1 ? (i / (days - 1)) * 100 : 0);
  const pts = now.map((v, i) => [x(i) * 10, 240 - (v / top) * 240]);
  const path = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join('');
  const [y, m] = month.split('-').map(Number);
  const day = (n) => new Date(Date.UTC(y, m - 1, n)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  const last = now.length - 1;
  const at = hover === null ? last : hover;
  const value = at <= last ? now[at] : null;
  const left = x(at);
  const topPct = value === null ? 50 : (1 - value / top) * 100;
  const shift = left < 14 ? '0' : left > 86 ? '-100%' : '-50%';
  const label = hover === null
    ? `${isCurrent ? 'Today' : 'Total'} ${format(now[last] || 0)}`
    : `${day(at + 1)}: ${value === null ? '' : `${format(value)} · `}last month ${format(prev[Math.min(at, prev.length - 1)] || 0)}`;

  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    setHover(Math.min(days - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (days - 1)))));
  };

  return (
    <div style={{ padding: '18px 22px 20px' }}>
      <div className="dh-sub" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', fontSize: 12, marginBottom: 34 }}>
        <span className="dh-chip"><span style={{ width: 16, borderTop: `2.5px solid ${LINE}` }} />{isCurrent ? 'This month so far' : 'That month'}: <b style={{ color: '#1C1917' }}>{format(now[last] || 0)}</b></span>
        <span className="dh-chip"><span style={{ width: 16, borderTop: '2px dashed #9A9A9A' }} />{isCurrent ? 'All of last month' : 'The month before'}: <b style={{ color: '#1C1917' }}>{format(prev[prev.length - 1] || 0)}</b></span>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <div aria-hidden="true" className="dh-sub" style={{ minWidth: 36, height: 258, margin: '-9px 0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'right', fontSize: 12, lineHeight: '18px' }}>
          {[3, 2, 1, 0].map((k) => <span key={k}>{empty && k ? '\u00A0' : tick(step * k)}</span>)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div data-testid="chart-area" style={{ position: 'relative', height: 240, touchAction: 'pan-y' }} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
            <svg viewBox="0 0 1000 240" preserveAspectRatio="none" role="img"
              aria-label={`${name}, day by day: ${format(now[last] || 0)} ${isCurrent ? 'so far this month' : 'that month'}, ${format(prev[prev.length - 1] || 0)} in all of the month before`}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
              {[0, 80, 160, 240].map((g) => <path key={g} d={`M0 ${g}H1000`} stroke="#EFEDEA" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
              <path d={line(prev, top)} fill="none" stroke="#9A9A9A" strokeWidth="1.5" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
              {pts.length > 1 ? <path d={`${path}L${pts[last][0].toFixed(1)} 240L0 240Z`} fill={LINE} opacity=".09" /> : null}
              <path d={path} fill="none" stroke={LINE} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {hover !== null ? <path d={`M${left * 10} 0V240`} stroke="#B5B5B5" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
            </svg>
            {empty ? <span data-testid="chart-empty" className="dh-sub" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>Nothing to show yet</span> : null}
            {value !== null ? <span aria-hidden="true" style={{ position: 'absolute', left: `${left}%`, top: `${topPct}%`, width: 10, height: 10, margin: '-5px 0 0 -5px', borderRadius: '50%', background: LINE, boxShadow: '0 0 0 2px #fff', pointerEvents: 'none' }} /> : null}
            <span data-testid="chart-label" aria-hidden="true" style={{ position: 'absolute', left: `${left}%`, top: `${topPct}%`, transform: `translate(${shift},-36px)`, background: '#0B0B12', color: '#fff', fontWeight: 600, fontSize: 12, lineHeight: '18px', padding: '3px 8px', borderRadius: 7, whiteSpace: 'nowrap', pointerEvents: 'none' }}>{label}</span>
          </div>
          <div aria-hidden="true" className="dh-sub" style={{ position: 'relative', height: 20, marginTop: 10, fontSize: 12 }}>
            {[0, 7, 15, 22, days - 1].map((i, k) => (
              <span key={i} className={k % 2 ? 'dh-wide' : undefined} style={{ position: 'absolute', left: `${x(i)}%`, whiteSpace: 'nowrap', transform: `translateX(${k === 0 ? '0' : k === 4 ? '-100%' : '-50%'})` }}>{day(i + 1)}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
