// One place for the company contact on the site (landing page, support, privacy, terms).
// The phone is for calls only: the number also runs on the WhatsApp Cloud API for the app's own messages and nobody
// reads WhatsApp chats sent to it, so it is never a wa.me link. Early access requests go by email.
export const PHONE = '+919898816322';
export const PHONE_DISPLAY = '+91 98988 16322';
export const PHONE_HREF = `tel:${PHONE}`;

export const SUPPORT_EMAIL = 'niralinakum.vellirion@gmail.com';

const ACCESS_SUBJECT = 'Early access for my Shopify store';
const ACCESS_BODY = 'Hi ShopiReachBoost team,\n\nI would like early access to the app for my Shopify store.\n\nStore link:\n';

export const ACCESS_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(ACCESS_SUBJECT)}&body=${encodeURIComponent(ACCESS_BODY)}`;
export const EMAIL_HREF = `mailto:${SUPPORT_EMAIL}`;

export function PhoneIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />
    </svg>
  );
}
