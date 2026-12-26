'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import SettingsScreen from '../screens/Settings';

function SettingsContent() {
  const searchParams = useSearchParams();
  const shop = searchParams.get('shop') || '';
  return <SettingsScreen shop={shop} />;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsContent />
    </Suspense>
  );
}
