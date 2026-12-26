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
  '.ccfsa-frame{position:relative;overflow:hidden;background:#fff;color:#111;border-radius:18px;font:400 15px/1.4 system-ui,sans-serif}' +
  '.ccfsa-pg{display:grid;gap:14px;padding:0 16px}.ccfsa-pg>b{margin:0 -16px;padding:13px 16px;border-bottom:1px solid #EFEFEF;text-align:center;font-weight:600}' +
  '.ccfsa-pg img{width:100%;height:300px;object-fit:cover;border-radius:10px;background:#F3F1ED}' +
  '.ccfsa-pg h3{font-size:18px;font-weight:600}.ccfsa-pg p{margin:2px 0 14px}.ccfsa-pg i{display:block;height:10px;margin-top:9px;border-radius:5px;background:#EEF0F2}' +
  '.is-desktop>.ccfsa-pg{grid-template-columns:400px 1fr;gap:26px 40px;padding:0 36px}.is-desktop>.ccfsa-pg>b{grid-column:1/-1;margin:0 -36px;font-size:20px}.is-desktop>.ccfsa-pg img{height:430px}.is-desktop>.ccfsa-pg h3{font-size:30px}.is-desktop>.ccfsa-pg p{font-size:22px}.is-desktop>.ccfsa-pg i{height:14px;margin-top:14px}';

const DESKTOP_W = 960;

/** The product page behind the bar, its own Add to cart already scrolled away. */
const StorePage = ({ name, title, price, image }) => (
  <div className="ccfsa-pg" aria-hidden="true">
    <b>{name}</b>
    <img src={image} alt="" />
    <div><h3>{title}</h3><p>{price}</p><i style={{ width: '94%' }} /><i style={{ width: '86%' }} /><i style={{ width: '60%' }} /></div>
  </div>
);

/** device: 'desktop' | 'mobile'. soldOut shows the sold-out state. */
export default function StickyCartPreview({ settings, themeColor = '', device = 'mobile', soldOut = false, product: real = null, shopName = 'Your store' }) {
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
  const frameH = mobile ? 560 : 640;
  const scale = Math.min(1, boxW / frameW);

  return (
    <div ref={boxRef} style={{ alignSelf: 'stretch' }} data-testid="sticky-preview" data-device={device}>
      <InlineStyle css={FRAME_CSS + css} />
      <div style={{ width: frameW * scale, height: frameH * scale, margin: '0 auto' }}>
        <div className={`ccfsa-frame is-${mobile ? 'phone' : 'desktop'}`} style={{ width: frameW, height: frameH, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <StorePage name={shopName} title={base.title} price={base.price} image={real ? base.image.replace(/width=160$/, 'width=800') : base.image} />
          {/* Markup from the shared core (escaped there), same as on the store. */}
          <div dangerouslySetInnerHTML={{ __html: bar }} />
        </div>
      </div>
    </div>
  );
}
