'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import BackInStockScreen from '../screens/BackInStock';

function PriceDropContent() {
  const searchParams = useSearchParams();
  return <BackInStockScreen shop={searchParams.get('shop') || ''} kind="price" />;
}

export default function PriceDropPage() {
  return (
    <Suspense fallback={null}>
      <PriceDropContent />
    </Suspense>
  );
}
