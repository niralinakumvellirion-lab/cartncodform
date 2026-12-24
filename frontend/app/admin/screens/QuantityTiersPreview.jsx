'use client';

import { useState } from 'react';

// ── Colour-accessibility helpers ──────────────────────────────────────────────

const ACCENT_RE = /^#[0-9A-Fa-f]{6}$/;

function hexLuminance(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Returns '#ffffff' or '#171A22', whichever meets >= 3:1 contrast on bgHex (bold labels; white wins on mid tones).
 * Falls back to '#ffffff' on invalid input.
 */
export function pickReadableText(bgHex) {
  if (!ACCENT_RE.test(bgHex)) return '#ffffff';
  const lum = hexLuminance(bgHex);
  return 1.05 / (lum + 0.05) >= 3 ? '#ffffff' : '#171A22';
}

function chipTextOnTint(accentHex) {
  if (!ACCENT_RE.test(accentHex)) return '#171A22';
  const L = hexLuminance(accentHex);
  // Effective luminance of accent at ~10% opacity on white
  const tintL = 0.9 + 0.1 * L;
  const lighter = Math.max(L, tintL) + 0.05;
  const darker = Math.min(L, tintL) + 0.05;
  return lighter / darker >= 4.5 ? accentHex : '#171A22';
}

// ── Pricing ───────────────────────────────────────────────────────────────────

/**
 * Discounted unit price — replicates backend/utils/quantityTiers.js discountedUnitPrice.
 * Same rounding rule (round half-up to 2 d.p.) so COD, function and preview stay in sync.
 * Verified identical on: [[999,10],[999,15],[999,25],[1000,33],[1,1],[100,80]]
 */
export function discountedUnitPrice(price, percent) {
  const raw = price * (1 - percent / 100);
  return Math.round((raw + Number.EPSILON) * 100) / 100;
}

// ── Defaults ──────────────────────────────────────────────────────────────────

const FALLBACK_TIERS = [
  { minQty: 2, percent: 10, badge: '' },
  { minQty: 3, percent: 15, badge: 'Most popular' },
  { minQty: 4, percent: 25, badge: 'Best value' },
];
const FALLBACK_HEADING = 'Buy more, save more';
const FALLBACK_ACCENT = '#4F46E5';

function defaultSelectedIdx(tiers) {
  const n = tiers.length;
  const mid = Math.floor((n - 1) / 2);
  let best = -1, bestDist = Infinity;
  for (let i = 0; i < n; i++) {
    if (tiers[i].badge && String(tiers[i].badge).trim()) {
      const d = Math.abs(i - mid);
      if (d < bestDist) { bestDist = d; best = i; }
    }
  }
  return best >= 0 ? best : mid;
}

// ── Rows preview (mirrors the storefront "rows" layout in ccf-tiers.js) ───────

/**
 * Builds the rows shown by the rows layout: one per tier, plus an optional
 * "1 item, standard price" row when showSingle is on and the first tier starts above 1.
 * Exported for tests.
 */
export function buildRowOptions(tiers, showSingle) {
  const rows = tiers.map((t) => ({
    qty: Number(t.minQty),
    percent: Number(t.percent) || 0,
    amount: Number(t.amount) || 0,
    freeQty: Number(t.freeQty) || 0,
    price: Number(t.price) || 0,
    discounted: true,
    badge: t.badge || '',
    subtitle: t.subtitle || '',
    ...(t.freeShipping ? { freeShipping: true } : {}),
    ...(t.gift && t.gift.variantId ? { gift: t.gift } : {}),
  }));
  if (showSingle && rows.length && rows[0].qty > 1) {
    rows.unshift({ qty: 1, percent: 0, amount: 0, discounted: false, badge: '', subtitle: 'Standard price' });
  }
  return rows;
}

/**
 * Price of `qty` items under a tier — same rule as backend/utils/quantityTiers.tierTotal:
 * flat 'amount' off the bundle (never below 0), or % off each item rounded per item.
 * `tier` is any object with percent / amount; null = full price.
 */
export function bundleTotal(price, qty, tier, discountType) {
  const full = Math.round(price * qty * 100) / 100;
  if (!tier || tier.discounted === false) return full;
  if (discountType === 'amount') return Math.max(0, Math.round((full - (Number(tier.amount) || 0)) * 100) / 100);
  if (discountType === 'free') return Math.round(price * Math.max(0, qty - (Number(tier.freeQty) || 0)) * 100) / 100;
  if (discountType === 'bxgy') return full;
  if (discountType === 'bundle') {
    // Phase 96: one set-price bundle of `qty` items (never above full price).
    const set = Number(tier.price) || 0;
    const n = Number(tier.minQty != null ? tier.minQty : tier.qty);
    return n === qty && set > 0 ? Math.min(full, set) : full;
  }
  return Math.round(discountedUnitPrice(price, Number(tier.percent) || 0) * qty * 100) / 100;
}

/**
 * "+ Free shipping · Free gift: Wax" (same text as the storefront widget), '' when no perks.
 * Rewards carry upward: pass all tiers and a tier's rewards include those of lower tiers.
 */
export function perksText(tier, allTiers) {
  if (!tier) return '';
  const minQty = Number(tier.minQty != null ? tier.minQty : tier.qty);
  let ship = false;
  let gift = null;
  for (const t of allTiers || [tier]) {
    if (!(Number(t.minQty != null ? t.minQty : t.qty) <= minQty)) continue;
    if (t.freeShipping) ship = true;
    if (t.gift && t.gift.variantId) gift = t.gift;
  }
  const parts = [];
  if (ship) parts.push('Free shipping');
  if (gift) parts.push(`Free gift: ${String(gift.title || 'gift').slice(0, 60)}`);
  return parts.length ? `+ ${parts.join(' · ')}` : '';
}

const PERK_STYLE = { display: 'block', fontSize: 12, fontWeight: 700, color: '#0F766E', marginTop: 2 };

/** Normalised price kind of an offer: 'percent' (default), 'amount' or 'free'. */
export function kindOf(qt) {
  return qt && ['amount', 'free', 'bxgy', 'bundle'].includes(qt.discountType) ? qt.discountType : 'percent';
}

/** "Buy 3", or "Buy 1 get 1" for free-unit tiers (same text as the storefront widget). */
export function buyLabel(tier, discountType) {
  if (discountType === 'free') {
    const f = Number(tier.freeQty) || 0;
    return `Buy ${Number(tier.minQty) - f} get ${f} free`;
  }
  if (discountType === 'bxgy') return `Buy ${tier.minQty} get ${Number(tier.freeQty) || 0} free`;
  return `Buy ${tier.minQty}`;
}

/** "1 free", "10% off" / "10% OFF", or "Save ₹200" / "SAVE ₹200" for flat-amount tiers. */
export function offLabel(tier, discountType, currencySymbol, upper) {
  if (discountType === 'free' || discountType === 'bxgy') return `${Number(tier.freeQty) || 0}${upper ? ' FREE' : ' free'}`;
  if (discountType === 'amount') return (upper ? 'SAVE ' : 'Save ') + money(currencySymbol, Number(tier.amount) || 0);
  if (discountType === 'bundle') return (upper ? 'FOR ' : 'for ') + money(currencySymbol, Number(tier.price) || 0);
  return `${tier.percent}${upper ? '% OFF' : '% off'}`;
}

function money(sym, n) {
  const v = Math.round(n * 100) / 100;
  const digits = Number.isInteger(v) ? 0 : 2;
  return sym + v.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** "Unlock your discount" on each option, as on the store when the offer waits for the popup. */
function LockPill({ accent }) {
  return (
    <span data-testid="lock-pill" style={{ display: 'block', flexBasis: '100%', boxSizing: 'border-box', marginTop: 8, padding: '7px 6px', borderRadius: 8, background: accent, color: pickReadableText(accent), fontSize: 11, fontWeight: 800, lineHeight: 1.2, textAlign: 'center' }}>
      Unlock your discount
    </span>
  );
}

function RowsPreview({ qt, tiers, accent, price, currencySymbol, sel: selProp, onSelect, viewOnly = false }) {
  const showSingle = qt.showSingle === true;
  const showCompareAt = qt.showCompareAt !== false;
  const showTotal = qt.showTotal !== false;
  const topLabel = String(qt.topLabel || '').trim();
  const footerNote = String(qt.footerNote || '').trim();
  const rows = buildRowOptions(tiers, showSingle);
  const [selOwn, setSelOwn] = useState(() => Math.min(showSingle ? 1 : 0, rows.length - 1));
  // Phase 93: the parent owns the choice when it shows the Add to cart button, so the button total
  // is the selected row's total (it used to follow a different, default row).
  const sel = selProp != null ? selProp : selOwn;
  const setSel = onSelect || setSelOwn;
  const active = rows[Math.min(sel, rows.length - 1)] || rows[0];
  const badgeText = pickReadableText(accent);
  const discountType = kindOf(qt);

  return (
    <div>
      {topLabel ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, fontWeight: 700, color: chipTextOnTint(accent), textTransform: 'uppercase', letterSpacing: '.06em', margin: '0 0 12px' }}>
          <span style={{ flex: 1, height: 1, background: '#E1E4EA' }} />
          {topLabel}
          <span style={{ flex: 1, height: 1, background: '#E1E4EA' }} />
        </div>
      ) : null}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {rows.map((r, i) => {
          const on = sel >= 0 && r === active;
          const rowTotal = bundleTotal(price, r.qty, r, discountType);
          const each = rowTotal / r.qty;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              onClick={() => setSel(i)}
              style={{
                position: 'relative', display: 'flex', alignItems: 'center', gap: 12, flexWrap: qt.locked ? 'wrap' : 'nowrap',
                width: '100%', boxSizing: 'border-box', textAlign: 'left', fontFamily: 'inherit',
                background: on ? accent + '1A' : '#fff',
                border: `${on ? 2 : 1}px solid ${on ? accent : '#C7CBD6'}`,
                borderRadius: 12, padding: 14, cursor: 'pointer',
              }}
            >
              {r.badge ? (
                <span style={{ position: 'absolute', top: 0, right: 14, transform: 'translateY(-50%)', background: accent, color: badgeText, fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '2px 10px', whiteSpace: 'nowrap' }}>
                  {String(r.badge).slice(0, 20)}
                </span>
              ) : null}
              {viewOnly ? null : (
              <span aria-hidden="true" data-testid="row-radio" style={{ width: 18, height: 18, borderRadius: '50%', border: `2px solid ${on ? accent : '#C7CBD6'}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxSizing: 'border-box' }}>
                {on ? <span style={{ width: 10, height: 10, borderRadius: '50%', background: accent }} /> : null}
              </span>
              )}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 800, color: '#171A22', flexWrap: 'wrap' }}>
                  {r.qty === 1 ? '1 item' : `${r.qty} items`}
                  {r.discounted ? (
                    <span style={{ fontSize: 11, fontWeight: 800, background: accent, color: badgeText, borderRadius: 4, padding: '2px 6px' }}>
                      {offLabel(r, discountType, currencySymbol, true)}
                    </span>
                  ) : null}
                </span>
                {r.subtitle ? <span style={{ display: 'block', fontSize: 12, color: '#4A5062' }}>{String(r.subtitle).slice(0, 40)}</span> : null}
                {r.discounted && perksText(r, rows) ? <span style={PERK_STYLE}>{perksText(r, rows)}</span> : null}
              </span>
              <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: '#171A22' }}>{money(currencySymbol, rowTotal)}</span>
                {showCompareAt && r.discounted && rowTotal < price * r.qty ? (
                  <s style={{ fontSize: 12, color: '#6B7280' }}>{money(currencySymbol, price * r.qty)}</s>
                ) : null}
                {r.qty > 1 ? <span style={{ fontSize: 11, color: '#4A5062' }}>{money(currencySymbol, each)} / each</span> : null}
              </span>
              {qt.locked && r.discounted ? <LockPill accent={accent} /> : null}
            </button>
          );
        })}
      </div>
      {(footerNote || showTotal) ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 12, fontSize: 13, color: '#171A22' }}>
          {footerNote ? <span style={{ fontWeight: 700, color: '#0F766E' }}>{footerNote}</span> : <span />}
          {showTotal && active ? (
            <span style={{ fontWeight: 800 }}>Total: {money(currencySymbol, bundleTotal(price, active.qty, qt.locked ? null : active, discountType))}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ── Cart progress bar (Buy X, pick Y free) ───────────────────────────────────
// Same steps as the storefront cart (ccf-bxgy-cart.js progressHtml): "Buy 1 / No discount", then one
// circle per tier. Shown with 1 item bought, so the next circle is highlighted.
export function cartSteps(tiers, sameFree = false, bundleSym = null) {
  const list = (tiers || []).filter((t) => Number(t.minQty) > 0);
  // Phase 93d: same-product offers put the bought count in the circle ("Buy 2") and the reward
  // under it ("Get 1 free"), like the other offers. 3 items = buy 2, get 1 free.
  const buyOf = (t) => (sameFree ? Number(t.minQty) - (Number(t.freeQty) || 0) : Number(t.minQty));
  const steps = list.length && buyOf(list[0]) > 1 ? [{ q: 1, label: 'No discount' }] : [];
  // Phase 96: "Buy N for a set price" — the price under the circle (bundleSym = currency symbol).
  list.forEach((t) => steps.push({
    q: buyOf(t),
    label: bundleSym != null ? money(bundleSym, Number(t.price) || 0) : `Get ${Number(t.freeQty) || 0} free`,
  }));
  return steps;
}

/**
 * Items the shopper has bought, for the circles. Same-product offers count every item in the cart,
 * free ones too, so the free items already earned are taken off: 3 items with "buy 2 get 1" = bought 2.
 */
export function boughtCount(tiers, items, sameFree = false) {
  if (!sameFree) return items;
  let free = 0;
  (tiers || []).forEach((t) => { if (Number(t.minQty) > 0 && items >= Number(t.minQty)) free = Number(t.freeQty) || 0; });
  return items - free;
}

/** Same text as the storefront cart (ccf-bxgy-cart.js progressMessage). */
export function progressMessage(tiers, paid, sameFree = false, bundleSym = null) {
  const list = (tiers || []).filter((t) => Number(t.minQty) > 0);
  if (!list.length) return '';
  const next = list.find((t) => paid < Number(t.minQty));
  const top = list[list.length - 1];
  if (bundleSym != null) {
    return next
      ? `Add ${Number(next.minQty) - paid} more to get ${next.minQty} for ${money(bundleSym, Number(next.price) || 0)}`
      : `Unlocked: ${top.minQty} for ${money(bundleSym, Number(top.price) || 0)}`;
  }
  if (sameFree) {
    return next
      ? `Add ${Number(next.minQty) - paid} more to get ${Number(next.freeQty) || 0} Free`
      : `Unlocked: ${Number(top.freeQty) || 0} Free`;
  }
  return next
    ? `Add ${Number(next.minQty) - paid} more to unlock Buy ${next.minQty}, Get ${Number(next.freeQty) || 0} Free`
    : `Unlocked: Buy ${top.minQty}, Get ${Number(top.freeQty) || 0} Free`;
}

function MessageProgress({ tiers, color, paid, style, heading, sameFree, bundleSym = null }) {
  const list = (tiers || []).filter((t) => Number(t.minQty) > 0);
  const max = Number(list[list.length - 1].minQty) || 1;
  const pct = Math.min(100, (paid / max) * 100);
  const msg = progressMessage(list, paid, sameFree, bundleSym);
  if (style === 'bar') {
    return (
      <div style={{ background: '#fff', borderRadius: 12, padding: '12px 14px', border: '1px solid #E1E4EA' }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8, color: '#111' }}>{msg}</div>
        <div style={{ height: 8, borderRadius: 999, background: '#E5E7EB', overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 999 }} />
        </div>
      </div>
    );
  }
  const onText = pickReadableText(color);
  return (
    <div style={{ borderRadius: 14, padding: '16px 18px 42px', border: `1px solid ${color}40`, background: `${color}12` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color }}>{heading || (bundleSym != null ? 'Mix & match' : 'Buy more, get free')}</span>
        <span style={{ fontSize: 13, color: '#6B7280' }}>{Math.min(paid, max)} / {max}</span>
      </div>
      <div style={{ fontSize: 15, fontWeight: 600, color: '#111', margin: '6px 0 16px' }}>{msg}</div>
      <div style={{ position: 'relative', height: 6, borderRadius: 999, background: '#E5E7EB', marginRight: 16 }}>
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: color }} />
        {list.map((t) => {
          const on = paid >= Number(t.minQty);
          return (
            <div key={t.minQty} style={{ position: 'absolute', top: '50%', left: `${(Number(t.minQty) / max) * 100}%`, transform: 'translate(-50%,-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <span style={{ width: 30, height: 30, boxSizing: 'border-box', borderRadius: '50%', background: on ? color : '#fff', border: `2px solid ${on ? color : '#E5E7EB'}`, color: on ? onText : '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>{t.minQty}</span>
              <span style={{ position: 'absolute', top: 34, fontSize: 11, fontWeight: 700, color: on ? color : '#6B7280', whiteSpace: 'nowrap' }}>{bundleSym != null ? money(bundleSym, Number(t.price) || 0) : `${Number(t.freeQty) || 0} FREE`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Phase 99: the cart's "You saved ₹N" banner (same look as ccf-bxgy-cart.js savingsHtml), with the
 * party popper at its top right. `amount` is an example saving.
 */
const POPPER = (
  <svg viewBox="0 0 40 40" width="22" height="22" aria-hidden="true">
    <path d="M6 36 L16 12 L28 24 Z" fill="#FFC83D" stroke="#B7791F" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M9.5 28 L13 19.5 M12.5 31 L18 17.5 M16.5 32.5 L22.5 20" stroke="#FF5A5F" strokeWidth="2" strokeLinecap="round" />
    <circle cx="31" cy="8" r="2.2" fill="#3DA5FF" /><circle cx="24" cy="5" r="1.8" fill="#FF5A5F" /><circle cx="35" cy="16" r="1.8" fill="#7BD88F" />
    <path d="M21 11 l2-5 M27 14 l5-3 M26 19 l6 0" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
export function SavingsBannerPreview({ banner, amount = '₹201' }) {
  const b = banner || {};
  if (b.enabled === false) return null;
  const bg = ACCENT_RE.test(b.bgColor || '') ? b.bgColor : '#16A34A';
  const fg = ACCENT_RE.test(b.textColor || '') ? b.textColor : '#FFFFFF';
  const parts = String(b.text || 'You saved {amount}').split('{amount}');
  // Phase 99b: one plain rectangle, the popper right after the text.
  return (
    <div data-testid="savings-banner" role="status" style={{
      display: 'flex', alignItems: 'center', gap: 6, margin: '8px 0 0', padding: '6px 10px',
      borderRadius: 4, background: bg, color: fg, fontSize: 14, fontWeight: 600, lineHeight: 1.3,
    }}>
      <span>{parts.map((p, i) => (<span key={i}>{p}{i < parts.length - 1 ? <b style={{ fontWeight: 700 }}>{amount}</b> : null}</span>))}</span>
      {b.popper !== false ? (
        <span data-testid="savings-popper" style={{ display: 'inline-flex', width: 22, height: 22 }}>{POPPER}</span>
      ) : null}
    </div>
  );
}

export function CartProgressPreview({ tiers, color, paid = 1, style = 'circles', heading = '', sameFree = false, bundleSym = null, banner = null }) {
  const steps = cartSteps(tiers, sameFree, bundleSym);
  if (!steps.length) return null;
  if (style === 'boxed' || style === 'bar') {
    return (
      <div data-testid="cart-progress-preview" style={{ marginTop: 16 }}>
        <p style={{ fontSize: 13, fontWeight: 700, margin: '0 0 6px', color: '#171A22' }}>In the cart</p>
        <MessageProgress tiers={tiers} color={color} paid={paid} style={style} heading={heading} sameFree={sameFree} bundleSym={bundleSym} />
        {banner ? <SavingsBannerPreview banner={banner} /> : null}
      </div>
    );
  }
  const bought = boughtCount(tiers, paid, sameFree);
  let at = -1;
  steps.forEach((st, i) => { if (bought >= st.q) at = i; });
  const fill = at < 0 || steps.length < 2 ? 0 : Math.min(100, (at / (steps.length - 1)) * 100);
  const onText = pickReadableText(color);
  return (
    <div data-testid="cart-progress-preview" style={{ marginTop: 16 }}>
      <p style={{ fontSize: 13, fontWeight: 700, margin: '0 0 6px', color: '#171A22' }}>In the cart</p>
      <div style={{ background: '#fff', borderRadius: 12, padding: '14px 10px 10px', border: '1px solid #E1E4EA' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
          <div style={{ position: 'absolute', top: 21, left: 24, right: 24, height: 3, background: '#E5E7EB', borderRadius: 3 }}>
            <div style={{ width: `${fill}%`, height: '100%', background: color, borderRadius: 3 }} />
          </div>
          {steps.map((st, i) => {
            const on = i <= at;
            const next = i === at + 1;
            return (
              <div key={st.q} style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', width: 64, textAlign: 'center' }}>
                <div style={{
                  width: 46, height: 46, borderRadius: '50%', boxSizing: 'border-box',
                  border: `2px solid ${on || next ? color : '#D1D5DB'}`,
                  background: on ? color : '#fff',
                  color: on ? onText : next ? color : '#6B7280',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, lineHeight: 1.1,
                }}>
                  {`Buy ${st.q}`}
                </div>
                <div style={{ fontSize: 11, marginTop: 6, color: on ? color : '#6B7280', fontWeight: 600, whiteSpace: 'nowrap' }}>{st.label}</div>
              </div>
            );
          })}
        </div>
      </div>
      {banner ? <SavingsBannerPreview banner={banner} /> : null}
    </div>
  );
}

// ── TierPreview ───────────────────────────────────────────────────────────────

/**
 * Pure-presentational preview of the quantity-tier widget.
 * Props: config (full DiscountConfig doc), price (number), currencySymbol (string)
 */
export function TierPreview({ config, price = 999, currencySymbol = '₹' }) {
  const qt = (config && config.quantityTiers) || {};

  const rawTiers =
    Array.isArray(qt.tiers) && qt.tiers.length >= 1 && qt.tiers.length <= 4
      ? qt.tiers.filter((t) => Number.isInteger(Number(t.minQty)) && Number(t.minQty) > 0)
      : [];
  const tiers = rawTiers.length > 0 ? rawTiers : FALLBACK_TIERS;

  const heading =
    (qt.heading && String(qt.heading).trim()) || FALLBACK_HEADING;
  const accent = ACCENT_RE.test(qt.accentColor)
    ? qt.accentColor
    : FALLBACK_ACCENT;
  const layout = qt.layout === 'list' || qt.layout === 'rows' ? qt.layout : 'cards';
  const discountType = kindOf(qt);

  // Phase 93e: 'free' offers show the same cards / rows / list, view only: nothing selected or clickable.
  const viewOnly = discountType === 'free' || discountType === 'bundle';
  const [selState, setSelState] = useState(() => defaultSelectedIdx(tiers));
  const sel = viewOnly ? -1 : selState;
  const setSel = viewOnly ? () => {} : setSelState;
  const rowOptions = buildRowOptions(tiers, qt.showSingle === true);
  const [rowSel, setRowSel] = useState(() => Math.min(qt.showSingle === true ? 1 : 0, rowOptions.length - 1));
  const activeRow = rowOptions[Math.min(rowSel, rowOptions.length - 1)] || rowOptions[0];
  // Locked: the store's button shows the full price until the shopper fills in the popup.
  const ctaTotal = layout === 'rows'
    ? bundleTotal(price, activeRow.qty, activeRow.discounted && !qt.locked ? activeRow : null, discountType)
    : bundleTotal(price, Number((tiers[sel] || tiers[0]).minQty), qt.locked ? null : tiers[sel] || tiers[0], discountType);

  const tint = accent + '1A';
  const badgeTextColor = pickReadableText(accent);
  const chipText = chipTextOnTint(accent);

  // Shared card padding — identical for every card so heights are equal in a grid
  const CARD_PADDING = '20px 8px 14px';

  const cardStyle = (i) => ({
    position: 'relative',
    background: i === sel ? tint : '#fff',
    border: `${i === sel ? 2 : 1}px solid ${i === sel ? accent : '#C7CBD6'}`,
    borderRadius: 12,
    padding: CARD_PADDING,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    cursor: 'pointer',
    textAlign: 'center',
    width: '100%',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    // Focus visible outline rendered by browser default, guided by accent
    outlineColor: accent,
    outlineOffset: 2,
  });

  const chipStyle = (selected) => ({
    fontSize: 13,
    fontWeight: 800,
    color: selected ? pickReadableText(accent) : chipText,
    background: selected ? accent : tint,
    borderRadius: 6,
    padding: '3px 9px',
    display: 'inline-block',
    marginBottom: 8,
  });

  const floatingBadgeStyle = {
    position: 'absolute',
    top: 0,
    left: '50%',
    transform: 'translate(-50%, -50%)',
    background: accent,
    color: badgeTextColor,
    fontSize: 11,
    fontWeight: 700,
    borderRadius: 999,
    padding: '3px 10px',
    whiteSpace: 'nowrap',
    maxWidth: 'calc(100% - 8px)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    lineHeight: 1.4,
    pointerEvents: 'none',
  };

  const inlineBadgeStyle = {
    display: 'inline-block',
    background: accent,
    color: badgeTextColor,
    fontSize: 11,
    fontWeight: 700,
    borderRadius: 999,
    padding: '2px 8px',
    marginLeft: 8,
    verticalAlign: 'middle',
    maxWidth: 120,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    lineHeight: 1.4,
  };

  return (
    <div>
      <p style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px', color: '#171A22' }}>
        Live preview
      </p>

      {/* Grey product panel */}
      <div style={{ background: '#F6F7F9', borderRadius: 12, padding: 18 }}>
        <p style={{ fontSize: 15, fontWeight: 700, margin: '0 0 4px', color: '#171A22' }}>
          Example product
        </p>
        <p style={{ fontSize: 18, fontWeight: 800, margin: '0 0 14px', color: '#171A22' }}>
          {currencySymbol}{price.toLocaleString('en-IN')}
        </p>
        <p
          style={{
            fontSize: 14,
            fontWeight: 800,
            margin: '0 0 10px',
            color: '#171A22',
            wordBreak: 'break-word',
          }}
        >
          {heading}
        </p>

        <div data-testid="tier-options" aria-disabled={viewOnly || undefined} style={viewOnly ? { pointerEvents: 'none' } : undefined}>
        {layout === 'rows' ? (
          <RowsPreview qt={qt} tiers={tiers} accent={accent} price={price} currencySymbol={currencySymbol} sel={viewOnly ? -1 : rowSel} onSelect={viewOnly ? () => {} : setRowSel} viewOnly={viewOnly} />
        ) : layout === 'cards' ? (
          <div
            style={{
              display: 'grid',
              // auto-fit keeps N columns on wide screens, collapses to 2 on narrow
              gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
              gap: 10,
              paddingTop: 12, // reserve space so floating badges are not clipped
            }}
          >
            {tiers.map((t, i) => {
              const unitPrice = bundleTotal(price, Number(t.minQty), t, discountType) / Number(t.minQty);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={i === sel}
                  onClick={() => setSel(i)}
                  style={cardStyle(i)}
                >
                  {t.badge ? (
                    <span style={floatingBadgeStyle}>
                      {String(t.badge).slice(0, 20)}
                    </span>
                  ) : null}
                  <span
                    style={{
                      fontSize: 15,
                      fontWeight: 800,
                      color: '#171A22',
                      display: 'block',
                      marginBottom: 6,
                    }}
                  >
                    {buyLabel(t, discountType)}
                  </span>
                  <span style={chipStyle(i === sel)}>{offLabel(t, discountType, currencySymbol, false)}</span>
                  <span style={{ fontSize: 12, color: '#4A5062', display: 'block' }}>
                    {money(currencySymbol, unitPrice)} each
                  </span>
                  {perksText(t, tiers) ? <span style={PERK_STYLE}>{perksText(t, tiers)}</span> : null}
                  {qt.locked ? <LockPill accent={accent} /> : null}
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tiers.map((t, i) => {
              const unitPrice = bundleTotal(price, Number(t.minQty), t, discountType) / Number(t.minQty);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={i === sel}
                  onClick={() => setSel(i)}
                  style={{
                    background: i === sel ? tint : '#fff',
                    border: `${i === sel ? 2 : 1}px solid ${
                      i === sel ? accent : '#E1E4EA'
                    }`,
                    borderRadius: 10,
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: qt.locked ? 'wrap' : 'nowrap',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    width: '100%',
                    boxSizing: 'border-box',
                    textAlign: 'left',
                    fontFamily: 'inherit',
                    outlineColor: accent,
                    outlineOffset: 2,
                  }}
                >
                  <div>
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        color: '#171A22',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {buyLabel(t, discountType)}
                      {t.badge ? (
                        <span style={inlineBadgeStyle}>
                          {String(t.badge).slice(0, 20)}
                        </span>
                      ) : null}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        color: '#4A5062',
                        display: 'block',
                        marginTop: 2,
                      }}
                    >
                      {money(currencySymbol, unitPrice)} each
                    </span>
                    {perksText(t, tiers) ? <span style={PERK_STYLE}>{perksText(t, tiers)}</span> : null}
                  </div>
                  <span
                    style={{
                      ...chipStyle(i === sel),
                      marginBottom: 0,
                      flexShrink: 0,
                      marginLeft: 12,
                    }}
                  >
                    {offLabel(t, discountType, currencySymbol, false)}
                  </span>
                  {qt.locked ? <LockPill accent={accent} /> : null}
                </button>
              );
            })}
          </div>
        )}
        </div>
        {qt.ownButton !== false && !viewOnly ? (
          <button
            type="button"
            data-testid="preview-cta"
            style={{
              display: 'block', width: '100%', marginTop: 14, padding: '13px 18px', border: 0, borderRadius: 999,
              background: accent, color: badgeTextColor, fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'default',
            }}
          >
            Add to cart · {money(currencySymbol, ctaTotal)}
          </button>
        ) : null}
      </div>

      {discountType === 'bxgy' || discountType === 'free' || discountType === 'bundle' ? (
        <CartProgressPreview tiers={tiers} color={ACCENT_RE.test(qt.progressColor || '') ? qt.progressColor : accent} style={qt.progressStyle} heading={heading} sameFree={discountType === 'free'} bundleSym={discountType === 'bundle' ? currencySymbol : null} banner={qt.savingsBanner || { enabled: true }} />
      ) : null}

      <p style={{ fontSize: 12, color: '#4A5062', marginTop: 8, marginBottom: 0 }}>
        Prices shown are examples. On the real page each card uses the
        product&apos;s own price.
      </p>
    </div>
  );
}
