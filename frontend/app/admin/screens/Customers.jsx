'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { STICKY_BAR, backToListStart } from '../lib/stickySearch';
import { useRouter } from 'next/navigation';
import { apiGet, BACKEND_URL, checkSuspended } from '../../../lib/api';
import { StageBadge, useWhatsapp, getCustomerEmail } from './customerShared';
import { getDateRange, matchDatePreset, DATE_FILTERS } from '../components/DateRangeFilter';
import { useMoney, useCurrency, currencySymbol } from '../components/money';
import EmptyState from '../components/EmptyState';
import { MESSAGE_NAMES } from '../components/messageNames';
import InlineStyle from '../../components/InlineStyle';
import { Button, Field, Icon, Loading, Note, Option, Page, Pick, Section, Window } from '../look';

function getRelativeTime(date) {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

const PERSON = 'M12 12.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20c.8-3.300 3.800-5 7.500-5s6.700 1.700 7.500 5';
const PHONE = 'M6.500 3.500h3l1.600 4.200-2 1.600a12 12 0 0 0 5.600 5.600l1.600-2 4.200 1.600v3c0 1.100-.9 2-2 2A15 15 0 0 1 4.500 5.500c0-1.100.9-2 2-2z';

// A person keeps their colour: it comes from the first letter.
const TONES = ['t-look', 't-cart', 't-done', 't-back', 't-offer'];
const toneOf = (word) => TONES[(word || 'A').toUpperCase().charCodeAt(0) % TONES.length];

/** One way to reach a customer: coloured when it works, faint when it does not, a button when it can be pressed. */
function ReachChip({ on, label, tone, icon, d, onClick }) {
  const cls = `cu-rc ${on ? tone : 'is-off'}`;
  if (onClick) return <button type="button" className={cls} title={label} aria-label={label} onClick={onClick}><Icon name={icon} d={d} /></button>;
  return <span className={cls} title={label} aria-label={label} role="img"><Icon name={icon} d={d} /></span>;
}

function ReachCell({ customer, onWhatsapp }) {
  const hasPush = !!customer.channels?.push?.subscribed;
  const hasEmail = !!customer.channels?.email?.address;
  const hasPhone = customer.identifiers?.phones?.length > 0;
  return (
    <span className="cu-re">
      <ReachChip on={hasPush} tone="t-look" icon="push" label={hasPush ? 'Notifications: on' : 'Notifications: off'} />
      <ReachChip on={hasEmail} tone="t-cart" icon="mail" label={hasEmail ? 'Email: yes' : 'Email: none'} />
      <ReachChip on={hasPhone} tone="t-back" d={PHONE} label={hasPhone ? 'Phone: yes' : 'Phone: none'} />
      {customer.hasWhatsappReachable ? <ReachChip on tone="t-done" icon="wa" label="Send WhatsApp" onClick={onWhatsapp} /> : null}
    </span>
  );
}

const FILTER_TABS = [
  { key: 'everyone', label: 'Everyone', icon: 'people' },
  { key: 'has_cart', label: 'Has a cart', icon: 'cart', tone: 'cart' },
  { key: 'bought_once', label: 'Bought once', icon: 'done', tone: 'done' },
  { key: 'repeat_buyer', label: 'Repeat buyer', icon: 'again', tone: 'done' },
  { key: 'going_quiet', label: 'Going quiet', icon: 'moon', tone: 'back' },
  { key: 'push_subscribed', label: 'Notifications', icon: 'push', tone: 'look' },
  { key: 'email_captured', label: 'Email', icon: 'mail', tone: 'cart' },
  { key: 'whatsapp_captured', label: 'WhatsApp', icon: 'wa', tone: 'done' },
];

const SIGNAL_LABELS = MESSAGE_NAMES;
const signalName = (type) => SIGNAL_LABELS[type] || type.replace(/_/g, ' ');

const EXPORT_GROUPS = [...FILTER_TABS.slice(0, 5).map((t) => [t.key, t.label]),
  ['push_subscribed', 'Gets notifications'], ['email_captured', 'Left an email'], ['whatsapp_captured', 'Left a WhatsApp number']];
const REACH = [['push', 'Notification'], ['email', 'Email'], ['phone', 'Phone']];

function Choice({ label, hint, value, onChange, list }) {
  return (
    <Field label={label} hint={hint}>
      <select className="lo-i" value={value} onChange={(e) => onChange(e.target.value)}>
        {list.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </Field>
  );
}

function MinMax({ label, min, max, onMin, onMax }) {
  return (
    <div className="lo-f" role="group" aria-label={label}>{label}
      <div className="cu-mm">
        <input className="lo-i" type="number" min={0} placeholder="From" aria-label={`${label}, from`} value={min} onChange={(e) => onMin(e.target.value)} />
        <input className="lo-i" type="number" min={0} placeholder="To" aria-label={`${label}, to`} value={max} onChange={(e) => onMax(e.target.value)} />
      </div>
    </div>
  );
}

// The Excel file: who goes in it, and the download.
function ExportPanel({ shop, initialSegment, initialSearch, onClose }) {
  const currency = useCurrency();
  const [segment,      setSegment]      = useState(initialSegment || 'everyone');
  const [custType,     setCustType]     = useState('all');
  const [reach,        setReach]        = useState([]); // ['push','email','phone']
  const [search,       setSearch]       = useState(initialSearch || '');
  const [lastSeen,     setLastSeen]     = useState('any');
  const [lastSeenFrom, setLastSeenFrom] = useState('');
  const [lastSeenTo,   setLastSeenTo]   = useState('');
  const [firstSeen,    setFirstSeen]    = useState('any');
  const [ordersMin,    setOrdersMin]    = useState('');
  const [ordersMax,    setOrdersMax]    = useState('');
  const [spentMin,     setSpentMin]     = useState('');
  const [spentMax,     setSpentMax]     = useState('');
  const [payment,      setPayment]      = useState('any');
  const [lastOrder,    setLastOrder]    = useState('any');
  const [messaged,     setMessaged]     = useState('any');
  const [emailStatus,  setEmailStatus]  = useState('any');
  const [inclActivity, setInclActivity] = useState(false);
  const [actDays,      setActDays]      = useState('30');

  const [countResult,  setCountResult]  = useState(null); // {count, overLimit}
  const [counting,     setCounting]     = useState(false);
  const [countError,   setCountError]   = useState('');
  const [downloading,  setDownloading]  = useState(false);
  const [dlError,      setDlError]      = useState('');

  // Build URL params from current panel state
  function buildParams(extra = {}) {
    const p = new URLSearchParams();
    if (segment !== 'everyone') p.set('segment', segment);
    if (custType !== 'all') p.set('type', custType);
    if (reach.includes('push'))  p.set('reachPush', 'true');
    if (reach.includes('email')) p.set('reachEmail', 'true');
    if (reach.includes('phone')) p.set('reachPhone', 'true');
    if (search.trim()) p.set('search', search.trim());
    if (lastSeen !== 'any') {
      p.set('lastSeen', lastSeen);
      if (lastSeen === 'custom') {
        if (lastSeenFrom) p.set('lastSeenFrom', lastSeenFrom);
        if (lastSeenTo)   p.set('lastSeenTo', lastSeenTo);
      }
    }
    if (firstSeen !== 'any') p.set('firstSeen', firstSeen);
    if (ordersMin !== '') p.set('ordersMin', ordersMin);
    if (ordersMax !== '') p.set('ordersMax', ordersMax);
    if (spentMin !== '') p.set('spentMin', spentMin);
    if (spentMax !== '') p.set('spentMax', spentMax);
    if (payment !== 'any') p.set('payment', payment);
    if (lastOrder !== 'any') p.set('lastOrder', lastOrder);
    if (messaged !== 'any') p.set('messaged', messaged);
    if (emailStatus !== 'any') p.set('emailStatus', emailStatus);
    if (inclActivity) { p.set('includeActivity', 'true'); p.set('activityDays', actDays); }
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return p.toString();
  }

  // Count debounce
  useEffect(() => {
    if (!shop) return;
    setCountError('');
    if (lastSeen === 'custom' && !lastSeenFrom && !lastSeenTo) { setCounting(false); setCountResult(null); return; } // no date picked yet
    setCounting(true);
    const controller = { aborted: false };
    const tid = setTimeout(async () => {
      try {
        const token = await window.shopify.idToken();
        const qs = buildParams();
        const res = await fetch(`${BACKEND_URL}/api/export/${encodeURIComponent(shop)}/customers/count?${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (controller.aborted) return;
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          checkSuspended(res.status, body);
          setCountError(body.error || 'Couldn\'t count customers');
          setCountResult(null);
        } else {
          const data = await res.json();
          setCountResult(data);
        }
      } catch {
        if (!controller.aborted) setCountError('Couldn\'t count customers');
      } finally {
        if (!controller.aborted) setCounting(false);
      }
    }, 300);
    return () => { controller.aborted = true; clearTimeout(tid); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop, segment, custType, reach, search, lastSeen, lastSeenFrom, lastSeenTo, firstSeen, ordersMin, ordersMax, spentMin, spentMax, payment, lastOrder, messaged, emailStatus, inclActivity, actDays]);

  const overLimit = countResult?.overLimit;
  const ct = countResult?.count ?? 0;

  function resetAll() {
    setSegment('everyone'); setCustType('all'); setReach([]); setSearch('');
    setLastSeen('any'); setLastSeenFrom(''); setLastSeenTo(''); setFirstSeen('any');
    setOrdersMin(''); setOrdersMax(''); setSpentMin(''); setSpentMax('');
    setPayment('any'); setLastOrder('any'); setMessaged('any'); setEmailStatus('any');
    setInclActivity(false); setActDays('30');
  }

  async function handleDownloadAll() {
    setDownloading(true);
    setDlError('');
    let objectUrl = null;
    try {
      const token = await window.shopify.idToken();
      const qs = buildParams();
      const res = await fetch(`${BACKEND_URL}/api/export/${encodeURIComponent(shop)}/customers?${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        checkSuspended(res.status, body);
        setDlError(body.error || 'Couldn\'t prepare the file. Please try again.');
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : 'customers.xlsx';
      objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } catch {
      setDlError('Couldn\'t prepare the file. Please try again.');
    } finally {
      setDownloading(false);
      if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  }

  const dlDisabled = downloading || counting || ct === 0 || overLimit;
  const problem = dlError || countError || (overLimit && !counting ? `${ct.toLocaleString()} customers match. A file holds up to 10,000, so add a filter to narrow it down.` : '');
  const people = `${ct.toLocaleString()} customer${ct !== 1 ? 's' : ''}`;
  const label = downloading ? 'Preparing…' : counting ? 'Counting…' : countError || !countResult ? 'Download'
    : overLimit ? 'More than 10,000 customers' : ct === 0 ? 'No customers match' : `Download ${people}`;

  return (
    <Window
      wide title="Export customers to Excel" onClose={onClose}
      footer={<><Button kind="l" onClick={resetAll}>Reset</Button><Button onClick={handleDownloadAll} disabled={dlDisabled}>{label}</Button></>}
    >
      <div className="cu-ex">
        {problem ? <Note bad>{problem}</Note> : null}
        <Section title="Who">
          <div className="lo-g">
            <Choice label="Group" value={segment} onChange={setSegment} list={EXPORT_GROUPS} />
            <Choice label="Customer type" value={custType} onChange={setCustType}
              list={[['all', 'All customers'], ['identified', 'With an email or phone'], ['anonymous', 'Anonymous visitors']]} />
            <Field label="Email or phone contains">
              <input className="lo-i" type="text" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. @gmail.com" />
            </Field>
            <Choice label="Last seen" value={lastSeen} onChange={setLastSeen}
              list={[['any', 'Any time'], ['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['custom', 'Pick dates']]} />
            {lastSeen === 'custom' ? (
              <div className="lo-f" role="group" aria-label="Last seen between">Between
                <div className="cu-mm">
                  <input className="lo-i" type="date" aria-label="Last seen from" value={lastSeenFrom} max={lastSeenTo || undefined} onChange={(e) => setLastSeenFrom(e.target.value)} />
                  <input className="lo-i" type="date" aria-label="Last seen to" value={lastSeenTo} min={lastSeenFrom || undefined} onChange={(e) => setLastSeenTo(e.target.value)} />
                </div>
              </div>
            ) : null}
            <Choice label="First seen" value={firstSeen} onChange={setFirstSeen} list={[['any', 'Any time'], ['30d', 'Last 30 days'], ['90d', 'Last 90 days']]} />
            <div className="lo-f" role="group" aria-label="Can be reached by all of these">Can be reached by all of these
              <div className="cu-ck">
                {REACH.map(([k, name]) => (
                  <Option key={k} type="checkbox" checked={reach.includes(k)} onChange={() => setReach(reach.includes(k) ? reach.filter((x) => x !== k) : [...reach, k])}>{name}</Option>
                ))}
              </div>
            </div>
          </div>
        </Section>
        <Section title="Orders">
          <div className="lo-g cu-g4">
            <MinMax label="Number of orders" min={ordersMin} max={ordersMax} onMin={setOrdersMin} onMax={setOrdersMax} />
            <MinMax label={`Total spent (${currencySymbol(currency)})`} min={spentMin} max={spentMax} onMin={setSpentMin} onMax={setSpentMax} />
            <Choice label="Payment" value={payment} onChange={setPayment} list={[['any', 'Any payment'], ['cod', 'Has COD orders'], ['prepaid', 'Has prepaid orders']]} />
            <Choice label="Last order" value={lastOrder} onChange={setLastOrder} list={[['any', 'Any time'], ['30d', 'Within 30 days'], ['90d', 'Within 90 days']]} />
          </div>
        </Section>
        <Section title="Messages">
          <div className="lo-g">
            <Choice label="Messages sent to them" value={messaged} onChange={setMessaged} list={[['any', 'Any'], ['never', 'Never messaged'], ['before', 'Messaged before']]} />
            <Choice label="Email status" hint="Unsubscribed customers are in the file, marked." value={emailStatus} onChange={setEmailStatus}
              list={[['any', 'Any status'], ['subscribed', 'Subscribed'], ['unsubscribed', 'Unsubscribed']]} />
          </div>
        </Section>
        <Section title="Second sheet">
          <div className="lo-g">
            <Option type="checkbox" checked={inclActivity} onChange={(e) => setInclActivity(e.target.checked)} hint="Every page, product and cart visit. Up to 200,000 rows.">Add what they did</Option>
            {inclActivity ? <Choice label="From the" value={actDays} onChange={setActDays} list={[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']]} /> : null}
          </div>
        </Section>
      </div>
    </Window>
  );
}

export default function Customers({ shop, initialFilter, initialSignal, initialFrom, initialTo }) {
  const fmt = useMoney(); // the store's currency
  const router = useRouter();
  // Carries `shop` forward on client-side nav (every admin/*/page.js
  // wrapper reads it from searchParams.get('shop')).
  const navigate = (path) => {
    const sep = path.includes('?') ? '&' : '?';
    router.push(`${path}${sep}shop=${encodeURIComponent(shop)}`);
  };
  const [profiles, setProfiles] = useState([]);
  const [signalMap, setSignalMap] = useState({});
  const [signalCountMap, setSignalCountMap] = useState({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Seeded from the Dashboard's Push Subscribers / Emails Captured
  // tiles. from/to are only meaningful combined with those two filter
  // values (see routes/profiles.js) — kept sticky for the visit, same
  // as Messages.jsx's equivalent seeded params, not re-derived per tab
  // click.
  const [filter, setFilter] = useState(
    FILTER_TABS.some((t) => t.key === initialFilter) ? initialFilter : 'everyone'
  );
  // Date range filter: same preset-matching logic as Messages.jsx.
  const initialPreset = matchDatePreset(initialFrom, initialTo);
  const [dateFilter, setDateFilter] = useState(
    initialPreset || (initialFrom ? 'custom' : '7d')
  );
  const [search, setSearch] = useState('');
  const [activeSignalType, setActiveSignalType] = useState(initialSignal || '');


  const [exportOpen, setExportOpen] = useState(false);
  const exportBtn = useRef(null);
  const listStart = useRef(null); // right above the search bar

  const { sendWhatsapp, waError: waRowError, waFallbackUrl, clearWaError } = useWhatsapp();

  const loadData = useCallback(
    async (signal) => {
      if (!shop) return;
      setLoading(true);
      setError('');
      try {
        const { from: rangeFrom, to: rangeTo } = dateFilter === 'custom'
          ? { from: initialFrom || null, to: initialTo || null }
          : getDateRange(dateFilter);
        const params = new URLSearchParams({ limit: '50' });
        if (filter && filter !== 'everyone') params.set('filter', filter);
        if (activeSignalType) params.set('signal', activeSignalType);
        if (rangeFrom) params.set('from', rangeFrom);
        if (rangeTo) params.set('to', rangeTo);
        if (search.trim()) params.set('search', search.trim());

        const [profRes, sigRes] = await Promise.all([
          apiGet(`/api/profiles/${encodeURIComponent(shop)}/profiles?${params.toString()}`),
          apiGet(`/api/profiles/${encodeURIComponent(shop)}/signals?limit=200`),
        ]);
        if (signal?.aborted) return;

        setProfiles(Array.isArray(profRes?.profiles) ? profRes.profiles : []);
        setTotal(Number.isFinite(profRes?.total) ? profRes.total : 0);
        setError(null);

        // strongest signal per profile + a per-profile signal count
        const map = {};
        const countMap = {};
        for (const sig of Array.isArray(sigRes?.signals) ? sigRes.signals : []) {
          const pid =
            typeof sig.profileId === 'object' && sig.profileId
              ? sig.profileId._id
              : sig.profileId;
          if (!pid) continue;
          const key = String(pid);
          countMap[key] = (countMap[key] || 0) + 1;
          if (!map[key] || (sig.strength || 0) > (map[key].strength || 0)) {
            map[key] = { type: sig.type, strength: sig.strength || 0 };
          }
        }
        setSignalMap(map);
        setSignalCountMap(countMap);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err.message || 'Failed to load customers');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [shop, filter, activeSignalType, dateFilter, initialFrom, initialTo, search]
  );

  useEffect(() => {
    const controller = { aborted: false };
    // debounce so typing in the search box doesn't fire a request per keystroke
    const t = setTimeout(() => loadData(controller), 300);
    return () => {
      controller.aborted = true;
      clearTimeout(t);
    };
  }, [loadData]);

  const range = dateFilter !== 'custom' ? [] : [['custom', initialFrom && initialTo
    ? [initialFrom, initialTo].map((d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })).join(' to ') : 'Custom dates']];
  const quiet = filter === 'everyone' && !search.trim() && !activeSignalType;

  return (
    <Page
      title="Customers"
      beside={activeSignalType ? (
        <span className="lo-ch cu-sg">{signalName(activeSignalType)}{loading ? '' : `, ${total.toLocaleString()}`}
          <button type="button" aria-label="Clear signal filter" onClick={() => setActiveSignalType('')}><Icon name="close" /></button>
        </span>
      ) : null}
      right={<>
        <Pick label="Dates" value={dateFilter} list={[...range, ...DATE_FILTERS.map((d) => [d.key, d.label])]} onChange={setDateFilter} />
        <Button kind="l" small onClick={(e) => { exportBtn.current = e.currentTarget; setExportOpen(true); }}>Export</Button>
      </>}
      note={<>
        {error ? <Note bad action={<Button small onClick={() => loadData()}>Try again</Button>}>{error}</Note> : null}
        {waFallbackUrl
          ? <Note icon="wa" onClose={clearWaError} action={<Button small href={waFallbackUrl}>Open WhatsApp</Button>}>Your browser blocked the new window.</Note>
          : waRowError ? <Note bad onClose={clearWaError}>{waRowError}</Note> : null}
      </>}
      /* While a signal is open the groups are hidden, so the two filters don't silently combine. */
      tabs={activeSignalType ? undefined : FILTER_TABS.map((t) => ({ id: t.key, name: t.label, icon: t.icon, tone: t.tone, count: t.key === filter && !loading ? total.toLocaleString() : null }))}
      tab={filter} onTab={setFilter}
    >
      <InlineStyle css={CSS} />
      {/* Stays at the top while the list scrolls (phase 160): nothing around it may have overflow hidden. */}
      <div ref={listStart} />
      <div data-testid="customers-search-bar" className="cu-bar" style={STICKY_BAR}>
        <input
          className="lo-i" type="search" aria-label="Search customers" placeholder="Search by name or email" value={search}
          onChange={(e) => { setSearch(e.target.value); backToListStart(listStart.current); }}
        />
        {!loading && profiles.length ? (
          <div className="lo-hd cu">
            <span className="cu-1">Customer</span><span className="cu-b">Email or phone</span><span>Stage</span><span className="cu-b">What happened</span><span>Last seen</span>
            <span>Reach</span><span className="cu-m">Last message</span><span className="cu-m is-r">Orders</span><span className="is-r">Spent</span>
          </div>
        ) : null}
      </div>

      {loading ? <Loading label="Loading your customers" /> : profiles.length ? (
        <ul>
          {profiles.map((p) => {
            const lastMsg = p.messages?.length ? p.messages[p.messages.length - 1] : null;
            const contact = getCustomerEmail(p) || p.channels?.whatsapp?.phone || p.identifiers?.phones?.[0] || null;
            // A real name (Google sign-in, unlock or an order) leads; the email or phone comes second.
            const realName = (p.name || '').trim() || null;
            const name = realName || contact;
            const second = realName && contact ? contact : null;
            const tag = name ? null : `#${p._id?.toString().slice(-5)}`;
            const seen = p.lastSeenAt ? getRelativeTime(new Date(p.lastSeenAt)) : '';
            const spent = p.orders?.ltv > 0 ? fmt(p.orders.ltv) : '';
            const signs = signalCountMap[p._id] || 0;
            const interest = p.interests ? Object.entries(p.interests).sort((a, b) => b[1] - a[1])[0]?.[0] : null;
            const did = signalMap[p._id] ? `${signalName(signalMap[p._id].type)}${signs > 1 ? ` +${signs - 1}` : ''}` : interest || '';
            return (
              <li key={p._id} className="lo-ro">
                <div className="lo-rw cu">
                  <span className={`lo-sq cu-av ${name ? toneOf(name) : ''}`}>{name ? name.charAt(0).toUpperCase() : <Icon d={PERSON} />}</span>
                  <button type="button" className={`lo-nm${name ? second ? '' : ' is-wide' : ' is-an'}`} title={name || undefined} onClick={() => navigate(`/admin/customers/${encodeURIComponent(p._id)}`)}>
                    {name || 'Anonymous shopper'}
                    {second || tag ? <small className="cu-c">{second || tag}</small> : null}
                    <small className="cu-p">{[tag, seen, spent].filter(Boolean).join(', ')}</small>
                  </button>
                  {name && !second ? null : <span className="cu-b cu-x" title={second || undefined}>{second || tag}</span>}
                  <span><StageBadge customer={p} /></span>
                  <span className="cu-b cu-x" title={did || undefined}>{did}</span>
                  <span className="lo-co">{seen}</span>
                  <ReachCell
                    customer={p}
                    onWhatsapp={() => {
                      const wa = p.channels?.whatsapp;
                      const purpose = (wa?.consentedAt && !wa?.optedOutAt) ? 'followup' : 'order';
                      sendWhatsapp({ shopDomain: shop, profileId: String(p._id), purpose });
                    }}
                  />
                  <span className="lo-co cu-m">{lastMsg ? getRelativeTime(new Date(lastMsg.sentAt)) : 'Never'}</span>
                  <span className="lo-co cu-m is-r">{p.orders?.count || ''}</span>
                  <span className="lo-vl is-r">{spent}</span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : quiet ? (
        <EmptyState
          title="No customers in this period"
          text="People show up here when they allow notifications, leave an email or place a COD order."
          action={{ label: 'Set up the popup offer', href: '/admin/discounts?tab=popup' }}
        />
      ) : <EmptyState title={search.trim() ? 'Nobody found' : 'Nobody in this group in this period'} />}
      {!loading && total > profiles.length && profiles.length ? <p className="cu-more">The latest {profiles.length} of {total.toLocaleString()}</p> : null}

      {exportOpen ? (
        <ExportPanel shop={shop} initialSegment={filter} initialSearch={search}
          onClose={() => { setExportOpen(false); exportBtn.current?.focus(); }} />
      ) : null}
    </Page>
  );
}

// .cu: the heading and the rows stand on the same columns.
const CSS = `
.cu-bar{margin:-12px 0 0;padding-top:12px;border-radius:22px 22px 0 0;background:#fff}.cu-bar>.lo-i{max-width:420px;margin-bottom:10px;border-radius:99px}
.cu-bar .lo-hd{border-bottom:1px solid #EFEDE9;height:36px;margin-bottom:4px}
.cu{display:grid;column-gap:16px;grid-template-columns:32px minmax(0,1fr) 112px 104px 126px 108px 52px 88px}.cu>*{min-width:0}.cu .is-r{text-align:right}.cu-1{grid-column:span 2}
.cu .cu-b,.cu .cu-p{display:none}.cu-x{color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cu-av{border-radius:50%;font-weight:600;color:color-mix(in srgb,var(--c) 68%,#000)}.cu .is-an{color:#57534E}
.cu-re{display:flex;gap:4px;margin-left:-6px}.cu-rc{display:grid;place-items:center;flex:none;width:28px;height:28px;border-radius:9px;color:var(--c)}.cu-rc .lo-ic{width:17px;height:17px}.cu-rc.is-off{color:#D3D0CB}
button.cu-rc{position:relative;z-index:1;background:color-mix(in srgb,var(--c) 11%,#fff)}button.cu-rc:hover{background:color-mix(in srgb,var(--c) 20%,#fff)}
.cu-more{padding:14px 12px 6px;font-size:13.5px;color:#6B6560}
.cu-sg{line-height:30px;padding:0 4px 0 14px}.cu-sg button{display:grid;place-items:center;width:24px;height:24px;border-radius:50%}.cu-sg button:hover{background:#E1DFDB}.cu-sg .lo-ic{width:13px;height:13px}
.cu-ex .lo-se{padding-left:0;padding-right:0}.cu-ex .lo-se:first-of-type{padding-top:4px}.cu-ex .lo-nx{box-shadow:inset 0 0 0 1px #E8C9C5}
.cu-ex .lo-g{grid-template-columns:repeat(auto-fill,minmax(236px,1fr))}.cu-ex .cu-g4{grid-template-columns:repeat(auto-fit,minmax(196px,1fr))}.cu-mm{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.cu-mm .lo-i{min-width:0;padding:0 10px}.cu-ck{display:flex;flex-wrap:wrap;gap:8px 18px;min-height:40px;align-items:center}
@media (max-width:1619px){.lo:has(.cu-bar) .lo-tb .lo-ic{display:none}.lo:has(.cu-bar) .lo-tb{padding:0 16px}}
@media (min-width:1620px){.cu{column-gap:18px;grid-template-columns:32px minmax(0,1.05fr) minmax(0,1fr) 116px 156px 104px 126px 104px 52px 92px}.cu .cu-b{display:block}.cu .cu-c{display:none}.cu .is-wide{grid-column:span 2}}
@media (max-width:1099px){.lo:has(.cu-bar) .lo-tb{padding:0 12px}.cu{column-gap:12px;grid-template-columns:32px minmax(0,1fr) 108px 100px 126px 84px}.cu .cu-m{display:none}}
@media (min-width:760px) and (max-width:879px){.lo:has(.cu-bar) .lo-tb{padding:0 8px}.lo:has(.cu-bar) .lo-tb small{display:none}.cu{grid-template-columns:32px minmax(0,1fr) 108px 100px 84px}.cu .cu-re,.lo-hd.cu>:nth-child(6){display:none}}
@media (max-width:759px){.cu-bar{margin-top:-6px;padding:10px 8px 0;border-radius:20px 20px 0 0}.cu-bar>.lo-i{max-width:none;margin-bottom:8px}.lo:has(.cu-bar) .lo-tb{padding:0 14px}
.lo-hd.cu{display:none}.cu{grid-template-columns:32px minmax(0,1fr) auto}.cu .lo-co,.cu .lo-vl,.cu .cu-re,.cu .cu-c{display:none}.cu .cu-p{display:block}}
`;
