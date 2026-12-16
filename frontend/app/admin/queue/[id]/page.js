'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams, useParams } from 'next/navigation';
import FestivalDetailScreen from '../../screens/FestivalDetail';
import '@shopify/polaris/build/esm/styles.css';

function FestivalDetailContent() {
  const searchParams = useSearchParams();
  const params = useParams();
  const shop = searchParams.get('shop') || '';
  const id = params?.id ? decodeURIComponent(String(params.id)) : '';
  return (
    <AppProvider i18n={{}}>
      <FestivalDetailScreen shop={shop} festivalId={id} />
    </AppProvider>
  );
}

export default function FestivalDetailPage() {
  return (
    <Suspense fallback={null}>
      <FestivalDetailContent />
    </Suspense>
  );
}
