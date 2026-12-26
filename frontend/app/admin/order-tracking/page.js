'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import OrderTrackingScreen from '../screens/OrderTracking';

function OrderTrackingContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return <OrderTrackingScreen shop={shop} />;
}

export default function OrderTrackingPage() {
  return (
    <Suspense fallback={null}>
      <OrderTrackingContent />
    </Suspense>
  );
}
