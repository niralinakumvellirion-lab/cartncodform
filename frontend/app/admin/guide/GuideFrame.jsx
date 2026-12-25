'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { displayFont, landingFont } from '../../components/landing/font';
import { createLiquid } from '../../components/landing/liquid';
import { GUIDE_CSS, SHARED_CSS } from './styles';

// The desktop design fills any window from 1300×800 up; a smaller one gets it scaled down, never below MIN_SCALE.
// Under PHONE px it is the phone layout.
const WIDE = 1300;
const TALL = 800;
const MIN_SCALE = 0.72;
export const PHONE = 900;
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The full-screen setup page: logo on top, one glass card on the website's dark liquid. children(phone) draws
 * what is in the card. onPoint(x, y): the pointer as -0.5 to 0.5 of the page, for the tilt of the shop.
 */
export default function GuideFrame({ children, cardClass = '', onPoint }) {
  const root = useRef(null);
  const fit = useRef(null);
  const card = useRef(null);
  const scale = useRef(1);
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth < PHONE);
  const [flat, setFlat] = useState(false);
  const isPhone = useRef(phone);
  isPhone.current = phone;

  useIsoLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const t0 = performance.now();
    const now = () => (performance.now() - t0) / 1000 + 20;
    // Canvases of our own: a browser draws a "broken" picture on one that lost its WebGL, so those are removed.
    const [back, front] = ['gd-back', 'gd-front'].map((name) => {
      const c = document.createElement('canvas');
      c.className = name;
      c.setAttribute('aria-hidden', 'true');
      return c;
    });
    fit.current.prepend(back);
    fit.current.append(front);
    let liq = null;
    const lose = () => { liq = null; back.remove(); front.remove(); setFlat(true); };
    try { liq = createLiquid(back, null, front); } catch { liq = null; }
    if (liq) { setFlat(false); [back, front].forEach((c) => c.addEventListener('webglcontextlost', lose, { once: true })); } else lose();

    const paint = (t) => {
      const c = card.current;
      if (!liq || !c) return;
      liq.shapes([[c.offsetLeft, c.offsetTop, c.offsetLeft + c.offsetWidth, c.offsetTop + c.offsetHeight]], 36, isPhone.current ? 8 : 12, [[13, 13, 24]], 1);
      liq.render(calm ? 20 : t, 0);
    };
    const size = () => {
      const vw = el.clientWidth || window.innerWidth;
      const vh = el.clientHeight || window.innerHeight;
      const small = vw < PHONE;
      isPhone.current = small;
      setPhone(small);
      const k = small ? 1 : Math.max(MIN_SCALE, Math.min(1, vw / WIDE, vh / TALL));
      scale.current = k;
      Object.assign(fit.current.style, { width: `${vw / k}px`, height: `${vh / k}px`, transform: k === 1 ? 'none' : `scale(${k})` });
      if (liq) { liq.resize(vw / k, vh / k, 0, 1); paint(now()); }
    };
    size();
    window.addEventListener('resize', size);

    let raf = 0;
    let last = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || !liq) return;
      const t = now();
      if (!liq.busy(t) && t - last < 1 / 32) return;
      last = t;
      paint(t);
    };
    if (liq) raf = requestAnimationFrame(frame);

    const at = (e) => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left) / scale.current, (e.clientY - r.top) / scale.current]; };
    const move = (e) => {
      const [x, y] = at(e);
      if (liq) { liq.point(x, y); if (!calm) liq.drop(x, y, now(), 0); }
      if (!calm && !isPhone.current && onPoint) onPoint((x * scale.current) / el.clientWidth - 0.5, (y * scale.current) / el.clientHeight - 0.5);
    };
    const press = (e) => { if (liq && !calm) { const [x, y] = at(e); liq.drop(x, y, now(), 0, true); } };
    const leave = () => { if (liq) liq.point(null); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', press);
      el.removeEventListener('pointerleave', leave);
      [back, front].forEach((c) => c.removeEventListener('webglcontextlost', lose));
      if (liq) liq.destroy();
      back.remove();
      front.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main ref={root} className={`gd ${landingFont.className} ${displayFont.variable}${phone ? ' is-phone' : ''}${flat ? ' is-flat' : ''}`}>
      <InlineStyle css={SHARED_CSS + GUIDE_CSS} />
      <div ref={fit} className="gd-fit">
        <div className="gd-in">
          <div className="gd-brand"><img src="/logo.png" alt="" />ShopiReachBoost</div>
          <div ref={card} className={`gd-card ${cardClass}`}>{children(phone)}</div>
        </div>
      </div>
    </main>
  );
}
