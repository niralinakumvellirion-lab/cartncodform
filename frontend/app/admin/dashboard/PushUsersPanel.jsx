'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { apiGet, BACKEND_URL } from '../../../lib/api';
import { MESSAGE_NAMES } from '../components/messageNames';
import { Button, Empty, Icon, Loading, Pick, Seg } from '../look';

const LIMIT = 20;

// The same list serves push, email and WhatsApp; only the endpoint and wording differ.
const CHANNEL_NOUN = { push: 'notification', email: 'email', whatsapp: 'WhatsApp message' };
const CHANNEL_REVISIT_SOURCE = { push: 'a notification', email: 'an email', whatsapp: 'a WhatsApp message' };
// WhatsApp messages are typed by purpose; the other channels by signal type.
const WA_TYPES = ['followup', 'order'];

const TYPE_LABELS = {
  ...MESSAGE_NAMES,
  welcome:           'Welcome',
  email_broadcast:   'Email campaign',
  followup:          'Follow-up',
  order:             'Order message',
  festival:          'Campaign',
  manual:            'Manual send',
  order_confirm:     'Order confirm',
  order_shipped:     'Shipped',
  order_delivered:   'Delivered',
};
const typesFor = (channel) => Object.entries(TYPE_LABELS).filter(([type]) => (channel === 'whatsapp'
  ? WA_TYPES.includes(type)
  : !WA_TYPES.includes(type) && (channel === 'email' || type !== 'email_broadcast')));

const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '—');
function rangeStr(from, to) {
  if (!from && !to) return 'All time';
  const fmt = (s) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '…');
  return `${fmt(from)} – ${fmt(to)}`;
}
const initials = (name) => (!name || name === 'Anonymous visitor' ? '' : name.split(' ').slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join(''));
const tlabel = (type, label) => label || TYPE_LABELS[type] || type || 'Unknown';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function anonSubtitle(userKey, deviceType, channel) {
  // Email recipients have no device; their address is unknown (profile removed or never captured).
  if (channel === 'email') return `Email recipient - ...${userKey.slice(-4)}`;
  if (channel === 'whatsapp') return `WhatsApp contact - ...${userKey.slice(-4)}`;
  const dt = String(deviceType || '').toLowerCase();
  return `${!dt ? 'Device' : dt === 'desktop' || dt === 'web' ? 'Desktop' : 'Mobile'} - ...${userKey.slice(-4)}`;
}

function Pages({ page, total, onPage }) {
  if (total <= LIMIT) return null;
  return (
    <div className="ud-p">
      <span>{page * LIMIT + 1}–{Math.min((page + 1) * LIMIT, total)} of {total}</span>
      <Button kind="l" small aria-label="Previous page" disabled={page === 0} onClick={() => onPage((p) => Math.max(0, p - 1))}>Back</Button>
      <Button kind="l" small aria-label="Next page" disabled={(page + 1) * LIMIT >= total} onClick={() => onPage((p) => p + 1)}>Next</Button>
    </div>
  );
}

const STATUS = (n) => (n === true || n === 'revisited' ? ['is-ok', 'Revisited'] : n === 'not_tracked' ? ['is-wait', 'Not tracked'] : ['', 'No revisit yet']);
const Chip = ({ status, more }) => { const [tone, text] = STATUS(status); return <span className={`lo-ch ${tone}`}>{text}{more}</span>; };

/** What one person got: how many of each message, or every message with what came of it. */
function Got({ id, tab, data, error, onRetry, noun, page, onPage }) {
  const none = <li>{`No ${noun}s in this period`}</li>;
  return (
    <ul className="lo-sub" id={id}>
      {error ? <li>Failed to load. <button type="button" className="lo-a" onClick={onRetry}>Retry</button></li> : !data ? <li><span className="lo-wr" style={{ width: '40%' }} /></li>
        : tab === 'count' ? (data.byType && data.byType.length ? data.byType.map((t) => <li key={t.type}><span>{tlabel(t.type, t.label)}</span><span className="lo-vl">{t.count}</span></li>) : none)
          : !data.notifications || !data.notifications.length ? none : data.notifications.map((n) => (
            <li key={n.jobId} className="ud-j">
              <p><b>{n.title || '(no title)'}</b><small>{tlabel(n.type, n.label)} · {fmtTime(n.sentAt)}</small>
                {n.status === 'revisited' && n.lastVisitAt ? <small>Last visit {fmtTime(n.lastVisitAt)}</small> : null}</p>
              <span className="ud-v">
                {n.status === 'revisited' && n.funnel ? <>{n.funnel.addedToCart ? <span className="lo-ch is-x">Added to cart</span> : null}{n.funnel.checkout ? <span className="lo-ch is-x">Checkout</span> : null}{n.funnel.purchased ? <span className="lo-ch is-ok">Bought</span> : null}</> : null}
                <Chip status={n.status} more={n.status === 'revisited' && n.visits ? ` · ${plural(n.visits, 'visit')}` : ''} />
              </span>
            </li>
          ))}
      {data && tab !== 'count' ? <Pages page={page} total={data.total || 0} onPage={onPage} /> : null}
    </ul>
  );
}

/** One person. tab: 'count' and 'revisit' in the list of everyone, 'revisited' in the list of those who came back. */
function Person({ user, tab, expanded, onToggle, shop, from, to, cache, channel }) {
  const contact = user.email || user.phone || null;
  const name = user.name || 'Anonymous visitor';
  const [got, setGot] = useState({ data: null, error: false });
  const [page, setPage] = useState(0);
  const [again, setAgain] = useState(0);
  const key = `${tab}:${user.userKey}:${from}:${to}:${tab === 'count' ? '' : page}`;

  useEffect(() => {
    if (!expanded) return undefined;
    const held = cache.current[key];
    setGot({ data: held || null, error: false });
    if (held) return undefined;
    let cancelled = false;
    const params = new URLSearchParams(tab === 'count' ? {} : { page: String(page), limit: String(LIMIT) });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    apiGet(`/api/dashboard/${encodeURIComponent(shop)}/channels/${channel}/users/${encodeURIComponent(user.userKey)}/${tab === 'count' ? 'count' : 'revisit'}?${params}`)
      .then((d) => { if (!cancelled) { cache.current[key] = d; setGot({ data: d, error: false }); } })
      .catch(() => { if (!cancelled) setGot({ data: null, error: true }); });
    return () => { cancelled = true; };
  }, [expanded, key, again]); // eslint-disable-line react-hooks/exhaustive-deps

  const id = `got-${user.userKey}`;
  const via = tab !== 'count' && user.cameBackVia && user.cameBackVia.length ? user.cameBackVia : [];
  return (
    <li className={`lo-ro${expanded ? ' is-open' : ''}`}>
      <div className="lo-rw">
        <span className="lo-sq">{contact && initials(user.name) ? initials(user.name) : <Icon name="people" />}</span>
        <button type="button" className="lo-nm" aria-expanded={expanded} aria-controls={id} aria-label={`${expanded ? 'Collapse' : 'Expand'} ${name}`} onClick={() => onToggle(user.userKey)}>
          <span>{name}</span><small>{contact || anonSubtitle(user.userKey, user.deviceType, channel)}</small>
        </button>
        {tab === 'count' ? <span className="lo-co"><b className="lo-vl">{user.sentCount}</b> sent</span> : (
          <span className="ud-v">
            {via.map((v) => <span key={v.type} className="lo-ch is-x">{tlabel(v.type, v.label)} ×{v.count}</span>)}
            {tab === 'revisit' ? <Chip status={user.revisited} /> : <span className="lo-ch is-ok">{plural(user.revisits, 'visit')}</span>}
          </span>
        )}
        <Icon d="M9.500 5.500l6.500 6.500-6.500 6.500" />
      </div>
      {expanded ? <Got id={id} tab={tab} data={got.data} error={got.error} onRetry={() => { delete cache.current[key]; setAgain((n) => n + 1); }} noun={CHANNEL_NOUN[channel] || 'notification'} page={page} onPage={setPage} /> : null}
    </li>
  );
}

/** Everyone who got a message on one channel, and who came back to the store because of it. */
export default function PushUsersPanel({ shop, from, to, channel = 'push', lead }) {
  const noun = CHANNEL_NOUN[channel] || 'notification';
  const [view, setView] = useState('count'); // everyone: 'count' messages or 'revisit'; only those who came back: 'revisited'
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [originFilter, setOriginFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [expandedKey, setExpandedKey] = useState(null);
  const cache = useRef({});
  const all = view !== 'revisited';

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => { setPage(0); setExpandedKey(null); }, [search, typeFilter, originFilter, view, from, to]);

  const query = (more) => {
    const params = new URLSearchParams(more);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (search) params.set('q', search);
    if (typeFilter) params.set('type', typeFilter);
    if (all && originFilter !== 'all') params.set('origin', originFilter);
    return params;
  };
  const base = `/api/dashboard/${encodeURIComponent(shop)}/channels/${channel}`;

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(false);
    const params = query({ page: String(page), limit: String(LIMIT) });
    if (view === 'revisit') params.set('includeVia', '1');
    apiGet(`${base}/${all ? 'users' : 'revisited'}?${params}`)
      .then((d) => { if (!cancelled) { setData(d); setError(false); } })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [shop, view, search, typeFilter, originFilter, page, from, to, retryCount, channel]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = useCallback((key) => setExpandedKey((prev) => (prev === key ? null : key)), []);

  async function download() {
    try {
      const token = await window.shopify.idToken();
      const res = await fetch(`${BACKEND_URL}${base}/users.csv?${query()}`, { headers: { Authorization: `Bearer ${token}` } });
      const blob = new Blob([await res.text()], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${channel}-users-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('CSV export failed', e.message);
    }
  }

  const users = data?.users || [];
  const total = data?.total || 0;
  let list;
  if (loading) list = <Loading label="Loading people" />;
  else if (error) list = <Empty title="Failed to load users" action={<Button kind="l" onClick={() => setRetryCount((c) => c + 1)}>Retry</Button>} />;
  else if (!users.length) {
    list = search ? <Empty title="No users match your search" />
      : all ? <Empty title="No users yet in this date range" />
        : <Empty title="No revisits yet">{`It counts when a customer opens your store from ${CHANNEL_REVISIT_SOURCE[channel] || 'a notification'}.`}</Empty>;
  } else {
    list = (
      <>
        <p className="ud-n">{all ? `${plural(total, 'user')} · ${rangeStr(from, to)}` : `${plural(total, 'user')} came back from ${noun}s`}</p>
        <ul className="ud-w">
          {users.map((u) => <Person key={u.userKey} user={u} tab={view} expanded={expandedKey === u.userKey} onToggle={toggle} shop={shop} from={from} to={to} cache={cache} channel={channel} />)}
        </ul>
        <Pages page={page} total={total} onPage={setPage} />
      </>
    );
  }

  return (
    <>
      <div className="ud-r">
        {lead}
        <Seg label="People" value={view} list={[['count', 'All users'], ['revisit', 'Revisits'], ['revisited', 'Revisited users']]} onChange={setView} />
        {all ? <Button kind="l" small className="is-e" aria-label="Export users as CSV" onClick={download}>Export</Button> : null}
      </div>
      <div className="ud-r">
        <label className="ud-q"><Icon d="M10.500 17a6.500 6.500 0 100-13 6.500 6.500 0 000 13zM15.300 15.300L20 20" />
          <input type="search" className="lo-i" placeholder="Search name or email" aria-label="Search users" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} /></label>
        <Pick label="Filter by type" value={typeFilter} list={[['', 'All types'], ...typesFor(channel)]} onChange={setTypeFilter} />
        {all ? <Pick label="Filter by origin" value={originFilter} list={[['all', 'All sources'], ['automated', 'Automated'], ['manual', 'Manual']]} onChange={setOriginFilter} /> : null}
      </div>
      {list}
    </>
  );
}
