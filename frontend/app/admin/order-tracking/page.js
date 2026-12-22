'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import OrderTrackingScreen from '../screens/OrderTracking';
import '@shopify/polaris/build/esm/styles.css';

function OrderTrackingContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <OrderTrackingScreen shop={shop} />
    </AppProvider>
  );
}

export default function OrderTrackingPage() {
  return (
    <Suspense fallback={null}>
      <OrderTrackingContent />
    </Suspense>
  );
}
