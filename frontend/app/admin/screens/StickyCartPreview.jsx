'use client';

/**
 * Phase 95 — live preview of the sticky add to cart bar. It draws with the very same code the store
 * uses (lib/stickyCartCore.js = the core of ccf-sticky-atc.js), on a sample product page.
 */
import InlineStyle from '../../components/InlineStyle';
import { useEffect, useRef, useState } from 'react';
import CORE from '../../../lib/stickyCartCore';
import { formatMoney } from '../../../lib/storeProduct';

const SAMPLE_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#E9E4DC"/>' +
    '<path d="M28 20h24l8 10-6 4v26H26V34l-6-4z" fill="#B9A58A"/><path d="M34 20c0 4 3 7 6 7s6-3 6-7" fill="none" stroke="#8F7A5E" stroke-width="2"/></svg>'
  );

export const SAMPLE_PRODUCT = {
  title: 'Classic cotton kurta',
  image: SAMPLE_IMAGE,
  price: '₹999',
  compare: '₹1,499',
  saving: { percent: 33, amount: '₹500' },
  available: true,
  variants: [
    { id: 1, title: 'S', available: true },
    { id: 2, title: 'M', available: true },
    { id: 3, title: 'L', available: false },
  ],
  variantId: 1,
  qty: 1,
};

/** Phase 139: the store's own product (lib/storeProduct) on the sample page; sizes stay the sample's. */
export function previewProduct(real) {
  if (!real) return SAMPLE_PRODUCT;
  const cur = real.currency || 'INR';
  const price = real.price != null ? formatMoney(real.price, cur) : SAMPLE_PRODUCT.price;
  const off = real.price != null && real.compareAtPrice != null ? CORE.saving(real.price, real.compareAtPrice) : null;
  return {
    ...SAMPLE_PRODUCT,
    title: real.title,
    image: `${real.image}${real.image.indexOf('?') === -1 ? '?' : '&'}width=160`,
    price,
    compare: off ? formatMoney(real.compareAtPrice, cur) : '',
    saving: off ? { percent: off.percent, amount: formatMoney(off.amountMinor, cur) } : null,
  };
}

// The bar sits inside the sample page here, not fixed to the admin window.
const FRAME_CSS =
  '.ccfsa-frame .ccfsa{position:absolute}' +
  '.ccfsa-frame{position:relative;overflow:hidden;background:#fff;border:1px solid #E3E3E3;border-radius:12px}' +
  '.ccfsa-sk{background:#EEF0F2;border-radius:6px}';

const DESKTOP_W = 960;

function PageSkeleton({ mobile }) {
  const pad = mobile ? 14 : 28;
  return (
    <div aria-hidden="true" style={{ padding: pad, display: 'flex', gap: pad, flexDirection: mobile ? 'column' : 'row' }}>
      <div className="ccfsa-sk" style={{ width: mobile ? '100%' : 300, height: mobile ? 220 : 280, flexShrink: 0 }} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="ccfsa-sk" style={{ height: 18, width: '70%' }} />
        <div className="ccfsa-sk" style={{ height: 14, width: '35%' }} />
        <div className="ccfsa-sk" style={{ height: 34, width: '60%', marginTop: 8 }} />
        <div className="ccfsa-sk" style={{ height: 10, width: '90%', marginTop: 8 }} />
        <div className="ccfsa-sk" style={{ height: 10, width: '82%' }} />
        <div className="ccfsa-sk" style={{ height: 10, width: '76%' }} />
      </div>
    </div>
  );
}

/** device: 'desktop' | 'mobile'. soldOut shows the sold-out state. */
export default function StickyCartPreview({ settings, themeColor = '', device = 'mobile', soldOut = false, product: real = null }) {
  const boxRef = useRef(null);
  const [boxW, setBoxW] = useState(360);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const measure = () => setBoxW(el.clientWidth || 360);
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const mobile = device === 'mobile';
  const base = previewProduct(real);
  const product = soldOut ? { ...base, available: false } : base;
  const css = CORE.css(settings, themeColor);
  const bar = CORE.html(settings, product, { mobile, on: true });

  const frameW = mobile ? 375 : DESKTOP_W;
  const frameH = mobile ? 560 : 420;
  const scale = Math.min(1, boxW / frameW);

  return (
    <div ref={boxRef} data-testid="sticky-preview" data-device={device}>
      <InlineStyle css={FRAME_CSS + css} />
      <div style={{ width: frameW * scale, height: frameH * scale, margin: '0 auto' }}>
        <div className="ccfsa-frame" style={{ width: frameW, height: frameH, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <PageSkeleton mobile={mobile} />
          {/* Markup from the shared core (escaped there), same as on the store. */}
          <div dangerouslySetInnerHTML={{ __html: bar }} />
        </div>
      </div>
    </div>
  );
}
