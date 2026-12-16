'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import QueueScreen from './QueueScreen';
import '@shopify/polaris/build/esm/styles.css';

function QueueContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <QueueScreen shop={shop} />
    </AppProvider>
  );
}

export default function QueuePage() {
  return (
    <Suspense fallback={null}>
      <QueueContent />
    </Suspense>
  );
}
