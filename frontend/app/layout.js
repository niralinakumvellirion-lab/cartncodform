import './globals.css';
import { headers } from 'next/headers';
import AdminHead from './components/AdminHead';
import { CLIENT_ID_HEADER, defaultClientId } from '../lib/appClientId';

// Site-wide defaults; the home page (app/page.js) has no metadata of its own, so this is what Google
// and WhatsApp link previews show for shopireachboost.com. The preview image is app/opengraph-image.jsx.
// No canonical or og:url here: every page would inherit them and point at the home page.
const SITE_TITLE = 'ShopiReachBoost AI · COD form, offers and follow-ups for Shopify';
const SITE_DESCRIPTION =
  'One Shopify app for Indian D2C stores: a COD form with pincode checks, push and email follow-ups, quantity offers, a size finder and play-and-win games.';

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
