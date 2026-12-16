'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import BackInStockScreen from '../screens/BackInStock';
import '@shopify/polaris/build/esm/styles.css';

function BackInStockContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <BackInStockScreen shop={shop} />
    </AppProvider>
  );
}

export default function BackInStockPage() {
  return (
    <Suspense fallback={null}>
      <BackInStockContent />
    </Suspense>
  );
}
