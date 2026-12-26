'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ActivityScreen from './ActivityScreen';

function ActivityContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  // Set by the Dashboard's attributed-activity tiles (navigate(`/admin/
  // activity?type=${key}&from=...&to=...`)) — ActivityScreen seeds its
  // own filter state from these instead of always defaulting to "all
  // types, last 7 days".
  const type = searchParams.get('type') || '';
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  return <ActivityScreen shop={shop} initialType={type} initialFrom={from} initialTo={to} />;
}

export default function ActivityPage() {
  return (
    <Suspense fallback={null}>
      <ActivityContent />
    </Suspense>
  );
}
