'use client';
import { Suspense, useEffect } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useRouter, useSearchParams } from 'next/navigation';
import DashboardScreen from '../DashboardScreen';
import '@shopify/polaris/build/esm/styles.css';

function DashboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const shop = searchParams.get('shop') || '';
  // Phase 171: the festival and WhatsApp popups open on the Dashboard. Old links to them here go there.
  const moved = !!searchParams.get('festival') || searchParams.get('open') === 'whatsapp';
  const query = searchParams.toString();
  useEffect(() => { if (moved) router.replace(`/admin/dashboard?${query}`); }, [moved, query]); // eslint-disable-line react-hooks/exhaustive-deps
  if (moved) return null;
  return (
    <AppProvider i18n={{}}>
      <DashboardScreen shop={shop} />
    </AppProvider>
  );
}

export default function DashboardDetailsPage() {
  return (
    <Suspense fallback={null}>
      <DashboardContent />
    </Suspense>
  );
}
