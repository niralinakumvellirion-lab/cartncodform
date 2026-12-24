'use client';

/**
 * Phase 162: the prepaid offer on a sample COD form. The offer itself is drawn by lib/prepaidButton.js, the
 * very code the store's form uses, movement included. On a phone only the offer shows (it stays on screen
 * while the seller edits); on a computer the whole form does, with the offer where shoppers see it.
 */
import React from 'react';
import InlineStyle from '../../components/InlineStyle';
import CORE from '../../../lib/prepaidButton';

export const PREVIEW_CSS = `
.ppv{background:#fff;border:1px solid #E3E3E3;border-radius:16px;padding:16px;color:#18181b;font-family:${CORE.FONT};font-size:13px;line-height:normal;-webkit-font-smoothing:antialiased}
.ppv *{box-sizing:border-box}
.ppv-head{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.ppv-truck{width:34px;height:34px;border-radius:10px;background:#F4F4F5;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.ppv-head b{display:block;font-size:15px;font-weight:700;line-height:1.25}
.ppv-head small{display:block;font-size:11.5px;color:#71717A}
.ppv-sum{border:1px solid #E4E4E7;border-radius:10px;padding:10px 12px;margin-bottom:12px;line-height:1.5;color:#3F3F46}
.ppv-sum b{display:block;font-weight:600;color:#18181b}
.ppv-sec{font-size:12px;font-weight:700;margin:14px 0 0}
.ppv-offer+.ppv-rest .ppv-sec{margin-top:0}
.ppv-lbl{font-size:12px;font-weight:600;margin:10px 0 4px}
.ppv-lbl i{font-style:normal;color:#DC2626}
.ppv-in{height:34px;border:1px solid #D4D4D8;border-radius:9px}
.ppv-place{margin-top:16px;min-height:42px;border-radius:10px;background:#18181B;color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center}
.ppv-offer{pointer-events:none}
@media (max-width:899px){
  .ppv{border:0;border-radius:12px;padding:0}
  .ppv.is-bare{padding:18px 12px 12px}
  .ppv-rest,.ppv .ccf-pp-or{display:none}
  .ppv .ccf-pp-low{margin-top:0}
}
`;

/** s: the settings as they are being edited (complete colours only). price: the sample order. */
export default function PrepaidPreview({ s, price, money, productName = 'Cotton Kurta' }) {
  const saving = CORE.amount(s, price);
  const words = CORE.texts(s, { saving: money(saving), now: money(Math.round((price - saving) * 100) / 100), was: money(price) });
  const offer = saving
    // Markup from the shared code (escaped there), same as on the store.
    ? <div className="ppv-offer" data-testid="preview-offer" dangerouslySetInnerHTML={{ __html: CORE.html(s, words, { preview: true }) }} />
    : null; // as on the store; the line under the preview says why
  const low = s.position === 'bottom';
  return (
    <div className={saving && s.layout === 'button' ? 'ppv is-bare' : 'ppv'} aria-label="Preview of the COD form">
      <InlineStyle css={PREVIEW_CSS + CORE.css(s)} />
      <div className="ppv-rest">
        <div className="ppv-head">
          <span className="ppv-truck" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h11v9H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>
          </span>
          <span><b>Cash on Delivery</b><small>Pay in cash when your order arrives.</small></span>
        </div>
        <div className="ppv-sum"><b>{productName}</b>Price: <strong>{money(price)}</strong></div>
      </div>
      {low ? null : offer}
      <div className="ppv-rest">
        <div className="ppv-sec">Delivery details</div>
        <div className="ppv-lbl">Full name <i>*</i></div>
        <div className="ppv-in" />
        <div className="ppv-lbl">Phone number <i>*</i></div>
        <div className="ppv-in" />
      </div>
      {low ? offer : null}
      <div className="ppv-rest"><div className="ppv-place">Place order · Pay on delivery</div></div>
    </div>
  );
}
