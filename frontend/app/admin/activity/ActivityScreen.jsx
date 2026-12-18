'use client';

import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect } from 'react';
import { apiGet } from '../../../lib/api';
import { ShimmerRow, ShimmerTable } from '../components/Shimmer';
import EmptyState from '../components/EmptyState';

// Inline SVG icons for the summary tiles — matching Today.jsx's icon set
// (same paths/viewBox), replacing the emoji previously used here.
const CartIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="#4A4A4A" strokeWidth="2" strokeLinecap="round"
    strokeLinejoin="round">
    <circle cx="9" cy="21" r="1"/>
    <circle cx="20" cy="21" r="1"/>
    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
  </svg>
);

const CreditCardIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="#4A4A4A" strokeWidth="2" strokeLinecap="round"
    strokeLinejoin="round">
    <rect x="1" y="4" width="22" height="16" rx="2" ry="2"/>
    <line x1="1" y1="10" x2="23" y2="10"/>
  </svg>
);

const CheckCircleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="#4A4A4A" strokeWidth="2" strokeLinecap="round"
    strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
    <polyline points="22 4 12 14.01 9 11.01"/>
  </svg>
);

const RepeatIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="#4A4A4A" strokeWidth="2" strokeLinecap="round"
    strokeLinejoin="round">
    <polyline points="17 1 21 5 17 9"/>
    <path d="M3 11V9a4 4 0 0 1 4-4h14"/>
    <polyline points="7 23 3 19 7 15"/>
    <path d="M21 13v2a4 4 0 0 1-4 4H3"/>
  </svg>
);

const FILTER_TABS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'custom', label: 'Custom' },
];

// Same 4 event types as the Today screen's tiles (Phase 3) — kept in sync
// so a merchant recognizes the same icons in both places. `color` is now
// only used for the active-tile border highlight (see the SUMMARY TILES
// JSX below) — the tile's count no longer uses it, per this task.
const ACTIVITY_TYPES = [
  { key: 'add_to_cart', Icon: CartIcon, label: 'Added to cart', color: '#f59e0b' },
  { key: 'checkout_start', Icon: CreditCardIcon, label: 'Started checkout', color: '#616161' },
  { key: 'purchase', Icon: CheckCircleIcon, label: 'Purchased', color: '#10b981' },
  { key: 'revisit', Icon: RepeatIcon, label: 'Revisited', color: '#3b82f6' },
];

// Table/card activity badge — same colors as ACTIVITY_TYPES above, but the
// task specified slightly different label wording for this badge
// ("Checkout started" vs. the tile's "Started checkout"), used verbatim.
const BADGE_CONFIG = {
  add_to_cart: { label: 'Added to cart', bg: '#FFF1E3', fg: '#5E4200' },
  checkout_start: { label: 'Checkout started', bg: '#EAF4FF', fg: '#00527C' },
  purchase: { label: 'Purchased', bg: '#CDFEE1', fg: '#0C5132' },
  revisit: { label: 'Revisited', bg: '#E3E3E3', fg: '#303030' },
};

const GRID_COLS = '2fr 1.5fr 1.3fr 1.5fr';

function getDateRange(f) {
  const to = new Date();
  const from = new Date();
  if (f === 'today') { from.setHours(0, 0, 0, 0); }
  else if (f === 'yesterday') {
    from.setDate(from.getDate() - 1); from.setHours(0, 0, 0, 0);
    to.setDate(to.getDate() - 1); to.setHours(23, 59, 59, 999);
  }
  else if (f === '7d') { from.setDate(from.getDate() - 7); }
  else if (f === '30d') { from.setDate(from.getDate() - 30); }
  return { from: from.toISOString(), to: to.toISOString() };
}

function formatDateTime(ts) {
  const d = new Date(ts);
  const datePart = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
  const timePart = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${datePart}, ${timePart}`;
}

export default function ActivityScreen({ shop, initialType, initialFrom, initialTo }) {
  const [isMobileView, setIsMobileView] = useState(false);
  useEffect(() => {
    const check = () => setIsMobileView(window.innerWidth <= 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Seeded from the Dashboard's tile click (activity/page.js reads
  // type/from/to off the URL and passes them down) instead of always
  // defaulting to "all types, last 7 days". customFrom/customTo are
  // type="date" inputs — day granularity only, same as 'custom' mode
  // already was for a merchant typing a range in by hand — so an
  // incoming precise from/to (e.g. "Today" up to the exact current
  // minute) is truncated to its calendar date here. That's a pre-
  // existing limit of this input type, not something introduced by
  // this wiring: the fetch below always reflects whatever the date
  // inputs currently show, exactly as 'custom' mode already worked.
  const hasInitialRange = !!(initialFrom && initialTo);
  const [filter, setFilter] = useState(hasInitialRange ? 'custom' : '7d');
  const [customFrom, setCustomFrom] = useState(initialFrom ? initialFrom.slice(0, 10) : '');
  const [customTo, setCustomTo] = useState(initialTo ? initialTo.slice(0, 10) : '');
  const [activeType, setActiveType] = useState(initialType || null); // null = show all

  const [activity, setActivity] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!shop) return;

    const { from, to } = filter === 'custom'
      ? { from: customFrom, to: customTo }
      : getDateRange(filter);

    if (filter === 'custom' && (!customFrom || !customTo)) return;

    let cancelled = false;
    setLoading(true);

    // Collapsed onto one line — the task's given template literal wrapped
    // across two source lines with a bare newline between `&to=${to}` and
    // the eventType part, which would embed a literal "\n" inside the URL.
    let url = `/api/activity?shop=${encodeURIComponent(shop)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    if (activeType) url += `&eventType=${encodeURIComponent(activeType)}`;

    apiGet(url)
      .then((data) => {
        if (cancelled) return;
        setActivity(data);
      })
      .catch(() => {
        if (cancelled) return;
        setActivity(null);
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shop, filter, customFrom, customTo, activeType]);

  const users = activity?.users || [];
  const summary = activity?.summary || {};

  return (
    <div style={ui.page}>
      <InlineStyle css={CSS} />
      {/* 1. HEADER */}
      <header style={{ padding: '4px 2px 0', marginBottom: 16 }}>
        <h1 style={ui.h1}>Activity</h1>
        <p style={ui.sub}>Shoppers who came back after a message: added to cart, started checkout, bought or visited again.</p>
      </header>

      {/* 2. DATE FILTER BAR */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, alignItems: isMobileView ? 'flex-start' : 'center', flexDirection: isMobileView ? 'column' : 'row', flexWrap: 'wrap' }}>
        <div className="ac-seg" role="group" aria-label="Period">
          {FILTER_TABS.map((tab) => (
            <button key={tab.key} type="button" aria-pressed={filter === tab.key} onClick={() => setFilter(tab.key)}>{tab.label}</button>
          ))}
        </div>
        {filter === 'custom' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="date" aria-label="From" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} style={ui.date} />
            <span style={{ fontSize: 13, color: '#616161' }}>to</span>
            <input type="date" aria-label="To" value={customTo} onChange={(e) => setCustomTo(e.target.value)} style={ui.date} />
          </div>
        )}
      </div>

      {/* 3. SUMMARY TILES */}
      {loading ? (
        <div style={{ marginBottom: 16 }}>
          <ShimmerRow cols={isMobileView ? 2 : 4} />
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobileView ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))', gap: 12, marginBottom: 16 }}>
          {ACTIVITY_TYPES.map(({ key, label, Icon }) => {
            const active = activeType === key;
            return (
              <button
                key={key}
                type="button"
                className={`ac-tile${active ? ' is-on' : ''}`}
                aria-pressed={active}
                aria-label={`${label}: ${summary?.[key] ?? 0}${active ? ' (showing only these)' : ''}`}
                onClick={() => setActiveType(active ? null : key)}
              >
                <span className="ac-tileicon" aria-hidden="true"><Icon /></span>
                <span className="ac-tilenum">{summary?.[key] ?? 0}</span>
                <span className="ac-tilelabel">{label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 4. TABLE / CARD LIST */}
      <section style={ui.card} aria-label="Activity list">
        {!isMobileView && (
          <div style={{ display: 'grid', gridTemplateColumns: GRID_COLS, padding: '8px 16px', borderBottom: '1px solid #E3E3E3', background: '#F7F7F7' }}>
            {['Email', 'Activity', 'Message', 'Date & time'].map((h) => (
              <div key={h} style={ui.th}>{h}</div>
            ))}
          </div>
        )}

        {loading ? (
          <ShimmerTable rows={6} />
        ) : users.length ? (
          users.map((u, i) => {
            const badge = BADGE_CONFIG[u.eventType] || { label: u.eventType, bg: '#E3E3E3', fg: '#303030' };
            const jobIdShort = u.jobId ? String(u.jobId).slice(0, 8) : 'Unknown';
            const emailDisplay = u.email || 'Anonymous';
            const when = formatDateTime(u.ts);
            const badgeEl = <span style={{ ...ui.badge, background: badge.bg, color: badge.fg }}>{badge.label}</span>;
            const key = `${u.jobId || 'nojob'}-${u.sessionId || 'nosession'}-${i}`;
            const line = i < users.length - 1 ? '1px solid #F1F1F1' : 'none';

            if (isMobileView) {
              return (
                <div key={key} style={{ padding: '12px 16px', borderBottom: line }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: '#303030', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{emailDisplay}</div>
                    {badgeEl}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#616161' }}>
                    <span>Message: {jobIdShort}</span>
                    <span>{when}</span>
                  </div>
                </div>
              );
            }

            return (
              <div key={key} className="ac-row" style={{ display: 'grid', gridTemplateColumns: GRID_COLS, padding: '10px 16px', borderBottom: line, alignItems: 'center' }}>
                <div style={{ fontSize: 13.5, color: '#303030', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{emailDisplay}</div>
                <div>{badgeEl}</div>
                <div style={{ fontSize: 13, color: '#616161', fontFamily: 'monospace' }}>{jobIdShort}</div>
                <div style={{ fontSize: 13, color: '#303030' }}>{when}</div>
              </div>
            );
          })
        ) : (
          activeType ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', fontSize: 13, color: '#616161' }}>
              No activity of this type in this period.
            </div>
          ) : (
            <EmptyState
              title="No activity in this period"
              text="When a shopper comes back after one of your messages and adds to cart, checks out or buys, it shows up here."
              action={shop ? { label: 'Open your store', href: `https://${shop}`, external: true } : undefined}
            />
          )
        )}
      </section>
    </div>
  );
}

const SHADOW = '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)';

const CSS = `
.ac-seg{display:inline-flex;flex-wrap:wrap;background:#E3E3E3;border-radius:8px;padding:2px;gap:2px}
.ac-seg button{background:transparent;color:#616161;border:0;border-radius:6px;padding:0 12px;height:28px;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit;white-space:nowrap}
.ac-seg button[aria-pressed=true]{background:#fff;color:#303030;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px #E3E3E3}
.ac-seg button:focus-visible,.ac-tile:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.ac-tile{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;background:#fff;border:0;border-radius:12px;padding:14px 16px;cursor:pointer;font-family:inherit;box-shadow:${SHADOW};transition:box-shadow .15s}
.ac-tile:hover{background:#FAFAFA}
.ac-tile.is-on{box-shadow:inset 0 0 0 2px #303030}
.ac-tileicon{margin-bottom:4px;display:flex}
.ac-tilenum{font-size:24px;line-height:28px;font-weight:650;color:#303030}
.ac-tilelabel{font-size:13px;color:#616161}
.ac-row:hover{background:#FAFAFA}
`;

const ui = {
  page: { padding: '20px 16px 32px', maxWidth: 1200, margin: '0 auto', fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif", WebkitFontSmoothing: 'antialiased', color: '#303030' },
  h1: { fontSize: 20, lineHeight: '28px', fontWeight: 650, color: '#303030', margin: 0, letterSpacing: '-0.01em' },
  sub: { fontSize: 13, lineHeight: '20px', color: '#616161', margin: '2px 0 0' },
  date: { height: 32, padding: '0 10px', fontSize: 13, border: '1px solid #D4D4D4', borderRadius: 8, outline: 'none', background: '#fff', color: '#303030', fontFamily: 'inherit' },
  card: { background: '#fff', borderRadius: 12, overflow: 'hidden', boxShadow: SHADOW },
  th: { fontSize: 11, fontWeight: 600, color: '#616161', textTransform: 'uppercase', letterSpacing: '.06em' },
  badge: { display: 'inline-flex', alignItems: 'center', padding: '1px 8px', borderRadius: 8, fontSize: 12, fontWeight: 550, whiteSpace: 'nowrap' },
};
