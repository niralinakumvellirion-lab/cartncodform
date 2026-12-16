import SigninReply from './SigninReply';

// Phase W4: where Meta's Connect WhatsApp sign-in window returns (Embedded Signup redirect_uri). It hands
// the code back to the WhatsApp page that opened the window and closes. Listed exactly in the Meta app's
// Valid OAuth Redirect URIs. No third-party scripts here: the address carries the sign-in code.
export const metadata = {
  title: 'Connecting WhatsApp · ShopiReachBoost AI',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function WhatsAppConnectedPage() {
  return <SigninReply />;
}
