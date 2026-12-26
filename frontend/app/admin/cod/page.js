'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import CodScreen from '../screens/CodHome';

function CodContent() {
  const searchParams = useSearchParams();
  return <CodScreen shop={searchParams.get('shop') || ''} />;
}

export default function CodPage() {
  return (
    <Suspense fallback={null}>
      <CodContent />
    </Suspense>
  );
}
