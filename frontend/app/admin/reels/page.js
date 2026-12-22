'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import ReelsScreen from '../screens/Reels';
import '@shopify/polaris/build/esm/styles.css';

function ReelsContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <ReelsScreen shop={shop} />
    </AppProvider>
  );
}

export default function ReelsPage() {
  return (
    <Suspense fallback={null}>
      <ReelsContent />
    </Suspense>
  );
}
