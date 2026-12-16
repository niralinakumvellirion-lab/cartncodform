'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import AutomationScreen from './AutomationScreen';
import '@shopify/polaris/build/esm/styles.css';

function AutomationContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <AutomationScreen shop={shop} />
    </AppProvider>
  );
}

export default function AutomationPage() {
  return (
    <Suspense fallback={null}>
      <AutomationContent />
    </Suspense>
  );
}
