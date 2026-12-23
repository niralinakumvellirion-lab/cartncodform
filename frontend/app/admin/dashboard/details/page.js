'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import DashboardScreen from '../DashboardScreen';
import '@shopify/polaris/build/esm/styles.css';

function DashboardContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <DashboardScreen shop={shop} />
    </AppProvider>
  );
}

export default function DashboardDetailsPage() {
  return (
    <Suspense fallback={null}>
      <DashboardContent />
    </Suspense>
  );
}
