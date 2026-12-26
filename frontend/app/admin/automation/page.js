'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import AutomationScreen from './AutomationScreen';

function AutomationContent() {
  return <AutomationScreen shop={useSearchParams().get('shop') || ''} />;
}

export default function AutomationPage() {
  return (
    <Suspense fallback={null}>
      <AutomationContent />
    </Suspense>
  );
}
