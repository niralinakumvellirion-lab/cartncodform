'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Plans from '../screens/Plans';

function PlansContent() {
  const searchParams = useSearchParams();
  return <Plans shop={searchParams.get('shop') || ''} />;
}

export default function PlansPage() {
  return (
    <Suspense fallback={null}>
      <PlansContent />
    </Suspense>
  );
}
