'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import EmptyState from '../components/EmptyState';
import { Button, Icon, Loading, Note } from '../look';

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'hidden', label: 'Hidden' },
  { key: 'all', label: 'All' },
];

const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', hidden: 'Hidden' };
const STATUS_TONE = { pending: ' is-wait', approved: ' is-ok', hidden: '' };

const EMPTY_TEXT = {
  pending: 'No reviews are waiting for you.',
  approved: 'No approved reviews yet.',
  hidden: 'No hidden reviews.',
  all: 'No reviews yet. When a customer writes one on a product page, it will show up here.',
};

const STAR = 'M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96z';
const Stars = ({ count }) => (
  <span className="rm-st" role="img" aria-label={`${count} out of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <svg key={n} viewBox="0 0 24 24" aria-hidden="true" className={n <= count ? 'is-on' : ''}><path d={STAR} /></svg>)}</span>
);

function formatDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function ReviewCard({ review, busy, showStatus, onSetStatus, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const r = review;
  return (
    <article className="rm-c" aria-label={`Review by ${r.authorName}`}>
      <div>
        <p className="rm-by">
          {typeof r.rating === 'number' ? <Stars count={r.rating} /> : <span>No rating</span>}
          <strong>{r.authorName}</strong>
          {r.verified ? <span className="lo-ch is-ok">Verified buyer</span> : null}
          {showStatus ? <span className={`lo-ch${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span> : null}
        </p>
        {r.title ? <h3>{r.title}</h3> : null}
        <p className="rm-tx">{r.body}</p>
        {r.photos.length > 0 ? (
          <div className="rm-ph" role="group" aria-label={`${r.photos.length} photos`}>
            {r.photos.map((url) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="Customer photo" loading="lazy" />
              </a>
            ))}
          </div>
        ) : null}
        <p className="rm-me">
          <span>{r.productHandle || `Product ID ${r.productId}`}</span>
          <span>{formatDate(r.createdAt)}</span>
          {r.helpfulCount > 0 ? <span>{r.helpfulCount} found it helpful</span> : null}
        </p>
      </div>
      {confirming ? (
        <div className="rm-ac" role="group" aria-label="Confirm delete">
          <span>Delete this review for good?</span>
          <Button kind="l" small disabled={busy} onClick={() => setConfirming(false)}>Keep</Button>
          <Button kind="bad" small disabled={busy} onClick={() => onDelete(r)}>Yes, delete</Button>
        </div>
      ) : (
        <div className="rm-ac">
          {r.status !== 'approved' ? <Button small disabled={busy} onClick={() => onSetStatus(r, 'approved')}>Approve</Button> : null}
          {r.status !== 'hidden' ? <Button kind="l" small disabled={busy} onClick={() => onSetStatus(r, 'hidden')}>Hide</Button> : null}
          <button type="button" className="lo-xx" aria-label="Delete" title="Delete" disabled={busy} onClick={() => setConfirming(true)}><Icon name="bin" /></button>
        </div>
      )}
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
    <div className="rm">
      <InlineStyle css={CSS} />
      <div role="tablist" aria-label="Review status" className="lo-seg rm-tb">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => changeTab(t.key)}>
            {t.label} <small>{counts[t.key]}</small>
          </button>
        ))}
      </div>

      {actionError ? <Note bad>{actionError}</Note> : null}

      {loading && !data ? <Loading label="Loading reviews" /> : error ? <Note bad>{error}</Note> : items.length === 0 ? (
        tab === 'all' || tab === 'pending' ? (
          <EmptyState
            title={tab === 'all' ? 'No reviews yet' : 'No reviews are waiting for you'}
            text="When a customer writes a review on a product page, it shows up here for you to approve or hide."
            action={onOpenSettings ? { label: 'Review settings', onClick: onOpenSettings } : undefined}
          />
        ) : <EmptyState title={EMPTY_TEXT[tab]} />
      ) : (
        <div style={{ opacity: loading ? 0.6 : 1 }}>
          {items.map((r) => (
            <ReviewCard key={r.id} review={r} busy={busyId === r.id} showStatus={tab === 'all'} onSetStatus={setStatus} onDelete={remove} />
          ))}
        </div>
      )}

      {data && data.pages > 1 ? (
        <nav className="rm-pg" aria-label="Pages">
          <Button kind="l" small disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span>Page {data.page} of {data.pages}</span>
          <Button kind="l" small disabled={page >= data.pages || loading} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </nav>
      ) : null}
    </div>
  );
}

const CSS = `
.rm{display:flex;flex-direction:column}.rm-tb{align-self:flex-start;margin:4px 12px 8px}.rm-tb small{margin-left:3px;font-size:12.5px;font-weight:500;color:#6B6560;font-variant-numeric:tabular-nums}
.rm .lo-nx{margin:4px 12px 12px;border-radius:14px}
.rm-c{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px 24px;padding:16px 12px 18px}.rm-c+.rm-c{border-top:1px solid #EFEDE9}
.rm-st{display:inline-flex;gap:1px}.rm-st svg{width:16px;height:16px;fill:#E1DFDB}.rm-st .is-on{fill:#F59E0B}
.rm-by{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-height:24px;color:#6B6560}.rm-by strong{font-weight:600;color:#0B0B12}
.rm-c h3{margin-top:8px;font-size:15px;line-height:22px;font-weight:600;color:#0B0B12;overflow-wrap:anywhere}.rm-tx{margin-top:4px;color:#292524;white-space:pre-wrap;overflow-wrap:anywhere}.rm-c h3+.rm-tx{margin-top:2px}
.rm-ph{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.rm-ph img{display:block;width:64px;height:64px;border-radius:10px;object-fit:cover}
.rm-me{display:flex;flex-wrap:wrap;gap:2px 18px;margin-top:8px;font-size:13px;line-height:18px;color:#6B6560}
.rm-ac{display:flex;align-items:center;gap:8px;align-self:start}.rm-ac>span{margin-right:6px;font-weight:550;color:#0B0B12}.rm-ac .lo-xx .lo-ic{width:17px;height:17px}
.rm-ac[role=group]{grid-column:1/-1;justify-content:flex-end}
.rm-pg{display:flex;align-items:center;justify-content:center;gap:16px;padding:16px 12px 6px;border-top:1px solid #EFEDE9;color:#57534E}
@media (max-width:1099px){.rm-c{grid-template-columns:minmax(0,1fr)}.rm-ac .lo-xx{margin-left:auto}}
@media (max-width:759px){.rm-tb{display:flex;align-self:stretch;margin:4px 4px 6px}.rm-tb button{flex:1;padding:0 4px;text-align:center}.rm-c{padding:14px 8px 16px}.rm-ac[role=group]{flex-wrap:wrap;justify-content:flex-start}.rm-ac[role=group]>span{flex:1 0 100%}}
`;
