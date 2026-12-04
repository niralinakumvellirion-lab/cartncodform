'use client';

import { useSelectedLayoutSegment } from 'next/navigation';

/**
 * Phase 78 (Built for Shopify 3.1.1) — the App Bridge script must be in the <head> of every admin document,
 * as the first script and not async/defer. Rendered from the root layout's <head> only under /admin, so the
 * marketing site and the platform pages don't load App Bridge. The segment is known while the page is built,
 * so the tags are in the server HTML and pages stay static.
 */
export default function AdminHead() {
  const segment = useSelectedLayoutSegment();
  if (segment !== 'admin') return null;
  return (
    <>
      <meta name="shopify-api-key" content={process.env.NEXT_PUBLIC_SHOPIFY_CLIENT_ID || ''} />
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" />
      <link rel="preconnect" href="https://cdn.shopify.com" />
      <link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css" />
    </>
  );
}
