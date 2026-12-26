'use client';
import InlineStyle from '../../../components/InlineStyle';
import { Icon, Places } from '../../look';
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
/** The phone's email is narrow, so it can stay bigger and still fit the width. */
const MIN_FIT_PHONE = 0.8;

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

/** Height the email may use: what the dark side leaves under the choices and the subject. */
function usableHeight(container, box) {
  if (!container || !box) return 0;
  return Math.max(0, container.clientHeight - (box.getBoundingClientRect().top - container.getBoundingClientRect().top));
}

const ZOOM = { fit: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.300 15.300 20 20M8 10.500h5M10.500 8v5', actual: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.300 15.300 20 20M8 10.500h5' };

export default function PreviewStage({
  draft,
  store,
  deviceView = 'desktop',   // 'desktop' | 'mobile'
  onDeviceViewChange,
  viewMode = 'fit',          // 'fit' | 'actual'
  onViewModeChange,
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
    const least = deviceView === 'desktop' ? MIN_FIT : MIN_FIT_PHONE;
    const whole = fitScale(cW, iW, usableHeight(c, boxRef.current), h);
    const byWidth = fitScale(cW, iW);
    const tooSmall = whole < least;
    setScale(tooSmall ? Math.min(byWidth, least) : whole);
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
  const visW = viewMode === 'actual' ? iW : Math.max(1, Math.round(iW * scale));
  const visH = viewMode === 'actual' ? Math.max(60, natH) : Math.max(1, Math.round(natH * scale));

  const actual = viewMode === 'actual';
  const showing = hlKey && HL_LABELS[hlKey];

  return (
    <div ref={containerRef} className="es-pv">
      <InlineStyle css={CSS} />
      <div className="es-pl">
        <Places label="Where they read it" value={deviceView} list={[['mobile', 'Phone'], ['desktop', 'Computer']]} onChange={(v) => onDeviceViewChange && onDeviceViewChange(v)} />
        <button type="button" aria-pressed={actual} aria-label="Actual size" title={actual ? 'See the whole email' : 'Actual size'} onClick={() => onViewModeChange && onViewModeChange(actual ? 'fit' : 'actual')}><Icon d={ZOOM[viewMode]} /></button>
      </div>

      <div className="lo-win es-ma" style={{ width: actual ? iW : visW }}>
        {/* Inbox line: the subject is not inside the email, so show it here (phase 70) */}
        <header data-testid="inbox-line" className={hlKey === 'subject' ? 'on' : ''}>
          <b>{(draft && draft.subject) || 'Email subject'}</b>
          <small>{(store && store.shopName) || 'Your store'}, notifications@shopireachboost.com</small>
        </header>
        {/* Scrolls with wheel or trackpad, scrollbar hidden (phase 72) */}
        <div ref={boxRef} data-testid="mailbox" className="es-mailbox" onScroll={checkMore} style={{
          overflowY: viewMode === 'actual' || scrolls ? 'auto' : 'hidden',
          overflowX: viewMode === 'actual' ? 'auto' : 'hidden',
        }}>
          <div className="es-pg" style={{ width: visW, height: visH }}>
            <div style={{ width: iW, height: natH, transform: viewMode === 'actual' ? 'none' : `scale(${scale})` }}>
              <iframe ref={iframeRef} title="Email preview" sandbox="allow-same-origin" tabIndex={-1} aria-hidden="true" style={{ height: natH }} />
            </div>
          </div>
        </div>
        {/* Soft fade while more of the email is below */}
        <div data-testid="more-fade" aria-hidden="true" className={more && (viewMode === 'actual' || scrolls) ? 'on' : ''} />
      </div>

      {/* What just changed (phase 70) */}
      <span role="status" className={`es-hl${showing ? ' on' : ''}`}>
        {showing && hlKey !== 'subject' && hlCount === 0 && HL_MISSING[hlKey] ? `${showing}: ${HL_MISSING[hlKey]}` : showing || ''}
      </span>
    </div>
  );
}

const CSS = `
.es-pv{position:relative;display:flex;flex-direction:column;align-items:center;flex:1;align-self:stretch;gap:18px;min-width:0;min-height:0}
.es-pl{position:relative;flex:none;align-self:stretch}.es-pl>button{position:absolute;right:0;top:-2px;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;color:rgba(255,255,255,.72);transition:background .16s}.es-pl>button:hover{color:#fff;background:rgba(255,255,255,.12)}
.es-ma{position:relative;display:flex;flex-direction:column;max-width:100%;min-height:0}
.es-ma>header{flex:none;padding:12px 16px;border-bottom:1px solid #EFEDE9;transition:box-shadow .2s;border-radius:18px 18px 0 0}.es-ma>header.on{box-shadow:inset 0 0 0 2px #4F46E5}.es-ma b{display:block;font-weight:600;color:#0B0B12;overflow-wrap:anywhere}.es-ma small{display:block;font-size:12.5px;line-height:18px;color:#6B6560;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.es-mailbox{min-height:0;background:#f3f4f6;scrollbar-width:none;-ms-overflow-style:none}.es-mailbox::-webkit-scrollbar{display:none;width:0;height:0}
.es-pg{position:relative;overflow:hidden}.es-pg>div{position:absolute;top:0;left:0;transform-origin:top left}.es-pg iframe{display:block;width:100%;border:0;background:#f3f4f6;pointer-events:none}
.es-ma>[data-testid=more-fade]{position:absolute;inset:auto 0 0;height:56px;pointer-events:none;background:linear-gradient(transparent,rgba(11,11,18,.26));opacity:0;transition:opacity .2s}.es-ma>[data-testid=more-fade].on{opacity:1}
.es-hl{position:absolute;bottom:14px;left:50%;max-width:100%;transform:translate(-50%,8px);padding:0 14px;border-radius:99px;background:#0B0B12;color:#fff;font-size:13px;line-height:30px;font-weight:550;text-align:center;box-shadow:0 0 0 1px rgba(255,255,255,.2);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s}.es-hl.on{opacity:1;transform:translate(-50%,0)}
@media (max-width:759px){.es-pv{flex:none;height:560px}.es-hl{line-height:20px;padding:6px 14px}}
`;
