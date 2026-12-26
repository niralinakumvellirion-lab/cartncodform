'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import QueueScreen from './QueueScreen';

function QueueContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return <QueueScreen shop={shop} />;
}

export default function QueuePage() {
  return (
    <Suspense fallback={null}>
      <QueueContent />
    </Suspense>
  );
}
