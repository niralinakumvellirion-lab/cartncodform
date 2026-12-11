'use client';

import { useEffect, useState } from 'react';
import { apiGet } from '../../../lib/api';

const RANGES = [[7, 'Last 7 days'], [30, 'Last 30 days']];

/**
 * Phase 100 — "From ads": shoppers whose first visit came from an ad (utm paid
 * medium, fbclid or gclid), how many we can reach again and how many unlocked
 * a price. Data from GET /api/dashboard/:shop/ad-visitors.
 */
export default function AdVisitorsCard({ shop }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    setData(null);
    setError('');
    const to = new Date();
    const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
    apiGet(`/api/dashboard/${encodeURIComponent(shop)}/ad-visitors?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not load ad visitors'); });
    return () => { cancelled = true; };
  }, [shop, days]);

  const pct = (n) => (data && data.visitors ? Math.round((n / data.visitors) * 100) : 0);

  return (
    <section style={ui.card} aria-label="From ads">
      <div style={ui.head}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={ui.icon} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-8-8 18-2-8-8-2z" /></svg>
          </span>
          <div>
            <p style={ui.title}>From ads</p>
            <p style={ui.sub}>Shoppers who came from an ad, and how many you can reach again</p>
          </div>
        </div>
        <div style={ui.seg} role="group" aria-label="Range">
          {RANGES.map(([d, l]) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} style={days === d ? ui.segOn : ui.segOff}>{l}</button>
          ))}
        </div>
      </div>

      {error && <p style={ui.error} role="alert">{error}</p>}
      {!error && !data && <p style={ui.muted}>Loading…</p>}

      {data && data.visitors === 0 && (
        <p style={ui.empty}>
          No ad visitors yet. Shoppers who click your Facebook, Instagram or Google ads show up here once your ad
          links carry utm tags or the ad network&apos;s click id (most do by default).
        </p>
      )}

      {data && data.visitors > 0 && (
        <div style={ui.stats}>
          <div style={ui.stat}>
            <span style={ui.big} data-testid="ads-visitors">{data.visitors}</span>
            <span style={ui.label}>came from ads</span>
          </div>
          <div style={ui.stat}>
            <span style={ui.big} data-testid="ads-reachable">{data.reachable}</span>
            <span style={ui.label}>you can reach again ({pct(data.reachable)}%)</span>
          </div>
          <div style={ui.stat}>
            <span style={ui.big} data-testid="ads-unlocked">{data.unlocked}</span>
            <span style={ui.label}>unlocked a price ({pct(data.unlocked)}%)</span>
          </div>
        </div>
      )}
    </section>
  );
}

const ui = {
  card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)', fontFamily: 'inherit' },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 },
  icon: { width: 34, height: 34, borderRadius: 10, background: '#DBEAFE', color: '#1D4ED8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  title: { margin: 0, fontSize: 14, lineHeight: '20px', fontWeight: 650, color: '#303030' },
  sub: { margin: '2px 0 0', fontSize: 13, color: '#616161' },
  seg: { display: 'inline-flex', background: '#F3F4F6', borderRadius: 8, padding: 2 },
  segOn: { border: 'none', background: '#fff', color: '#303030', fontWeight: 600, fontSize: 12, padding: '5px 10px', borderRadius: 6, cursor: 'pointer', boxShadow: '0 1px 2px rgba(0,0,0,.1)' },
  segOff: { border: 'none', background: 'none', color: '#616161', fontSize: 12, padding: '5px 10px', borderRadius: 6, cursor: 'pointer' },
  stats: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 },
  stat: { display: 'flex', flexDirection: 'column', gap: 2, background: '#F9FAFB', borderRadius: 10, padding: '10px 12px' },
  big: { fontSize: 26, fontWeight: 650, color: '#303030', letterSpacing: '-.02em', fontVariantNumeric: 'tabular-nums' },
  label: { fontSize: 12.5, color: '#616161' },
  muted: { margin: '2px 0 10px', fontSize: 12.5, color: '#616161' },
  empty: { margin: '6px 0 4px', fontSize: 12.5, color: '#616161', background: '#F9FAFB', borderRadius: 8, padding: '10px 12px' },
  error: { fontSize: 13, color: '#DC2626' },
};
