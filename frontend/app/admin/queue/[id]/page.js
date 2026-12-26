'use client';
import { Suspense } from 'react';
import { useSearchParams, useParams } from 'next/navigation';
import FestivalDetailScreen from '../../screens/FestivalDetail';

function FestivalDetailContent() {
  const searchParams = useSearchParams();
  const params = useParams();
  const shop = searchParams.get('shop') || '';
  const id = params?.id ? decodeURIComponent(String(params.id)) : '';
  return <FestivalDetailScreen shop={shop} festivalId={id} />;
}

export default function FestivalDetailPage() {
  return (
    <Suspense fallback={null}>
      <FestivalDetailContent />
    </Suspense>
  );
}
