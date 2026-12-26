'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import DiscountsScreen from '../screens/Discounts';

function DiscountsContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return <DiscountsScreen shop={shop} />;
}

export default function DiscountsPage() {
  return (
    <Suspense fallback={null}>
      <DiscountsContent />
    </Suspense>
  );
}
