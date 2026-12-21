import './globals.css';
import { headers } from 'next/headers';
import AdminHead from './components/AdminHead';
import { CLIENT_ID_HEADER, defaultClientId } from '../lib/appClientId';
import { LIVE_APPS, META_RATE, TYPICAL_RATE, PRICE_MONTHLY, inr } from './components/landing/content';

// Site-wide defaults; the home page (app/page.js) has no metadata of its own, so this is what Google
// and WhatsApp link previews show for shopireachboost.com. The preview image is app/opengraph-image.jsx.
// No canonical or og:url here: every page would inherit them and point at the home page.
const SITE_TITLE = `ShopiReachBoost AI · ${LIVE_APPS.length} Shopify apps, one subscription`;
const SITE_DESCRIPTION = `COD form, partial COD, offers, size finder, reviews and tracking for Indian Shopify stores. WhatsApp ₹${META_RATE.utility}, others up to ${inr(TYPICAL_RATE.utility[1], 2)}. Early access ${inr(PRICE_MONTHLY)}/month.`;

export const metadata = {
  metadataBase: new URL('https://www.shopireachboost.com'),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: 'ShopiReachBoost AI',
    locale: 'en_IN',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  icons: {
    icon: [{ url: '/favicon.ico', sizes: 'any' }, { url: '/logo.png', type: 'image/png' }],
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }) {
  // App Bridge key of the store opening the admin: set by middleware.js from ?shop= (early-access stores run
  // their own app, phase 84a); else the main app's key. Only used by AdminHead on /admin pages.
  const clientId = headers().get(CLIENT_ID_HEADER) || defaultClientId();
  return (
    <html lang="en">
      {/* Phase 78: App Bridge first in <head> on /admin pages only. */}
      <head>
        <AdminHead clientId={clientId} />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
