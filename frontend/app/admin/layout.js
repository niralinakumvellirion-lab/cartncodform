import SuspendedGate from './components/SuspendedGate';
import PlanGate from './components/PlanGate';

// The shopify-api-key meta, the App Bridge script and the Inter font now go in <head> from the root layout
// (app/components/AdminHead.js, phase 78 — Built for Shopify 3.1.1). The key is per store (phase 84a).
export default function AdminLayout({ children }) {
  return (
    <SuspendedGate>
      <PlanGate>{children}</PlanGate>
    </SuspendedGate>
  );
}
