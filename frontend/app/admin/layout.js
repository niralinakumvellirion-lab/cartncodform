import { headers } from 'next/headers';
import { CLIENT_ID_HEADER, defaultClientId } from '../../lib/appClientId';
import SuspendedGate from './components/SuspendedGate';
import PlanGate from './components/PlanGate';

export default function AdminLayout({ children }) {
  // Set by middleware.js from ?shop= (early-access stores run their own app); else the main app's key.
  const clientId = headers().get(CLIENT_ID_HEADER) || defaultClientId();
  return (
    <>
      <meta
        name="shopify-api-key"
        content={clientId}
      />
      {/* Shopify App Bridge v4 loads specifically inside embedded admin context */}
      <script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" />
      <SuspendedGate>
        <PlanGate>{children}</PlanGate>
      </SuspendedGate>
    </>
  );
}
