'use client';

import React, { useEffect, useRef, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { displayFont, landingFont } from '../../components/landing/font';
import { planFeatures, priceLabel } from '../screens/Plans';

/**
 * The plan screen (phase 161): the one plan, before the app opens, for a store that has no plan. The button opens
 * Shopify's plan page, where Shopify takes the payment. PlanGate asks Shopify again when the merchant comes back
 * and closes this screen; confirming = back from Shopify, which has not shown the plan yet.
 */
export default function PlanChooser({ offer, upgradeUrl, confirming = false }) {
  const [busy, setBusy] = useState(false);
  const headingRef = useRef(null);

  useEffect(() => { if (headingRef.current) headingRef.current.focus(); }, []);

  // Back on this screen without a plan (back button, restored page): the button works again.
  useEffect(() => {
    const reset = () => { if (document.visibilityState !== 'hidden') setBusy(false); };
    window.addEventListener('pageshow', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('pageshow', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, []);

  function start() {
    if (!upgradeUrl) return;
    setBusy(true);
    window.open(upgradeUrl, '_top');
  }

  let label = 'Start plan';
  if (confirming) label = 'Checking with Shopify…';
  else if (busy) label = 'Opening Shopify…';

  return (
    <main className={`lo ccf-start ${landingFont.className} ${displayFont.variable}`}>
      <InlineStyle css={CSS} />
      <img src="/logo.png" alt="ShopiReachBoost AI" width="48" height="48" />
      <section aria-labelledby="ccf-start-plan">
        <div className="top">
          <h1 id="ccf-start-plan" ref={headingRef} tabIndex={-1}>{offer.name}</h1>
          <p>{priceLabel(offer.price)}<span>/month</span></p>
        </div>
        <ul>
          {planFeatures(offer).map((f) => <li key={f}><Tick />{f}</li>)}
        </ul>
        <div className="foot">
          <button type="button" className="lo-btn" onClick={start} disabled={busy || confirming}>{label}</button>
        </div>
      </section>
    </main>
  );
}

const Tick = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 8.5l3.2 3.2L13 5" />
  </svg>
);

// Phone: one column, full-width button. Desktop: a wider card, features in two columns, button on the right.
const CSS = `
.lo.ccf-start{display:flex;flex-direction:column;align-items:center;min-height:100dvh;padding:24px 16px}
.ccf-start img{border-radius:12px;display:block}
.ccf-start section{width:100%;max-width:400px;margin:auto 0;padding:24px;border-radius:22px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 26px 40px -14px rgba(28,25,23,.12)}
.ccf-start h1{font-family:var(--disp);font-weight:600;font-size:22px;line-height:28px;letter-spacing:-.025em;color:#0B0B12;outline:0}
.ccf-start p{margin-top:6px;font-family:var(--disp);font-weight:600;font-size:44px;line-height:50px;letter-spacing:-.045em;color:#0B0B12}
.ccf-start p span{margin-left:5px;font-family:var(--lo-font);font-size:14px;font-weight:500;letter-spacing:0;color:#6B6560}
.ccf-start ul{display:grid;gap:12px;margin:22px 0}.ccf-start li{display:flex;align-items:center;gap:10px;font-weight:500}.ccf-start li svg{flex:none;color:#16A34A}
.ccf-start .lo-btn{width:100%;height:46px}
@media (min-width:720px){
.lo.ccf-start{padding:40px 24px}.ccf-start section{max-width:620px;padding:32px}.ccf-start .top{display:flex;align-items:baseline;justify-content:space-between}
.ccf-start h1{font-size:26px;line-height:34px}.ccf-start p{margin:0}.ccf-start ul{grid-template-columns:1fr 1fr;gap:15px 24px;margin:26px 0 30px;font-size:15px}
.ccf-start .foot{display:flex;justify-content:flex-end}.ccf-start .lo-btn{width:auto;height:42px;padding:0 24px}
}
`;
