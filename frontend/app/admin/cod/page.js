'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import CodScreen from '../screens/CodHome';
import '@shopify/polaris/build/esm/styles.css';

function CodContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <CodScreen shop={shop} />
    </AppProvider>
  );
}

export default function CodPage() {
  return (
    <Suspense fallback={null}>
      <CodContent />
    </Suspense>
  );
}
