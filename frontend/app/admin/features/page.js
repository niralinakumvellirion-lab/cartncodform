'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import Features from '../screens/Features';
import '@shopify/polaris/build/esm/styles.css';

// Phase F1: every feature in one place, with How it works and a link to its screen.
function FeaturesContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <Features shop={shop} search={searchParams.toString()} />
    </AppProvider>
  );
}

export default function FeaturesPage() {
  return (
    <Suspense fallback={null}>
      <FeaturesContent />
    </Suspense>
  );
}
