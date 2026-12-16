'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import StickyCartScreen from '../screens/StickyCart';
import '@shopify/polaris/build/esm/styles.css';

function StickyCartContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <StickyCartScreen shop={shop} />
    </AppProvider>
  );
}

export default function StickyCartPage() {
  return (
    <Suspense fallback={null}>
      <StickyCartContent />
    </Suspense>
  );
}
