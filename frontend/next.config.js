/** @type {import('next').NextConfig} */

const isProd = process.env.NODE_ENV === 'production';

// Backend origin for CSP connect-src (evaluated at build time).
const backendOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:4000').origin;
  } catch {
    return 'http://localhost:4000';
  }
})();

// 'unsafe-eval' only in non-production (React dev mode needs it).
const scriptSrc = isProd
  ? "'self' 'unsafe-inline' https://accounts.google.com/gsi/client"
  : "'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com/gsi/client";

const platformCSP = [
  `script-src ${scriptSrc}`,
  `frame-src https://accounts.google.com/gsi/`,
  `connect-src 'self' ${backendOrigin} https://accounts.google.com/gsi/`,
  `style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://fonts.googleapis.com`,
  `font-src https://fonts.gstatic.com`,
  `img-src 'self' data: https:`,
].join('; ');

// Merchant admin pages (folders in app/admin). Shopify opens app paths such as a plan's Redirect URL
// ("/plans", the welcome link after approving a plan) on the app's ORIGIN, not under application_url's
// /admin: https://app.shopireachboost.com/plans answered 404 in App Review. Those land on the real page.
const ADMIN_PAGES = [
  'activity', 'automation', 'cod', 'customers', 'dashboard', 'discounts', 'email-templates', 'messages', 'order-tracking',
  'pincode-checker', 'plans', 'queue', 'reviews', 'settings-page', 'size-finder', 'sticky-cart',
];
// The platform host rewrites every path to /platform (lib/hostRouting.js): no admin redirects there.
const PLATFORM_HOST = [{ type: 'host', value: 'admin.shopireachboost.com' }];

// Platform admin: security headers (no framing, no indexing).
const PLATFORM_HEADERS = [
  { key: 'X-Frame-Options',           value: 'DENY' },
  { key: 'Content-Security-Policy',    value: `frame-ancestors 'none'; ${platformCSP}` },
  { key: 'X-Content-Type-Options',     value: 'nosniff' },
  { key: 'Referrer-Policy',            value: 'no-referrer' },
  { key: 'Cache-Control',              value: 'no-store' },
  { key: 'X-Robots-Tag',               value: 'noindex, nofollow' },
];

const nextConfig = {
  reactStrictMode: true,
  // `next dev` writes to .next-dev, `next build` to .next: running a build (e.g. to check the code)
  // while the dev server is up no longer wipes the dev server's files (blank admin pages, 404 chunks).
  distDir: isProd ? '.next' : '.next-dev',
  // application_url ends in /admin. If Shopify joins a discount function's create/details path onto it
  // instead of replacing the path, the request arrives as /admin/admin/discounts: send it to the real page.
  // Next.js keeps the query string (shop, host, plan_handle, charge_id ...) on every redirect.
  async redirects() {
    return [
      { source: '/admin/admin/:path*', destination: '/admin/:path*', permanent: false },
      ...ADMIN_PAGES.map((page) => ({
        source: `/${page}/:path*`,
        destination: `/admin/${page}/:path*`,
        permanent: false,
        missing: PLATFORM_HOST,
      })),
    ];
  },
  // Local testing only (`next dev`): forward /api/* to the backend on this computer, so one HTTPS
  // tunnel (ngrok → port 3030) serves both the admin and the API. Chrome blocks an https page
  // (admin.shopify.com) from framing or calling http://localhost directly. Production is unchanged.
  async rewrites() {
    if (isProd) return [];
    const devBackend = process.env.DEV_BACKEND_ORIGIN || 'http://localhost:4000';
    return [
      { source: '/api/:path*', destination: `${devBackend}/api/:path*` },
      // Storefront app proxy (shop.com/apps/cartncodform/* → tunnel → here → backend).
      { source: '/apps/:path*', destination: `${devBackend}/apps/:path*` },
    ];
  },

  async headers() {
    return [
      // ── Existing: Shopify embedded admin CSP ─────────────────────────────
      {
        source: '/admin/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors https://admin.shopify.com https://*.myshopify.com",
          },
        ],
      },

      // ── Platform admin: security headers (no framing, no indexing) ───────
      // /platform/* as requested (local dev, where every host serves it).
      { source: '/platform/:path*', headers: PLATFORM_HEADERS },
      // admin.shopireachboost.com: middleware rewrites /login → /platform/login, but `source` is matched
      // against the URL as requested, so the rule above never applies there. Match the host instead.
      // Not '/:path*': Next.js matches sources strictly, and '/:path*' misses '/'. Skips /_next/static/,
      // whose immutable Cache-Control the no-store above would replace (JS/CSS can't be framed anyway).
      // Last, so its CSP wins over the /admin rule on that host (those paths are 404 there anyway).
      { source: '/((?!_next/static/).*)', has: PLATFORM_HOST, headers: PLATFORM_HEADERS },
    ];
  },
};

module.exports = nextConfig;
