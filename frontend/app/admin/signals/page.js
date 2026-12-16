'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import WhatToActOnScreen from '../screens/WhatToActOn';
import '@shopify/polaris/build/esm/styles.css';

function SignalsContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <WhatToActOnScreen shop={shop} />
    </AppProvider>
  );
}

export default function SignalsPage() {
  return (
    <Suspense fallback={null}>
      <SignalsContent />
    </Suspense>
  );
}
