'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import InsightsScreen from '../screens/Insights';
import '@shopify/polaris/build/esm/styles.css';

function InsightsContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <InsightsScreen shop={shop} />
    </AppProvider>
  );
}

export default function InsightsPage() {
  return (
    <Suspense fallback={null}>
      <InsightsContent />
    </Suspense>
  );
}
