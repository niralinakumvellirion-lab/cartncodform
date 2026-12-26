'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import WhatsAppScreen from '../screens/WhatsAppScreen';

function WhatsAppContent() {
  const searchParams = useSearchParams();
  return <WhatsAppScreen shop={searchParams.get('shop') || ''} />;
}

export default function WhatsAppPage() {
  return (
    <Suspense fallback={null}>
      <WhatsAppContent />
    </Suspense>
  );
}
