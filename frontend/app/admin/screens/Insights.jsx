'use client';

import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect, useCallback } from 'react';
import { apiGet } from '../../../lib/api';
import { useMoney } from '../components/money';

const SORT_TABS = [
  { key: 'views', label: 'Views' },
  { key: 'avgDwell', label: 'Time on page' },
  { key: 'cartRate', label: 'Cart rate' },
];

export default function Insights({ shop }) {
  const fmt = useMoney(); // the store's currency
  const [stats, setStats] = useState(null);
  const [products, setProducts] = useState([]);
  const [insights, setInsights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState('views');

  const load = useCallback(async () => {
    if (!shop) return;
    setLoading(true);
    setError('');
    try {
      const [pa, wn] = await Promise.allSettled([
        apiGet(`/api/events/${encodeURIComponent(shop)}/product-analytics`),
        apiGet(`/api/profiles/${encodeURIComponent(shop)}/weekly-narrative`),
      ]);
      if (pa.status === 'fulfilled') {
        setStats(pa.value?.stats || null);
        setProducts(Array.isArray(pa.value?.products) ? pa.value.products : []);
      } else {
        setError(pa.reason?.message || 'Failed to load analytics');
      }
      if (wn.status === 'fulfilled') {
        setInsights(Array.isArray(wn.value?.insights) ? wn.value.insights : []);
      }
    } finally {
      setLoading(false);
    }
  }, [shop]);

  useEffect(() => {
    load();
  }, [load]);

  const sortedProducts = [...(products || [])].sort((a, b) => {
    if (sortBy === 'avgDwell') return b.avgDwell - a.avgDwell;
    if (sortBy === 'cartRate') return b.cartRate - a.cartRate;
    return b.views - a.views;
  });

  const TILES = [
    {
      label: 'Product views this week',
      value: stats?.productViewsThisWeek?.toLocaleString('en-IN') ?? '—',
      sub: 'on product pages',
    },
    {
      label: 'Allowed notifications',
      value: stats?.allowedNotifications ? `${stats.allowedNotifications}%` : '—',
      sub: 'of visitors with the popup',
    },
    {
      label: 'Add-to-cart rate',
      value: stats?.addToCartRate ? `${stats.addToCartRate}%` : '—',
      sub: 'sessions that added something',
    },
    {
      label: 'Sessions tracked',
      value: stats?.sessionCount?.toLocaleString('en-IN') ?? '—',
      sub: 'unique visitors this week',
    },
  ];

  return (
    <div style={ui.page}>
      <InlineStyle css={CSS} />
      <header style={{ padding: '4px 2px 0', marginBottom: 16 }}>
        <h1 style={ui.h1}>Insights</h1>
        <p style={ui.sub}>How shoppers look at your products this week: views, time on page and how often they add to cart.</p>
      </header>

      {error && <div role="alert" style={ui.error}>{error}</div>}

      {/* 4 stat tiles */}
      <div className="in-tiles">
        {TILES.map((tile) => (
          <div key={tile.label} style={{ ...ui.card, padding: '14px 16px' }}>
            <div style={ui.tileLabel}>{tile.label}</div>
            <div style={ui.tileNum}>{loading ? '—' : tile.value}</div>
            <div style={ui.tileSub}>{tile.sub}</div>
          </div>
        ))}
      </div>

      {/* Products table */}
      <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }} aria-label="Products">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', padding: '14px 16px' }}>
          <h2 style={ui.cardTitle}>Products</h2>
          <div className="in-seg" role="group" aria-label="Sort products by">
            {SORT_TABS.map((tab) => (
              <button key={tab.key} type="button" aria-pressed={sortBy === tab.key} onClick={() => setSortBy(tab.key)}>{tab.label}</button>
            ))}
          </div>
        </div>
        <div className="in-tablewrap">
          <div className="in-table">
            <div className="in-grid" style={{ padding: '8px 16px', background: '#F7F7F7', borderTop: '1px solid #EBEBEB', borderBottom: '1px solid #E3E3E3' }}>
              {['Product', 'Views', 'Avg time', 'Cart rate'].map((h) => (
                <div key={h} style={ui.th}>{h}</div>
              ))}
            </div>
            {loading ? (
              [1, 2, 3, 4].map((i) => (
                <div key={i} style={{ height: 52, borderBottom: '1px solid #F1F1F1', display: 'flex', alignItems: 'center', padding: '0 16px' }}>
                  <div style={{ width: '40%', height: 12, background: '#F1F1F1', borderRadius: 4 }} />
                </div>
              ))
            ) : sortedProducts.length === 0 ? (
              <div style={{ padding: 32, textAlign: 'center', color: '#616161', fontSize: 13.5 }}>
                No product views yet. They show up once the ShopiReachBoost AI Push app embed is on in your theme.
              </div>
            ) : (
              sortedProducts.map((p, i) => (
                <div key={p.productId} className="in-grid in-row" style={{ padding: '10px 16px', alignItems: 'center', borderBottom: i < sortedProducts.length - 1 ? '1px solid #F1F1F1' : 'none' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 550, color: '#303030', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.productTitle || 'Unnamed product'}</div>
                    {p.productPrice && <div style={{ fontSize: 12, color: '#616161' }}>{fmt(p.productPrice)}</div>}
                  </div>
                  <div style={{ fontSize: 13, color: '#303030' }}>
                    {p.views}
                    <div style={{ fontSize: 12, color: '#616161' }}>{p.uniqueViewers} people</div>
                  </div>
                  <div style={{ fontSize: 13, color: '#303030' }}>{p.avgDwell > 0 ? `${p.avgDwell}s` : '—'}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, height: 6, background: '#EBEBEB', borderRadius: 3, overflow: 'hidden', maxWidth: 90 }} aria-hidden="true">
                      <div style={{ height: '100%', width: `${Math.min(p.cartRate || 0, 100)}%`, background: p.cartRate > 15 ? '#29845A' : '#4A4A4A', borderRadius: 3 }} />
                    </div>
                    <span style={{ fontSize: 13, color: '#303030', minWidth: 34 }}>{p.cartRate}%</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Weekly note */}
      {insights?.length > 0 && (
        <section style={{ ...ui.card, marginTop: 16 }} aria-label="This week">
          <h2 style={{ ...ui.cardTitle, marginBottom: 4 }}>This week</h2>
          <p style={{ fontSize: 13.5, color: '#303030', lineHeight: 1.6, margin: 0 }}>{insights[0]}</p>
        </section>
      )}
    </div>
  );
}

const SHADOW = '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)';

const CSS = `
.in-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.in-seg{display:inline-flex;background:#E3E3E3;border-radius:8px;padding:2px;gap:2px}
.in-seg button{background:transparent;color:#616161;border:0;border-radius:6px;padding:0 12px;height:28px;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit;white-space:nowrap}
.in-seg button[aria-pressed=true]{background:#fff;color:#303030;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px #E3E3E3}
.in-seg button:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.in-tablewrap{overflow-x:auto}
.in-table{min-width:520px}
.in-grid{display:grid;grid-template-columns:minmax(0,2fr) 90px 90px 150px;gap:8px}
.in-row:hover{background:#FAFAFA}
@media (max-width:640px){.in-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

const ui = {
  page: { maxWidth: 960, margin: '0 auto', padding: '20px 16px 32px', fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif", WebkitFontSmoothing: 'antialiased', color: '#303030' },
  h1: { fontSize: 20, lineHeight: '28px', fontWeight: 650, color: '#303030', margin: 0, letterSpacing: '-0.01em' },
  sub: { fontSize: 13, lineHeight: '20px', color: '#616161', margin: '2px 0 0' },
  card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: SHADOW },
  cardTitle: { fontSize: 14, lineHeight: '20px', fontWeight: 650, color: '#303030', margin: 0 },
  tileLabel: { fontSize: 12.5, color: '#616161', marginBottom: 4 },
  tileNum: { fontSize: 24, lineHeight: '28px', fontWeight: 650, color: '#303030', marginBottom: 2 },
  tileSub: { fontSize: 12, color: '#8A8A8A' },
  th: { fontSize: 11, fontWeight: 600, color: '#616161', textTransform: 'uppercase', letterSpacing: '.06em' },
  error: { background: '#FEE9E8', color: '#8E1F0B', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13 },
};
