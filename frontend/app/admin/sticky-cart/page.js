'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import StickyCartScreen from '../screens/StickyCart';

function StickyCartContent() {
  const searchParams = useSearchParams();
  return <StickyCartScreen shop={searchParams.get('shop') || ''} />;
}

export default function StickyCartPage() {
  return (
    <Suspense fallback={null}>
      <StickyCartContent />
    </Suspense>
  );
}
