'use client';

import { useEffect, useState } from 'react';
import { signinReplyFromQuery } from '../admin/lib/whatsappEmbeddedSignup';

const box = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', maxWidth: 420, margin: '64px auto', padding: '0 20px', color: '#303030', fontSize: 15, lineHeight: 1.5 };

/** Hands Meta's reply to the WhatsApp page that opened this window (our own origin only), then closes. */
export default function SigninReply() {
  const [note, setNote] = useState('Finishing the WhatsApp connection…');

  useEffect(() => {
    const reply = signinReplyFromQuery(window.location.search);
    // The code must not stay in the address bar or the history.
    window.history.replaceState(null, '', window.location.pathname);
    if (!reply) {
      setNote('This page only works from the Connect WhatsApp button. Go back to Messages, WhatsApp in your Shopify admin.');
      return;
    }
    let opener = null;
    try {
      opener = window.opener;
    } catch {
      opener = null;
    }
    if (!opener) {
      setNote('We could not reach your Shopify admin from this window. Close it, then click Connect WhatsApp again.');
      return;
    }
    opener.postMessage(reply, window.location.origin);
    setNote('Done. You can close this window.');
    window.close();
  }, []);

  return (
    <main style={box}>
      <p>{note}</p>
    </main>
  );
}
