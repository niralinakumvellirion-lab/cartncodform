'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import SizeFinderScreen from '../screens/SizeFinder';

function SizeFinderContent() {
  const searchParams = useSearchParams();
  return <SizeFinderScreen shop={searchParams.get('shop') || ''} />;
}

export default function SizeFinderPage() {
  return (
    <Suspense fallback={null}>
      <SizeFinderContent />
    </Suspense>
  );
}
