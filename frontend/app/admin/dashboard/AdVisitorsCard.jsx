'use client';

import { useEffect, useState } from 'react';
import { apiGet } from '../../../lib/api';
import { Empty, Loading, Note, Numbers, Section, Seg } from '../look';

/**
 * Phase 100 — "From ads": shoppers whose first visit came from an ad (utm paid
 * medium, fbclid or gclid), how many we can reach again and how many unlocked
 * a price. Data from GET /api/dashboard/:shop/ad-visitors.
 */
export default function AdVisitorsCard({ shop }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    setData(null);
    setError('');
    const to = new Date();
    const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
    apiGet(`/api/dashboard/${encodeURIComponent(shop)}/ad-visitors?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not load ad visitors'); });
    return () => { cancelled = true; };
  }, [shop, days]);

  const pct = (n) => Math.round((n / data.visitors) * 100);

  return (
    <Section title="Shoppers from your ads" aria-label="From ads" right={<Seg label="Range" value={days} list={[[7, 'Last 7 days'], [30, 'Last 30 days']]} onChange={setDays} />}>
      {error ? <Note bad>{error}</Note> : !data ? <Loading /> : !data.visitors ? (
        <Empty title="No shoppers from ads yet">They show here when someone opens your store from a Facebook, Instagram or Google ad.</Empty>
      ) : (
        <Numbers items={[
          { name: 'Came from ads', value: <span data-testid="ads-visitors">{data.visitors}</span> },
          { name: `You can reach again (${pct(data.reachable)}%)`, value: <span data-testid="ads-reachable">{data.reachable}</span> },
          { name: `Unlocked a price (${pct(data.unlocked)}%)`, value: <span data-testid="ads-unlocked">{data.unlocked}</span> },
        ]} />
      )}
    </Section>
  );
}
