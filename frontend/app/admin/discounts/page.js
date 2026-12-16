'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import DiscountsScreen from '../screens/Discounts';
import '@shopify/polaris/build/esm/styles.css';

function DiscountsContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <DiscountsScreen shop={shop} />
    </AppProvider>
  );
}

export default function DiscountsPage() {
  return (
    <Suspense fallback={null}>
      <DiscountsContent />
    </Suspense>
  );
}
