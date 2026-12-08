'use client';

import { useState, useEffect } from 'react';
import { apiGet } from '../../../lib/api';

/**
 * What to Act On — who needs attention now (read-only, Phase 32).
 * On/off and timing live on the Automation page; each row links there and to the customers waiting.
 * Data: GET /api/automation/:shop/events (rows + people waiting now) and /api/profiles/:shop/weights (rates).
 */

const NOT_SELLING = new Set(['post_purchase_d3', 'email_capture']);

export function rateFor(weights, type) {
  const rates = weights && weights.signalRates;
  if (!rates) return null;
  const entry = rates[type];
  if (!entry || entry.sends < 10) return null;
  return `${(entry.rate * 100).toFixed(1)}%`;
}

/** Rows with people waiting first (most first), then the rest in their usual order. */
export function sortByWaiting(rows) {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (b.r.waiting - a.r.waiting) || (a.i - b.i))
    .map((x) => x.r);
}

function qs() {
  return typeof window === 'undefined' ? '' : window.location.search || '';
}
function withParam(search, key, value) {
  const p = new URLSearchParams(search);
  p.set(key, value);
  return `?${p.toString()}`;
}

export default function WhatToActOn({ shop }) {
  const [data, setData] = useState(null);
  const [weights, setWeights] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => { setSearch(qs()); }, []);

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    const s = encodeURIComponent(shop);
    Promise.all([
      apiGet(`/api/automation/${s}/events`),
      apiGet(`/api/profiles/${s}/weights`).catch(() => null),
    ])
      .then(([ev, w]) => { if (!cancelled) { setData(ev); setWeights((w && w.weights) || null); } })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not load who needs attention'); });
    return () => { cancelled = true; };
  }, [shop]);

  const rows = data ? sortByWaiting(data.rows) : [];
  const total = rows.reduce((n, r) => n + (r.waiting || 0), 0);

  return (
    <div style={ui.page}>
      <div style={{ padding: '4px 2px 0' }}>
      <h1 style={ui.title}>What to Act On</h1>
      <p style={ui.subtitle}>Customers who need your attention right now. To turn a message on or off, use Automation.</p>
      </div>

      {error ? <div role="alert" style={ui.error}>{error}</div> : null}

      {data && !data.enabled ? (
        <div role="status" style={ui.warn}>
          Automatic messages are paused, so nobody below gets a message.{' '}
          <a href={`/admin/automation${search}`} style={ui.link}>Turn them on in Automation</a>
        </div>
      ) : null}

      {data ? (
        <div style={ui.summary} data-testid="waiting-total">
          {total === 0 ? 'Nobody is waiting right now.' : `${total} ${total === 1 ? 'person is' : 'people are'} waiting right now.`}
        </div>
      ) : null}

      <div style={{ ...ui.card, opacity: data ? 1 : 0.6 }}>
        {!data && !error ? <div style={{ padding: 16, fontSize: 13, color: '#616161' }}>Loading…</div> : null}
        {rows.map((r) => {
          const rate = rateFor(weights, r.key);
          return (
            <div key={r.key} data-testid="act-row" style={ui.row}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={ui.label}>{r.label}</span>
                  <span style={r.on && data.enabled ? ui.badgeOn : ui.badgeOff}>{r.on ? 'On' : 'Off'}</span>
                </div>
                <div style={ui.desc}>{r.desc}</div>
                <div style={ui.links}>
                  <a href={`/admin/automation${withParam(search, 'event', r.key)}`} style={ui.link}>Change in Automation</a>
                  {r.waiting > 0 ? (
                    <a href={`/admin/customers${withParam(search, 'signal', r.key)}`} style={ui.link}>See customers</a>
                  ) : null}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0, minWidth: 110 }}>
                <div style={ui.big}>{r.waiting}</div>
                <div style={ui.small}>waiting now</div>
                <div style={{ ...ui.small, marginTop: 6 }}>
                  {NOT_SELLING.has(r.key) ? 'Not a selling message' : rate ? `${rate} bought after` : 'Rate shows after 10 sends'}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const font = "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const ui = {
  page: { maxWidth: 900, margin: '0 auto', padding: '20px 16px 32px', fontFamily: font, WebkitFontSmoothing: 'antialiased', color: '#303030' },
  title: { fontSize: 20, lineHeight: '28px', fontWeight: 650, color: '#303030', margin: 0, letterSpacing: '-0.01em' },
  subtitle: { fontSize: 13, lineHeight: '20px', color: '#616161', margin: '2px 0 16px' },
  summary: { fontSize: 14, lineHeight: '20px', fontWeight: 650, color: '#303030', margin: '0 2px 10px' },
  card: { background: '#fff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)' },
  row: { display: 'flex', gap: 16, padding: '14px 16px', borderBottom: '1px solid #EBEBEB' },
  label: { fontSize: 14, fontWeight: 600, color: '#303030' },
  desc: { fontSize: 13, color: '#616161', marginTop: 2 },
  links: { display: 'flex', gap: 14, marginTop: 6, flexWrap: 'wrap' },
  link: { color: '#005BD3', fontSize: 13, textDecoration: 'none', fontWeight: 500 },
  big: { fontSize: 20, lineHeight: '24px', fontWeight: 650, color: '#303030' },
  small: { fontSize: 12, color: '#616161' },
  badgeOn: { fontSize: 11, fontWeight: 600, color: '#0C5132', background: '#CDFEE1', borderRadius: 8, padding: '1px 8px' },
  badgeOff: { fontSize: 11, fontWeight: 600, color: '#616161', background: '#F1F1F1', borderRadius: 8, padding: '1px 8px' },
  warn: { background: '#FFF1E3', color: '#5E4200', borderRadius: 12, padding: '12px 16px', fontSize: 13, marginBottom: 12, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)' },
  error: { background: '#FEE9E8', color: '#8E1F0B', borderRadius: 12, padding: '12px 16px', fontSize: 13, marginBottom: 12 },
};
