'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import PlayWinScreen from '../screens/PlayWin';
import '@shopify/polaris/build/esm/styles.css';

function PlayWinContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <PlayWinScreen shop={shop} />
    </AppProvider>
  );
}

export default function PlayWinPage() {
  return (
    <Suspense fallback={null}>
      <PlayWinContent />
    </Suspense>
  );
}
