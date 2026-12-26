'use client';
import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import DashboardScreen from '../DashboardScreen';

function DashboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const shop = searchParams.get('shop') || '';
  // Phase 171: the festival and WhatsApp popups open on the Dashboard. Old links to them here go there.
  const moved = !!searchParams.get('festival') || searchParams.get('open') === 'whatsapp';
  const query = searchParams.toString();
  useEffect(() => { if (moved) router.replace(`/admin/dashboard?${query}`); }, [moved, query]); // eslint-disable-line react-hooks/exhaustive-deps
  if (moved) return null;
  return <DashboardScreen shop={shop} />;
}

export default function DashboardDetailsPage() {
  return (
    <Suspense fallback={null}>
      <DashboardContent />
    </Suspense>
  );
}
