'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import PlayWinScreen from '../screens/PlayWin';

function PlayWinContent() {
  const searchParams = useSearchParams();
  return <PlayWinScreen shop={searchParams.get('shop') || ''} />;
}

export default function PlayWinPage() {
  return (
    <Suspense fallback={null}>
      <PlayWinContent />
    </Suspense>
  );
}
