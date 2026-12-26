'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiGet } from '../../../lib/api';
import { getDateRange, matchDatePreset, DATE_FILTERS } from '../components/DateRangeFilter';
import { getCustomerEmail } from './customerShared';
import { money, useMoney } from '../components/money';
import { MESSAGE_NAMES } from '../components/messageNames';
import InlineStyle from '../../components/InlineStyle';
import { Button, Empty, Icon, Loading, MessagePhone, Note, Page, Pick, Side, Window } from '../look';

const SIGNAL_LABELS = { ...MESSAGE_NAMES, birthday: 'Birthday offer' };
const WA_PURPOSE_LABELS = { followup: 'Cart follow-up', order: 'Order message' };
const WAY = { push: ['push', 't-look'], email: ['mail', 't-cart'], whatsapp: ['wa', 't-done'] };
const wayOf = (m) => (WAY[m.channel] ? m.channel : 'push');

function formatMessageTime(date) {
  const d = new Date(date);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const time = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  if (isToday) return `Today ${time}`;
  if (isYesterday) return `Yesterday ${time}`;
  return `${days[d.getDay()]} ${time}`;
}

/** What happened to a message: { label, tone, why }. tone: a chip's class in look/styles.js. */
export function resultOf(m, fmt = money) {
  if (m.outcome === 'converted') return { label: m.recoveredRevenue ? `Bought · ${fmt(m.recoveredRevenue)}` : 'Bought', tone: 'is-ok' };
  if (m.outcome === 'clicked') return { label: 'Tapped', tone: 'is-tap' };
  if (m.outcome === 'opened') return { label: 'Opened', tone: 'is-tap' };
  if (m.status === 'skipped' || m.status === 'cancelled') return { label: 'Not sent', tone: '', why: m.skipReason || '' };
  if (m.status === 'failed') return { label: 'Failed', tone: 'is-bad' };
  if (m.status === 'pending') return { label: 'Waiting', tone: 'is-wait' };
  return { label: m.channel === 'whatsapp' ? 'Sent by you' : 'Delivered', tone: '' };
}

const nameOf = (m) => (m.channel === 'whatsapp' ? WA_PURPOSE_LABELS[m.purpose] || 'WhatsApp message' : SIGNAL_LABELS[m.signalType] || m.reason || 'Message');
const whoOf = (m) => getCustomerEmail(m.profileId) || m.profileId?.identifiers?.phones?.[0] || (m.cartToken ? `Anonymous #${m.cartToken.slice(-4)}` : 'Anonymous');
const whenOf = (m) => formatMessageTime(m.status === 'pending' && m.runAt ? m.runAt : m.sentAt || m.createdAt || m.updatedAt);

const FILTER_TABS = [
  { key: 'all', label: 'All', icon: 'near' },
  { key: 'push', label: 'Notifications', icon: 'push', tone: 'look' },
  { key: 'email', label: 'Emails', icon: 'mail', tone: 'cart' },
  { key: 'whatsapp', label: 'WhatsApp (you send)', icon: 'wa', tone: 'done' },
  { key: 'converted', label: 'Led to a sale', icon: 'done', tone: 'done' },
];

/** The message as the customer got it. */
function Seen({ m, store }) {
  const p = m.payload || {};
  const way = wayOf(m);
  const title = way === 'email' ? p.subject || p.title : p.title;
  const body = way === 'whatsapp' ? m.messageText : p.body;
  if (!title && !body) return <div className="ms-no"><b>{nameOf(m)}</b><p>The words of this message were not kept.</p></div>;
  return <MessagePhone way={way} title={title} body={body} photo={p.imageUrl} store={store} />;
}

export default function Messages({ shop, initialChannel, initialStatus, initialFrom, initialTo }) {
  const fmt = useMoney(); // the store's currency
  const [messages, setMessages] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Seeded from the Dashboard's Push Sent / Emails Sent tiles. 'push'/
  // 'email' now drive a SERVER-side channel filter (see load() below) —
  // previously this whole tab set only ever filtered the single
  // already-fetched page of up to 50 rows client-side, which meant the
  // Push/Email tabs' counts and pagination were wrong whenever there
  // were more than 50 messages total (e.g. 30 push + 30 email: clicking
  // "Push" could show fewer than the true push count, since some push
  // rows might have been pushed off the fetched page by newer email
  // ones). 'converted' stays client-side — the backend has no outcome
  // filter, out of scope here — filtering an already-fetched page for
  // it is the same behaviour as before, just now applied on top of
  // whatever the server-side channel/status/date filter already
  // narrowed down to.
  const [filter, setFilter] = useState(
    initialChannel === 'push' || initialChannel === 'email' || initialChannel === 'whatsapp'
      ? initialChannel : 'all'
  );
  const [statusParam] = useState(initialStatus || '');
  // Date range filter: try to match the incoming from/to against a named preset
  // so the merchant sees "Last 7 days" highlighted rather than a raw ISO range.
  // matchDatePreset returns null when nothing matches (e.g. the Dashboard sent a
  // precise mid-day timestamp that's a few minutes off the calendar-date boundary) —
  // that case shows a "Custom range" pill so the range is still visible. Clicking
  // any preset pill overrides it and triggers a fresh fetch.
  const initialPreset = matchDatePreset(initialFrom, initialTo);
  const [dateFilter, setDateFilter] = useState(
    initialPreset || (initialFrom ? 'custom' : '7d')
  );

  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const check = () => setPhone(window.innerWidth < 760);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const [picked, setPicked] = useState(null); // a phone opens it in a window, elsewhere it stands on the right
  const [store, setStore] = useState({ name: shop ? shop.split('.')[0] : '' });
  useEffect(() => {
    if (!shop) return;
    apiGet(`/api/profiles/${encodeURIComponent(shop)}/settings`)
      .then((d) => { if (d && d.shopName) setStore({ name: d.shopName, logoUrl: d.logoUrl || null }); })
      .catch(() => {});
  }, [shop]);

  const load = useCallback(async () => {
    if (!shop) return;
    setLoading(true);
    setError('');
    try {
      const { from: rangeFrom, to: rangeTo } = dateFilter === 'custom'
        ? { from: initialFrom || null, to: initialTo || null }
        : getDateRange(dateFilter);
      const params = new URLSearchParams({ limit: '50' });
      if (filter === 'push' || filter === 'email' || filter === 'whatsapp') params.set('channel', filter);
      if (statusParam) params.set('status', statusParam);
      if (rangeFrom) params.set('from', rangeFrom);
      if (rangeTo) params.set('to', rangeTo);
      const data = await apiGet(
        `/api/profiles/${encodeURIComponent(shop)}/messages?${params.toString()}`
      );
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
      setTotal(Number.isFinite(data?.total) ? data.total : 0);
    } catch (err) {
      setError(err.message || 'Failed to load messages');
    } finally {
      setLoading(false);
    }
  }, [shop, filter, statusParam, dateFilter, initialFrom, initialTo]);

  useEffect(() => {
    load();
  }, [load]);

  // channel is already applied server-side (see load() above); only
  // 'converted' still needs a client-side pass, on whatever page the
  // channel/status/date-filtered fetch returned.
  const filteredMessages = filter === 'converted'
    ? messages.filter((m) => m.outcome === 'converted')
    : messages;

  const now = filteredMessages.find((m) => m._id === picked) || (phone ? null : filteredMessages[0]);
  const range = dateFilter !== 'custom' ? [] : [['custom', initialFrom && initialTo
    ? [initialFrom, initialTo].map((d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })).join(' to ') : 'Custom dates']];

  const seen = now ? <Seen m={now} store={store} /> : null;
  return (
    <Page
      title="Sent messages" data-tour="sent"
      beside={statusParam ? <span className="lo-ch">{statusParam === 'sent' ? 'Sent only' : statusParam}</span> : null}
      right={<Pick label="Dates" value={dateFilter} list={[...range, ...DATE_FILTERS.map((d) => [d.key, d.label])]} onChange={setDateFilter} />}
      note={error ? <Note bad action={<Button small onClick={load}>Try again</Button>}>{error}</Note> : null}
      tabs={FILTER_TABS.map((t) => ({ id: t.key, name: t.label, icon: t.icon, tone: t.tone }))} tab={filter} onTab={setFilter}
      side={phone || loading || !now ? null : <Side>{seen}</Side>}
    >
      <InlineStyle css={CSS} />
      {loading ? <Loading label="Loading your messages" /> : !filteredMessages.length ? (
        filter === 'all'
          ? <Empty title="No messages in this period" action={<Button href="/admin/automation">Set up Automation</Button>}>Messages the app sends by itself show up here, with who opened them and who bought after.</Empty>
          : <Empty title={filter === 'whatsapp' ? 'No WhatsApp messages in this period' : 'None of this kind in this period'} />
      ) : (
        <>
          <div className="lo-hd ms"><span>Customer</span><span>Message</span><span>When</span><span>Result</span></div>
          <ul>
            {filteredMessages.map((m) => {
              const r = resultOf(m, fmt);
              const [icon, tone] = WAY[wayOf(m)];
              const on = !phone && now && now._id === m._id;
              return (
                <li key={m._id} className={`lo-ro${on ? ' is-now' : ''}`}>
                  <div className="lo-rw ms">
                    <span className={`lo-sq ${tone}`}><Icon name={icon} /></span>
                    <button type="button" className="lo-nm" title={whoOf(m)} aria-pressed={phone ? undefined : !!on} onClick={() => setPicked(m._id)}>{whoOf(m)}<small>{nameOf(m)}</small></button>
                    <span className="ms-m">{nameOf(m)}{r.why ? `, ${r.why}` : ''}</span>
                    <span className="lo-co">{whenOf(m)}</span>
                    <span className="ms-r"><span className={`lo-ch ${r.tone}`}>{r.label}</span></span>
                  </div>
                </li>
              );
            })}
          </ul>
          {total > messages.length && filter !== 'converted' ? <p className="ms-x">The latest {messages.length} of {total}</p> : null}
        </>
      )}
      {phone && now ? <Window title={nameOf(now)} onClose={() => setPicked(null)}><div className="ms-w"><Side>{seen}</Side></div></Window> : null}
    </Page>
  );
}

const CSS = `
.ms .lo-nm{flex:0 1 250px}.ms .lo-nm small{display:none}.ms-m{flex:1;min-width:0;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ms>.lo-co{width:112px}.ms-r{width:158px;flex:none;display:flex}
.lo-hd.ms>:nth-child(1){flex:0 1 294px}.lo-hd.ms>:nth-child(2){flex:1}.lo-hd.ms>:nth-child(3){width:112px}.lo-hd.ms>:nth-child(4){width:158px}
.ms-x{padding:14px 12px 6px;font-size:13.5px;color:#6B6560}
.ms-no{margin:auto;text-align:center}.ms-no b{font:600 19px/26px var(--disp);letter-spacing:-.025em}.ms-no p{margin-top:4px;color:rgba(255,255,255,.66)}
.ms-w .lo-dk{margin:0;height:430px;min-height:0}
@media (max-width:1619px){.ms .lo-nm{flex:1}.ms .lo-nm small{display:block}.ms-m,.lo-hd.ms>:nth-child(2){display:none}.lo-hd.ms>:nth-child(1){flex:1}.ms-r,.lo-hd.ms>:nth-child(4){width:132px}}
@media (max-width:1099px){.lo-hd.ms{display:none}.ms>.lo-co{width:auto;font-size:13px}.ms-r{width:auto}}
@media (max-width:480px){.ms>.lo-co{display:none}}
`;
