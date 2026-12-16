import { Suspense } from 'react';
import SuspendedGate from './components/SuspendedGate';
import PlanGate from './components/PlanGate';
import AdminNav from './components/AdminNav';

// The shopify-api-key meta, the App Bridge script and the Inter font now go in <head> from the root layout
// (app/components/AdminHead.js, phase 78 — Built for Shopify 3.1.1). The key is per store (phase 84a).
// Phase 110: one 6-group menu + group tabs for every admin page (components/AdminNav.jsx).
export default function AdminLayout({ children }) {
  return (
    <SuspendedGate>
      <PlanGate>
        <Suspense fallback={null}><AdminNav /></Suspense>
        {children}
      </PlanGate>
    </SuspendedGate>
  );
}
