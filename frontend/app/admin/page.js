'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

/**
 * /admin opens the Dashboard. A new store gets its welcome and setup steps there (dashboard/FirstVisit.jsx,
 * phase 157), so there is one first screen. Shop, host and any other params are kept.
 */
function AdminHomeContent() {
  const router = useRouter();
  const shop = useSearchParams().get('shop') || '';

  useEffect(() => {
    router.replace(`/admin/dashboard${window.location.search || `?shop=${encodeURIComponent(shop)}`}`);
  }, []);

  return null;
}

export default function AdminHome() {
  return (
    <Suspense fallback={null}>
      <AdminHomeContent />
    </Suspense>
  );
}
