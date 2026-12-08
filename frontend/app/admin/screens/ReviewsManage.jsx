'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import EmptyState from '../components/EmptyState';

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'hidden', label: 'Hidden' },
  { key: 'all', label: 'All' },
];

const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', hidden: 'Hidden' };
const STATUS_STYLE = {
  pending: { background: '#FFEB78', color: '#4F4700' },
  approved: { background: '#CDFEE1', color: '#0C5132' },
  hidden: { background: '#E3E3E3', color: '#303030' },
};

const EMPTY_TEXT = {
  pending: 'No reviews are waiting for you.',
  approved: 'No approved reviews yet.',
  hidden: 'No hidden reviews.',
  all: 'No reviews yet. When a customer writes one on a product page, it will show up here.',
};

function Stars({ count }) {
  return (
    <span aria-label={`${count} out of 5 stars`} style={{ color: '#F59E0B', letterSpacing: 1 }}>
      {'★'.repeat(count)}{'☆'.repeat(5 - count)}
    </span>
  );
}

function formatDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function ReviewCard({ review, busy, onSetStatus, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const r = review;
  return (
    <article style={ui.card} aria-label={`Review by ${r.authorName}`}>
      <div style={ui.cardTop}>
        <div style={ui.who}>
          <span style={ui.name}>{r.authorName}</span>
          {r.verified ? <span style={ui.verified}>✓ Verified buyer</span> : null}
          <span style={{ ...ui.chip, ...STATUS_STYLE[r.status] }}>{STATUS_LABEL[r.status]}</span>
        </div>
        <span style={ui.date}>{formatDate(r.createdAt)}</span>
      </div>

      <div style={ui.meta}>
        {typeof r.rating === 'number' ? <Stars count={r.rating} /> : <span style={{ color: '#616161' }}>No rating</span>}
        <span style={ui.dot}>·</span>
        <span>{r.productHandle ? `Product: ${r.productHandle}` : `Product ID ${r.productId}`}</span>
        {r.helpfulCount > 0 ? <><span style={ui.dot}>·</span><span>👍 {r.helpfulCount} helpful</span></> : null}
      </div>

      {r.title ? <div style={ui.title}>{r.title}</div> : null}
      <p style={ui.body}>{r.body}</p>

      {r.photos.length > 0 ? (
        <div style={ui.photos} aria-label={`${r.photos.length} photos`}>
          {r.photos.map((url) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer" style={ui.thumbLink}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="Customer photo" style={ui.thumb} loading="lazy" />
            </a>
          ))}
        </div>
      ) : null}

      <div style={ui.actions}>
        {r.status !== 'approved' ? (
          <button type="button" disabled={busy} onClick={() => onSetStatus(r, 'approved')} style={{ ...ui.btn, ...ui.btnPrimary }}>
            Approve
          </button>
        ) : null}
        {r.status !== 'hidden' ? (
          <button type="button" disabled={busy} onClick={() => onSetStatus(r, 'hidden')} style={{ ...ui.btn, ...ui.btnGhost }}>
            Hide
          </button>
        ) : null}
        {confirming ? (
          <span style={ui.confirm} role="group" aria-label="Confirm delete">
            <span>Delete this review for good?</span>
            <button type="button" disabled={busy} onClick={() => onDelete(r)} style={{ ...ui.btn, ...ui.btnDanger }}>Yes, delete</button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} style={{ ...ui.btn, ...ui.btnGhost }}>Keep</button>
          </span>
        ) : (
          <button type="button" disabled={busy} onClick={() => setConfirming(true)} style={{ ...ui.btn, ...ui.btnLink }}>
            Delete
          </button>
        )}
      </div>
    </article>
  );
}

export default function ReviewsManage({ shop, onOpenSettings, onCounts }) {
  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const base = `/api/reviews/${encodeURIComponent(shop)}/items`;

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    const qs = new URLSearchParams({ page: String(page) });
    if (tab !== 'all') qs.set('status', tab);
    apiGet(`${base}?${qs}`)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not load reviews.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [shop, base, tab, page, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // The page shows the waiting count in its header and checklist.
  useEffect(() => {
    if (onCounts && data && data.counts) onCounts(data.counts);
  }, [data, onCounts]);

  function changeTab(key) {
    setTab(key);
    setPage(1);
    setActionError('');
  }

  async function setStatus(review, status) {
    setBusyId(review.id);
    setActionError('');
    try {
      await apiSend(`${base}/${review.id}`, 'PATCH', { status });
      reload();
    } catch (err) {
      setActionError(err.message || 'Could not update the review.');
    } finally {
      setBusyId('');
    }
  }

  async function remove(review) {
    setBusyId(review.id);
    setActionError('');
    try {
      await apiSend(`${base}/${review.id}`, 'DELETE');
      reload();
    } catch (err) {
      setActionError(err.message || 'Could not delete the review.');
    } finally {
      setBusyId('');
    }
  }

  const counts = (data && data.counts) || { pending: 0, approved: 0, hidden: 0, all: 0 };
  const items = (data && data.items) || [];

  return (
    <div>
      <div role="tablist" aria-label="Review status" style={ui.tabs}>
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => changeTab(t.key)}
            style={{ ...ui.tab, ...(tab === t.key ? ui.tabOn : null) }}
          >
            {t.label}
            <span style={{ ...ui.count, ...(t.key === 'pending' && counts.pending > 0 ? ui.countAlert : null) }}>{counts[t.key]}</span>
          </button>
        ))}
      </div>

      {actionError ? <div style={ui.error} role="alert">{actionError}</div> : null}

      {loading && !data ? (
        <div style={ui.empty} role="status">Loading reviews…</div>
      ) : error ? (
        <div style={ui.error} role="alert">{error}</div>
      ) : items.length === 0 ? (
        tab === 'all' || tab === 'pending' ? (
          <div style={{ ...ui.empty, padding: 0 }}>
            <EmptyState
              title={tab === 'all' ? 'No reviews yet' : 'No reviews are waiting for you'}
              text="When a customer writes a review on a product page, it shows up here for you to approve or hide."
              action={onOpenSettings ? { label: 'Review settings', onClick: onOpenSettings } : undefined}
            />
          </div>
        ) : (
          <div style={ui.empty}>{EMPTY_TEXT[tab]}</div>
        )
      ) : (
        <div style={{ ...ui.list, opacity: loading ? 0.6 : 1 }}>
          {items.map((r) => (
            <ReviewCard key={r.id} review={r} busy={busyId === r.id} onSetStatus={setStatus} onDelete={remove} />
          ))}
        </div>
      )}

      {data && data.pages > 1 ? (
        <nav style={ui.pager} aria-label="Pages">
          <button type="button" style={{ ...ui.btn, ...ui.btnGhost }} disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span style={{ fontSize: 13, color: '#616161' }}>Page {data.page} of {data.pages}</span>
          <button type="button" style={{ ...ui.btn, ...ui.btnGhost }} disabled={page >= data.pages || loading} onClick={() => setPage((p) => p + 1)}>Next</button>
        </nav>
      ) : null}
    </div>
  );
}

const ACCENT = '#303030';
const ui = {
  tabs: { display: 'inline-flex', flexWrap: 'wrap', gap: 2, background: '#F1F1F1', borderRadius: 8, padding: 2, marginBottom: 12 },
  tab: { display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px', borderRadius: 6, border: 0, background: 'transparent', color: '#616161', fontSize: 13, fontWeight: 550, cursor: 'pointer', fontFamily: 'inherit' },
  tabOn: { background: '#fff', color: '#303030', boxShadow: '0 1px 0 rgba(26,26,26,.07), 0 0 0 1px #E3E3E3' },
  count: { minWidth: 18, padding: '0 6px', borderRadius: 999, background: '#E3E3E3', color: '#303030', fontSize: 11.5, lineHeight: '18px', textAlign: 'center' },
  countAlert: { background: '#FFD6A4', color: '#5E4200' },
  list: { display: 'flex', flexDirection: 'column' },
  card: { borderTop: '1px solid #EBEBEB', padding: '14px 2px' },
  cardTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' },
  who: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 },
  name: { fontSize: 13.5, fontWeight: 650, color: '#303030' },
  verified: { fontSize: 12, fontWeight: 550, color: '#0C5132', background: '#CDFEE1', borderRadius: 8, padding: '1px 8px' },
  chip: { fontSize: 12, fontWeight: 550, borderRadius: 8, padding: '1px 8px' },
  date: { fontSize: 12, color: '#616161' },
  meta: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12.5, color: '#616161', marginTop: 4 },
  dot: { color: '#B5B5B5' },
  title: { fontSize: 13.5, fontWeight: 650, color: '#303030', marginTop: 8, overflowWrap: 'anywhere' },
  body: { fontSize: 13.5, color: '#303030', lineHeight: 1.5, margin: '2px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  photos: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 },
  thumbLink: { display: 'inline-block', borderRadius: 8, overflow: 'hidden', border: '1px solid #E3E3E3' },
  thumb: { width: 64, height: 64, objectFit: 'cover', display: 'block' },
  actions: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 },
  btn: { height: 30, padding: '0 12px', borderRadius: 8, fontSize: 13, fontWeight: 550, cursor: 'pointer', border: 0, fontFamily: 'inherit' },
  btnPrimary: { background: ACCENT, color: '#fff', boxShadow: '0 1px 0 rgba(0,0,0,.2), inset 0 1px 0 rgba(255,255,255,.12)' },
  btnGhost: { background: '#fff', color: '#303030', boxShadow: '0 1px 0 #E3E3E3, inset 0 -1px 0 #B5B5B5, 0 0 0 1px #E3E3E3' },
  btnDanger: { background: '#C70A24', color: '#fff' },
  btnLink: { background: 'transparent', color: '#8E1F0B', padding: '0 6px' },
  confirm: { display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13, color: '#303030' },
  empty: { border: '1px dashed #D4D4D4', borderRadius: 12, padding: '28px 20px', textAlign: 'center', color: '#616161', fontSize: 13.5 },
  error: { background: '#FEE9E8', color: '#8E1F0B', borderRadius: 8, padding: '8px 12px', fontSize: 13, margin: '0 0 12px' },
  pager: { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14, marginTop: 12 },
};
