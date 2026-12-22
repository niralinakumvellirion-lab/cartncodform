'use client';

import React, { useRef, useState } from 'react';
import { addProductBlockUrl } from '../../../lib/themeEditor';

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
  return when ? (
    <span style={{ ...ui.status, ...ui.statusOn }} data-testid="cod-live">✓ Live on your store · seen {when}</span>
  ) : (
    <span style={ui.status} data-testid="cod-live">Not live yet</span>
  );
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
    <section style={ui.card} aria-label="Put the COD button on your store">
      <div style={ui.head}>
        <div>
          <h2 style={ui.title}>Put the COD button on your store</h2>
          <p style={ui.sub}>Pick how you edit your store. Partial COD and the prepaid offer show inside the same COD form.</p>
        </div>
        <LiveStatus seenAt={seenAt} />
      </div>

      <div role="tablist" aria-label="How you edit your store" style={ui.tabs}>
        {[['theme', 'Theme editor'], ['canvas', 'Canvas (Sidekick)']].map(([v, l]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => { setTab(v); setCopied(''); }}
            style={{ ...ui.tab, ...(tab === v ? ui.tabOn : null) }}>{l}</button>
        ))}
      </div>

      {tab === 'theme' ? (
        <div role="tabpanel" aria-label="Theme editor">
          {live ? (
            <p style={ui.liveText}>
              Your COD button is on your store. To change its text or colour, use <strong>COD form design</strong> on
              this page. To move it, open the theme editor, drag the <strong>COD order button</strong> block, then
              <strong> Save</strong> and close that tab.
            </p>
          ) : (
            <ol style={ui.steps}>
              <li>Click <strong>Add to product page</strong>. The theme editor opens in a new tab with the <strong>COD order button</strong> block added.</li>
              <li>Drag it under the Add to cart button and click <strong>Save</strong>.</li>
              <li><strong>Close that tab</strong>. You are back on this page and the status turns Live.</li>
            </ol>
          )}
          {editorHref ? (
            <a
              href={editorHref}
              target="_blank"
              rel="noreferrer"
              style={ui.btn}
              // Phase 112c: a new tab, so this COD page stays open and shows Live when the seller comes back.
              onClick={(e) => { if (typeof window !== 'undefined' && window.open(editorHref, '_blank')) e.preventDefault(); }}
            >{live ? 'Open theme editor ↗' : 'Add to product page ↗'}</a>
          ) : null}
          {/* Phase 112d: Shopify's back arrow in the editor always goes to Online Store › Themes (no way to change it). */}
          <p style={ui.note}>The back arrow in the theme editor goes to Online Store, not here: close the tab instead.</p>
        </div>
      ) : (
        <div role="tabpanel" aria-label="Canvas (Sidekick)">
          <ol style={ui.steps}>
            <li>Click <strong>Copy prompt</strong>.</li>
            <li>Open <strong>Sidekick</strong> in your Shopify admin and paste it.</li>
            <li>Check the new button on a product page, then publish.</li>
          </ol>
          <textarea ref={boxRef} readOnly value={CANVAS_PROMPT} aria-label="Prompt for Sidekick" style={ui.prompt} rows={6} />
          <div style={ui.copyRow}>
            <button type="button" onClick={copy} style={ui.btn}>Copy prompt</button>
            {copied ? <span role="status" style={ui.copied}>{copied}</span> : null}
          </div>
        </div>
      )}
      {live ? null : <p style={ui.note}>The status turns Live as soon as the COD button shows on your store.</p>}
    </section>
  );
}

const ui = {
  card: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: '16px 18px', margin: '12px 0 16px' },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' },
  title: { fontSize: 15, fontWeight: 700, margin: 0 },
  sub: { fontSize: 13, color: '#6B7280', margin: '2px 0 0', lineHeight: 1.5 },
  status: { display: 'inline-flex', alignItems: 'center', height: 24, padding: '0 10px', borderRadius: 999, background: '#F3F4F6', color: '#4B5563', fontSize: 12.5, fontWeight: 650, whiteSpace: 'nowrap' },
  statusOn: { background: '#CDFEE1', color: '#0C5132' },
  tabs: { display: 'inline-flex', background: '#F3F4F6', borderRadius: 10, padding: 3, gap: 2, margin: '14px 0 4px' },
  tab: { border: 0, background: 'transparent', padding: '7px 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 600, color: '#4B5563', cursor: 'pointer', fontFamily: 'inherit' },
  tabOn: { background: '#fff', color: '#111827', boxShadow: '0 1px 2px rgba(0,0,0,.08)' },
  steps: { margin: '10px 0 12px', paddingLeft: 20, fontSize: 13.5, color: '#374151', lineHeight: 1.8 },
  btn: { display: 'inline-flex', alignItems: 'center', height: 34, padding: '0 14px', borderRadius: 8, border: 0, background: '#303030', color: '#fff', fontSize: 13, fontWeight: 600, textDecoration: 'none', cursor: 'pointer', fontFamily: 'inherit' },
  prompt: { width: '100%', boxSizing: 'border-box', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: 1.5, border: '1px solid #D1D5DB', borderRadius: 8, padding: 10, background: '#F9FAFB', color: '#111827', resize: 'vertical' },
  copyRow: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' },
  copied: { fontSize: 13, color: '#0C5132', fontWeight: 600 },
  note: { fontSize: 12.5, color: '#6B7280', margin: '12px 0 0' },
  liveText: { fontSize: 13.5, color: '#374151', lineHeight: 1.6, margin: '10px 0 12px' },
};
