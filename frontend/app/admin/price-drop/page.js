'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import BackInStockScreen from '../screens/BackInStock';
import '@shopify/polaris/build/esm/styles.css';

function PriceDropContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <BackInStockScreen shop={shop} kind="price" />
    </AppProvider>
  );
}

export default function PriceDropPage() {
  return (
    <Suspense fallback={null}>
      <PriceDropContent />
    </Suspense>
  );
}
