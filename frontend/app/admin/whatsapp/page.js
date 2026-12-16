'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import WhatsAppScreen from '../screens/WhatsAppScreen';
import '@shopify/polaris/build/esm/styles.css';

function WhatsAppContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <WhatsAppScreen shop={shop} />
    </AppProvider>
  );
}

export default function WhatsAppPage() {
  return (
    <Suspense fallback={null}>
      <WhatsAppContent />
    </Suspense>
  );
}
