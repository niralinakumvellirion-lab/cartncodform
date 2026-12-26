'use client';

import { useState, useEffect } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet } from '../../../lib/api';
import EmptyState from '../components/EmptyState';
import { money, useCurrency } from '../components/money';
import { DATE_FILTERS, getDateRange } from '../components/DateRangeFilter';
import { Button, Icon, Loading, Note, Page, Pick } from '../look';

const DATES = [...DATE_FILTERS.filter((d) => d.key !== 'all').map((d) => [d.key, d.label]), ['custom', 'Custom dates']];

// The tabs: everything, then what a shopper did after a message.
const KINDS = [
  { id: 'all', name: 'All', icon: 'near' },
  { id: 'add_to_cart', name: 'Added to cart', icon: 'cart', tone: 'cart' },
  { id: 'checkout_start', name: 'Started checkout', icon: 'checkout', tone: 'look' },
  { id: 'purchase', name: 'Bought', icon: 'done', tone: 'done' },
  { id: 'revisit', name: 'Visited again', icon: 'back', tone: 'back' },
];
const kindOf = (id) => KINDS.find((k) => k.id === id) || { id, name: String(id || '').replace(/_/g, ' '), icon: 'near' };

function whenOf(ts) {
  const d = new Date(ts);
  const day = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
  return `${day}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

/** What it was about: the product they added, or the order with its amount. */
function aboutOf(u, currency) {
  const m = u.meta || {};
  if (u.eventType === 'purchase') {
    const total = m.orderTotal != null ? money(m.orderTotal, m.currency || currency) : '';
    return [m.orderName ? `Order ${m.orderName}` : m.product, total].filter(Boolean).join(', ');
  }
  return m.productTitle || '';
}

/** Shoppers who came back after a message: added to cart, started checkout, bought or visited again. */
export default function ActivityScreen({ shop, initialType, initialFrom, initialTo }) {
  const currency = useCurrency();
  // Seeded from the Dashboard's tile click (activity/page.js reads type/from/to off the URL) instead of always
  // "everything, last 7 days". The date fields hold whole days, so an exact time in the link becomes its day.
  const [filter, setFilter] = useState(initialFrom && initialTo ? 'custom' : '7d');
  const [customFrom, setCustomFrom] = useState(initialFrom ? initialFrom.slice(0, 10) : '');
  const [customTo, setCustomTo] = useState(initialTo ? initialTo.slice(0, 10) : '');
  const [activeType, setActiveType] = useState(initialType || null); // null = everything

  const [activity, setActivity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!shop) return undefined;
    if (filter === 'custom' && (!customFrom || !customTo)) return undefined;
    const { from, to } = filter === 'custom' ? { from: customFrom, to: customTo } : getDateRange(filter);

    let cancelled = false;
    setLoading(true);
    setFailed(false);
    let url = `/api/activity?shop=${encodeURIComponent(shop)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    if (activeType) url += `&eventType=${encodeURIComponent(activeType)}`;

    apiGet(url)
      .then((data) => { if (!cancelled) setActivity(data); })
      .catch(() => { if (!cancelled) { setActivity(null); setFailed(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [shop, filter, customFrom, customTo, activeType, tries]);

  const users = activity?.users || [];
  const summary = activity?.summary || null;
  const countOf = (id) => (!summary ? null : id === 'all' ? Object.values(summary).reduce((a, n) => a + (n || 0), 0) : summary[id] ?? 0);
  const total = countOf(activeType || 'all') || 0;

  return (
    <Page
      title="Activity"
      right={(
        <>
          {filter === 'custom' ? (
            <div className="ac-d">
              <input type="date" className="lo-i" aria-label="From" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              <span>to</span>
              <input type="date" className="lo-i" aria-label="To" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
            </div>
          ) : null}
          <Pick label="Dates" value={filter} list={DATES} onChange={setFilter} />
        </>
      )}
      note={failed ? <Note bad action={<Button small onClick={() => setTries((n) => n + 1)}>Try again</Button>}>The activity could not be loaded.</Note> : null}
      tabs={KINDS.map((k) => ({ ...k, count: countOf(k.id) }))} tab={activeType || 'all'} onTab={(id) => setActiveType(id === 'all' ? null : id)}
    >
      <InlineStyle css={CSS} />
      {loading ? <Loading label="Loading activity" /> : !users.length ? (
        activeType ? <EmptyState title="Nobody did this in this period" /> : (
          <EmptyState
            title="No activity in this period"
            text="When a shopper comes back after one of your messages and adds to cart, checks out or buys, it shows up here."
            action={shop ? { label: 'Open your store', href: `https://${shop}`, external: true } : undefined}
          />
        )
      ) : (
        <>
          <div className="lo-hd ac"><span>Customer</span><span>What they did after your message</span><span>Product or order</span><span>When</span></div>
          <ul>
            {users.map((u, i) => {
              const kind = kindOf(u.eventType);
              const about = aboutOf(u, currency);
              const who = u.email || 'Anonymous';
              return (
                <li key={`${u.jobId || 'nojob'}-${u.sessionId || 'nosession'}-${i}`} className={`lo-ro${kind.tone ? ` t-${kind.tone}` : ''}`}>
                  <div className="lo-rw ac">
                    <span className="lo-sq"><Icon name={kind.icon} /></span>
                    <span className="lo-nm" title={who}>{who}<small>{about ? `${kind.name}: ${about}` : kind.name}</small></span>
                    <span className="ac-k">{kind.name}</span>
                    <span className="ac-a">{about}</span>
                    <span className="lo-co">{whenOf(u.ts)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          {total > users.length ? <p className="ac-x">The latest {users.length} of {total}</p> : null}
        </>
      )}
    </Page>
  );
}

const CSS = `
.ac .lo-nm{flex:1.1}.ac .lo-nm small{display:none}.ac-k,.ac-a{flex:1;min-width:0;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ac>.lo-co{width:132px}
.lo-hd.ac>:nth-child(1){flex:1.1;padding-left:44px}.lo-hd.ac>:nth-child(2),.lo-hd.ac>:nth-child(3){flex:1;min-width:0}.lo-hd.ac>:nth-child(4){width:132px}
.ac-x{padding:14px 12px 6px;font-size:13.5px;color:#6B6560}
.ac-d{display:flex;align-items:center;gap:8px;color:#6B6560}.ac-d .lo-i{width:146px;height:36px;border-radius:10px;padding:0 10px}
@media (max-width:1099px){.lo-hd.ac{display:none}.ac .lo-nm small{display:block}.ac-k,.ac-a{display:none}.ac>.lo-co{width:auto;font-size:13px}}
@media (max-width:759px){.lo-top:has(.ac-d) .lo-r{display:contents}.lo-top:has(.ac-d) .lo-sel{margin-left:auto}.ac-d{order:2;width:100%}.ac-d .lo-i{flex:1;width:auto;min-width:0;height:44px}}
`;
