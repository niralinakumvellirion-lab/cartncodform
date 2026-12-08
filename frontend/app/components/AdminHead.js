'use client';

import { useSelectedLayoutSegment } from 'next/navigation';

/**
 * Phase 78 (Built for Shopify 3.1.1) — the App Bridge script must be in the <head> of every admin document,
 * as the first script and not async/defer. Rendered from the root layout's <head> only under /admin, so the
 * marketing site and the platform pages don't load App Bridge. The tags are in the server HTML.
 * `clientId` comes from the root layout (per store: early-access stores run their own app, phase 84a).
 */
export default function AdminHead({ clientId }) {
  const segment = useSelectedLayoutSegment();
  if (segment !== 'admin') return null;
  return (
    <>
      <meta name="shopify-api-key" content={clientId || process.env.NEXT_PUBLIC_SHOPIFY_CLIENT_ID || ''} />
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" />
      <link rel="preconnect" href="https://cdn.shopify.com" />
      <link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css" />
    </>
  );
}
