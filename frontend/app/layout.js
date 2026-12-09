import './globals.css';
import { headers } from 'next/headers';
import AdminHead from './components/AdminHead';
import { CLIENT_ID_HEADER, defaultClientId } from '../lib/appClientId';

export const metadata = {
  title: 'ShopiReachBoost AI',
  description:
    'Multi-store Shopify platform to recover abandoned carts and accept Cash on Delivery orders.',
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
