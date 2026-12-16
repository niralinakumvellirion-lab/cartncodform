'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams } from 'next/navigation';
import SettingsScreen from '../screens/Settings';
import '@shopify/polaris/build/esm/styles.css';

function PopupContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return (
    <AppProvider i18n={{}}>
      <SettingsScreen shop={shop} mode="popup" />
    </AppProvider>
  );
}

export default function PopupPage() {
  return (
    <Suspense fallback={null}>
      <PopupContent />
    </Suspense>
  );
}
