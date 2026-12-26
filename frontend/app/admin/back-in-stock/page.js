'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import BackInStockScreen from '../screens/BackInStock';

function BackInStockContent() {
  const searchParams = useSearchParams();
  return <BackInStockScreen shop={searchParams.get('shop') || ''} />;
}

export default function BackInStockPage() {
  return (
    <Suspense fallback={null}>
      <BackInStockContent />
    </Suspense>
  );
}
