import './globals.css';
import AdminHead from './components/AdminHead';

export const metadata = {
  title: 'ShopiReachBoost AI',
  description:
    'Multi-store Shopify platform to recover abandoned carts and accept Cash on Delivery orders.',
  icons: {
    icon: '/favicon.svg',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      {/* Phase 78: App Bridge first in <head> on /admin pages only. */}
      <head>
        <AdminHead />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
