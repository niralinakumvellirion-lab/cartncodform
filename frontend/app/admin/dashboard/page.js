'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import DashboardHome from './DashboardHome';

function DashboardContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return <DashboardHome shop={shop} />;
}

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <DashboardContent />
    </Suspense>
  );
}
