'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import SizeFinderScreen from '../screens/SizeFinder';
import '@shopify/polaris/build/esm/styles.css';

function SizeFinderContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <SizeFinderScreen shop={shop} />
    </AppProvider>
  );
}

export default function SizeFinderPage() {
  return (
    <Suspense fallback={null}>
      <SizeFinderContent />
    </Suspense>
  );
}
