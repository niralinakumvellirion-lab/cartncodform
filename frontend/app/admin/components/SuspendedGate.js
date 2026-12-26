'use client';

import { useState, useEffect, useRef } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { displayFont, landingFont } from '../../components/landing/font';

// No support email exists in the codebase. This constant is the single place
// to update it when a real address is confirmed.
// The domain matches notifications@shopireachboost.com already in use.
const SUPPORT_EMAIL = 'support@shopireachboost.com';

export default function SuspendedGate({ children }) {
  const [suspended, setSuspended] = useState(false);
  const [paymentDue, setPaymentDue] = useState(false);
  const headingRef = useRef(null);

  useEffect(() => {
    function onSuspended(e) {
      setPaymentDue(e?.detail?.reason === 'payment_due');
      setSuspended(true);
    }
    window.addEventListener('ccf:store-suspended', onSuspended);
    return () => window.removeEventListener('ccf:store-suspended', onSuspended);
  }, []);

  // Move focus to the heading when the paused page appears so screen readers
  // announce the role="alert" immediately.
  useEffect(() => {
    if (suspended && headingRef.current) {
      headingRef.current.focus();
    }
  }, [suspended]);

  if (!suspended) {
    // No extra wrapper — renders children exactly as the layout did before.
    return <>{children}</>;
  }

  return (
    <main className={`lo sg ${landingFont.className} ${displayFont.variable}`}>
      <InlineStyle css={CSS} />
      <img src="/logo.png" alt="ShopiReachBoost AI" width="48" height="48" />
      <section>
        <div role="alert"><h1 ref={headingRef} tabIndex={-1}>{paymentDue ? 'Your free trial has ended' : 'Your account is paused'}</h1></div>
        <p>
          {paymentDue
            ? 'Sending is stopped until your plan is paid. Your settings, subscribers and data are safe, and your shop, checkout and cash-on-delivery form keep working.'
            : 'Sending is stopped for your store while it is paused. Your shop, checkout and cash-on-delivery form are not affected.'}
        </p>
        <p>{paymentDue ? 'Pay for your plan with the ShopiReachBoost team and we turn it back on straight away.' : 'To turn it back on, contact support.'}</p>
        <footer>
          <button type="button" className="lo-btn is-l" onClick={() => window.location.reload()}>Check again</button>
          <a className="lo-btn" href={`mailto:${SUPPORT_EMAIL}`}>{paymentDue ? 'Contact us to pay' : 'Contact support'}</a>
        </footer>
      </section>
    </main>
  );
}

const CSS = `
.lo.sg{display:flex;flex-direction:column;align-items:center;min-height:100dvh;padding:24px 16px}.sg img{border-radius:12px}
.sg section{width:100%;max-width:460px;margin:auto 0;padding:28px;border-radius:22px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 26px 40px -14px rgba(28,25,23,.12)}
.sg h1{font-family:var(--disp);font-weight:600;font-size:24px;line-height:30px;letter-spacing:-.03em;color:#0B0B12;outline:0}.sg p{margin-top:12px;font-size:15px;line-height:23px;color:#57534E}
.sg footer{display:flex;justify-content:space-between;gap:8px;margin-top:26px}
`;
