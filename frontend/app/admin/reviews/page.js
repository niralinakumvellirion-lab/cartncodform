'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ReviewsScreen from '../screens/ReviewsHome';

function ReviewsContent() {
  const searchParams = useSearchParams();
  return <ReviewsScreen shop={searchParams.get('shop') || ''} />;
}

export default function ReviewsPage() {
  return (
    <Suspense fallback={null}>
      <ReviewsContent />
    </Suspense>
  );
}
