'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import PincodeCheckerScreen from '../screens/PincodeChecker';

function PincodeCheckerContent() {
  const searchParams = useSearchParams();
  return <PincodeCheckerScreen shop={searchParams.get('shop') || ''} />;
}

export default function PincodeCheckerPage() {
  return (
    <Suspense fallback={null}>
      <PincodeCheckerContent />
    </Suspense>
  );
}
