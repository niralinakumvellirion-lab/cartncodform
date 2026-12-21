import LegalLayout from '../components/landing/LegalLayout';
import { EMAIL_HREF } from '../components/landing/contact';

export const metadata = {
  title: 'Security — ShopiReachBoost AI',
  description: 'How ShopiReachBoost AI protects your store, your shoppers and your WhatsApp account.',
};

// Each line is backed by code on main (checked 2026-12-21). Add nothing here that the code does not do.
export const SECURITY_FACTS = [
  // routes/webhooks.js (X-Shopify-Hmac-Sha256), routes/whatsappWebhook.js (timingSafeEqual)
  ['Signed webhooks', 'Every webhook from Shopify and Meta is checked against its signature before we act on it.'],
  // middleware/requireOwner.js, requireStoreOwner: every /api route, scoped by shop
  ['Shopify sign-in', 'Every admin screen and API call needs a Shopify session token for your store. No store can read another store’s data.'],
  // Shopify Dev Dashboard IP allowlist, enforced 2026-12-18
  ['Locked Admin API', 'Shopify accepts our calls to your store only from our servers’ IP addresses.'],
  // models/WhatsAppAccount.js accessTokenEnc, utils/appCredentials.js aes-256-gcm
  ['Encrypted WhatsApp key', 'Your WhatsApp access token is stored encrypted (AES-256-GCM) and never sent back to the browser.'],
  // services/advanceCheckout.js (AR9): advance paid at Shopify checkout
  ['No card details', 'Advance payments happen on Shopify checkout with your own payment gateway. We never see card details.'],
  // services/whatsappSender.js opt-in and opt-out gates, routes/whatsappWebhook.js STOP
  ['Shopper consent', 'WhatsApp messages go only to shoppers who ticked the box, and a STOP reply stops them.'],
  // rule in CLAUDE.md; no console call logs a shopper's name, email or phone
  ['Clean logs', 'Our server logs leave out shoppers’ names, emails and phone numbers.'],
  // routes/webhooks.js: customers/data_request, customers/redact, shop/redact (SHOP_REDACT_MODELS)
  ['Privacy requests', 'We answer Shopify’s privacy requests, and wipe your store’s data 48 hours after you uninstall. We keep only billing and audit records.'],
];

export default function SecurityPage() {
  return (
    <LegalLayout>
      <article>
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 mb-8">Security</h1>
        <ul className="divide-y divide-stone-200 border-y border-stone-200">
          {SECURITY_FACTS.map(([title, text]) => (
            <li key={title} className="py-4 sm:grid sm:grid-cols-[200px_1fr] sm:gap-6">
              <h2 className="text-[15px] font-semibold text-gray-900">{title}</h2>
              <p className="mt-1 text-[15px] leading-relaxed text-gray-600 sm:mt-0">{text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-[15px] text-gray-600">
          Found a problem? <a href={EMAIL_HREF} className="font-medium text-gray-900 underline underline-offset-2">Email us</a>.
        </p>
      </article>
    </LegalLayout>
  );
}
