'use client';

import { useEffect, useState } from 'react';
import { apiGet } from '../../../lib/api';
import { Empty, Loading, Note, Section, Seg } from '../look';

import { money } from '../components/money';

export { money };

/** 'YYYY-MM' of this month (offset 0) or last month (offset -1), UTC — matches the backend. */
export function monthKey(offset = 0, now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Orders our messages brought back this month (or last), split by message, compared with the month before, next to
 * what the plan costs. Data from GET /api/money/:shop?month=YYYY-MM.
 */
export default function MoneyCard({ shop }) {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    setData(null);
    setError('');
    apiGet(`/api/money/${encodeURIComponent(shop)}?month=${monthKey(offset)}`)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not load the money earned'); });
    return () => { cancelled = true; };
  }, [shop, offset]);

  const top = data && data.byFeature.length ? data.byFeature[0].revenue : 0;
  const up = data && data.changePct != null && data.changePct >= 0;
  const plural = (n, w) => `${w}${n === 1 ? '' : 's'}`;

  return (
    <Section title="Sales our messages brought" aria-label="Money earned" right={<Seg label="Month" value={offset} list={[[0, 'This month'], [-1, 'Last month']]} onChange={setOffset} />}>
      {error ? <Note bad>{error}</Note> : !data ? <Loading /> : (
        <>
          <div className="dd-m">
            <b data-testid="money-total">{money(data.total, data.currency)}</b>
            {data.changePct ? <span className={`lo-ch ${up ? 'is-ok' : 'is-bad'}`} data-testid="money-change">{up ? '↑' : '↓'} {Math.abs(data.changePct)}% vs last month</span> : null}
            <p>from <b>{data.orders}</b> {plural(data.orders, 'order')} · {data.sent} {plural(data.sent, 'message')} sent</p>
          </div>
          {data.byFeature.length ? (
            <ul aria-label="Money by feature">
              {data.byFeature.map((f) => (
                <li className="lo-rw" key={f.key} style={{ padding: 0 }}>
                  <span className="lo-nm">{f.label}</span>
                  <span className="dd-b" aria-hidden="true"><i style={{ width: `${top > 0 ? Math.max(4, Math.round((f.revenue / top) * 100)) : 0}%` }} /></span>
                  <span className="lo-vl" style={{ minWidth: 92, textAlign: 'right' }}>{money(f.revenue, data.currency)}</span>
                  <span className="lo-co is-r" style={{ minWidth: 72 }}>{f.orders} {plural(f.orders, 'order')}</span>
                </li>
              ))}
            </ul>
          ) : <Empty title={`No tracked sales yet ${offset === 0 ? 'this month' : 'last month'}`}>When a shopper buys after one of our messages, it shows here.</Empty>}
          <p className="dd-m" style={{ paddingTop: 16, paddingBottom: 0 }}>
            <span>Your plan: <b>{data.plan.name}</b>{data.plan.price > 0 ? ` · ${money(data.plan.price, data.plan.currency)}/month` : ''}</span>
            {data.returnMultiple != null ? <span className="lo-ch is-ok" data-testid="money-roi">≈ {data.returnMultiple}× what you pay</span> : null}
          </p>
        </>
      )}
    </Section>
  );
}
