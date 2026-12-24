'use client';

import React, { useEffect, useRef, useState } from 'react';
import { planFeatures, priceLabel } from '../screens/Plans';

/**
 * The plan screen (phase 161): the one plan, before the app opens, for a store that has no plan. The button opens
 * Shopify's plan page, where Shopify takes the payment. PlanGate asks Shopify again when the merchant comes back
 * and closes this screen; confirming = back from Shopify, which has not shown the plan yet.
 */
export default function PlanChooser({ offer, trialDays, upgradeUrl, confirming = false }) {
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

  const trial = Number(trialDays) > 0 ? Number(trialDays) : 0;
  let label = trial ? `Start ${trial}-day free trial` : 'Start plan';
  if (confirming) label = 'Checking with Shopify…';
  else if (busy) label = 'Opening Shopify…';

  return (
    <main className="ccf-start">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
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
          <button type="button" onClick={start} disabled={busy || confirming}>{label}</button>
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
.ccf-start { box-sizing: border-box; min-height: 100dvh; padding: 24px 16px; display: flex; flex-direction: column; align-items: center;
  background: #F1F1F1; color: #303030; font-family: Inter, -apple-system, BlinkMacSystemFont, "San Francisco", "Segoe UI", Roboto, sans-serif; }
.ccf-start img { border-radius: 12px; display: block; }
.ccf-start section { box-sizing: border-box; width: 100%; max-width: 400px; margin: auto 0; padding: 20px; background: #fff; border-radius: 16px; box-shadow: 0 1px 2px rgba(0,0,0,.08), 0 0 0 1px rgba(0,0,0,.05); }
.ccf-start h1 { margin: 0; font-size: 20px; line-height: 28px; font-weight: 650; outline: none; }
.ccf-start p { margin: 4px 0 0; font-size: 32px; line-height: 40px; font-weight: 650; letter-spacing: -.02em; }
.ccf-start p span { margin-left: 4px; font-size: 14px; font-weight: 450; letter-spacing: 0; color: #616161; }
.ccf-start ul { list-style: none; margin: 20px 0; padding: 0; display: grid; gap: 12px; }
.ccf-start li { display: flex; align-items: center; gap: 10px; font-size: 14px; line-height: 20px; }
.ccf-start li svg { flex: 0 0 auto; color: #29845A; }
.ccf-start button { width: 100%; height: 44px; padding: 0 20px; border: 0; border-radius: 10px; background: #303030; color: #fff; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.ccf-start button:hover { background: #1A1A1A; }
.ccf-start button:focus-visible { outline: 2px solid #005BD3; outline-offset: 2px; }
.ccf-start button:disabled { background: #E3E3E3; color: #616161; cursor: default; }
@media (min-width: 720px) {
  .ccf-start { padding: 40px 24px; }
  .ccf-start section { max-width: 600px; padding: 28px; }
  .ccf-start .top { display: flex; align-items: baseline; justify-content: space-between; }
  .ccf-start h1 { font-size: 24px; line-height: 32px; }
  .ccf-start p { margin: 0; }
  .ccf-start ul { grid-template-columns: 1fr 1fr; gap: 14px 24px; margin: 24px 0 28px; }
  .ccf-start .foot { display: flex; justify-content: flex-end; }
  .ccf-start button { width: auto; height: 40px; }
}
`;
