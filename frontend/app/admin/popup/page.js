'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import SettingsScreen from '../screens/Settings';

function PopupContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return <SettingsScreen shop={shop} mode="popup" />;
}

export default function PopupPage() {
  return (
    <Suspense fallback={null}>
      <PopupContent />
    </Suspense>
  );
}
