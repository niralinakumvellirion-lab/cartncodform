'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import PincodeCheckerScreen from '../screens/PincodeChecker';
import '@shopify/polaris/build/esm/styles.css';

function PincodeCheckerContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <PincodeCheckerScreen shop={shop} />
    </AppProvider>
  );
}

export default function PincodeCheckerPage() {
  return (
    <Suspense fallback={null}>
      <PincodeCheckerContent />
    </Suspense>
  );
}
