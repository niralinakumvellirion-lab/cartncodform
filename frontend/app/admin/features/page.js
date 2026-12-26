'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Features from '../screens/Features';

// Phase F1: every feature in one place, with how it works and a link to its page.
function FeaturesContent() {
  const searchParams = useSearchParams();
  return <Features shop={searchParams.get('shop') || ''} search={searchParams.toString()} />;
}

export default function FeaturesPage() {
  return (
    <Suspense fallback={null}>
      <FeaturesContent />
    </Suspense>
  );
}
