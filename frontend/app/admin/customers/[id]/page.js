'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import { useSearchParams, useParams } from 'next/navigation';
import CustomerDetailScreen from '../../screens/CustomerDetail';
import '@shopify/polaris/build/esm/styles.css';

function CustomerDetailContent() {
  const searchParams = useSearchParams();
  const params = useParams();
  const shop = searchParams.get('shop') || '';
  const id = params?.id ? decodeURIComponent(String(params.id)) : '';
  // Where the merchant came from, so the back link can return them there
  // instead of always going to /admin/customers — currently only
  // FestivalDetail.jsx sets these (from=queue&fid=<festivalId>); absent
  // for every other entry point (the customers list, etc.), which keeps
  // today's "← Back to customers" behaviour unchanged.
  const from = searchParams.get('from') || '';
  const fid = searchParams.get('fid') || '';
  return (
    <AppProvider i18n={{}}>
      <CustomerDetailScreen shop={shop} profileId={id} from={from} fid={fid} />
    </AppProvider>
  );
}

export default function CustomerDetailPage() {
  return (
    <Suspense fallback={null}>
      <CustomerDetailContent />
    </Suspense>
  );
}
