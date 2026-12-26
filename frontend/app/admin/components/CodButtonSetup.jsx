'use client';

import React, { useRef, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import { Button, Foot } from '../look';

/**
 * Phase 112 — put the COD button on the store, two ways:
 * - Theme editor: the app block (deep link opens the editor with the block added).
 * - Canvas (Sidekick): Canvas cannot add app blocks yet, so the seller copies a prompt that adds a plain button
 *   linking to the COD form (an App Proxy page, so no block is needed). Partial COD works in that form too.
 * "Live" comes from the backend: the COD form was opened on the store (Store.codFormSeenAt).
 */

// Plain words only: no theme code in the admin (App Review 5.1.2). Sidekick writes the button itself.
export const CANVAS_PROMPT = [
  'On the product page, right under the Add to cart button, add a full-width button with the text "Order with Cash on Delivery".',
  'The button is a link to /apps/cartncodform/cod-form on my store, with these values added to the link:',
  '- productName: the product title',
  '- price: the price of the selected option, in rupees (for example 1299.00)',
  '- productId: the product ID',
  '- variantId: the ID of the selected option, kept up to date when the shopper picks another option',
  '- quantity: 1',
  'Style it like the Add to cart button. Hide it when the product is sold out. Do not change anything else.',
].join('\n');

/** "today", "yesterday" or "12 Dec". */
export function seenLabel(date, now = new Date()) {
  const d = date ? new Date(date) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff <= 0) return 'today';
  if (diff === 1) return 'yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** Small badge: ✓ Live on your store · seen today / Not live yet. */
export function LiveStatus({ seenAt }) {
  const when = seenLabel(seenAt);
  return <span className={`lo-ch${when ? ' is-ok' : ' is-wait'}`} data-testid="cod-live">{when ? `✓ Live on your store · seen ${when}` : 'Not live yet'}</span>;
}

export default function CodButtonSetup({ shop, seenAt = null }) {
  const [tab, setTab] = useState('theme'); // theme · canvas
  const [copied, setCopied] = useState('');
  const boxRef = useRef(null);
  const live = !!seenLabel(seenAt);
  // Phase 112d: once live, open the editor without adding another block (each deep link adds one more).
  const addHref = addProductBlockUrl(shop, 'cod-button');
  const editorHref = live ? addHref.split('&addAppBlockId=')[0] : addHref;

  async function copy() {
    try {
      await navigator.clipboard.writeText(CANVAS_PROMPT);
      setCopied('Copied. Paste it in Sidekick.');
    } catch (_) {
      // The admin iframe may block the clipboard: select the text so Ctrl+C works.
      if (boxRef.current) { boxRef.current.focus(); boxRef.current.select(); }
      setCopied('Press Ctrl+C to copy the selected text.');
    }
  }

  return (
    <section className="cbs" aria-label="Put the COD button on your store">
      <InlineStyle css={CSS} />
      <div className="lo-seg" role="tablist" aria-label="How you edit your store">
        {[['theme', 'Theme editor'], ['canvas', 'Canvas (Sidekick)']].map(([v, l]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} className={tab === v ? 'on' : ''} onClick={() => { setTab(v); setCopied(''); }}>{l}</button>
        ))}
      </div>

      {tab === 'theme' ? (
        <div role="tabpanel" aria-label="Theme editor">
          {live ? (
            <p>
              To move the button, open the theme editor, drag the <b>COD order button</b> block, then <b>Save</b> and
              close that tab. Its text and colours are in <b>Form design</b> on this page.
            </p>
          ) : (
            <ol>
              <li>Click <b>Add to product page</b>. The theme editor opens in a new tab with the <b>COD order button</b> block added.</li>
              <li>Drag it under the Add to cart button and click <b>Save</b>.</li>
              <li><b>Close that tab</b>. You are back on this page and the status turns Live.</li>
            </ol>
          )}
          {/* Phase 112d: Shopify's back arrow in the editor always goes to Online Store › Themes (no way to change it). */}
          <p className="lo-q">The back arrow in the theme editor goes to Online Store, not here: close the tab instead.</p>
        </div>
      ) : (
        <div role="tabpanel" aria-label="Canvas (Sidekick)">
          <ol>
            <li>Click <b>Copy prompt</b>.</li>
            <li>Open <b>Sidekick</b> in your Shopify admin and paste it.</li>
            <li>Check the new button on a product page, then publish.</li>
          </ol>
          <textarea ref={boxRef} readOnly value={CANVAS_PROMPT} aria-label="Prompt for Sidekick" className="lo-i" rows={6} />
        </div>
      )}
      <Foot>
        {copied ? <p role="status">{copied}</p> : <LiveStatus seenAt={seenAt} />}
        {tab === 'canvas' ? <Button onClick={copy}>Copy prompt</Button> : editorHref ? (
          <Button
            href={editorHref}
            external
            // Phase 112c: a new tab, so this COD page stays open and shows Live when the seller comes back.
            onClick={(e) => { if (typeof window !== 'undefined' && window.open(editorHref, '_blank')) e.preventDefault(); }}
          >{live ? 'Open theme editor ↗' : 'Add to product page ↗'}</Button>
        ) : null}
      </Foot>
    </section>
  );
}

const CSS = `
.cbs ol{display:grid;gap:10px;margin:18px 0 14px;counter-reset:s}.cbs li{position:relative;padding-left:34px;color:#57534E;counter-increment:s}
.cbs li::before{content:counter(s);position:absolute;left:0;top:-1px;width:22px;height:22px;border-radius:50%;background:#F1F0ED;color:#0B0B12;font-size:13px;line-height:22px;font-weight:600;text-align:center}
.cbs b{font-weight:600;color:#0B0B12}.cbs p{margin-top:14px;color:#57534E}.cbs .lo-q{font-size:13px;line-height:18px;color:#6B6560}.cbs textarea{font-size:13px;line-height:20px;color:#57534E}
.cbs .lo-foot{padding:20px 0 0}.cbs .lo-foot p{margin-top:0}
@media (max-width:759px){.cbs .lo-foot{flex-wrap:wrap}}
`;
