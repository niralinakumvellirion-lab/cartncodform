import SuspendedGate from './components/SuspendedGate';
import PlanGate from './components/PlanGate';

export default function AdminLayout({ children }) {
  return (
    <>
      <meta
        name="shopify-api-key"
        content={process.env.NEXT_PUBLIC_SHOPIFY_CLIENT_ID || ''}
      />
      {/* Inter, the Shopify admin font (variable 100–900). Without it Windows falls back to Segoe UI and draws
          the Polaris heading weight 650 as full bold. Stylesheet documented by Polaris; phase 75. */}
      <link rel="preconnect" href="https://cdn.shopify.com" />
      <link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css" />
      {/* Shopify App Bridge v4 loads specifically inside embedded admin context */}
      <script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" />
      <SuspendedGate>
        <PlanGate>{children}</PlanGate>
      </SuspendedGate>
    </>
  );
}
