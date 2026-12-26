'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ReelsScreen from '../screens/Reels';

function ReelsContent() {
  const searchParams = useSearchParams();
  return <ReelsScreen shop={searchParams.get('shop') || ''} />;
}

export default function ReelsPage() {
  return (
    <Suspense fallback={null}>
      <ReelsContent />
    </Suspense>
  );
}
