'use client';
import InlineStyle from '../../../components/InlineStyle';
import { useState, useRef, useEffect, useCallback } from 'react';
import { GOOGLE_FONTS_HREF } from './lib';
import _eng from '../../lib/emailEngine';
import { applyHighlight, HL_LABELS, HL_MISSING } from './previewHighlight';

const { renderEmail, designFromTemplate } = _eng || {};

export const DESKTOP_W = 700;
export const MOBILE_W  = 391;

function makeDoc(css, body) {
  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<link rel="stylesheet" href="${GOOGLE_FONTS_HREF}">` +
    `<style id="s">${css}</style></head>` +
    `<body style="margin:0;padding:0;background:#f3f4f6;">${body}</body></html>`
  );
}

function pushToIframe(iframe, readyRef, out) {
  if (!iframe) return;
  if (readyRef.current) {
    try {
      const doc = iframe.contentDocument;
      const s = doc && doc.getElementById('s');
      if (s) { s.textContent = out.css; doc.body.innerHTML = out.body; compactPhotoBox(doc); return; }
    } catch {}
  }
  readyRef.current = false;
  iframe.srcdoc = makeDoc(out.css, out.body);
}

// Bug A1 fix: blank doc returns scrollHeight≈8 (truthy), never reaching || 600.
// Threshold guard ensures we return 600 for any not-yet-rendered document.
function measureNatH(iframe) {
  if (!iframe) return 600;
  try {
    const doc = iframe.contentDocument;
    if (!doc || !doc.documentElement) return 600;
    iframe.style.height = '1px';
    const h = doc.documentElement.scrollHeight;
    iframe.style.height = h + 'px';
    if (h < 100) return 600;
    return h;
  } catch {
    return 600;
  }
}

/**
 * Phase 73 — "Fit" shows the WHOLE email with no scrolling: as big as both the width and the height of the box allow,
 * never above 100 %. Unknown sizes are ignored.
 */
export function fitScale(boxW, emailW, boxH, emailH) {
  let k = 1;
  if (boxW > 0 && emailW > 0) k = Math.min(k, boxW / emailW);
  if (boxH > 0 && emailH > 0) k = Math.min(k, boxH / emailH);
  return k;
}

/** Never shrink the preview below this; on short screens it scrolls quietly instead (phase 76). */
export const MIN_FIT = 0.6;

/**
 * Preview only: the empty "Your offer photo appears here" box keeps the photo's full shape (~470 px tall) and pushed
 * the whole email down to ~40 % in the Shopify admin. Make it a short banner here; sent emails never have it.
 */
export function compactPhotoBox(doc) {
  if (!doc || !doc.body) return false;
  const label = [...doc.body.querySelectorAll('div')].find((d) => d.children.length === 0 && /Your offer photo appears here/.test(d.textContent || ''));
  const box = label && label.parentElement;
  if (!box || !box.style || !box.style.aspectRatio) return false;
  box.style.aspectRatio = 'auto';
  box.style.height = '150px';
  return true;
}

/** Height the email may use: the stage's max height minus its padding/border and the bars above the email. */
function usableHeight(container, box) {
  if (!container || !box || typeof window === 'undefined') return 0;
  const stage = container.parentElement || container;
  const cs = window.getComputedStyle(stage);
  let maxH = parseFloat(cs.maxHeight);
  if (!isFinite(maxH) || maxH <= 0) maxH = window.innerHeight - 24;
  const chrome = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
    + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  const above = box.getBoundingClientRect().top - container.getBoundingClientRect().top;
  return Math.max(1, maxH - chrome - above - 16); // 16 = mailbox padding 8 + 8
}

export default function PreviewStage({
  draft,
  store,
  deviceView = 'desktop',   // 'desktop' | 'mobile'
  onDeviceViewChange,
  viewMode = 'fit',          // 'fit' | 'actual'
  onViewModeChange,
  noPhoto = false,
  highlight = null,          // { key, n } — the field just changed (phase 70)
}) {
  const containerRef = useRef(null);
  const iframeRef    = useRef(null);
  const readyRef     = useRef(false);
  const lastOut      = useRef(null);

  const [natH, setNatH]   = useState(600);
  const [hlKey, setHlKey] = useState(null);
  const [hlCount, setHlCount] = useState(1);
  const hlRef = useRef(null);
  hlRef.current = hlKey;
  const boxRef = useRef(null);
  const scaleRef = useRef(1);
  const [more, setMore] = useState(false);
  const checkMore = useCallback(() => {
    const b = boxRef.current;
    if (b) setMore(b.scrollTop + b.clientHeight < b.scrollHeight - 4);
  }, []);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const paintHighlight = useCallback(() => {
    try {
      const doc = iframeRef.current && iframeRef.current.contentDocument;
      const n = applyHighlight(doc, hlRef.current, draftRef.current);
      if (hlRef.current && hlRef.current !== 'subject') setHlCount(n);
      // Bring the changed part into view by scrolling the mailbox box (not scrollIntoView, which would move the admin page).
      const box = boxRef.current;
      const el = n && doc && doc.querySelector('.ccf-hl');
      // Scroll only when the preview can scroll: Actual size, or Fit on a short screen (MIN_FIT reached).
      if (box && el && el !== doc.body && (viewModeRef.current === 'actual' || scrollsRef.current)) {
        const k = scaleRef.current || 1;
        const top = el.getBoundingClientRect().top * k;
        const bottom = el.getBoundingClientRect().bottom * k;
        if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight) {
          box.scrollTo({ top: Math.max(0, top - 40), behavior: 'smooth' });
        }
      }
    } catch (e) { /* preview not ready */ }
  }, []);

  // Show the highlight for ~2.5 s after each change.
  useEffect(() => {
    if (!highlight || !highlight.key) return undefined;
    setHlKey(highlight.key);
    const t = setTimeout(() => setHlKey(null), 2500);
    return () => clearTimeout(t);
  }, [highlight]);
  useEffect(() => { paintHighlight(); }, [hlKey, paintHighlight]);
  const [scale, setScale] = useState(1);
  scaleRef.current = viewMode === 'actual' ? 1 : scale;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [scrolls, setScrolls] = useState(false); // Fit hit MIN_FIT: the preview scrolls (hidden bar)
  const scrollsRef = useRef(false);
  scrollsRef.current = scrolls;

  const fit = useCallback(() => {
    const iW = deviceView === 'desktop' ? DESKTOP_W : MOBILE_W;
    if (viewMode === 'actual') {
      const h = measureNatH(iframeRef.current);
      setNatH(h);
      setScale(1);
      requestAnimationFrame(checkMore);
      return;
    }
    const c = containerRef.current;
    if (!c) return;
    const cW = c.clientWidth;
    if (!cW) return;
    const h = measureNatH(iframeRef.current);
    setNatH(h);
    const whole = fitScale(Math.max(cW - 16, 1), iW, usableHeight(c, boxRef.current), h);
    const byWidth = fitScale(Math.max(cW - 16, 1), iW);
    const tooSmall = whole < MIN_FIT;
    setScale(tooSmall ? Math.min(byWidth, MIN_FIT) : whole);
    setScrolls(tooSmall);
    requestAnimationFrame(checkMore);
  }, [deviceView, viewMode, checkMore]);

  // Re-init iframe on mount and when deviceView changes.
  // Bug A (additional case): mobile iframe was never initialized when deviceView starts
  // as 'desktop'. Re-init on each deviceView change pushes lastOut and calls fit().
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    readyRef.current = false;

    function onLoad() {
      readyRef.current = true;
      if (lastOut.current) {
        try {
          const doc = iframe.contentDocument;
          const s = doc && doc.getElementById('s');
          if (s) { s.textContent = lastOut.current.css; doc.body.innerHTML = lastOut.current.body; compactPhotoBox(doc); }
        } catch {}
      }
      paintHighlight();
      // Bug A2 fix: fit() after iframe load
      requestAnimationFrame(() => { setTimeout(fit, 50); });
    }

    iframe.addEventListener('load', onLoad);
    iframe.srcdoc = makeDoc('', '');
    return () => iframe.removeEventListener('load', onLoad);
  }, [deviceView]); // eslint-disable-line react-hooks/exhaustive-deps

  // ResizeObserver on the container
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  // Re-fit when viewMode changes
  useEffect(() => { fit(); }, [viewMode, fit]);

  // Debounced render on draft/store change
  useEffect(() => {
    if (!draft || !store) return;
    const t = setTimeout(() => {
      if (!renderEmail || !designFromTemplate) return;
      const design = designFromTemplate(draft, store, { placeholder: !draft.imageUrl });
      const out = renderEmail(design);
      lastOut.current = out;
      pushToIframe(iframeRef.current, readyRef, out);
      paintHighlight();
      // Bug A2 fix: fit() after every pushToIframe
      requestAnimationFrame(() => { setTimeout(fit, 50); });
    }, 120);
    return () => clearTimeout(t);
  }, [draft, store]); // eslint-disable-line react-hooks/exhaustive-deps

  const iW   = deviceView === 'desktop' ? DESKTOP_W : MOBILE_W;
  const pct  = Math.round(scale * 100);
  const visW = viewMode === 'actual' ? iW : Math.max(1, Math.round(iW * scale));
  const visH = viewMode === 'actual' ? Math.max(60, natH) : Math.max(1, Math.round(natH * scale));

  const SEG_BTN = (active) => ({
    padding: '5px 14px', fontSize: 11, fontWeight: 700, border: 'none', cursor: 'pointer',
    background: active ? '#16161a' : 'transparent',
    color: active ? '#fff' : '#6a6a76',
    outline: 'none',
  });

  return (
    <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>

      {/* Controls bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 10, flexWrap: 'wrap', flexShrink: 0 }}>

        {/* Device segment */}
        <div style={{ display: 'flex', border: '1.5px solid #e5e5ea', borderRadius: 8, overflow: 'hidden' }}>
          {[['desktop', 'Desktop'], ['mobile', 'Mobile']].map(([k, label]) => (
            <button
              key={k} type="button"
              onClick={() => onDeviceViewChange && onDeviceViewChange(k)}
              style={SEG_BTN(deviceView === k)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* View-mode segment */}
        <div style={{ display: 'flex', border: '1.5px solid #e5e5ea', borderRadius: 8, overflow: 'hidden' }}>
          <button
            type="button"
            onClick={() => onViewModeChange && onViewModeChange('fit')}
            style={SEG_BTN(viewMode === 'fit')}
          >
            {viewMode === 'fit' ? `Fit · ${pct}%` : 'Fit to width'}
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange && onViewModeChange('actual')}
            style={SEG_BTN(viewMode === 'actual')}
          >
            Actual size
          </button>
        </div>

        {/* What just changed (phase 70) */}
        <span role="status" aria-live="polite" style={{
          fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 20, flexShrink: 0,
          background: '#EAF4FF', color: '#00527C', border: '1px solid #A6D4FF',
          visibility: hlKey && HL_LABELS[hlKey] ? 'visible' : 'hidden',
        }}>
          {hlKey && hlKey !== 'subject' && hlCount === 0 && HL_MISSING[hlKey]
            ? `${HL_LABELS[hlKey]}: ${HL_MISSING[hlKey]}`
            : `Showing: ${hlKey ? HL_LABELS[hlKey] : ''}`}
        </span>

        {/* Photo status pill */}
        {draft && (
          <span style={{
            fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, flexShrink: 0,
            background: noPhoto ? '#fef3c7' : '#f0fdf4',
            color:      noPhoto ? '#b45309' : '#166534',
            border:     `1px solid ${noPhoto ? '#fde68a' : '#bbf7d0'}`,
          }}>
            {noPhoto ? 'No photo yet' : 'Photo added'}
          </span>
        )}
      </div>

      {/* Inbox line: the subject is not inside the email, so show it here (phase 70) */}
      {draft && (
        <div data-testid="inbox-line" style={{
          display: 'flex', gap: 8, alignItems: 'baseline', margin: '0 8px 6px', padding: '7px 10px', borderRadius: 8,
          background: '#fff', fontSize: 12.5, color: '#303030', minWidth: 0,
          boxShadow: hlKey === 'subject' ? '0 0 0 2px #005BD3, 0 0 0 6px rgba(0,91,211,.14)' : '0 0 0 1px #E3E3E3',
          transition: 'box-shadow .2s',
        }}>
          <span style={{ fontWeight: 650, flexShrink: 0 }}>{(store && store.shopName) || 'Your store'}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: draft.subject ? '#303030' : '#8A8A8A' }}>
            {draft.subject || 'Add a subject in Words'}
          </span>
        </div>
      )}

      {/* Mailbox area — scrolls with wheel/trackpad, scrollbar hidden (phase 72) */}
      <InlineStyle css={'.es-mailbox{scrollbar-width:none;-ms-overflow-style:none}.es-mailbox::-webkit-scrollbar{display:none;width:0;height:0}'} />
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div ref={boxRef} data-testid="mailbox" className="es-mailbox" onScroll={checkMore} style={{
        flex: 1,
        minHeight: 0,
        overflowY: viewMode === 'actual' || scrolls ? 'auto' : 'hidden',
        overflowX: viewMode === 'actual' ? 'auto' : 'hidden',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        padding: 8,
      }}>
        <div style={{
          width: visW, height: visH,
          overflow: 'hidden',
          borderRadius: deviceView === 'mobile' ? 20 : 6,
          boxShadow: '0 8px 32px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.08)',
          position: 'relative',
          background: '#f3f4f6',
          flexShrink: 0,
        }}>
          <div style={{
            position: 'absolute', top: 0, left: 0,
            width: iW, height: natH,
            transform: viewMode === 'actual' ? 'none' : `scale(${scale})`,
            transformOrigin: 'top left',
          }}>
            <iframe
              ref={iframeRef}
              title="Email preview"
              sandbox="allow-same-origin"
              tabIndex={-1}
              aria-hidden="true"
              style={{
                display: 'block', width: '100%', height: natH,
                border: 'none', background: '#f3f4f6', pointerEvents: 'none',
              }}
            />
          </div>
        </div>
      </div>
      {/* Soft fade while more of the email is below */}
      <div data-testid="more-fade" aria-hidden="true" style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, height: 56, pointerEvents: 'none',
        borderRadius: '0 0 10px 10px',
        background: 'linear-gradient(to bottom, rgba(232,232,238,0), rgba(232,232,238,.95))',
        opacity: more && (viewMode === 'actual' || scrolls) ? 1 : 0, transition: 'opacity .2s',
      }} />
      </div>
    </div>
  );
}
