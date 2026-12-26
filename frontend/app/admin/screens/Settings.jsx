'use client';

import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect, useRef, useId } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { Button, Empty, Field, Foot, Icon as LookIcon, Loading, Note, Option, Page, Places, Section, Side, Switch } from '../look';
import { ColorRow, FIELD_CSS, FocusRow, ImageRow, PictureRow, PillsRow, RadiusRow, SelectRow, SwitchRow, TextRow } from '../settings/fields';
import { ChannelsTab, GENERAL_CSS, MessageSide, OftenTab, SETTINGS_TABS, VoiceTab } from '../settings/general';
import BehaviourTab, { BEHAVIOUR_CSS, VisitSide, useBehaviour } from './PopupBehaviourCard';
import { POPUP_STYLES, getStyle, getStyleFieldValue, resolveStyleId, MOBILE_ONLY_STYLE_IDS, resolveColorSource, raysLook, RAYS_KEYS, withDesktopRays, offerFieldGroup } from '../lib/popupStyles';

// Mirrors ccf-push.js's ccfAllowButtonStyle(accentColor, ctaStyle) exactly
// (same radius/fill/shadow rules, same fallback-to-'rounded' for an
// unrecognized/missing ctaStyle) — this drives the Allow button for EVERY
// layout and style in the preview (Split/Card/Flash Sale/Gift Reveal),
// matching the storefront's own unification.
function getAllowButtonStyle(accent, ctaStyle) {
  const radius = { rounded: 14, square: 0, pill: 999, outlined: 14, soft: 14 }[ctaStyle] ?? 14;
  const sizing = {
    width: '100%',
    padding: 14,
    fontSize: 15,
    fontWeight: 700,
    borderRadius: radius,
    letterSpacing: '0.3px',
    marginBottom: 10,
  };
  if (ctaStyle === 'outlined') {
    return { ...sizing, color: accent, background: 'transparent', border: `1.5px solid ${accent}` };
  }
  if (ctaStyle === 'soft') {
    return { ...sizing, color: accent, background: accent + '1f', border: 'none' };
  }
  // rounded / square / pill / unrecognized (-> rounded)
  return {
    ...sizing, color: '#fff',
    background: `linear-gradient(135deg, ${accent}, ${accent}dd)`,
    border: 'none', boxShadow: `0 4px 15px ${accent}44`,
  };
}

// Mirrors ccf-push.js's ccfMergeConfig: mobile value wins where it is set,
// desktop fills the rest ('', null, undefined are unset; false/0 are real).
function mergeConfig(base, over) {
  const out = { ...(base || {}) };
  Object.keys(over || {}).forEach((k) => {
    const v = over[k];
    if (v === '' || v === null || v === undefined) return;
    out[k] = v;
  });
  return out;
}

// Perceived-brightness test used to pick readable secondary colours for the
// round-3 styles no matter which background the merchant chose.
function isDarkColor(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return false;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
}

const PRO_SERIF = "Georgia, 'Iowan Old Style', 'Times New Roman', serif";

// popup-style: real-deadline countdown formatting — ms must already be a
// positive real duration (this app never shows a fake per-visitor timer;
// see the countdown source rules in flash_sale's extraFields).
function formatCountdown(ms) {
  if (!(ms > 0)) return null;
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

// Icon set matching extensions/cartncodform-embed/assets/ccf-push.js's
// CCF_ICONS exactly (same Lucide-style paths) — the preview's step icons
// (loader/check/gift) must be the same glyphs a real customer sees, not
// just similar ones. 'loader' spins via the .ccf-preview-spin class (see
// the <style> block in the main render, mirroring ccf-push.js's own
// .ccf-spin/@keyframes ccfSpin).
function Icon({ name, size = 16, color, style }) {
  const common = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: color || 'currentColor', strokeWidth: 2, strokeLinecap: 'round',
    strokeLinejoin: 'round', 'aria-hidden': true,
    style: { verticalAlign: 'middle', flexShrink: 0, ...style },
  };
  if (name === 'gift') {
    return (
      <svg {...common}>
        <rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" />
        <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
        <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
      </svg>
    );
  }
  if (name === 'check') {
    return <svg {...common}><path d="M20 6 9 17l-5-5" /></svg>;
  }
  if (name === 'loader') {
    return (
      <svg {...common} className="ccf-preview-spin">
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </svg>
    );
  }
  if (name === 'bag') {
    return (
      <svg {...common}>
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
        <path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" />
      </svg>
    );
  }
  return null;
}

// Mirrors ccf-push.js's CCF_DIAL_CODES (same 12 entries, same order).
const CCF_PREVIEW_DIAL_CODES = [
  ['IN', '+91'], ['US', '+1'], ['GB', '+44'], ['AE', '+971'],
  ['CA', '+1'], ['AU', '+61'], ['SG', '+65'], ['SA', '+966'],
  ['PK', '+92'], ['BD', '+880'], ['LK', '+94'], ['NP', '+977'],
];

// --- Popup preview step machine ------------------------------------------
// Mirrors ccf-push.js's showSoftPrompt() Allow-button flow (the "new
// subscriber" path — Notification.permission !== 'granted' — since that's
// what every first-time visitor actually sees) exactly: label text/icon per
// stage, and whether a discount stage even exists at all.
const STEP_DELAY_MS = 800;

function sanitizeCodePrefix(prefix, fallback) {
  const clean = String(prefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  return clean || fallback;
}

// The Allow button's own label/icon per step — matches buildAllowBtn()'s
// plain textContent at 'prompt' and ccfSetLabel()'s icon+text at every
// later stage, verbatim (including the exact "Subscribed! Getting your
// discount..." vs "Subscribed!" branch on wantsDiscount).
function AllowButtonLabel({ step, allowText, wantsDiscount }) {
  if (step === 'setting_up') {
    return <><Icon name="loader" size={14} style={{ marginRight: 6 }} />Setting up...</>;
  }
  if (step === 'subscribed') {
    return (
      <>
        <Icon name="check" size={14} style={{ marginRight: 6 }} />
        {wantsDiscount ? 'Subscribed! Getting your discount...' : 'Subscribed!'}
      </>
    );
  }
  return allowText;
}

// Mirrors ccf-push.js's ccfParseHex + colour derivation for the status card.
function parseHexToRgb(hex) {
  const h = (hex || '').replace('#', '');
  const full = h.length === 3 ? h[0]+h[0]+h[1]+h[1]+h[2]+h[2] : h;
  if (full.length !== 6) return null;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (isNaN(r) || isNaN(g) || isNaN(b)) ? null : [r, g, b];
}
function statusCardPalette(accentHex, isSetup) {
  if (!isSetup) return {
    track: '#b7e4c7', tint: '#ecfdf3', title: '#14532d', subtitle: '#3b6b4e',
    badge: '#15803d', orbitR: 21, orbitG: 128, orbitB: 61,
  };
  const rgb = parseHexToRgb(accentHex);
  if (!rgb) return {
    track: '#e3cfe0', tint: '#f7eff6', title: '#4a1f45', subtitle: '#6b4a67',
    badge: accentHex || '#7a3b74', orbitR: 122, orbitG: 59, orbitB: 116,
  };
  const [r, g, b] = rgb;
  const mix = (ch, w) => Math.round(ch * w + 255 * (1 - w));
  const drk = (ch, by) => Math.round(ch * (1 - by));
  return {
    track: `rgb(${mix(r,0.22)},${mix(g,0.22)},${mix(b,0.22)})`,
    tint: `rgb(${mix(r,0.10)},${mix(g,0.10)},${mix(b,0.10)})`,
    title: `rgb(${drk(r,0.55)},${drk(g,0.55)},${drk(b,0.55)})`,
    subtitle: `rgb(${drk(r,0.35)},${drk(g,0.35)},${drk(b,0.35)})`,
    badge: accentHex, orbitR: r, orbitG: g, orbitB: b,
  };
}

// Status card — replaces the allow button during 'setting_up' and 'subscribed'
// preview steps. Matches ccf-push.js's ccfBuildStatusCard() structure exactly.
function StatusCard({ step, accent, font }) {
  const isSetup = step === 'setting_up';
  const pal = statusCardPalette(accent, isSetup);
  const orbitGrad = `conic-gradient(from 0deg,` +
    `rgba(${pal.orbitR},${pal.orbitG},${pal.orbitB},0) 0deg,` +
    `rgba(${pal.orbitR},${pal.orbitG},${pal.orbitB},0) 230deg,` +
    `rgba(${pal.orbitR},${pal.orbitG},${pal.orbitB},1) 360deg)`;
  return (
    <div role="status" aria-live="polite" style={{
      position: 'relative', overflow: 'hidden', boxSizing: 'border-box', width: '100%',
      borderRadius: 12, padding: 2, background: pal.track, marginBottom: 10,
      cursor: isSetup ? 'progress' : 'default',
    }}>
      <span className="ccf-status-orbit" style={{
        position: 'absolute', left: '50%', top: '50%',
        width: 420, height: 420, margin: '-210px 0 0 -210px',
        display: 'block', pointerEvents: 'none', background: orbitGrad,
      }} />
      <div style={{
        position: 'relative', minHeight: 60, borderRadius: 10, background: pal.tint,
        padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12,
        boxSizing: 'border-box',
      }}>
        <div style={{
          width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
          background: pal.badge, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {isSetup ? (
            <span className="ccf-preview-spin" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                style={{ display: 'block', transformOrigin: '9px 9px' }}>
                <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.35)" strokeWidth="2" />
                <path d="M21 12a9 9 0 1 1-6.219-8.56" stroke="#ffffff" strokeWidth="2" />
              </svg>
            </span>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff"
              strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
              style={{ display: 'block' }}>
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </div>
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontSize: 15, lineHeight: '20px', fontWeight: 600, color: pal.title, fontFamily: font }}>
            {isSetup ? 'Setting up…' : 'Subscribed!'}
          </div>
          <div style={{ fontSize: 13, lineHeight: '18px', fontWeight: 400, color: pal.subtitle, fontFamily: font }}>
            {isSetup ? 'Just a moment' : 'Getting your discount…'}
          </div>
        </div>
      </div>
    </div>
  );
}

// Shared "unlocked code" view — matches renderDiscountCode()'s HTML exactly
// (same colors-per-style, same chipBig/codeChipEmphasis sizing, same
// "Expires in N days" + pulsing "Applying your discount automatically..."
// footer). Used for BOTH the 'unlocked' and 'redirecting' steps — in
// ccf-push.js these are the SAME rendered DOM (renderDiscountCode() builds
// one content block, then a 2s setTimeout navigates away; there is no
// second, visually distinct DOM state in between). The preview shows a
// small "Redirecting…" badge on top only for the 'redirecting' step, as a
// preview-only annotation of that imminent (but never actually performed)
// navigation — see audits/popup-preview-flow-audit.txt.
function UnlockedView({ styleId, percentage, expiryDays, code, codeChipEmphasis, showRedirectingBadge, dark }) {
  // mobile-styles: Story Card also renders on a dark/photo background, same
  // as Flash Sale — the unlocked-code view needs the light-on-dark palette
  // there too, or its text is unreadable.
  const isDark = dark !== undefined ? dark : (styleId === 'flash_sale' || styleId === 'story_card');
  const chipBig = styleId === 'gift_reveal' && codeChipEmphasis !== false;
  const titleColor = isDark ? '#ffffff' : '#111827';
  const subColor = isDark ? '#d4d4d8' : '#6b7280';
  const isGift = styleId === 'gift_reveal';
  const chipBg = isDark ? 'linear-gradient(135deg,#27272a,#3f3f46)'
    : (isGift ? 'linear-gradient(135deg,#ffedd5,#fed7aa)' : 'linear-gradient(135deg,#f0f4ff,#e8edff)');
  const chipBorder = isDark ? '1.5px dashed #52525b' : (isGift ? '1.5px dashed #fb923c' : '1.5px dashed #818cf8');
  const chipCodeColor = isDark ? '#ffffff' : (isGift ? '#c2410c' : '#4338ca');
  const chipLabelColor = isDark ? '#a1a1aa' : (isGift ? '#ea580c' : '#6366f1');
  const footerColor = isDark ? '#86efac' : '#16a34a';

  return (
    <div style={{ textAlign: 'center', padding: '8px 0 4px', position: 'relative' }}>
      {showRedirectingBadge && (
        <div style={{ fontSize: 10, fontWeight: 700, color: footerColor, marginBottom: 8,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Icon name="loader" size={11} /> REDIRECTING (SIMULATED — NO REAL NAVIGATION)
        </div>
      )}
      <div style={{ color: footerColor, lineHeight: 1, marginBottom: 10,
                    display: 'flex', justifyContent: 'center' }}>
        <Icon name="gift" size={40} />
      </div>
      <div style={{ fontSize: 18, fontWeight: 800, color: titleColor, marginBottom: 4 }}>
        {percentage ? `${percentage}% OFF` : 'Discount'} Unlocked!
      </div>
      <div style={{ fontSize: 12, color: subColor, marginBottom: 14 }}>
        Expires in {expiryDays} days
      </div>
      <div style={{ background: chipBg, border: chipBorder, borderRadius: 14,
                    padding: chipBig ? 18 : 14, marginBottom: 14 }}>
        <div style={{ fontSize: 11, color: chipLabelColor, fontWeight: 600, letterSpacing: 2, marginBottom: 6 }}>
          YOUR DISCOUNT CODE
        </div>
        <div style={{ fontSize: chipBig ? 26 : 22, fontWeight: 800, letterSpacing: 4,
                      fontFamily: 'monospace', color: chipCodeColor }}>
          {code}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    fontSize: 13, color: footerColor, fontWeight: 500 }}>
        <Icon name="check" size={14} /> Applying your discount automatically...
      </div>
    </div>
  );
}

// Preview-only: shown after Deny/"No thanks"/X (reason='dismissed'), or
// after a no-discount subscribe completes (reason='closed', matching
// ccf-push.js's `if (!wantsDiscount) { setTimeout(cleanup, 900); }`).
// ccf-push.js's cleanup() just removes the popup from the DOM entirely in
// both cases (no visible state of its own); an actually-empty preview
// panel would look broken in the admin, so this stands in for "nothing is
// here right now."
// step-bar-replay-removed: no more "Click Replay to see it again" — there
// is no Replay control any more. Changing the style, device, or any
// setting is what resets the preview back to Prompt (see previewResetKey).
function DismissedNote({ device, reason = 'dismissed' }) {
  return (
    <div style={{ padding: device === 'mobile' ? '32px 16px' : '40px 16px', textAlign: 'center',
                  color: '#57534E', background: '#fff', fontSize: 14, borderRadius: 12, boxShadow: '0 0 0 1px rgba(28,25,23,.09)' }}>
      {reason === 'closed'
        ? 'Subscribed. With no discount on, the popup just closes.'
        : 'The shopper closed the popup.'}
    </div>
  );
}

// Real anchor / real width (px, in the frame's own viewport) / real overlay of
// each gallery style, taken from ccf-push.js. Desktop viewport is 1280x720,
// phone viewport 390x746; the whole frame is scaled down as one unit. On the page (phase 191) the desktop window is
// 1040 wide, so the popup is large enough to read; the popup keeps its real width.
function frameSpec(key, device, popupCfg, styleFields) {
  const overlayOn = popupCfg.showOverlay !== false;
  const splitAlpha = typeof popupCfg.overlayOpacity === 'number' ? popupCfg.overlayOpacity : 0.5;
  if (device === 'desktop') {
    const spec = {
      'classic-split': { anchor: 'center', width: 680, overlay: overlayOn ? { alpha: splitAlpha } : null },
      'classic-card': { anchor: 'bottom', width: 340 },
      flash_sale: { anchor: 'bottom', width: 340 },
      gift_reveal: { anchor: 'bottom', width: 340 },
      spotlight: { anchor: 'center', width: styleFields.shape === 'oval' ? 520 : 460, overlay: { alpha: 0.45, blur: 3 } },
      noir: { anchor: 'center', width: 780, overlay: { alpha: 0.5 } },
      color_block: { anchor: 'center', width: 740, overlay: { alpha: 0.5 } },
      gift_box: { anchor: 'center', width: 380, overlay: { alpha: 0.5 } },
      reward_card: { anchor: 'center', width: 380, overlay: { alpha: 0.5 } },
    };
    if (String(key).indexOf('offer_') === 0) return { anchor: 'center', width: 380, overlay: { alpha: 0.5 } };
    return spec[key] || { anchor: 'center', width: 340 };
  }
  const spec = {
    'classic-card': { anchor: 'center', width: 300 },
    flash_sale: { anchor: 'center', width: 300 },
    gift_reveal: { anchor: 'center', width: 300 },
    bottom_sheet: { anchor: 'bottom', width: 390, flush: true },
    top_bar: { anchor: 'top', width: 390 },
    story_card: { anchor: 'center', width: 260 },
    spotlight: { anchor: 'center', width: 358, compact: true, overlay: { alpha: 0.45, blur: 3 } },
    noir: { anchor: 'center', width: 358, compact: true, overlay: { alpha: 0.5 } },
    color_block: { anchor: 'center', width: 358, compact: true, overlay: { alpha: 0.5 } },
    gift_box: { anchor: 'center', width: 330, compact: true, overlay: { alpha: 0.5 } },
    reward_card: { anchor: 'center', width: 330, compact: true, overlay: { alpha: 0.5 } },
    coupon_sheet: { anchor: 'bottom', width: 390, flush: true, overlay: { alpha: 0.4 } },
    offer_sheet: { anchor: 'bottom', width: 390, flush: true, overlay: { alpha: 0.4 } },
  };
  if (!spec[key] && String(key).indexOf('offer_') === 0) return { anchor: 'center', width: 330, overlay: { alpha: 0.5 } };
  return spec[key] || { anchor: 'center', width: 300 };
}

// One component for both device frames. Everything (chrome, quiet page mock,
// overlay, popup) is laid out at native size inside a fixed viewport and then
// scaled together with a single transform, so the popup can never be resized
// independently of the mock page.
// Phase 108z: sunburst rays over the dark backdrop, under the popup. Same
// strings as ccf-push.js ccfSkRays (tested in popupDiscountBorder.test.js).
const CCF_RAYS_MASK = 'radial-gradient(circle,#000 0,#000 40%,rgba(0,0,0,0.6) 75%)';
const CCF_RAYS_CSS = '.ccfp-rays{animation:ccfpRays 60s linear infinite}@keyframes ccfpRays{to{transform:translate(-50%,-50%) rotate(360deg)}}';
// maxH: how tall it may be. Without it the frame fits the box it stands in.
function DeviceFrameThumb({ device, spec, children, maxH, rays = null }) {
  const phone = device === 'mobile';
  const W = phone ? 410 : 1040;
  const H = phone ? 800 : 900;
  const hostRef = useRef(null);
  const [k, setK] = useState(phone ? 0.25 : 0.2);
  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = maxH || el.clientHeight;
      if (w > 0 && h > 0) setK(Math.min(w / W, h / H));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone, W, H, maxH]);

  const block = (w, h, r, bg) => ({ width: w, height: h, borderRadius: r, background: bg, flexShrink: 0 });
  const ink = '#eceef2';
  const ink2 = '#e3e6eb';
  const pageMock = phone ? (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ height: 52, background: '#f1f3f6', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 20px' }}>
        <div style={block(90, 18, 6, ink2)} /><div style={block(26, 18, 5, ink2)} />
      </div>
      <div style={{ margin: '16px 16px 0', ...block('auto', 170, 14, ink) }} />
      <div style={{ margin: '16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{ height: 150, borderRadius: 12, background: ink, padding: 10, boxSizing: 'border-box' }}>
            <div style={{ height: 90, borderRadius: 8, background: ink2 }} />
            <div style={{ ...block('70%', 10, 5, ink2), marginTop: 12 }} />
          </div>
        ))}
      </div>
    </div>
  ) : (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ height: 64, background: '#f1f3f6', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 48px' }}>
        <div style={block(130, 24, 7, ink2)} />
        <div style={{ display: 'flex', gap: 18 }}>
          {[0, 1, 2].map((i) => <div key={i} style={block(64, 14, 7, ink2)} />)}
        </div>
      </div>
      <div style={{ margin: '28px 48px 0', ...block('auto', 230, 16, ink) }} />
      <div style={{ margin: '28px 48px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 28 }}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} style={{ height: 210, borderRadius: 14, background: ink, padding: 16, boxSizing: 'border-box' }}>
            <div style={{ height: 120, borderRadius: 10, background: ink2 }} />
            <div style={{ ...block('60%', 12, 6, ink2), marginTop: 16 }} />
          </div>
        ))}
      </div>
    </div>
  );

  const anchorStyle = spec.anchor === 'bottom'
    ? { bottom: spec.flush ? 0 : 24, left: '50%', transform: 'translateX(-50%)' }
    : spec.anchor === 'top'
    ? { top: 0, left: '50%', transform: 'translateX(-50%)' }
    : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };

  const viewport = (
    <div style={{ position: 'relative', flex: 1, background: '#f9fafb', overflow: 'hidden' }}>
      {pageMock}
      {spec.overlay && (
        <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${spec.overlay.alpha})`,
          ...(spec.overlay.blur ? { backdropFilter: `blur(${spec.overlay.blur}px)`,
            WebkitBackdropFilter: `blur(${spec.overlay.blur}px)` } : {}) }} />
      )}
      {rays && (
        <div data-ccfp-rays="1" aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none',
          ...(spec.overlay ? {} : { background: 'rgba(0,0,0,0.6)' }) }}>
          <InlineStyle css={CCF_RAYS_CSS} />
          <div className="ccfp-rays" style={{ position: 'absolute', left: '50%', top: spec.anchor === 'bottom' ? '72%' : '50%',
            width: Math.max(W, H) * 3, height: Math.max(W, H) * 3, transform: 'translate(-50%,-50%)',
            ...(rays.seconds ? { animationDuration: rays.seconds + 's' } : { animation: 'none' }),
            background: rays.background, WebkitMaskImage: CCF_RAYS_MASK, maskImage: CCF_RAYS_MASK }} />
        </div>
      )}
      <div className="ccf-frame-pop" style={{ position: 'absolute', width: spec.width, ...anchorStyle }}>
        {children}
      </div>
    </div>
  );

  const frame = phone ? (
    <div style={{ width: W, height: H, borderRadius: 54, background: 'linear-gradient(155deg,#5B5B68,#1D1D24 22%,#0E0E13 70%,#3C3C47)', boxShadow: '0 0 0 2px rgba(255,255,255,.14)', padding: 10, boxSizing: 'border-box' }}>
      <div style={{ width: '100%', height: '100%', borderRadius: 44, background: '#f9fafb', overflow: 'hidden',
        display: 'flex', flexDirection: 'column' }}>
        <div style={{ height: 34, background: '#f1f3f6', position: 'relative', flexShrink: 0 }}>
          <div style={{ position: 'absolute', top: 6, left: '50%', transform: 'translateX(-50%)',
            ...block(110, 22, 11, '#111827') }} />
          <div style={{ position: 'absolute', top: 12, left: 26, ...block(38, 9, 5, '#d5d9df') }} />
          <div style={{ position: 'absolute', top: 12, right: 26, ...block(28, 9, 5, '#d5d9df') }} />
        </div>
        {viewport}
      </div>
    </div>
  ) : (
    <div style={{ width: W, height: H, borderRadius: 28, background: '#fff',
      overflow: 'hidden', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 56, background: '#f3f4f6', borderBottom: '1px solid #e5e7eb', display: 'flex',
        alignItems: 'center', padding: '0 22px', gap: 10, flexShrink: 0 }}>
        {[0, 1, 2].map((i) => <div key={i} style={block(14, 14, 7, '#d1d5db')} />)}
        <div style={{ marginLeft: 26, ...block(520, 28, 14, '#e5e7eb') }} />
      </div>
      {viewport}
    </div>
  );

  return (
    <div ref={hostRef} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <InlineStyle css={'.ccf-frame-pop > * { width: 100% !important; max-width: none !important; box-sizing: border-box; }'} />
      <div style={{ width: W * k, height: H * k, position: 'relative', flexShrink: 0 }}>
        <div style={{ width: W, height: H, transform: `scale(${k})`, transformOrigin: 'top left',
          position: 'absolute', top: 0, left: 0 }}>
          {frame}
        </div>
      </div>
    </div>
  );
}

// The single place that turns (style, device, merchant settings) into a
// framed popup. The gallery renders it non-interactive at card size; the
// editor renders the same component larger with live handlers. Geometry comes
// only from frameSpec() above.
function FramedStyleThumb({ device, styleId, layout, cfg, styleFields, emailFieldEnabled,
  waFieldEnabled = false,
  discountOfferText, discountOfferHeadline, maxH, dismissedReason, previewProps }) {
  const key = styleId === 'classic' ? `classic-${layout}` : styleId;
  const spec = frameSpec(key, device, cfg, styleFields || {});
  if (dismissedReason) {
    return (
      <DeviceFrameThumb device={device} maxH={maxH}
        spec={{ anchor: 'center', width: device === 'mobile' ? 300 : 360 }}>
        <DismissedNote device={device} reason={dismissedReason} />
      </DeviceFrameThumb>
    );
  }
  const popupEl = styleId !== 'classic' ? (
    <StyleCardPreview styleId={styleId} cfg={cfg} styleFields={styleFields}
      emailFieldEnabled={emailFieldEnabled} waFieldEnabled={waFieldEnabled}
      compact={!!spec.compact} {...previewProps} />
  ) : (
    <ClassicPreview layout={layout} device={device} popup={cfg}
      showEmailField={emailFieldEnabled} waFieldEnabled={waFieldEnabled}
      discountOfferText={discountOfferText}
      discountOfferHeadline={discountOfferHeadline} {...previewProps} />
  );
  // Phase 108z: the rays fill the whole backdrop, like the store.
  // Phase 108z3: the seller's colour, strength, count and speed.
  const rays = String(styleId).indexOf('offer_') === 0 && (styleFields || {}).ofBgEffect === 'rays'
    ? raysLook(styleFields, device === 'mobile') : null;
  return <DeviceFrameThumb device={device} spec={spec} maxH={maxH} rays={rays}>{popupEl}</DeviceFrameThumb>;
}

// Shared Flash Sale / Gift Reveal preview, used for BOTH the desktop and
// mobile preview slots (both styles wrap the `card` layout — see
// popupStyles.js). Mirrors, but does not share code with, the storefront's
// own buildFlashSaleCard()/buildGiftRevealCard() in push-notifications.liquid
// — see audits/popup-style-audit-before.txt item 8 for why there's no
// shared runtime between the two, and the per-style parity checklist that
// keeps them visually in sync instead.
// Small circular X, top-right — matches ccf-push.js's closeBtn exactly: a
// sibling of the content section, so (per ccf-push.js) it stays mounted and
// clickable through EVERY step, including 'unlocked'/'redirecting'.
// Defaults (size 26/14px, top/right 12) match Card/Flash Sale/Gift Reveal's
// real closeBtn exactly. Split passes its own real values (28/16px, and
// 10/10 on mobile vs 12/12 on desktop) — see the two ClassicPreview split
// branches below.
// gallery-nested-button-fix: the gallery's mini-previews render this inside
// GalleryCard's own <button>, so it can't be a real <button> there too
// (invalid HTML, hydration warning) — interactive=false renders a plain,
// unclickable <span> instead. The full-size editor preview keeps the real
// <button> (interactive defaults to true).
function ClosePreviewButton({ dark, onClick, size = 26, top = 12, right = 12, fontSize = 14, background, color, radius = '50%', interactive = true }) {
  const bg = background || (dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.35)');
  const sharedStyle = { position: 'absolute', top, right, background: bg,
    color: color || '#fff', border: 'none', borderRadius: radius, width: size, height: size, fontSize,
    lineHeight: size + 'px', fontFamily: 'inherit', textAlign: 'center', zIndex: 10 };
  if (!interactive) {
    return <span aria-hidden="true" style={{ ...sharedStyle, cursor: 'default' }}>×</span>;
  }
  return (
    <button type="button" onClick={onClick} aria-label="Dismiss popup" className="ccf-style-focus"
      style={{ ...sharedStyle, cursor: 'pointer' }}>
      ×
    </button>
  );
}

// gallery-nested-button-fix: same rationale as ClosePreviewButton above —
// Allow/Deny/email-field controls are real interactive elements too, so
// they can't nest inside GalleryCard's <button> in the gallery's mini
// previews either. interactive=false swaps <button> for a plain <div> and
// <input> for a plain, read-only-looking <div> with the same text/style;
// the full-size editor preview is untouched (interactive defaults true).
function PreviewButton({ interactive = true, style, children, className, ...rest }) {
  if (!interactive) {
    // Phase 108j: keep className so button effects (shine, bounce...) play.
    // Phase 116d: a <div> does not centre its words like a <button> does, so centre them here.
    const look = { textAlign: 'center', boxSizing: 'border-box', ...style, cursor: 'default' };
    if (!look.display || look.display === 'block') Object.assign(look, { display: 'flex', alignItems: 'center', justifyContent: 'center' });
    return <div aria-hidden="true" className={className} style={look}>{children}</div>;
  }
  rest.className = className;
  return <button {...rest} style={style}>{children}</button>;
}

// Phase 107: the live popup shows "Continue with Google" above the email
// field (phase 104), so every preview shows it too. Never a real button here.
const GOOGLE_G = (
  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 7-10.3 7-17.7z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
);
function PreviewGoogle({ style = {} }) {
  const h = typeof style.height === 'number' ? style.height : 42;
  return (
    <>
      <div aria-hidden="true" data-preview-google="1" style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
        height: h, boxSizing: 'border-box', borderRadius: style.borderRadius ?? 10,
        background: '#ffffff', border: '1px solid #dadce0', color: '#1f1f1f',
        fontSize: Math.min(14, (typeof style.fontSize === 'number' ? style.fontSize : 13)),
        fontWeight: 600, fontFamily: style.fontFamily || 'inherit', lineHeight: 1.2,
      }}>
        {GOOGLE_G}<span>Continue with Google</span>
      </div>
      <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0',
        fontSize: 11, color: style.color || 'inherit', opacity: 0.55 }}>
        <span style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.35 }} />or
        <span style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.35 }} />
      </div>
    </>
  );
}

function PreviewInput({ interactive = true, value, placeholder, style, onChange, google = true, ...rest }) {
  const field = !interactive ? (
    <div aria-hidden="true" style={{ ...style, boxSizing: 'border-box', display: 'flex',
      alignItems: 'center', color: value ? style.color : '#9ca3af' }}>
      {value || placeholder}
    </div>
  ) : <input value={value} placeholder={placeholder} onChange={onChange} style={style} {...rest} />;
  if (!google) return field;
  return <><PreviewGoogle style={style} />{field}</>;
}

// Mirrors ccf-push.js ccfBuildWhatsappFields layout.
// interactive=false renders inputs disabled/read-only to match gallery cards.
function WaRow({ interactive, font, compact, inputBg, inputFg, inputBorder, borderRadius,
  fieldPad, fieldFontSize, fieldBorderWidth, fieldHeight }) {
  const fs = fieldFontSize !== undefined ? fieldFontSize : (compact ? 11 : 12);
  const br = (borderRadius || 8) + 'px';
  const bw = fieldBorderWidth || 1;
  const pad = fieldPad || (compact ? '6px 8px' : '8px 12px');
  const vp = pad.split(' ')[0];
  const selPad = fieldHeight ? `0 20px 0 8px` : `${vp} 20px ${vp} 8px`;
  const bdrStr = `${bw}px solid ${inputBorder || '#e5e7eb'}`;
  const bg = inputBg || '#ffffff';
  const fg = inputFg || '#111827';
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <div style={{ position: 'relative', flexShrink: 0, width: compact ? 68 : 82 }}>
          <select
            aria-label="Country dial code"
            defaultValue="IN"
            disabled={!interactive}
            tabIndex={interactive ? 0 : -1}
            style={{
              display: 'block', width: '100%', padding: selPad, fontSize: fs,
              borderRadius: br, border: bdrStr, background: bg, color: fg,
              fontFamily: font, boxSizing: 'border-box', lineHeight: 1.2,
              WebkitAppearance: 'none', appearance: 'none',
              pointerEvents: interactive ? 'auto' : 'none',
              ...(fieldHeight ? { height: fieldHeight } : {}),
            }}
            onChange={() => {}}
          >
            {CCF_PREVIEW_DIAL_CODES.map(([code, dial]) => (
              <option key={code} value={code}>{code} {dial}</option>
            ))}
          </select>
          <span style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
            pointerEvents: 'none', display: 'flex', color: fg, opacity: 0.55 }}
            aria-hidden="true">
            <svg width="10" height="6" viewBox="0 0 10 6" fill="none"
              stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" strokeLinejoin="round">
              <path d="M1 1l4 4 4-4" />
            </svg>
          </span>
        </div>
        <input
          type="tel"
          placeholder="WhatsApp number"
          readOnly={!interactive}
          disabled={!interactive}
          aria-label="WhatsApp number"
          style={{
            flex: 1, minWidth: 0, padding: pad, fontSize: fs,
            borderRadius: br, border: bdrStr, background: bg, color: fg,
            fontFamily: font, boxSizing: 'border-box', lineHeight: 1.2, outline: 'none',
            ...(fieldHeight ? { height: fieldHeight } : {}),
          }}
        />
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 8 }}>
        <input type="checkbox" readOnly checked={false}
          tabIndex={interactive ? 0 : -1}
          aria-label="WhatsApp consent"
          style={{ flexShrink: 0, marginTop: 2, width: 14, height: 14,
            accentColor: '#16a34a', cursor: interactive ? 'pointer' : 'default',
            pointerEvents: interactive ? 'auto' : 'none' }}
          onChange={() => {}} />
        <span style={{ fontSize: compact ? 10 : 11, lineHeight: 1.4, color: fg, opacity: 0.7 }}>
          Message me on WhatsApp about offers and order updates. Reply STOP anytime.
        </span>
      </div>
    </>
  );
}

// Mirrors ccf-push.js buildOfferBtn(): outlined secondary CTA shown when
// ccfCaptureMode() = emailField || waField.
function OfferButton({ interactive, accent, fg, font, compact }) {
  return (
    <PreviewButton type="button" interactive={interactive}
      style={{
        display: 'block', width: '100%',
        padding: compact ? 10 : 13, marginBottom: 8,
        border: `2px solid ${accent || '#4f46e5'}`,
        borderRadius: 12, background: 'transparent',
        color: fg || '#111827',
        fontSize: compact ? 13 : 15, fontWeight: 700,
        cursor: interactive ? 'pointer' : 'default',
        fontFamily: font || 'inherit',
        textAlign: 'center', boxSizing: 'border-box', lineHeight: 1.2,
      }}>
      Get my offer
    </PreviewButton>
  );
}

// --- Phase 107 art: kept in step with ccf-push.js ccfGiftBoxSvg / ccfTicket.
// Phase 108p: Gift Box icon choices — same shapes as ccf-push.js ccfGiftIconSvg.
function giftIconSvg(kind, acc) {
  const gold = '#fbbf24';
  const body = {
    star: `<path d="M30 3l8 17 18 2-13 12 4 18-17-9-17 9 4-18L4 22l18-2z" fill="${acc}" stroke="${gold}" stroke-width="3" stroke-linejoin="round"/>`,
    heart: `<path d="M30 54S4 38 4 20C4 10 12 4 20 4c5 0 8 3 10 6 2-3 5-6 10-6 8 0 16 6 16 16 0 18-26 34-26 34z" fill="${acc}" stroke="${gold}" stroke-width="3"/>`,
    tag: `<path d="M8 6h22l24 24-24 24L6 30V8a2 2 0 012-2z" fill="${acc}" stroke="${gold}" stroke-width="3" stroke-linejoin="round"/><circle cx="18" cy="18" r="5" fill="#ffffff"/>`,
    percent: `<circle cx="30" cy="29" r="26" fill="${acc}" stroke="${gold}" stroke-width="3"/><circle cx="21" cy="20" r="5" fill="#ffffff"/><circle cx="39" cy="38" r="5" fill="#ffffff"/><path d="M40 17L20 41" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>`,
    crown: `<path d="M6 46L4 14l14 12L30 6l12 20 14-12-2 32z" fill="${gold}" stroke="${shade(gold, -0.3)}" stroke-width="2" stroke-linejoin="round"/><rect x="6" y="46" width="48" height="8" rx="3" fill="${acc}"/><circle cx="30" cy="30" r="5" fill="${acc}"/>`,
  }[kind] || `<rect x="0" y="14" width="60" height="15" rx="4" fill="${shade(acc, 0.25)}"/><rect x="5" y="28" width="50" height="30" rx="6" fill="${acc}"/><rect x="25" y="14" width="10" height="44" fill="${gold}"/><path d="M30 14c-6-12-20-14-18-4 1 5 10 5 18 4zM30 14c6-12 20-14 18-4-1 5-10 5-18 4z" fill="none" stroke="${gold}" stroke-width="4"/>`;
  return `<svg width="60" height="58" viewBox="0 0 60 58" aria-hidden="true">${body}</svg>`;
}
// Phase 108p: which detail keys flash the button / the boxes in the preview.
const HL_CTA_KEYS = ['buttonEffect', 'ofButtonText', 'ofButtonTextColor', 'ofButtonShape', 'editBtnShadow'];
const HL_FIELD_KEYS = ['ofEmailLabel', 'ofPhoneLabel', 'ofWaLabel', 'ofFieldIcons'];
const hexOr = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);

function shade(hex, amt) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c : 255 - c) * amt)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function GiftBoxArt({ accent = '#f43f5e', size = 100 }) {
  const dark = shade(accent, -0.25);
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true"
      style={{ display: 'block', filter: 'drop-shadow(0 10px 14px rgba(0,0,0,0.28))' }}>
      <path d="M60 34c-8-16-30-20-30-6 0 9 16 10 30 6z" fill="#fbbf24" />
      <path d="M60 34c8-16 30-20 30-6 0 9-16 10-30 6z" fill="#f59e0b" />
      <rect x="22" y="50" width="76" height="58" rx="6" fill={accent} />
      <rect x="22" y="50" width="76" height="14" fill={dark} opacity="0.35" />
      <rect x="16" y="34" width="88" height="22" rx="5" fill={accent} />
      <rect x="16" y="50" width="88" height="6" fill={dark} opacity="0.3" />
      <rect x="53" y="34" width="14" height="74" fill="#fbbf24" />
    </svg>
  );
}
function GiftConfetti({ accent = '#f43f5e' }) {
  const bits = [
    ['M18 30l10-6 4 9', '#fbbf24'], ['M250 26l12 4-4 10', accent], ['M60 80l8 10', '#38bdf8'],
    ['M290 70l-10 8', '#fbbf24'], ['M34 64h10', accent], ['M226 92l12-2', '#a78bfa'],
    ['M110 22l6 8', '#34d399'], ['M200 40l8-8', '#fbbf24'],
  ];
  return (
    <svg viewBox="0 0 320 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      {bits.map(([d, c], i) => <path key={i} d={d} stroke={c} strokeWidth="4" strokeLinecap="round" fill="none" />)}
      <circle cx="84" cy="40" r="5" fill="none" stroke="#fbbf24" strokeWidth="3" />
      <circle cx="268" cy="104" r="4" fill={accent} />
      <circle cx="140" cy="96" r="3" fill="#fff" opacity="0.7" />
    </svg>
  );
}
function CouponTicket({ pct, headline, subtext, accent, font, compact }) {
  const notch = { position: 'absolute', top: '50%', width: 18, height: 18, borderRadius: '50%',
    background: 'rgba(0,0,0,0.18)', transform: 'translateY(-50%)' };
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'stretch', background: '#fffaf2',
      color: '#1f2937', borderRadius: 14, overflow: 'hidden', fontFamily: font, textAlign: 'left',
      boxShadow: '0 6px 16px rgba(0,0,0,0.12)', minHeight: compact ? 70 : 78 }}>
      {pct ? (
        <div style={{ flex: '0 0 34%', display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', color: accent, borderRight: `2px dashed ${accent}55`, padding: '8px 4px' }}>
          <div style={{ fontSize: compact ? 28 : 32, fontWeight: 900, lineHeight: 1, letterSpacing: '-0.03em' }}>{pct}%</div>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em' }}>OFF</div>
        </div>
      ) : null}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '10px 14px' }}>
        <div style={{ fontSize: compact ? 14 : 15, fontWeight: 800, lineHeight: 1.25 }}>{headline}</div>
        {subtext ? <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3 }}>{subtext}</div> : null}
      </div>
      <span aria-hidden="true" style={{ ...notch, left: -9 }} />
      <span aria-hidden="true" style={{ ...notch, right: -9 }} />
    </div>
  );
}

// Phase 108g: Coupon border speed → seconds per loop (same in ccf-push.js).
const COUPON_BORDER_SECONDS = { slow: 12, medium: 6, fast: 2 };
// Phase 108c: real cut-outs on the coupon's sides (same in ccf-push.js).
const COUPON_NOTCH_MASK = 'radial-gradient(circle 11px at 0 64px, transparent 10.5px, #000 11px) left / 51% 100% no-repeat, ' +
  'radial-gradient(circle 11px at 100% 64px, transparent 10.5px, #000 11px) right / 51% 100% no-repeat';
// Phase 108: motion for the "Unlock offer" previews (store: ccfInjectSketchStyles).
const SKETCH_PREVIEW_CSS = [
  CCF_RAYS_CSS, // Phase 108x/108z: sunburst rays behind the popup.
  '.ccfp-pop{animation:ccfpPop 520ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfpPop{0%{opacity:0;transform:scale(.7)}60%{opacity:1;transform:scale(1.04)}100%{transform:none}}',
  '.ccfp-drop{animation:ccfpDrop 640ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfpDrop{0%{opacity:0;transform:translateY(-120px)}60%{opacity:1;transform:translateY(10px)}100%{transform:none}}',
  '.ccfp-up{animation:ccfpUp 480ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfpUp{0%{transform:translateY(100%)}100%{transform:none}}',
  '.ccfp-flip{animation:ccfpFlip 620ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfpFlip{0%{opacity:0;transform:perspective(700px) rotateX(85deg)}70%{opacity:1;transform:perspective(700px) rotateX(-8deg)}100%{transform:none}}',
  '.ccfp-unfold{transform-origin:50% 0;animation:ccfpUnfold 520ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfpUnfold{0%{opacity:0;transform:scaleY(.2)}100%{opacity:1;transform:none}}',
  '.ccfp-offset{animation:ccfpOffset 640ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfpOffset{0%{opacity:0;transform:translateY(40px);box-shadow:0 0 0 #0a0a0a}55%{opacity:1;transform:translate(4px,4px);box-shadow:0 0 0 #0a0a0a}100%{transform:none;box-shadow:8px 8px 0 #0a0a0a}}',
  '.ccfp-lift{animation:ccfpLift 520ms ease both}@keyframes ccfpLift{0%{opacity:0;transform:translateY(24px) scale(.96)}100%{opacity:1;transform:none}}',
  '.ccfp-slidex{animation:ccfpSlide 560ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfpSlide{0%{opacity:0;transform:translateX(-110%)}75%{opacity:1;transform:translateX(8px)}100%{transform:none}}',
  '.ccfp-shine::after{content:"";position:absolute;top:0;left:-60%;width:45%;height:100%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-18deg);animation:ccfpSh 2.8s ease-in-out 1s infinite;pointer-events:none}@keyframes ccfpSh{0%,35%{left:-60%}75%,100%{left:130%}}',
  '.ccfp-bounce{animation:ccfpBounce 2.4s ease-in-out 1s infinite}@keyframes ccfpBounce{0%,60%,100%{transform:translateY(0)}20%{transform:translateY(-5px)}40%{transform:translateY(0)}50%{transform:translateY(-2px)}}',
  '.ccfp-wiggle{animation:ccfpWiggle 3s ease-in-out 1s infinite}@keyframes ccfpWiggle{0%,70%,100%{transform:rotate(0)}75%{transform:rotate(-2deg)}80%{transform:rotate(2deg)}85%{transform:rotate(-1.5deg)}90%{transform:rotate(1deg)}}',
  '.ccfp-hl{border:2px solid #2563eb;box-shadow:0 0 0 4px rgba(37,99,235,.18);animation:ccfpHl 1.8s ease forwards}@keyframes ccfpHl{0%{opacity:0}12%,70%{opacity:1}100%{opacity:0}}',
  '.ccfp-ring{animation:ccfpRing 2s ease-out 1s infinite}@keyframes ccfpRing{0%{box-shadow:0 0 0 0 var(--ccfp-ring)}100%{box-shadow:0 0 0 14px rgba(0,0,0,0)}}',
  '.ccfp-fall{position:absolute;top:-14px;width:6px;height:11px;border-radius:2px;animation:ccfpFall 2.6s linear infinite}@keyframes ccfpFall{0%{transform:translateY(0) rotate(0)}100%{transform:translateY(110px) rotate(300deg)}}',
  '.ccfp-float{animation:ccfpFloat 2.6s ease-in-out infinite}@keyframes ccfpFloat{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-6px) rotate(3deg)}}',
  '.ccfp-pulse{animation:ccfpPulse 1.6s ease-in-out infinite}@keyframes ccfpPulse{0%,100%{opacity:.5;width:44px}50%{opacity:1;width:60px}}',
  '.ccfp-march{background:linear-gradient(90deg,#fdba74 50%,transparent 0) repeat-x top/14px 2px,linear-gradient(90deg,#fdba74 50%,transparent 0) repeat-x bottom/14px 2px,linear-gradient(0deg,#fdba74 50%,transparent 0) repeat-y left/2px 14px,linear-gradient(0deg,#fdba74 50%,transparent 0) repeat-y right/2px 14px;animation:ccfpMarch 6s linear infinite}@keyframes ccfpMarch{to{background-position:14px 0,-14px 100%,0 -14px,100% 14px}}',
  '.ccfp-flow{background-size:200% 200%!important;animation:ccfpFlow 6s ease-in-out infinite}@keyframes ccfpFlow{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}',
  '.ccfp-edge{background-size:100% 200%!important;animation:ccfpEdge 3s linear infinite}@keyframes ccfpEdge{to{background-position:0 -200%}}',
  '.ccfp-bar{animation:ccfpBar 700ms ease 300ms both}@keyframes ccfpBar{from{width:0}to{width:44px}}',
  '.ccfp-tick{animation:ccfpTick 18s linear infinite}.ccfp-tickr{animation-direction:reverse}@keyframes ccfpTick{to{transform:translateX(-50%)}}',
  '.ccfp-spin{animation:ccfpSpin 4.5s linear infinite}@keyframes ccfpSpin{to{transform:rotate(360deg)}}',
  '.ccfp-badge{animation:ccfpBadge 2.4s ease both}@keyframes ccfpBadge{0%{opacity:0}10%,90%{opacity:1}100%{opacity:0}}',
  '@media (prefers-reduced-motion:reduce){[class*=ccfp-],[class*=ccfp-]::after{animation:none!important}}',
].join('\n');

// Phase 108s: the seller's discount moving round the "Unlock offer" card.
// Mirrors ccf-push.js ccfSkBorder: 'text' (words glide round a slim frame),
// 'ticker' (bands above and below), 'runner' (a light runs round the edge,
// with a badge showing one offer at a time).
function OfferBorder({ mode, words, color, textColor, radius, sheet, compact, children }) {
  const frameRef = useRef(null);
  const tpRef = useRef(null);
  const lenRef = useRef(0);
  // Phase 116d: each frame its own path id — with one shared id every gallery thumb drew its words on the first thumb's path.
  const pathId = 'ccfp-border-path-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [idx, setIdx] = useState(0);
  const list = (words || []).filter(Boolean);
  const m = sheet && mode === 'text' ? 'ticker' : mode;
  const on = !!list.length && ['text', 'ticker', 'runner'].indexOf(m) !== -1;
  useEffect(() => {
    if (!on || m !== 'text' || !frameRef.current || typeof ResizeObserver === 'undefined') return undefined;
    const el = frameRef.current;
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    setSize({ w: el.offsetWidth, h: el.offsetHeight });
    return () => ro.disconnect();
  }, [on, m]);
  // Phase 108t: the words are moved by a frame timer (an <animate> added after load never starts).
  useEffect(() => {
    if (!on || m !== 'text' || typeof window === 'undefined' || !window.requestAnimationFrame) return undefined;
    const t0 = Date.now();
    let id = 0;
    const step = () => {
      if (tpRef.current && lenRef.current) {
        tpRef.current.setAttribute('startOffset', (((Date.now() - t0) % 30000) / 30000 * lenRef.current).toFixed(1));
      }
      id = window.requestAnimationFrame(step);
    };
    id = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(id);
  }, [on, m]);
  useEffect(() => {
    if (!on || m !== 'runner' || list.length < 2) return undefined;
    const t = setInterval(() => setIdx((i) => (i + 1) % list.length), 2400);
    return () => clearInterval(t);
  }, [on, m, list.length]);
  if (!on) return children;
  const ink = textColor || (isDarkColor(color) ? '#ffffff' : '#111827');
  const unit = list.join('  \u2022  ') + '  \u2022  ';
  const outerW = compact ? undefined : '100%';
  if (m === 'text') {
    const BW = 20;
    const { w, h } = size;
    let svg = null;
    if (w > 2 * BW && h > 2 * BW) {
      const rx = Math.max(2, radius + BW / 2);
      const x0 = BW / 2; const y0 = BW / 2; const x1 = w - BW / 2; const y1 = h - BW / 2;
      const seg = `H${x1 - rx} A${rx},${rx} 0 0 1 ${x1},${y0 + rx} V${y1 - rx} A${rx},${rx} 0 0 1 ${x1 - rx},${y1} ` +
        `H${x0 + rx} A${rx},${rx} 0 0 1 ${x0},${y1 - rx} V${y0 + rx} A${rx},${rx} 0 0 1 ${x0 + rx},${y0}`;
      const P = 2 * (x1 - x0) + 2 * (y1 - y0) - 8 * rx + 2 * Math.PI * rx;
      const n = Math.max(1, Math.round(P / (unit.length * 7.1)));
      lenRef.current = P;
      svg = (
        <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`}
          style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}>
          <defs><path id={pathId} d={`M${x0 + rx},${y0} ${seg} ${seg}`} /></defs>
          <text fill={ink} dominantBaseline="central"
            style={{ font: '700 9.5px system-ui,-apple-system,Segoe UI,sans-serif', letterSpacing: '0.16em', whiteSpace: 'pre' }}>
            <textPath ref={tpRef} href={'#' + pathId} startOffset="0" textLength={P.toFixed(1)} lengthAdjust="spacing">
              {unit.repeat(n)}
            </textPath>
          </text>
        </svg>
      );
    }
    return (
      <div ref={frameRef} data-ccfp-border="text" style={{ position: 'relative', boxSizing: 'border-box', padding: BW,
        background: color, borderRadius: radius + BW, width: outerW, maxWidth: 380 + 2 * BW, margin: '0 auto' }}>
        {children}
        {svg}
      </div>
    );
  }
  if (m === 'ticker') {
    const BW = 24;
    const band = (rev) => (
      <div aria-hidden="true" style={{ height: BW, overflow: 'hidden', color: ink, whiteSpace: 'pre',
        font: `800 10.5px/${BW}px system-ui,-apple-system,Segoe UI,sans-serif`, letterSpacing: '0.08em' }}>
        <div className={'ccfp-tick' + (rev ? ' ccfp-tickr' : '')} style={{ display: 'inline-block', whiteSpace: 'pre' }}>
          {unit.repeat(4) + unit.repeat(4)}
        </div>
      </div>
    );
    return (
      <div data-ccfp-border="ticker" style={{ background: color, overflow: 'hidden', width: outerW,
        borderRadius: sheet ? `${radius}px ${radius}px 0 0` : Math.min(radius, 14), maxWidth: sheet ? undefined : 380, margin: '0 auto' }}>
        {band(false)}
        {children}
        {!sheet && band(true)}
      </div>
    );
  }
  const BW = 4;
  return (
    <div data-ccfp-border="runner" style={{ position: 'relative', paddingTop: 14, width: outerW, maxWidth: 380 + 2 * BW, margin: '0 auto' }}>
      <div style={{ position: 'relative', overflow: 'hidden', padding: BW, background: 'rgba(148,163,184,0.35)',
        borderRadius: sheet ? `${radius + BW}px ${radius + BW}px 0 0` : radius + BW }}>
        <div aria-hidden="true" className="ccfp-spin" style={{ position: 'absolute', left: '50%', top: '50%', width: 900, height: 900,
          margin: '-450px 0 0 -450px', background: `conic-gradient(from 0deg,transparent 0 62%,${color} 80%,#ffffff 86%,${color} 92%,transparent 100%)` }} />
        <div style={{ position: 'relative' }}>{children}</div>
      </div>
      <div aria-hidden="true" key={idx} className="ccfp-badge" style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)',
        height: 26, padding: '0 14px', borderRadius: 999, background: color, color: ink, whiteSpace: 'nowrap', zIndex: 6,
        font: '800 11px/26px system-ui,-apple-system,Segoe UI,sans-serif', letterSpacing: '0.06em', boxShadow: '0 6px 14px rgba(0,0,0,0.22)',
        maxWidth: 'calc(100% - 40px)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {list[idx % list.length]}
      </div>
    </div>
  );
}

function StyleCardPreview({
  styleId, cfg, styleFields, emailFieldEnabled, waFieldEnabled, compact,
  step = 'prompt', email = '', onEmailChange, onAllow, onDismiss, wantsDiscount, unlockedInfo,
  emailHint = '', offerPct = 0,
  interactive = true, highlight = null, borderOffer = [],
}) {
  const style = getStyle(styleId);
  const accent = cfg.accentColor || (style.defaultColors && style.defaultColors.accentColor) || '#4f46e5';
  const headline = cfg.headline || {
    flash_sale: 'Flash Sale — limited time!',
    gift_box: 'off your first order',
    reward_card: 'Unlock your welcome gift',
    coupon_sheet: 'Claim your discount',
    gift_reveal: "You've got a gift waiting",
  }[styleId] || 'Get notified about deals';
  const subtext = cfg.subtext || '';
  const allowText = cfg.allowText || 'Allow';
  const denyText = cfg.denyText || 'No thanks';
  const imageUrl = cfg.imageUrl || '';
  const radius = (cfg.borderRadius ?? 12) + 'px';
  const font = cfg.fontFamily || 'inherit';
  const padding = compact ? '14px' : '20px';
  const headlineSize = compact ? 14 : 18;
  const swapped = step === 'unlocked' || step === 'redirecting';
  const busy = step === 'setting_up' || step === 'subscribed';

  const field = (key) => getStyleFieldValue(style, styleFields, key);

  // Mirrors ccf-push.js's ccfAllowButtonStyle(accent, cfg.ctaStyle) exactly
  // — Flash Sale/Gift Reveal now respect ctaStyle's full 5-variant look too
  // (previously always a flat-color 999px pill, ignoring ctaStyle).
  const allowBtnCommon = {
    type: 'button',
    disabled: busy,
    onClick: step === 'prompt' ? onAllow : undefined,
    className: 'ccf-style-focus',
    style: {
      ...getAllowButtonStyle(accent, cfg.ctaStyle),
      fontFamily: font, lineHeight: 1.2,
      cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.8 : 1,
    },
  };
  // Matches ccfDenyButtonStyle() exactly, as a real <button> — real color
  // overrides differ per style: '#a1a1aa' for flash_sale, plain '#9ca3af'
  // (ccfDenyButtonStyle()'s own default) for gift_reveal.
  const denyLinkStyle = (color) => ({
    display: 'block', width: '100%', textAlign: 'center', fontSize: 12, color,
    cursor: 'pointer', padding: '6px 0', background: 'none', border: 'none',
    fontFamily: font, lineHeight: 1.2, letterSpacing: '0.3px',
  });
  // Real values for Gift Reveal's pill-deny variant (secondaryButtonStyle
  // === 'pill'): 13px, padding 11px, margin-top 8px.
  const pillDenyStyle = {
    width: '100%', padding: 11, fontSize: 13, fontWeight: 600, borderRadius: 999,
    border: '1px solid #e5e7eb', background: 'transparent', cursor: 'pointer',
    fontFamily: font, lineHeight: 1.2, marginTop: 8,
  };

  // --- mobile-only styles (audits/mobile-popup-styles-proposal.txt) -----

  if (styleId === 'bottom_sheet') {
    const iconArtEnabled = field('iconArtEnabled');
    const dragHandleEnabled = field('dragHandleEnabled');
    const bg = cfg.bgColor || '#ffffff';
    const fg = cfg.textColor || '#111827';
    return (
      <div style={{ border: '1px solid #e5e7eb', borderTopLeftRadius: radius, borderTopRightRadius: radius,
                    overflow: 'hidden', background: bg, color: fg, fontFamily: font, position: 'relative',
                    width: compact ? 300 : 'min(340px, 100%)',
                    boxShadow: '0 -6px 24px rgba(0,0,0,0.15)' }}>
        {dragHandleEnabled && (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
            <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 999, background: '#9ca3af' }} />
          </div>
        )}
        {/* mobile-popup-polish: 44x44 tap target (compact fallback 36,
            matching the compact/full split used by the other mobile styles) — was the
            26px ClosePreviewButton default. */}
        <ClosePreviewButton onClick={onDismiss} interactive={interactive}
          size={compact ? 36 : 44} fontSize={compact ? 14 : 16}
          top={dragHandleEnabled ? (compact ? 10 : 18) : (compact ? 4 : 12)}
          right={compact ? 4 : 12} />
        {imageUrl ? (
          <img src={imageUrl} alt="" style={{ width: '100%', height: compact ? 70 : 100, marginTop: 8,
            objectFit: 'cover', objectPosition: cfg.imagePosition || 'center center', display: 'block' }} />
        ) : iconArtEnabled ? (
          <div style={{ height: compact ? 50 : 70, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="gift" size={compact ? 30 : 40} color={accent} />
          </div>
        ) : null}
        <div style={{ padding, textAlign: 'center' }}>
          {swapped ? (
            <UnlockedView styleId={styleId} percentage={unlockedInfo.percentage}
              expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
              showRedirectingBadge={step === 'redirecting'} />
          ) : (
            <>
              <div style={{ fontSize: headlineSize, fontWeight: 700, marginBottom: 12 }}>{headline}</div>
              {subtext && <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 12 }}>{subtext}</div>}
              {emailFieldEnabled && (
                <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)}
                  placeholder={`Email address${emailHint}`} interactive={interactive}
                  style={{ width: '100%', padding: '8px 12px', fontSize: 12, borderRadius: 8,
                    border: '1px solid #e5e7eb', marginBottom: 8, boxSizing: 'border-box',
                    fontFamily: font, lineHeight: 1.2 }} />
              )}
              {waFieldEnabled && (
                <WaRow interactive={interactive} font={font} compact={compact}
                  inputBg="#f9fafb" inputBorder="#e5e7eb" borderRadius={12}
                  fieldPad="11px 14px" fieldFontSize={13} fieldBorderWidth={1.5} />
              )}
              {busy ? (
                <StatusCard step={step} accent={accent} font={font} />
              ) : (
                <PreviewButton {...allowBtnCommon} interactive={interactive}>
                  <AllowButtonLabel step={step} allowText={allowText} wantsDiscount={wantsDiscount} />
                </PreviewButton>
              )}
              {(emailFieldEnabled || waFieldEnabled) && (
                <OfferButton interactive={interactive} accent={accent} fg={fg} font={font} compact={compact} />
              )}
              {/* mobile-popup-polish: padded to a ~44px tap target, mirroring
                  ccf-push.js's per-style Deny override (not a change to
                  denyLinkStyle() itself, which Classic/Flash Sale/Gift Reveal
                  also share and must stay byte-identical on desktop). */}
              <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus"
                style={{ ...denyLinkStyle('#9ca3af'), padding: '15px 0' }} interactive={interactive}>
                {denyText}
              </PreviewButton>
            </>
          )}
        </div>
      </div>
    );
  }

  if (styleId === 'top_bar') {
    const arrowCta = field('arrowCta');
    const bg = cfg.accentColor || accent;
    const fg = cfg.textColor && cfg.textColor !== '#111827' ? cfg.textColor : '#ffffff';
    return (
      <div style={{ borderRadius: compact ? 0 : 10, overflow: 'hidden', background: bg, color: fg,
                    fontFamily: font, display: 'flex', alignItems: 'center', gap: 10,
                    padding: compact ? '8px 10px' : '10px 14px',
                    width: compact ? 300 : 'min(340px, 100%)',
                    boxShadow: '0 2px 12px rgba(0,0,0,0.18)' }}>
        <div style={{ flex: 1, fontSize: compact ? 12 : 13, fontWeight: 700, minWidth: 0,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {swapped ? `${unlockedInfo.percentage ? unlockedInfo.percentage + '% off' : 'Discount'} — code ${unlockedInfo.code}` : headline}
        </div>
        {!swapped && (
          <PreviewButton {...allowBtnCommon} interactive={interactive}
            style={{ ...allowBtnCommon.style, width: 'auto', flexShrink: 0, marginBottom: 0,
              padding: compact ? '6px 12px' : '8px 16px', fontSize: compact ? 12 : 13 }}>
            {allowText}{arrowCta ? ' →' : ''}
          </PreviewButton>
        )}
        {/* mobile-popup-polish: documented exception, same as ccf-push.js's
            top_bar close X — 36px minimum tap target, short of the full
            44x44 token, since 44px would double this slim bar's height. */}
        <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus" interactive={interactive}
          style={{ background: 'none', border: 'none', color: fg, opacity: 0.75, fontSize: 16,
            cursor: 'pointer', flexShrink: 0, padding: 2, lineHeight: 1,
            minWidth: 36, minHeight: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          ×
        </PreviewButton>
      </div>
    );
  }

  if (styleId === 'story_card') {
    const scrimEnabled = field('scrimEnabled');
    const fg = '#ffffff';
    return (
      <div style={{ borderRadius: radius, overflow: 'hidden', position: 'relative',
                    background: imageUrl ? '#111827' : `linear-gradient(160deg, ${accent}, ${accent}cc)`,
                    color: fg, fontFamily: font,
                    width: compact ? 240 : 'min(280px, 100%)',
                    aspectRatio: compact ? '9 / 14' : '9 / 16',
                    display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
                    boxShadow: '0 8px 26px rgba(0,0,0,0.25)' }}>
        {imageUrl && (
          <img src={imageUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%',
            objectFit: 'cover', objectPosition: cfg.imagePosition || 'center center' }} />
        )}
        {scrimEnabled && (
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0,
            background: 'linear-gradient(180deg, transparent 40%, rgba(0,0,0,0.78) 100%)' }} />
        )}
        {/* mobile-popup-polish: 44x44 tap target (compact fallback 36),
            same treatment as Bottom Sheet above. */}
        <ClosePreviewButton onClick={onDismiss} interactive={interactive}
          size={compact ? 36 : 44} fontSize={compact ? 14 : 16} top={compact ? 4 : 12} right={compact ? 4 : 12} />
        <div style={{ position: 'relative', padding, textAlign: 'center' }}>
          {swapped ? (
            <UnlockedView styleId={styleId} percentage={unlockedInfo.percentage}
              expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
              showRedirectingBadge={step === 'redirecting'} />
          ) : (
            <>
              <div style={{ fontSize: headlineSize, fontWeight: 700, marginBottom: 12 }}>{headline}</div>
              {subtext && (
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', marginBottom: 12 }}>{subtext}</div>
              )}
              {emailFieldEnabled && (
                <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)}
                  placeholder={`Email address${emailHint}`} interactive={interactive}
                  style={{ width: '100%', padding: '8px 12px', fontSize: 12, borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.3)', marginBottom: 8,
                    background: 'rgba(255,255,255,0.15)', color: fg, boxSizing: 'border-box',
                    fontFamily: font, lineHeight: 1.2 }} />
              )}
              {waFieldEnabled && (
                <WaRow interactive={interactive} font={font} compact={compact}
                  inputBg="rgba(255,255,255,0.15)" inputFg="#ffffff"
                  inputBorder="rgba(255,255,255,0.3)" borderRadius={12}
                  fieldPad="11px 14px" fieldFontSize={13} fieldBorderWidth={1.5} />
              )}
              {busy ? (
                <StatusCard step={step} accent={accent} font={font} />
              ) : (
                <PreviewButton {...allowBtnCommon} interactive={interactive}>
                  <AllowButtonLabel step={step} allowText={allowText} wantsDiscount={wantsDiscount} />
                </PreviewButton>
              )}
              {(emailFieldEnabled || waFieldEnabled) && (
                <OfferButton interactive={interactive} accent={accent} fg={fg} font={font} compact={compact} />
              )}
              <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus"
                style={{ ...denyLinkStyle('rgba(255,255,255,0.7)'), padding: '15px 0' }} interactive={interactive}>
                {denyText}
              </PreviewButton>
            </>
          )}
        </div>
      </div>
    );
  }

  // --- Round 3: professional styles (audits/pro-popup-styles-proposal.txt) ---
  if (styleId === 'spotlight' || styleId === 'noir' || styleId === 'color_block') {
    const dc = style.defaultColors || {};
    const proBg = cfg.bgColor || dc.bgColor || '#ffffff';
    const proFg = cfg.textColor || dc.textColor || '#111827';
    const dark = isDarkColor(proBg);
    const eyebrow = field('badgeText');
    const inputBg = dark ? 'rgba(255,255,255,0.08)' : '#ffffff';
    const inputBorder = dark ? '1px solid rgba(255,255,255,0.18)' : '1px solid rgba(0,0,0,0.14)';
    const ctaLight = styleId === 'noir' && dark;
    const align = styleId === 'spotlight' ? 'center' : 'left';
    const eyebrowStyle = styleId === 'noir'
      ? { border: '1px solid #e7c07d', color: '#e7c07d', padding: '4px 10px', borderRadius: 999 }
      : { opacity: 0.7 };
    const headSize = compact ? 22 : (styleId === 'color_block' ? 20 : 28);
    const proForm = (before, lockIcon) => (
      <>
        {eyebrow ? (
          <div style={{ marginBottom: 10 }}>
            <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, letterSpacing: '0.14em',
              textTransform: 'uppercase', ...eyebrowStyle }}>{eyebrow}</span>
          </div>
        ) : null}
        {before}
        <div style={{ fontSize: headSize, fontWeight: 700, lineHeight: 1.12, letterSpacing: '-0.02em',
          marginBottom: 10 }}>{headline}</div>
        {subtext && <div style={{ fontSize: compact ? 13 : 14, lineHeight: 1.5, opacity: 0.75,
          marginBottom: 16 }}>{subtext}</div>}
        {emailFieldEnabled && (
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)}
              placeholder={`Email address${emailHint}`} interactive={interactive}
              style={{ width: '100%', height: 44, padding: lockIcon ? '0 40px 0 16px' : '0 16px', fontSize: 14,
                borderRadius: styleId === 'spotlight' ? 999 : 12, border: inputBorder,
                background: inputBg, color: proFg, boxSizing: 'border-box', fontFamily: font,
                lineHeight: 1.2 }} />
            {lockIcon && (
              <span style={{ position: 'absolute', right: 14, bottom: 14, color: proFg, opacity: 0.5,
                display: 'flex' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </span>
            )}
          </div>
        )}
        {waFieldEnabled && (
          <WaRow interactive={interactive} font={font} compact={compact}
            inputBg={inputBg} inputFg={proFg} inputBorder={inputBorder}
            borderRadius={styleId === 'spotlight' ? 999 : 12}
            fieldPad="0 16px" fieldFontSize={15} fieldHeight={48} />
        )}
        {busy ? (
          <StatusCard step={step} accent={accent} font={font} />
        ) : (
          <PreviewButton {...allowBtnCommon} interactive={interactive}
            style={{ ...allowBtnCommon.style, fontSize: 15, padding: 14,
              ...(ctaLight ? { background: '#ffffff', color: '#0f1115', boxShadow: 'none', border: 'none' } : {}) }}>
            <AllowButtonLabel step={step} allowText={allowText} wantsDiscount={wantsDiscount} />
          </PreviewButton>
        )}
        {(emailFieldEnabled || waFieldEnabled) && (
          <OfferButton interactive={interactive} accent={accent} fg={proFg} font={font} compact={compact} />
        )}
        <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus" interactive={interactive}
          style={{ ...denyLinkStyle(proFg), opacity: 0.65, fontSize: 13, textDecoration: 'underline',
            ...(styleId === 'color_block' ? { textDecorationStyle: 'dotted' } : {}) }}>
          {denyText}
        </PreviewButton>
      </>
    );
    const unlocked = (
      <UnlockedView styleId={styleId} dark={dark} percentage={unlockedInfo.percentage}
        expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
        showRedirectingBadge={step === 'redirecting'} />
    );
    const closeStyle = dark ? { background: 'rgba(255,255,255,0.16)' } : {};
    // Phase 107c: no image → no photo block, like the storefront.
    const photo = (h) => !imageUrl ? null : (
      <div style={{ position: 'relative', height: h, background: imageUrl ? '#000' : `linear-gradient(135deg, ${accent}, ${proBg})`,
        overflow: 'hidden' }}>
        {imageUrl && (
          <img src={imageUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%',
            objectFit: 'cover', objectPosition: cfg.imagePosition || 'center center' }} />
        )}
      </div>
    );

    if (styleId === 'spotlight') {
      const shape = field('shape');
      const squiggle = field('showSquiggle');
      const oval = !compact && shape === 'oval';
      const round = !compact;
      return (
        <div style={{ position: 'relative', background: proBg, color: proFg, fontFamily: font,
          textAlign: 'center', boxSizing: 'border-box', boxShadow: '0 24px 60px rgba(0,0,0,0.25)',
          width: compact ? 300 : 'min(400px, 100%)',
          ...(round ? { aspectRatio: oval ? '520 / 430' : '1 / 1', borderRadius: '50%',
            display: 'flex', flexDirection: 'column', justifyContent: 'center' }
            : { borderRadius: 48, padding: '30px 22px 24px' }) }}>
          {squiggle && (
            <svg viewBox="0 0 120 20" aria-hidden="true" style={{ position: 'absolute',
              ...(round ? { bottom: '22%', left: '14%', width: '14%' } : { top: 26, left: 26, width: 64 }),
              opacity: 0.35, pointerEvents: 'none' }}>
              <path d="M0 10 Q 15 0 30 10 T 60 10 T 90 10 T 120 10" fill="none" stroke={accent}
                strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          )}
          <ClosePreviewButton onClick={onDismiss} interactive={interactive}
            size={compact ? 36 : 32} top={round ? '13%' : 10} right={round ? '13%' : 10}
            background={dark ? 'rgba(255,255,255,0.16)' : undefined} />
          {swapped ? unlocked : (
            <>
              {imageUrl ? (
                <div style={{ width: compact ? 56 : 64, height: compact ? 56 : 64, borderRadius: '50%',
                  overflow: 'hidden', margin: '0 auto 12px', flexShrink: 0 }}>
                  <img src={imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover',
                    objectPosition: cfg.imagePosition || 'center center', display: 'block' }} />
                </div>
              ) : null}
              <div style={round ? { width: '68%', margin: '0 auto' } : undefined}>{proForm(null, false)}</div>
            </>
          )}
        </div>
      );
    }

    if (styleId === 'noir') {
      const right = field('imageSide') === 'right';
      const panel = (
        <div style={{ position: 'relative', textAlign: 'left', boxSizing: 'border-box',
          padding: !imageUrl ? (compact ? '34px 22px 22px' : '44px 40px 36px') : (compact ? '0 22px 22px' : '11% 7% 7%'),
          marginTop: compact && imageUrl ? -34 : 0,
          display: 'flex', flexDirection: 'column', justifyContent: 'center', order: right ? 1 : 2 }}>
          {swapped ? unlocked : proForm(null, false)}
        </div>
      );
      return (
        <div style={{ position: 'relative', background: proBg, color: proFg, fontFamily: font, overflow: 'hidden',
          borderRadius: compact ? 20 : 18, boxShadow: '0 20px 50px rgba(0,0,0,0.3)',
          width: compact ? 300 : '100%', maxWidth: imageUrl ? 780 : 480,
          ...(compact || !imageUrl ? {} : { display: 'grid', gridTemplateColumns: right ? '54fr 46fr' : '46fr 54fr',
            aspectRatio: '780 / 440' }) }}>
          {imageUrl && <div style={{ order: right ? 2 : 1, position: 'relative' }}>
            {photo(compact ? 168 : '100%')}
            {compact && (
              <div aria-hidden="true" style={{ position: 'absolute', inset: 0,
                background: `linear-gradient(180deg, transparent 35%, ${proBg} 100%)` }} />
            )}
          </div>}
          {panel}
          <ClosePreviewButton onClick={onDismiss} interactive={interactive} size={compact ? 36 : 30}
            top={10} right={10} background="rgba(255,255,255,0.16)" />
        </div>
      );
    }

    // color_block
    const figureText = wantsDiscount
      ? (field('offerFigure') || (offerPct ? `${offerPct}% OFF` : ''))
      : '';
    let cdText = null;
    if (field('countdownSource') === 'fixed_date' && field('countdownEndsAt')) {
      cdText = formatCountdown(new Date(field('countdownEndsAt')).getTime() - Date.now());
    }
    const figure = (
      <>
        {figureText ? (
          <div style={{ fontFamily: PRO_SERIF, fontSize: compact ? 48 : 52, fontWeight: 900, lineHeight: 1,
            letterSpacing: '-0.04em', marginBottom: 10 }}>{figureText}</div>
        ) : null}
        {figureText ? <div style={{ width: 44, height: 1, background: proFg, opacity: 0.3, marginBottom: 12 }} /> : null}
        {cdText ? (
          <div style={{ display: 'inline-block', fontSize: 16, fontWeight: 800, letterSpacing: '0.08em',
            fontVariantNumeric: 'tabular-nums', padding: '6px 12px', borderRadius: 10,
            background: proFg, color: proBg, marginBottom: 12 }}>{cdText}</div>
        ) : null}
      </>
    );
    return (
      <div style={{ position: 'relative', background: proBg, color: proFg, fontFamily: font, overflow: 'hidden',
        borderRadius: 24, boxShadow: '0 20px 50px rgba(0,0,0,0.25)', width: compact ? 300 : '100%',
        maxWidth: imageUrl ? 740 : 460,
        ...(compact || !imageUrl ? {} : { display: 'grid', gridTemplateColumns: '1fr 1fr', aspectRatio: '740 / 420' }) }}>
        {imageUrl && <div>{photo(compact ? 110 : '100%')}</div>}
        <div style={{ position: 'relative', background: proBg, textAlign: 'left', boxSizing: 'border-box',
          padding: !imageUrl ? (compact ? '30px 22px 22px' : '40px 36px') : (compact ? '20px 22px 22px' : '7% 7%'),
          marginTop: compact && imageUrl ? -18 : 0,
          borderRadius: compact ? '24px 24px 0 0' : 0, display: 'flex', flexDirection: 'column',
          justifyContent: 'center' }}>
          {swapped ? unlocked : proForm(figure, true)}
        </div>
        <ClosePreviewButton onClick={onDismiss} interactive={interactive} size={compact ? 36 : 30}
          top={10} right={10} />
      </div>
    );
  }

  // --- Phase 107: Gift Box / Reward Card / Coupon Sheet ----------------
  if (styleId.indexOf('offer_') === 0) {
    // Phase 108: mirrors ccf-push.js's "Unlock offer" branch (same details,
    // eight looks; Google under the button, × closes, no "No thanks").
    const v = styleId.slice(6);
    const dc = style.defaultColors || {};
    const bg = cfg.bgColor || dc.bgColor;
    const fg = cfg.textColor || dc.textColor;
    const acc = accent;
    const dark = isDarkColor(bg);
    const ed = v === 'editorial';
    const sheet = v === 'sheet';
    const r = ed ? 6 : 8;
    const title = cfg.headline || 'Unlock offer';
    // Phase 108p: the seller's details for this look (mirror of ccf-push.js).
    const SF = styleFields || {};
    const btnR = { square: 2, pill: 999 }[SF.ofButtonShape] ?? r;
    const btnText = SF.ofButtonText || 'Get my offer';
    const noIc = SF.ofFieldIcons === false;
    const titleBar = SF.ofTitleBar !== false;
    // Phase 108o: seller's card radius, else the look's own.
    const cr = typeof (styleFields || {}).cornerRadius === 'number' ? styleFields.cornerRadius : (sheet ? 14 : ed ? 8 : 10);
    // Phase 108o: blue flash on the part the seller just changed.
    const hlOn = (part) => highlight && highlight.part === part;
    const hlMark = (part, rad) => (hlOn(part)
      ? <span key={'hl' + highlight.n} aria-hidden="true" className="ccfp-hl"
          style={{ position: 'absolute', inset: part === 'card' ? 2 : -4, borderRadius: rad, pointerEvents: 'none', zIndex: 5 }} />
      : null);
    const field = {
      width: '100%', height: 42, padding: noIc ? '0 14px' : '0 14px 0 38px', fontSize: 13.5, boxSizing: 'border-box',
      borderRadius: r, fontFamily: font, marginBottom: 10, color: fg,
      border: '1px solid ' + (ed ? '#0a0a0a' : dark ? 'rgba(255,255,255,0.2)' : '#e5e7eb'),
      background: v === 'gift' ? '#f3f4f6' : dark ? 'rgba(255,255,255,0.08)' : '#ffffff',
    };
    const icon = (d) => (noIc ? null :
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        style={{ position: 'absolute', left: 13, top: 13, opacity: 0.55 }}><path d={d} /></svg>
    );
    const cardShadow = ed ? '8px 8px 0 ' + hexOr(SF.editShadow, '#0a0a0a') : sheet ? '0 -12px 40px rgba(0,0,0,0.28)'
      : v === 'clean' && SF.cleanShadow === 'none' ? 'none'
        : v === 'clean' && SF.cleanShadow === 'strong' ? '0 30px 80px rgba(0,0,0,0.5)' : '0 24px 60px rgba(0,0,0,0.3)';
    const fx = { clean: 'pop', gift: 'drop', sheet: 'up', coupon: 'flip', header: 'unfold', editorial: 'offset', mint: 'lift', side: 'slidex' }[v];
    // Phase 108h: seller's Button effect, else the style's own.
    const ownFx = ed ? '' : v === 'mint' ? 'ring' : 'shine';
    const pickFx = (styleFields || {}).buttonEffect;
    const fxName = !pickFx || pickFx === 'style' ? ownFx : pickFx === 'none' ? '' : pickFx;
    const ctaFx = fxName ? 'ccfp-' + fxName : '';
    const lineCol = dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.08)';
    // Phase 108r: details saved, no code — same thank-you as ccf-push.js ccfOfferThanks.
    const body = swapped ? (
      <div role="status" style={{ textAlign: 'center', padding: '18px 4px 8px' }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', margin: '0 auto 14px', display: 'flex',
          alignItems: 'center', justifyContent: 'center', background: acc }}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={isDarkColor(acc) ? '#ffffff' : '#111827'}
            strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
        </div>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 6 }}>You’re all set!</div>
        <div style={{ fontSize: 14, opacity: 0.75 }}>Thanks — we’ve saved your details.</div>
      </div>
    ) : (
      <>
        {v !== 'header' && (
          <div style={{ position: 'relative', fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em',
            paddingBottom: titleBar ? 10 : 0, paddingRight: 34, marginBottom: 14, borderBottom: titleBar ? '1px solid ' + lineCol : 'none' }}>
            {title}
            {hlMark('headline', 6)}
            {titleBar && <span aria-hidden="true" className="ccfp-bar" style={{ position: 'absolute', left: 0, bottom: -2, width: 44,
              height: 3, borderRadius: 3, background: acc }} />}
          </div>
        )}
        {subtext && <div style={{ position: 'relative', fontSize: 13, opacity: 0.75, margin: '-4px 0 14px' }}>{subtext}{hlMark('subtext', 6)}</div>}
        <div style={{ position: 'relative' }}>
        {hlMark('fields', 8)}
        {emailFieldEnabled && (
          <div style={{ position: 'relative' }}>
            {icon('M3 7l9 6 9-6M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z')}
            <PreviewInput google={false} value={email} onChange={(e) => onEmailChange(e.target.value)}
              placeholder={`${SF.ofEmailLabel || 'Email'}${emailHint}`} interactive={interactive} style={{ ...field, paddingRight: 42 }} />
            {/* Phase 108o: Google sits inside the email field. */}
            <span aria-label="Sign in with Google" style={{ position: 'absolute', right: 12, top: 13, display: 'flex' }}>{GOOGLE_G}</span>
          </div>
        )}
        {emailFieldEnabled && (
          <>
            <div style={{ position: 'relative' }}>
              {icon('M9 2h6a2 2 0 012 2v16a2 2 0 01-2 2H9a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2')}
              <PreviewInput google={false} placeholder={SF.ofPhoneLabel || 'Contact no'} interactive={false} style={field} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, opacity: 0.85, marginBottom: 12 }}>
              <span aria-hidden="true" style={{ width: 15, height: 15, borderRadius: 3, border: '1.5px solid currentColor', opacity: 0.6 }} />
              {SF.ofWaLabel || 'This is my WhatsApp no'}
            </div>
          </>
        )}
        </div>
        {busy ? (
          <StatusCard step={step} accent={acc} font={font} />
        ) : (
          <PreviewButton type="button" disabled={busy} onClick={step === 'prompt' ? onAllow : undefined}
            interactive={interactive} className={'ccf-style-focus ' + ctaFx}
            style={{ position: 'relative', overflow: 'hidden', display: 'block', width: '100%', height: 46, border: 'none',
              borderRadius: btnR, background: acc, color: hexOr(SF.ofButtonTextColor, isDarkColor(acc) ? '#ffffff' : '#111827'), fontSize: 15,
              fontWeight: 800, fontFamily: font, cursor: 'pointer',
              boxShadow: ed ? '3px 3px 0 ' + hexOr(SF.editBtnShadow, '#facc15') : '0 6px 16px rgba(0,0,0,0.18)', '--ccfp-ring': acc + '80' }}>
            {btnText}
            {hlMark('cta', btnR)}
          </PreviewButton>
        )}
      </>
    );
    const card = (
      <div key={styleId} className={'ccfp-' + fx} style={{ position: 'relative', boxSizing: 'border-box', fontFamily: font, color: fg,
        width: sheet ? '100%' : compact ? 300 : '100%', maxWidth: sheet ? undefined : 380, margin: '0 auto', textAlign: 'left',
        background: v === 'mint' && SF.mintFade !== false ? `linear-gradient(180deg, ${bg}, #ffffff 60%)` : bg,
        border: ed ? '2px solid #0a0a0a' : v === 'mint' ? '1px solid ' + hexOr(SF.mintBorder, '#bbf7d0') : 'none',
        borderRadius: sheet ? `${cr}px ${cr}px 0 0` : cr, overflow: 'hidden',
        ...(v === 'coupon' && SF.couponCutouts !== false ? { WebkitMask: COUPON_NOTCH_MASK, mask: COUPON_NOTCH_MASK } : {}),
        padding: sheet ? '12px 22px 22px' : v === 'side' ? '22px 22px 20px 28px' : '22px 22px 20px', boxShadow: cardShadow }}>
        <InlineStyle css={SKETCH_PREVIEW_CSS} />
        {hlMark('card', Math.max(0, cr - 2))}
        {v === 'gift' && (
          <div aria-hidden="true" style={{ position: 'relative', height: 84, margin: '-22px -22px 30px',
            background: `radial-gradient(circle at 20% 30%, rgba(255,255,255,0.12) 0 1.5px, transparent 2.5px) 0 0/16px 16px, linear-gradient(160deg,${hexOr(SF.giftBand, '#2e2873')},${shade(hexOr(SF.giftBand, '#2e2873'), -0.55)})` }}>
            <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', display: SF.giftConfetti === false ? 'none' : undefined }}>
              {[[24, '#fbbf24', 0], [70, acc, 0.5], [120, '#38bdf8', 1], [180, '#34d399', 1.5], [230, '#fbbf24', 0.8], [290, acc, 1.2]].map(([l, c, d]) => (
                <span key={l} className="ccfp-fall" style={{ left: l, background: c, animationDelay: d + 's' }} />
              ))}
            </div>
            <div className="ccfp-float" style={{ position: 'absolute', left: '50%', bottom: -28, marginLeft: -30 }}>
              <span style={{ display: 'block', width: 60, height: 58 }} dangerouslySetInnerHTML={{ __html: giftIconSvg(SF.giftIcon, acc) }} />
            </div>
          </div>
        )}
        {sheet && SF.sheetHandle !== false && <div aria-hidden="true" className="ccfp-pulse" style={{ width: 44, height: 5, borderRadius: 5, background: '#cbd5e1', margin: '0 auto 14px' }} />}
        {v === 'header' && (
          <div className={SF.headerFlow !== false ? 'ccfp-flow' : undefined} style={{ margin: '-22px -22px 16px', padding: '24px 22px 20px',
            color: isDarkColor(hexOr(SF.headerColor, acc)) ? '#fff' : '#111827',
            background: `linear-gradient(120deg, ${shade(hexOr(SF.headerColor, acc), -0.25)}, ${hexOr(SF.headerColor, acc)}, ${shade(hexOr(SF.headerColor, acc), 0.3)}, ${shade(hexOr(SF.headerColor, acc), -0.25)})` }}>
            {(typeof SF.headerTag === 'string' ? SF.headerTag : 'EXCLUSIVE') && (
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.14em', opacity: 0.85, marginBottom: 4 }}>
                {typeof SF.headerTag === 'string' ? SF.headerTag : 'EXCLUSIVE'}</div>
            )}
            <div style={{ position: 'relative', fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', paddingRight: 34 }}>{title}{hlMark('headline', 6)}</div>
          </div>
        )}
        {v === 'coupon' && <div aria-hidden="true" className="ccfp-march" style={{ position: 'absolute', inset: 6, borderRadius: 6, pointerEvents: 'none',
          ...(SF.couponDash ? { background: ['90deg', '90deg', '0deg', '0deg'].map((d, i) => `linear-gradient(${d},${hexOr(SF.couponDash, '#fdba74')} 50%,transparent 0) ${['repeat-x top/14px 2px', 'repeat-x bottom/14px 2px', 'repeat-y left/2px 14px', 'repeat-y right/2px 14px'][i]}`).join(',') } : {}),
          ...(((styleFields || {}).borderSpeed) === 'off' ? { animation: 'none' }
            : { animationDuration: (COUPON_BORDER_SECONDS[(styleFields || {}).borderSpeed] || 6) + 's' }) }} />}
        {v === 'side' && <div aria-hidden="true" className={SF.sideMove !== false ? 'ccfp-edge' : undefined} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6,
          background: `linear-gradient(180deg, ${hexOr(SF.sideEdge, acc)}, ${hexOr(SF.sideEdge2, '#06b6d4')}, ${hexOr(SF.sideEdge, acc)})` }} />}
        {body}
        <ClosePreviewButton onClick={onDismiss} interactive={interactive} size={30} top={sheet ? 10 : 14} right={sheet ? 12 : 14}
          radius={6} background={v === 'gift' || v === 'header' ? 'rgba(255,255,255,0.2)' : (dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)')}
          color={v === 'gift' || v === 'header' || dark ? '#ffffff' : fg} />
      </div>
    );
    // Phase 108s: the seller's discount moving round the border (default: moving text).
    const bMode = SF.ofBorder || 'text';
    const bWords = typeof SF.ofBorderText === 'string' && SF.ofBorderText.trim() ? [SF.ofBorderText.trim()] : borderOffer;
    const bordered = (
      <OfferBorder mode={bMode} words={bWords} color={hexOr(SF.ofBorderColor, acc)} textColor={hexOr(SF.ofBorderTextColor, '')} radius={cr} sheet={sheet} compact={compact}>
        {card}
      </OfferBorder>
    );
    // Phase 108z: sunburst rays are drawn by DeviceFrameThumb over the whole backdrop.
    return bordered;
  }

  if (styleId === 'gift_box' || styleId === 'reward_card' || styleId === 'coupon_sheet') {
    const dc = style.defaultColors || {};
    const bg = cfg.bgColor || dc.bgColor;
    const fg = cfg.textColor || dc.textColor;
    const dark = isDarkColor(bg);
    const pct = wantsDiscount ? offerPct : 0;
    const isGift = styleId === 'gift_box';
    const isReward = styleId === 'reward_card';
    const inputStyle = {
      width: '100%', height: compact ? 42 : 46, padding: '0 16px', fontSize: 14, boxSizing: 'border-box',
      borderRadius: 999, fontFamily: font, lineHeight: 1.2, marginBottom: 10,
      border: isReward ? '1px solid rgba(255,255,255,0.0)' : '1px solid #e5e7eb',
      background: isGift ? '#f1f3f5' : '#ffffff', color: '#111827',
    };
    const form = (
      <>
        {emailFieldEnabled && (
          <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)}
            placeholder={`Your email${emailHint}`} interactive={interactive} style={inputStyle} />
        )}
        {waFieldEnabled && (
          <WaRow interactive={interactive} font={font} compact={compact}
            inputBg={inputStyle.background} inputFg="#111827" inputBorder={inputStyle.border}
            borderRadius={999} fieldPad="0 16px" fieldFontSize={14} fieldHeight={inputStyle.height} />
        )}
        {busy ? (
          <StatusCard step={step} accent={accent} font={font} />
        ) : (
          <PreviewButton {...allowBtnCommon} interactive={interactive}
            style={{ ...allowBtnCommon.style, fontSize: 15, padding: 14, borderRadius: 999,
              ...(isReward ? { boxShadow: '0 8px 20px rgba(0,0,0,0.18)' } : {}) }}>
            <AllowButtonLabel step={step} allowText={allowText} wantsDiscount={wantsDiscount} />
          </PreviewButton>
        )}
        {(emailFieldEnabled || waFieldEnabled) && (
          <OfferButton interactive={interactive} accent={isReward ? '#ffffff' : accent} fg={fg} font={font} compact={compact} />
        )}
        <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus" interactive={interactive}
          style={{ ...denyLinkStyle(fg), opacity: isReward ? 0.85 : 0.7, fontSize: 12, fontWeight: 700,
            textDecoration: 'underline', letterSpacing: '0.04em' }}>
          {denyText}
        </PreviewButton>
      </>
    );
    const unlocked = (
      <UnlockedView styleId={styleId} dark={dark} percentage={unlockedInfo.percentage}
        expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
        showRedirectingBadge={step === 'redirecting'} />
    );

    if (isGift) {
      const eyebrow = field('giftEyebrow');
      return (
        <div style={{ position: 'relative', width: compact ? 300 : '100%', maxWidth: 380, margin: '0 auto',
          fontFamily: font, color: fg, textAlign: 'center' }}>
          <div style={{ position: 'relative', height: compact ? 104 : 118, borderRadius: '22px 22px 0 0',
            background: `radial-gradient(circle at 20% 30%, rgba(255,255,255,0.08) 0 2px, transparent 3px) 0 0/22px 22px, linear-gradient(160deg, #26215c, #151236)`,
            overflow: 'hidden' }}>
            <GiftConfetti accent={accent} />
          </div>
          <div style={{ position: 'absolute', top: compact ? 30 : 36, left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}>
            <GiftBoxArt accent={accent} size={compact ? 92 : 104} />
          </div>
          <div style={{ position: 'relative', background: bg, borderRadius: '0 0 22px 22px',
            padding: compact ? '40px 22px 18px' : '46px 28px 20px', boxShadow: '0 24px 60px rgba(15,12,50,0.35)' }}>
            {swapped ? unlocked : (
              <>
                {pct ? (
                  <>
                    {eyebrow ? <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 2 }}>{eyebrow}</div> : null}
                    <div style={{ fontSize: compact ? 50 : 58, fontWeight: 900, lineHeight: 1.05, color: accent,
                      letterSpacing: '-0.03em' }}>{pct}%</div>
                  </>
                ) : null}
                <div style={{ fontSize: pct ? 16 : 20, fontWeight: pct ? 600 : 800, margin: '2px 0 14px' }}>{headline}</div>
                {subtext && <div style={{ fontSize: 13, opacity: 0.7, margin: '-6px 0 14px' }}>{subtext}</div>}
                {form}
              </>
            )}
          </div>
          <ClosePreviewButton onClick={onDismiss} interactive={interactive} size={30} top={10} right={10}
            background="rgba(255,255,255,0.16)" color="#ffffff" />
        </div>
      );
    }

    const ribbon = isReward ? field('rewardRibbon') : field('sheetRibbon');
    const ticket = (
      <CouponTicket pct={pct} headline={headline} subtext={subtext} accent={isReward ? bg : accent}
        font={font} compact={compact} />
    );
    if (isReward) {
      return (
        <div style={{ position: 'relative', width: compact ? 300 : '100%', maxWidth: 380, margin: '0 auto',
          borderRadius: 22, overflow: 'hidden', fontFamily: font, color: fg, textAlign: 'center',
          background: `radial-gradient(120% 60% at 50% 0%, rgba(255,255,255,0.22), transparent 60%), linear-gradient(170deg, ${bg}, ${shade(bg, -0.28)})`,
          boxShadow: '0 24px 60px rgba(0,0,0,0.3)', padding: compact ? '20px 20px 16px' : '24px 24px 18px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800,
            letterSpacing: '0.08em', textTransform: 'uppercase', padding: '6px 14px', borderRadius: 999,
            background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.35)', marginBottom: 14 }}>
            <span aria-hidden="true">✦</span>{ribbon}<span aria-hidden="true">✦</span>
          </div>
          {swapped ? <div style={{ background: '#fff', borderRadius: 16, padding: 12 }}><UnlockedView styleId={styleId} dark={false}
            percentage={unlockedInfo.percentage} expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
            showRedirectingBadge={step === 'redirecting'} /></div> : (
            <>
              <div style={{ marginBottom: 16 }}>{ticket}</div>
              {form}
            </>
          )}
          <ClosePreviewButton onClick={onDismiss} interactive={interactive} size={28} top={10} right={10}
            background="rgba(255,255,255,0.18)" color="#ffffff" />
        </div>
      );
    }
    // coupon_sheet (phones): bottom sheet with a handle and a coupon ticket
    return (
      <div style={{ position: 'relative', width: '100%', background: bg, color: fg, fontFamily: font,
        borderRadius: '22px 22px 0 0', padding: '10px 20px 18px', boxSizing: 'border-box', textAlign: 'center',
        boxShadow: '0 -12px 40px rgba(0,0,0,0.22)' }}>
        <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 4, background: '#d1d5db', margin: '0 auto 12px' }} />
        {swapped ? unlocked : (
          <>
            <div style={{ display: 'inline-block', fontSize: 11, fontWeight: 800, letterSpacing: '0.08em',
              textTransform: 'uppercase', color: accent, background: `${accent}14`, padding: '5px 12px',
              borderRadius: 999, marginBottom: 12 }}>{ribbon}</div>
            <div style={{ marginBottom: 14 }}>{ticket}</div>
            {form}
          </>
        )}
        <ClosePreviewButton onClick={onDismiss} interactive={interactive} size={28} top={10} right={12} />
      </div>
    );
  }

  if (styleId === 'flash_sale') {
    const bg = '#18181b';
    const fg = '#ffffff';
    const badgeText = field('badgeText');
    const countdownSource = field('countdownSource');
    const countdownEndsAt = field('countdownEndsAt');
    let countdownDisplay = null;
    let countdownNote = null;
    if (countdownSource === 'fixed_date') {
      if (countdownEndsAt) {
        const remaining = new Date(countdownEndsAt).getTime() - Date.now();
        countdownDisplay = formatCountdown(remaining);
        if (!countdownDisplay) countdownNote = 'That end date has already passed.';
      } else {
        countdownNote = 'Set an end date to preview the countdown.';
      }
    } else {
      countdownNote = 'Shown after a customer unlocks their code (real expiry) — not shown before then.';
    }

    return (
      <div style={{ border: '1px solid #27272a', borderRadius: radius, overflow: 'hidden',
                    background: bg, color: fg, fontFamily: font, position: 'relative',
                    // Matches ccf-push.js's real wrap width for this style
                    // (min(340px,90vw) desktop, 300px mobile) — translated
                    // to the preview's own container as min(340px,100%).
                    width: compact ? 300 : 'min(340px, 100%)',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}>
        <ClosePreviewButton dark onClick={onDismiss} interactive={interactive} />
        {imageUrl && (
          <img src={imageUrl} alt="" style={{ width: '100%', height: compact ? 70 : 110,
            objectFit: 'cover', objectPosition: cfg.imagePosition || 'center center', display: 'block' }} />
        )}
        <div style={{ padding, textAlign: 'center' }}>
          {swapped ? (
            <UnlockedView styleId={styleId} percentage={unlockedInfo.percentage}
              expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
              showRedirectingBadge={step === 'redirecting'} />
          ) : (
            <>
              {badgeText && (
                <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 700,
                  letterSpacing: '0.05em', textTransform: 'uppercase', color: accent,
                  border: `1px solid ${accent}`, borderRadius: 999, padding: '3px 10px', marginBottom: 8 }}>
                  {badgeText}
                </span>
              )}
              <div style={{ fontSize: headlineSize, fontWeight: 800, marginBottom: 6 }}>{headline}</div>
              {subtext && <div style={{ fontSize: 12, color: '#d4d4d8', marginBottom: 10 }}>{subtext}</div>}
              {emailFieldEnabled && (
                <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)}
                  placeholder={`Email address${emailHint}`} interactive={interactive}
                  style={{ width: '100%', padding: '8px 12px',
                  fontSize: 12, borderRadius: 8, border: '1px solid #d4d4d8', marginBottom: 8,
                  background: '#ffffff', color: '#111827', boxSizing: 'border-box',
                  fontFamily: font, lineHeight: 1.2 }} />
              )}
              {waFieldEnabled && (
                <WaRow interactive={interactive} font={font} compact={compact}
                  inputBg="#ffffff" inputFg="#111827" inputBorder="#d4d4d8" borderRadius={12}
                  fieldPad="11px 14px" fieldFontSize={13} fieldBorderWidth={1.5} />
              )}
              {countdownDisplay ? (
                <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '0.08em', marginBottom: 10,
                  fontVariantNumeric: 'tabular-nums' }}>
                  {countdownDisplay}
                </div>
              ) : countdownNote && (
                <div style={{ fontSize: 10, color: '#a1a1aa', marginBottom: 10, fontStyle: 'italic' }}>
                  {countdownNote}
                </div>
              )}
              {busy ? (
                <StatusCard step={step} accent={accent} font={font} />
              ) : (
                <PreviewButton {...allowBtnCommon} interactive={interactive}>
                  <AllowButtonLabel step={step} allowText={allowText} wantsDiscount={wantsDiscount} />
                </PreviewButton>
              )}
              {(emailFieldEnabled || waFieldEnabled) && (
                <OfferButton interactive={interactive} accent={accent} fg={fg} font={font} compact={compact} />
              )}
              <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus"
                style={denyLinkStyle('#a1a1aa')} interactive={interactive}>
                {denyText}
              </PreviewButton>
            </>
          )}
        </div>
      </div>
    );
  }

  // gift_reveal
  const bg = cfg.bgColor || '#fff7ed';
  const fg = cfg.textColor || '#111827';
  const giftIconEnabled = field('giftIconEnabled');
  const secondaryButtonStyle = field('secondaryButtonStyle');

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: radius, overflow: 'hidden',
                  background: bg, color: fg, fontFamily: font, position: 'relative',
                  width: compact ? 300 : 'min(340px, 100%)',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}>
      <ClosePreviewButton onClick={onDismiss} interactive={interactive} />
      {imageUrl ? (
        <img src={imageUrl} alt="" style={{ width: '100%', height: compact ? 70 : 110,
          objectFit: 'cover', objectPosition: cfg.imagePosition || 'center center', display: 'block' }} />
      ) : giftIconEnabled ? (
        // ccf-push.js appends this placeholder as a SIBLING of the content
        // section, so — like the image above — it is never removed by the
        // unlocked-state swap; it stays visible above the (bigger) gift
        // icon that's part of UnlockedView's own markup too.
        <div style={{ height: compact ? 60 : 84, display: 'flex', alignItems: 'center',
                      justifyContent: 'center' }}>
          <Icon name="gift" size={compact ? 32 : 44} color="#ea580c" />
        </div>
      ) : null}
      <div style={{ padding, textAlign: 'center' }}>
        {swapped ? (
          <UnlockedView styleId={styleId} percentage={unlockedInfo.percentage}
            expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
            codeChipEmphasis={field('codeChipEmphasis')} showRedirectingBadge={step === 'redirecting'} />
        ) : (
          <>
            <div style={{ fontSize: headlineSize, fontWeight: 800, marginBottom: 6 }}>{headline}</div>
            {subtext && <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 10 }}>{subtext}</div>}
            {emailFieldEnabled && (
              <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)}
                placeholder={`Email address${emailHint}`} interactive={interactive}
                style={{ width: '100%', padding: '8px 12px',
                fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb', marginBottom: 8,
                boxSizing: 'border-box', fontFamily: font, lineHeight: 1.2 }} />
            )}
            {waFieldEnabled && (
              <WaRow interactive={interactive} font={font} compact={compact}
                inputBg="#f9fafb" inputFg={fg} inputBorder="#e5e7eb" borderRadius={12}
                fieldPad="11px 14px" fieldFontSize={13} fieldBorderWidth={1.5} />
            )}
            {busy ? (
              <StatusCard step={step} accent={accent} font={font} />
            ) : (
              <PreviewButton {...allowBtnCommon} interactive={interactive}>
                <AllowButtonLabel step={step} allowText={allowText} wantsDiscount={wantsDiscount} />
              </PreviewButton>
            )}
            {(emailFieldEnabled || waFieldEnabled) && (
              <OfferButton interactive={interactive} accent={accent} fg={fg} font={font} compact={compact} />
            )}
            {secondaryButtonStyle === 'pill' ? (
              <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus"
                style={{ ...pillDenyStyle, color: fg }} interactive={interactive}>
                {denyText}
              </PreviewButton>
            ) : (
              <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus"
                style={denyLinkStyle('#9ca3af')} interactive={interactive}>
                {denyText}
              </PreviewButton>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Classic split/card preview, step-aware — mirrors ccf-push.js's
// showSoftPrompt() layout branches (split/card DOM construction) and
// renderDiscountCode() (the shared unlocked swap) as closely as inline
// React styles reasonably can. Not attempted: ccf-push.js's decorative-only
// CSS (the .ccf-img-wrap corner-dot ::after pattern, the hover
// zoom/translateY effects, the slide-up entrance keyframe) — none of that
// is part of any STEP's content, only ambient chrome; see
// audits/popup-preview-flow-audit.txt.
function ClassicPreview({
  layout, device, popup: cfg, step, email, onEmailChange, onAllow, onDismiss,
  showEmailField, waFieldEnabled = false, wantsDiscount, unlockedInfo,
  discountOfferText, discountOfferHeadline,
  emailHint = '',
  interactive = true,
}) {
  const bg = cfg.bgColor || '#ffffff';
  const fg = cfg.textColor || '#111827';
  const accent = cfg.accentColor || '#4f46e5';
  const radius = (cfg.borderRadius ?? 12) + 'px';
  const font = cfg.fontFamily || 'inherit';
  const allowText = cfg.allowText || 'Allow';
  const denyText = cfg.denyText || 'No thanks';
  const headline = cfg.headline || 'Get notified about deals';
  const subtext = cfg.subtext || '';
  const brandName = cfg.brandName || '';
  const imageUrl = cfg.imageUrl || '';
  const imagePosition = cfg.imagePosition || 'center center';
  const textAlign = cfg.textAlign || 'left';
  const swapped = step === 'unlocked' || step === 'redirecting';
  const busy = step === 'setting_up' || step === 'subscribed';

  const allowBtnProps = {
    disabled: busy,
    onClick: step === 'prompt' ? onAllow : undefined,
    className: 'ccf-style-focus',
  };

  // ccf-push.js: only the CARD layout's no-image gradient fallback gets a
  // centered bag icon (bounceable via ccfBounce there); split's gradient
  // fallback is plain, no icon.
  const imageBox = (heightStyle, showBagIcon) => (
    <div style={{ width: '100%', height: heightStyle, position: 'relative', overflow: 'hidden',
                  flexShrink: 0, background: imageUrl ? '#f9fafb' : 'linear-gradient(135deg,#667eea,#764ba2)' }}>
      {imageUrl ? (
        <img src={imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover',
          objectPosition: imagePosition, display: 'block' }} />
      ) : showBagIcon ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
                      justifyContent: 'center', color: '#fff' }}>
          <Icon name="bag" size={36} />
        </div>
      ) : null}
    </div>
  );

  const brandEl = brandName && (
    <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '2px', textTransform: 'uppercase',
                  color: '#9ca3af', marginBottom: 8 }}>{brandName}</div>
  );
  const subtextEl = subtext && (
    <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 12, textAlign }}>{subtext}</div>
  );
  // Mirrors ccf-push.js's ccfAllowButtonStyle(accent, cfg.ctaStyle) exactly
  // — Split and Card now respect ctaStyle's full 5-variant look, same as
  // the storefront (previously this preview hardcoded a 10px/13px look
  // that ignored most of getCtaStyle's own output).
  const allowBtnEl = busy ? (
    <StatusCard step={step} accent={accent} font={font} />
  ) : (
    <PreviewButton {...allowBtnProps} interactive={interactive}
      style={{ ...getAllowButtonStyle(accent, cfg.ctaStyle), fontFamily: font, lineHeight: 1.2,
        cursor: 'pointer', opacity: 1 }}>
      <AllowButtonLabel step={step} allowText={allowText} wantsDiscount={wantsDiscount} />
    </PreviewButton>
  );
  // Mirrors ccfDenyButtonStyle() exactly — a real <button>, not a styled
  // <div>, matching the storefront's own element choice and every value.
  const denyEl = (
    <PreviewButton type="button" onClick={onDismiss} className="ccf-style-focus" interactive={interactive}
      style={{ display: 'block', width: '100%', textAlign: 'center', fontSize: 12, color: '#9ca3af',
        cursor: 'pointer', padding: '6px 0', background: 'none', border: 'none', fontFamily: font,
        lineHeight: 1.2, letterSpacing: '0.3px' }}>
      {denyText}
    </PreviewButton>
  );
  const brandingEl = cfg.showBranding && (
    <div style={{ marginTop: 12, fontSize: 10, color: '#d1d5db', textAlign: 'center', letterSpacing: '0.5px' }}>
      Powered by ShopiReachBoost AI
    </div>
  );

  // --- CARD ------------------------------------------------------------
  if (layout === 'card') {
    return (
      <div style={{ borderRadius: radius, overflow: 'hidden', position: 'relative',
                    background: 'linear-gradient(145deg,#ffffff,#f8f9ff)',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.08)', fontFamily: font,
                    maxWidth: device === 'mobile' ? 300 : 340 }}>
        <ClosePreviewButton onClick={onDismiss} interactive={interactive} />
        {imageUrl && imageBox(device === 'mobile' ? 104 : 170, true)}
        <div style={{ height: 3, background: `linear-gradient(90deg,${accent},${accent}88,transparent)` }} />
        <div style={{ padding: '20px 18px 18px', background: bg, color: fg }}>
          {swapped ? (
            <UnlockedView styleId="classic" percentage={unlockedInfo.percentage}
              expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
              showRedirectingBadge={step === 'redirecting'} />
          ) : (
            <>
              {brandEl}
              <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3, marginBottom: 6,
                            color: fg, textAlign }}>{headline}</div>
              {subtextEl}
              {wantsDiscount && (
                <div style={{ background: 'linear-gradient(135deg,#f0fdf4,#dcfce7)', border: '1px solid #86efac',
                              borderRadius: 12, padding: '10px 14px', marginBottom: 14, display: 'flex',
                              alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                  <span style={{ color: '#16a34a' }}><Icon name="gift" size={16} /></span>
                  <span style={{ fontSize: 13, color: '#16a34a', fontWeight: 600 }}>{discountOfferText}</span>
                </div>
              )}
              {showEmailField && (
                <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder={`Your email${emailHint}`}
                  interactive={interactive}
                  style={{ width: '100%', padding: '11px 14px', fontSize: 13, borderRadius: 12,
                    border: '1.5px solid #e5e7eb', marginBottom: 8, boxSizing: 'border-box',
                    background: '#f9fafb', color: '#111827', fontFamily: font, lineHeight: 1.2 }} />
              )}
              {waFieldEnabled && (
                <WaRow interactive={interactive} font={font}
                  inputBg="#f9fafb" inputFg="#111827" inputBorder="#e5e7eb" borderRadius={12}
                  fieldPad="11px 14px" fieldFontSize={13} fieldBorderWidth={1.5} />
              )}
              {allowBtnEl}
              {(showEmailField || waFieldEnabled) && (
                <OfferButton interactive={interactive} accent={accent} fg={fg} font={font} />
              )}
              {denyEl}
              {brandingEl}
            </>
          )}
        </div>
      </div>
    );
  }

  // --- SPLIT (desktop: side-by-side; mobile: stacked) -----------------
  const discountFieldsEl = wantsDiscount && (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 8, textAlign: 'center' }}>
        {discountOfferHeadline || 'Get a discount on your first order!'}
      </div>
      {showEmailField && (
        <PreviewInput value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder={`Your email${emailHint}`}
          interactive={interactive}
          style={{ width: '100%', padding: '11px 14px', fontSize: 13, borderRadius: 12,
            border: '1.5px solid #e5e7eb', boxSizing: 'border-box', background: '#f9fafb',
            color: '#111827', fontFamily: font, lineHeight: 1.2 }} />
      )}
      {waFieldEnabled && (
        <WaRow interactive={interactive} font={font}
          inputBg="#f9fafb" inputFg="#111827" inputBorder="#e5e7eb" borderRadius={12}
          fieldPad="11px 14px" fieldFontSize={13} fieldBorderWidth={1.5} />
      )}
    </div>
  );

  const contentInner = swapped ? (
    <UnlockedView styleId="classic" percentage={unlockedInfo.percentage}
      expiryDays={unlockedInfo.expiryDays} code={unlockedInfo.code}
      showRedirectingBadge={step === 'redirecting'} />
  ) : (
    <>
      {brandEl}
      <div style={{ fontSize: device === 'mobile' ? 20 : 26, fontWeight: 700, lineHeight: 1.25,
                    marginBottom: 10, color: fg }}>{headline}</div>
      {subtext && <div style={{ fontSize: 14, color: '#6b7280', marginBottom: 16 }}>{subtext}</div>}
      {allowBtnEl}
      {(showEmailField || waFieldEnabled) && (
        <OfferButton interactive={interactive} accent={accent} fg={fg} font={font} />
      )}
      {denyEl}
      {discountFieldsEl}
      {brandingEl}
    </>
  );

  if (device === 'mobile') {
    return (
      <div style={{ borderRadius: radius, overflow: 'hidden', position: 'relative',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.2)', fontFamily: font }}>
        {/* Split's real closeBtn is 28x28/16px/rgba(0,0,0,0.4), at 10/10 on
            mobile vs 12/12 on desktop — different from Card/Flash Sale/
            Gift Reveal's 26x26/14px defaults. */}
        <ClosePreviewButton onClick={onDismiss} size={28} top={10} right={10} fontSize={16}
          background="rgba(0,0,0,0.4)" interactive={interactive} />
        {imageUrl && imageBox(200)}
        <div style={{ padding: imageUrl ? '20px 18px' : '24px 18px 20px', background: bg, color: fg }}>{contentInner}</div>
      </div>
    );
  }
  return (
    <div style={{ borderRadius: 12, overflow: 'hidden', position: 'relative', display: 'flex',
                  minHeight: imageUrl ? 320 : 0, maxWidth: imageUrl ? undefined : 420, margin: imageUrl ? undefined : '0 auto',
                  boxShadow: '0 20px 60px rgba(0,0,0,0.3)', fontFamily: font }}>
      <ClosePreviewButton onClick={onDismiss} size={28} top={12} right={12} fontSize={16}
        background="rgba(0,0,0,0.4)" interactive={interactive} />
      {imageUrl && <div style={{ width: '45%', flexShrink: 0 }}>{imageBox('100%')}</div>}
      <div style={{ width: imageUrl ? '55%' : '100%', padding: '32px 28px', display: 'flex', flexDirection: 'column',
                    justifyContent: 'center', background: bg, color: fg }}>
        {contentInner}
      </div>
    </div>
  );
}

/** Two pages from the same settings: mode 'popup' is the Popup page (phase 101), else the Settings page. */
export default function Settings({ shop, mode = 'settings' }) {
  const popupMode = mode === 'popup';
  const [tab, setTab] = useState(popupMode ? 'design' : 'voice');
  // Phase 59: unsaved changes are known by comparing with the copy last loaded or saved.
  const needBaseline = useRef(false);
  const [baseline, setBaseline] = useState(null);
  const [voice, setVoice] = useState({});
  const [caps, setCaps] = useState({});
  const [quietHours, setQuietHours] = useState({});
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [shopName, setShopName] = useState('');
  const [popup, setPopup] = useState({});
  // popup-responsive: separate mobile (<=600px) override config + device tab.
  const [mobilePopup, setMobilePopup] = useState({});
  // Phase 109g: the page opens on the phone preview.
  const [popupDevice, setPopupDevice] = useState('mobile');
  // Phase 107: the store's own button colour (seen on the storefront).
  const [storeThemeColor, setStoreThemeColor] = useState('');
  // Phase 108s: the seller's offer words for the popup border.
  const [popupBorderOffer, setPopupBorderOffer] = useState([]);
  // Phase 108o: which part of the preview to flash after a change.
  const [previewHl, setPreviewHl] = useState(null);
  const hlPrevRef = useRef(null);
  // settings-image-skip: tracks whether the merchant uploaded/removed/pasted
  // a new image this session, so saveSettings() only re-sends the (large)
  // base64 imageUrl when it actually changed instead of on every save.
  const [popupImageChanged, setPopupImageChanged] = useState(false);
  const [mobileImageChanged, setMobileImageChanged] = useState(false);
  const [pushCount, setPushCount] = useState(0);
  const [emailCount, setEmailCount] = useState(0);
  const [example, setExample] = useState('cart'); // the example message on the phone
  const [way, setWay] = useState('push');
  const [switchSaving, setSwitchSaving] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  // discount-feature: true when a Shopify Admin API call was rejected with
  // ACCESS_DENIED (installed token predates write_discounts). Prompt reconnect.
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectError, setReconnectError] = useState('');
  // popup-style: the push/email discount rules from the Discounts screen's
  // own config, kept here so the interactive preview can compute the same
  // things ccf-push.js does — ccfShowEmailField() (email rule enabled),
  // ccfDiscountEnabled() (either rule enabled; phone/both are always saved
  // disabled, per the discount-redesign task, so they never contribute),
  // and a realistic sample code + real % + real expiry for the Unlocked
  // step. Never phone/both — this app's popup can only ever collect email.
  const [discountRules, setDiscountRules] = useState({
    // percentage stays null until the real config has loaded: the preview
    // shows neutral wording rather than an invented number.
    push: { enabled: false, percentage: null, prefix: 'PUSH', expiryDays: 7, offerText: '' },
    email: { enabled: false, percentage: null, prefix: 'EMAIL', expiryDays: 7, offerText: '' },
    // Split layout's discount box shows THIS (DiscountConfig.offerHeadline,
    // via ccfBuildDiscountFields()) — a different field from either rule's
    // own offerText, and different again from popup.headline.
    offerHeadline: '',
    whatsappCapture: { enabled: false },
    loaded: false,
  });

  useEffect(() => {
    if (!shop) return;
    let cancelled = false;
    Promise.allSettled([
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/settings`),
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/signal-configs`),
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/popup`),
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/push-stats`),
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/profiles?limit=1`),
      apiGet(`/api/discounts/${encodeURIComponent(shop)}/config`),
    ]).then(([s, , pop, ps, prof, disc]) => {
      if (cancelled) return;
      if (disc.status === 'fulfilled') {
        setNeedsReauth(!!disc.value?.needsReauth);
        const dc = disc.value?.config || {};
        setDiscountRules({
          push: {
            enabled: !!dc.pushDiscount?.enabled,
            percentage: dc.pushDiscount?.percentage ?? null,
            prefix: dc.pushDiscount?.prefix || 'PUSH',
            expiryDays: dc.pushDiscount?.expiryDays ?? 7,
            offerText: dc.pushDiscount?.offerText || '',
          },
          email: {
            enabled: !!dc.emailDiscount?.enabled,
            percentage: dc.emailDiscount?.percentage ?? null,
            prefix: dc.emailDiscount?.prefix || 'EMAIL',
            expiryDays: dc.emailDiscount?.expiryDays ?? 7,
            offerText: dc.emailDiscount?.offerText || '',
          },
          offerHeadline: dc.offerHeadline || '',
          whatsappCapture: { enabled: !!(dc.whatsappCapture?.enabled) },
          loaded: true,
        });
      }
      if (s.status === 'fulfilled') {
        setVoice(s.value?.voice || {});
        setCaps(s.value?.caps || {});
        setQuietHours(s.value?.quietHours || {});
        setTimezone(s.value?.timezone || 'Asia/Kolkata');
        setShopName(s.value?.shopName || '');
      } else {
        setLoadError(s.reason?.message || 'Failed to load settings');
      }
      if (pop.status === 'fulfilled') {
        // A stored layout 'banner' (removed) is shown as 'card'; the next
        // save sends 'card', and the backend PATCH normalizes it too.
        const fixLayout = (o) => (o && o.layout === 'banner' ? { ...o, layout: 'card' } : o);
        setPopup(fixLayout(pop.value?.popup) || {});
        setMobilePopup(fixLayout(pop.value?.mobilePopup) || {});
        setStoreThemeColor(/^#[0-9A-Fa-f]{6}$/.test(pop.value?.themeColor || '') ? pop.value.themeColor : '');
        setPopupBorderOffer(Array.isArray(pop.value?.borderOffer) ? pop.value.borderOffer.filter((x) => typeof x === 'string') : []);
      }
      if (ps.status === 'fulfilled') {
        setPushCount(ps.value?.subscribers || 0);
      }
      if (prof.status === 'fulfilled') {
        setEmailCount(prof.value?.total || 0);
      }
      needBaseline.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, [shop]);

  // What Save sends; compared with the copy last loaded or saved to show the Unsaved changes bar.
  const snapshot = JSON.stringify({ voice, caps, quietHours, timezone, popup, mobilePopup });
  useEffect(() => {
    if (needBaseline.current) { needBaseline.current = false; setBaseline(snapshot); }
  });
  const dirty = baseline !== null && snapshot !== baseline;

  function discardSettings() {
    if (baseline === null) return;
    const b = JSON.parse(baseline);
    setVoice(b.voice || {});
    setCaps(b.caps || {});
    setQuietHours(b.quietHours || {});
    setTimezone(b.timezone || 'Asia/Kolkata');
    setPopup(b.popup || {});
    setMobilePopup(b.mobilePopup || {});
    setPopupImageChanged(false);
    setMobileImageChanged(false);
    setError('');
    setSuccess(false);
  }

  async function saveSettings() {
    setSaving(true);
    setError('');
    setSuccess(false);
    console.log(
      '[settings] saving popup device:', popupDevice,
      'mobilePopup.layout:', mobilePopup.layout,
      'mobilePopup.imageUrl:', mobilePopup.imageUrl ? 'SET' : 'EMPTY'
    );
    try {
      // Both PATCHes are independent (different Store sub-paths) — run them
      // in parallel instead of sequentially so one being slow doesn't hold
      // up the other, and so a failure in one no longer silently skips the
      // other entirely (the old sequential version never attempted the
      // popup save at all if the settings save threw first).

      // settings-image-skip: only re-send imageUrl (a base64 string that
      // can run to tens/hundreds of KB) when it actually changed this
      // session — otherwise every save, even a color/text-only edit, was
      // re-uploading the full image for no reason.
      // Both popup and mobilePopup now use per-field dot-notation merge
      // on the backend, so imageUrl is safely omitted when unchanged.
      const popupBody = { ...popup };
      if (!popupImageChanged) delete popupBody.imageUrl;

      const mobileBody = { ...mobilePopup };
      if (!mobileImageChanged) delete mobileBody.imageUrl;

      await Promise.all([
        apiSend(`/api/profiles/${encodeURIComponent(shop)}/settings`, 'PATCH', {
          voice,
          caps,
          quietHours,
          timezone,
        }),
        apiSend(`/api/profiles/${encodeURIComponent(shop)}/popup`, 'PATCH', {
          ...popupBody,
          mobilePopup: mobileBody,
        }),
      ]);
      setSuccess(true);
      setPopupImageChanged(false);
      setMobileImageChanged(false);
      needBaseline.current = true;
    } catch (e) {
      setError(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  // popup-responsive: the customizer UI edits whichever config the device tab
  // selects — same fields, different state.
  const activePopup = popupDevice === 'desktop' ? popup : mobilePopup;
  const setActivePopup = popupDevice === 'desktop' ? setPopup : setMobilePopup;
  // Phase 107: "Match my store" — previews show the store's button colour
  // and font, exactly as ccf-push.js applies them on the storefront.
  const colorSource = resolveColorSource(popup, activeStyleIdForColours());
  // Phase 108c: each gallery card resolves for its own style, so the
  // "Unlock offer" cards show their own colours unless the seller chose.
  const withStoreLook = (c, sid) => {
    const src = sid ? resolveColorSource(popup, sid) : colorSource;
    if (src === 'store') return { ...c, ...(storeThemeColor ? { accentColor: storeThemeColor } : {}), fontFamily: 'inherit' };
    if (src === 'style') {
      const { accentColor, bgColor, textColor, fontFamily, ...rest } = c;
      return rest;
    }
    return c;
  };
  function activeStyleIdForColours() {
    return (popupDevice === 'mobile' && popup.mobileStyleOverride && mobilePopup.styleId) || popup.styleId || 'classic';
  }
  // settings-image-skip: mark whichever config's image was just touched
  // (upload, remove, or paste-URL — all three mutate activePopup.imageUrl).
  const markImageChanged = () =>
    popupDevice === 'desktop' ? setPopupImageChanged(true) : setMobileImageChanged(true);

  // popup-style: which style is actually in force on the tab being edited.
  // Mobile only gets its own style when popup.mobileStyleOverride is on;
  // otherwise it inherits the desktop style (mobilePopup.styleId/
  // styleFields are simply not consulted for rendering while override is
  // off, even if they hold stale values from a previous "override on"
  // session — this matches the storefront's own resolution in
  // push-notifications.liquid).
  const mobileUsesOwnStyle = popupDevice === 'mobile' && !!popup.mobileStyleOverride;
  // mobile-only-fallback: resolveStyleId falls back to Classic for BOTH an
  // unrecognized id and a recognized-but-mobile-only id being resolved
  // while popupDevice === 'desktop' — the admin-side half of the "never
  // render a mobile-only style on desktop, anywhere" requirement. Every
  // downstream read below (POPUP_STYLES[activeStyleId], getStyle(...),
  // the live preview dispatch) is safe as a direct consequence, since none
  // of them re-check the id themselves.
  const activeStyleId = resolveStyleId(
    (mobileUsesOwnStyle ? mobilePopup.styleId : popup.styleId) || 'classic',
    popupDevice
  );
  // Phase 108z4: phones follow the computer's sunburst until the Mobile tab sets its own.
  const activeStyleFields = (mobileUsesOwnStyle
    ? withDesktopRays(mobilePopup.styleFields, popup.styleFields) : popup.styleFields) || {};
  // Phase 108o: when a detail changes, flash that part of the preview so
  // the seller sees what changed. Style or device switches don't flash.
  const hlSnap = {
    sid: activeStyleId, dev: popupDevice,
    headline: activePopup.headline || '', subtext: activePopup.subtext || '',
    cta: [activePopup.accentColor, ...HL_CTA_KEYS.map((k) => activeStyleFields[k])].join('|'),
    fields: HL_FIELD_KEYS.map((k) => activeStyleFields[k]).join('|'),
    card: [activePopup.bgColor, activePopup.textColor, activePopup.fontFamily, popup.colorSource,
      JSON.stringify(Object.keys(activeStyleFields).sort()
        .filter((k) => HL_CTA_KEYS.indexOf(k) === -1 && HL_FIELD_KEYS.indexOf(k) === -1)
        .map((k) => [k, activeStyleFields[k]]))].join('|'),
  };
  const hlKey = JSON.stringify(hlSnap);
  useEffect(() => {
    const prev = hlPrevRef.current;
    hlPrevRef.current = hlSnap;
    if (!prev || prev.sid !== hlSnap.sid || prev.dev !== hlSnap.dev) return undefined;
    const part = ['headline', 'subtext', 'cta', 'fields', 'card'].find((k) => prev[k] !== hlSnap[k]);
    if (!part) return undefined;
    setPreviewHl((h) => ({ part, n: ((h && h.n) || 0) + 1 }));
    const t = setTimeout(() => setPreviewHl(null), 1900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hlKey]);
  // Writes always go to whichever config actually owns the active style —
  // NOT necessarily `setActivePopup` (that would silently write mobile
  // style edits into mobilePopup even while the override toggle is off and
  // those fields aren't being used for anything).
  const setActiveStyle = mobileUsesOwnStyle ? setMobilePopup : setPopup;

  // --- Interactive preview: step machine -----------------------------
  // Config actually driving whatever's on screen right now (mobilePopup
  // when the Mobile tab is active, popup otherwise) — used both to render
  // the shell and as the reset trigger below.
  // Phase 109a: like the store, a computer popup with no heading/subtitle of
  // its own shows the Mobile tab's.
  const previewCfg = popupDevice === 'mobile' ? mobilePopup : {
    ...popup,
    headline: (popup.headline || '').trim() ? popup.headline : (mobilePopup.headline || popup.headline || ''),
    subtext: (popup.subtext || '').trim() ? popup.subtext : (mobilePopup.subtext || popup.subtext || ''),
  };
  const [previewStep, setPreviewStep] = useState('prompt');
  const [previewEmail, setPreviewEmail] = useState('');

  // ccfDiscountEnabled()/ccfShowEmailField()/ccfShowWhatsappField() equivalents.
  // Phase 108r: "Unlock offer" popups always ask for the email and never give a code.
  const previewIsOffer = (POPUP_STYLES[activeStyleId] || {}).family === 'offer';
  const previewShowEmailField = previewIsOffer || discountRules.email.enabled;
  const previewShowWaField = !!(discountRules.whatsappCapture?.enabled);
  // ccf-push.js: Top Bar never shows a discount (no room for the unlocked
  // state). Computed here (not just inside the preview's button-label logic)
  // because the STEP MACHINE itself (auto-advance + the step bar's
  // Unlocked/Redirecting tabs) must also skip the discount stages for it.
  const previewWantsDiscount = activeStyleId === 'top_bar'
    ? false
    : (discountRules.push.enabled || discountRules.email.enabled);

  // Which rule the CURRENTLY TYPED preview email would select — matches
  // ccf-push.js's `var action = email ? 'email' : 'push';` exactly, and the
  // server's generateDiscount(), which reads config[action + 'Discount'].
  const previewAction = previewEmail.trim() ? 'email' : 'push';
  const previewRule = previewAction === 'email' ? discountRules.email : discountRules.push;
  // ccfPct(): a rule contributes its percentage only while enabled.
  const rulePct = (r) => (r && r.enabled && r.percentage) ? r.percentage : 0;
  // A code is minted only when the selected action's rule is enabled; else the
  // storefront closes after subscribing ("no discount configured").
  const previewMintsCode = previewIsOffer || (activeStyleId !== 'top_bar' && !!previewRule.enabled);
  // ccfFieldPct('emailDiscount'): the "(get N% off)" hint on the email input.
  const previewEmailPct = rulePct(discountRules.email);
  const previewEmailHint = previewEmailPct && !previewIsOffer ? ` (get ${previewEmailPct}% off)` : '';
  // Colour Block's figure: max over the real enabled rules (ccf-push cbPct).
  const previewOfferPct = Math.max(rulePct(discountRules.push), rulePct(discountRules.email));
  const previewUnlockedInfo = {
    code: sanitizeCodePrefix(previewRule.prefix, previewAction === 'email' ? 'EMAIL' : 'PUSH') + '-A1B2C3',
    // null (config not loaded / no percentage) renders as neutral wording.
    percentage: previewRule.percentage || null,
    expiryDays: previewRule.expiryDays,
  };
  // ccfDiscountOfferText() equivalent — email path wins when the email
  // field is actually shown, same as the storefront. Neutral wording while
  // the percentage is unknown.
  const previewDiscountOfferText = previewShowEmailField
    ? (discountRules.email.offerText || (discountRules.email.percentage
      ? `Add your email to get ${discountRules.email.percentage}% off` : 'Add your email to get a discount'))
    : (discountRules.push.offerText || (discountRules.push.percentage
      ? `You get ${discountRules.push.percentage}% off as a subscriber` : 'You get a discount as a subscriber'));

  // "Changing style, device, or any field resets to Prompt and re-renders."
  const previewResetKey = JSON.stringify({
    device: popupDevice, styleId: activeStyleId, styleFields: activeStyleFields, cfg: previewCfg,
    waField: previewShowWaField,
  });
  const previewResetKeyRef = useRef(previewResetKey);
  useEffect(() => {
    if (previewResetKeyRef.current === previewResetKey) return;
    previewResetKeyRef.current = previewResetKey;
    setPreviewStep('prompt');
    setPreviewEmail('');
  }, [previewResetKey]);

  // Auto-advance, ~800ms per step, mirroring the real async chain's pacing
  // (registerSW -> getToken -> saveToken -> ... -> generate-discount).
  useEffect(() => {
    if (previewStep !== 'setting_up' && previewStep !== 'subscribed' && previewStep !== 'unlocked') return;
    const t = setTimeout(() => {
      setPreviewStep((s) => {
        if (s === 'setting_up') return 'subscribed';
        if (s === 'subscribed') return previewMintsCode ? 'unlocked' : 'closed';
        if (s === 'unlocked') return 'redirecting';
        return s;
      });
    }, STEP_DELAY_MS);
    return () => clearTimeout(t);
  }, [previewStep, previewMintsCode]);

  // Example messages for the voice preview (App Review 1.1.4: only factual information). They make no claim
  // the app cannot back with store data: no stock counts, deadlines, "new arrivals", "saved/reserved for
  // you" or made-up product details. [product name] is filled in from the merchant's own store.
  const PRODUCT = '[product name]';
  const previews = [
    {
      id: 'back',
      signal: 'Keeps coming back',
      msg: `Still thinking about ${PRODUCT}? Take another look whenever you're ready${
        voice.emoji ? ' ✨' : ''
      }.`,
    },
    {
      id: 'cart',
      signal: 'Cart left behind',
      msg: `You left ${PRODUCT} in your cart${
        voice.emoji ? ' 🧡' : ''
      }. Complete your order when you're ready.`,
    },
    {
      id: 'price',
      signal: 'Stopped at the price',
      msg: `Have a question about ${PRODUCT}? See the details and reviews before you decide.`,
    },
    {
      id: 'quiet',
      signal: 'Going quiet',
      msg: `It's been a while. Come back and browse the store any time.`,
    },
  ];

  // Phase 109d: when the popup shows. Sent on its own, kept here so it stays while another tab is open.
  const moments = useBehaviour({ shop, initial: popup.behaviour, onSaved: (bh) => {
    setPopup((p) => ({ ...p, behaviour: bh }));
    setBaseline((bl) => {
      if (bl === null) return bl;
      const o = JSON.parse(bl);
      o.popup = { ...(o.popup || {}), behaviour: bh };
      return JSON.stringify(o);
    });
  } });

  // Resized and compressed here, to keep what Save sends small.
  function handleImageUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX = 800;
        let w = img.width, h = img.height;
        if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; }
        if (h > MAX) { w = Math.round(w * MAX / h); h = MAX; }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.7);
        setActivePopup((p) => ({ ...p, imageUrl: compressed }));
        markImageChanged();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // Phase 101 — Popup on/off. Saves at once (not with the Save bar) and keeps
  // the unsaved-changes baseline in step so it doesn't show as an edit.
  const popupOn = popup.enabled !== false;
  async function togglePopup() {
    const next = !popupOn;
    setSwitchSaving(true);
    setSwitchError('');
    try {
      await apiSend(`/api/profiles/${encodeURIComponent(shop)}/popup`, 'PATCH', { enabled: next });
      setPopup((p) => ({ ...p, enabled: next }));
      setBaseline((b) => {
        if (b === null) return b;
        const o = JSON.parse(b);
        o.popup = { ...(o.popup || {}), enabled: next };
        return JSON.stringify(o);
      });
    } catch (e) {
      setSwitchError(e.message || 'Could not change the popup');
    } finally {
      setSwitchSaving(false);
    }
  }

  // Phase 108b: the gallery offers only the "Unlock offer" family. Older
  // styles still render on the storefront for shops that saved one.
  const GALLERY_CARDS = ['offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon', 'offer_header',
    'offer_editorial', 'offer_mint', 'offer_side'];

  const DEVICES = [{ key: 'mobile', label: 'Mobile' }, { key: 'desktop', label: 'Desktop' }];
  const deviceToggle = <Places label="Where the shopper sees it" value={popupDevice} list={DEVICES.map((d) => [d.key, d.label])} onChange={setPopupDevice} />;

  // --- STEP 1: style gallery -------------------------------------------
  // Phase 109e/f: one gallery of every style, just the popup itself. Choosing one shows it on the dark side.
  const popupGalleryView = (
    <div className="pp-g" role="radiogroup" aria-label="Design">
      {GALLERY_CARDS.map((id) => {
        const phoneOnly = MOBILE_ONLY_STYLE_IDS.includes(id);
        return (
          <label key={id} className="lo-rd is-box pp-c">
            <span className="pp-th" data-plain-thumb="1" aria-hidden="true">
              <span className="pp-z">
                <StyleCardPreview styleId={id} cfg={withStoreLook(phoneOnly ? mergeConfig(popup, mobilePopup) : popup, id)} styleFields={activeStyleFields}
                  emailFieldEnabled waFieldEnabled={false} compact={false}
                  step="prompt" email="" onEmailChange={() => {}} onAllow={() => {}} onDismiss={() => {}}
                  wantsDiscount={previewWantsDiscount} unlockedInfo={previewUnlockedInfo} emailHint="" offerPct={previewOfferPct}
                  borderOffer={popupBorderOffer} interactive={false} />
              </span>
            </span>
            <span className="st-nm">
              <input type="radio" name="pp-design" checked={id === activeStyleId} onChange={() => {
                // Phase 109f: a phone-only style goes on the Mobile side; any other style on the side that is open.
                if (phoneOnly) {
                  setMobilePopup((p) => ({ ...p, styleId: id }));
                  setPopup((p) => ({ ...p, mobileStyleOverride: true }));
                  setPopupDevice('mobile');
                } else {
                  setActiveStyle((p) => ({ ...p, styleId: id }));
                }
              }} />
              {POPUP_STYLES[id].name}
            </span>
          </label>
        );
      })}
    </div>
  );

  // --- STEP 2: editor ---------------------------------------------------
  // Every word is on the Words tab and every colour on Colours, except those of the border and of the
  // background: they stay with the rest of their part on Details.
  const STYLE_ROW_GROUPS = [['border', 'Discount border'], ['background', null]];
  const style = POPUP_STYLES[activeStyleId];
  const isOfferStyle = style.family === 'offer';
  const styleRows = style.extraFields.map((f) => {
    if (f.showWhen) {
      const [depKey, depVal] = Object.entries(f.showWhen)[0];
      if (getStyleFieldValue(style, activeStyleFields, depKey) !== depVal) return null;
    }
    const value = getStyleFieldValue(style, activeStyleFields, f.key);
    // Phase 108z4: a sunburst change on the Mobile tab keeps the sunburst it
    // was showing (maybe the computer's) and makes it the Mobile tab's own.
    const raysCarry = mobileUsesOwnStyle && RAYS_KEYS.includes(f.key)
      ? Object.fromEntries(RAYS_KEYS.filter((k) => k in activeStyleFields).map((k) => [k, activeStyleFields[k]])) : {};
    const setField = (v) => setActiveStyle((p) => ({ ...p, styleFields: { ...(p.styleFields || {}), ...raysCarry, [f.key]: v } }));
    const part = offerFieldGroup(f.key);
    const whole = part === 'border' || part === 'background';
    const row = (place, node) => ({ place: whole ? part : place, wide: f.type === 'boolean', big: f.type === 'icon' || f.key === 'buttonEffect', node });
    if (f.type === 'boolean') return row('look', <SwitchRow key={f.key} label={f.label} checked={!!value} onChange={setField} />);
    // Phase 108o: corner radius of the "Unlock offer" card.
    if (f.type === 'radius') {
      const own = activeStyleId === 'offer_sheet' ? 14 : activeStyleId === 'offer_editorial' ? 8 : 10;
      return row('look', <RadiusRow key={f.key} label={f.label} max={32} value={typeof value === 'number' ? value : own}
        onChange={(v) => setField(Math.max(0, Math.min(32, Number.isFinite(v) ? v : own)))} />);
    }
    const rowAcc = (colorSource === 'custom' && activePopup.accentColor)
      || (colorSource === 'store' && storeThemeColor)
      || (style.defaultColors || {}).accentColor || '#111827';
    // Phase 108p: colour rows (an empty default follows the button colour).
    if (f.type === 'color') {
      // Phase 108w: text colour with no pick reads well on the border colour.
      let def = f.default || rowAcc;
      if (f.autoInk) {
        const under = getStyleFieldValue(style, activeStyleFields, f.autoInk) || rowAcc;
        def = isDarkColor(under) ? '#ffffff' : '#111827';
      }
      return row('colour', <ColorRow key={f.key} label={f.label} value={value} defaultValue={def} onChange={setField} />);
    }
    // Phase 108p: pick the Gift Box icon by seeing it.
    if (f.type === 'icon') {
      return row('look', <PictureRow key={f.key} label={f.label} value={value || f.default} onChange={setField} options={f.options.map((o) => ({ ...o,
        picture: <span className="pp-gi" dangerouslySetInnerHTML={{ __html: giftIconSvg(o.value, rowAcc).replace('width="60" height="58"', 'width="36" height="35"') }} /> }))} />);
    }
    // Phase 108j: pick the button effect by seeing it: small live buttons.
    if (f.key === 'buttonEffect') {
      const own = activeStyleId === 'offer_editorial' ? '' : activeStyleId === 'offer_mint' ? 'ring' : 'shine';
      return row('look', (
        // Phase 108q: an old saved "Shine" shows as Style's own.
        <PictureRow key={f.key} label={f.label} value={value === 'shine' ? 'style' : (value || f.default)} onChange={setField} options={f.options.map((o) => {
          const fx = o.value === 'style' ? own : o.value === 'none' ? '' : o.value;
          return { ...o, picture: (
            <span className={`pp-fx${fx ? ` ccfp-${fx}` : ''}`} style={{ overflow: fx === 'ring' ? 'visible' : 'hidden', background: rowAcc,
              color: isDarkColor(rowAcc) ? '#ffffff' : '#111827', '--ccfp-ring': rowAcc + '80' }}><span>{activeStyleFields.ofButtonText || 'Get my offer'}</span></span>
          ) };
        })} />
      ));
    }
    if (f.type === 'select') {
      const onSelect = f.presets
        ? (v) => { setField(v); if (f.presets[v]) setActivePopup((p) => ({ ...p, ...f.presets[v] })); }
        : setField;
      return row('look', <SelectRow key={f.key} label={f.label} value={value || f.default} options={f.options} onChange={onSelect} />);
    }
    if (f.type === 'datetime') {
      return row('look', <Field key={f.key} label={f.label}><input className="lo-i" type="datetime-local" value={value || ''} onChange={(e) => setField(e.target.value)} /></Field>);
    }
    return row('words', <TextRow key={f.key} label={f.label} value={value || ''} raw={activeStyleFields[f.key]} maxLength={f.maxLength} onCommit={setField} />);
  }).filter(Boolean);
  // The fields of one place: boxes in two columns, the ones with pictures under them, then the switches.
  function styleRowsIn(place, before = null, switches = null) {
    const rows = styleRows.filter((r) => r.place === place);
    const boxes = rows.filter((r) => !r.wide).sort((a, b) => a.big - b.big).map((r) => r.node);
    const lines = rows.filter((r) => r.wide).map((r) => r.node);
    if (!boxes.length && !lines.length && !before && !switches) return null;
    return (
      <>
        {boxes.length || before ? <div className="st-g">{before}{boxes}</div> : null}
        {lines.length || switches ? <div className="st-sw">{switches}{lines}</div> : null}
      </>
    );
  }
  // Words and own colours belong to the side that is open; an empty one on mobile follows desktop.
  const where = popupDevice === 'mobile' ? 'on mobile' : 'on desktop';
  const orDesktop = (key, example) => (popupDevice === 'mobile' && popup[key]) || example;
  const setIn = (key) => (v) => setActivePopup((p) => ({ ...p, [key]: v }));

  const designTab = (
    <>
      {popupGalleryView}
      {popupDevice === 'mobile' ? (
        <div className="st-li"><SwitchRow label="A different design on mobile" checked={!!popup.mobileStyleOverride}
          onChange={(v) => setPopup((p) => ({ ...p, mobileStyleOverride: v }))} /></div>
      ) : null}
    </>
  );

  const wordsTab = (
    <Section title={`Words ${where}`}>
      <div className="st-g">
        <TextRow label="Heading" value={activePopup.headline} placeholder={orDesktop('headline', isOfferStyle ? 'Unlock offer' : "Don't miss out on this offer")} onCommit={setIn('headline')} />
        <TextRow label="Text under it" value={activePopup.subtext} placeholder={orDesktop('subtext', 'e.g. Get notified when prices drop')} onCommit={setIn('subtext')} />
        {activeStyleId === 'classic' ? <TextRow label="Brand name" value={activePopup.brandName} placeholder={orDesktop('brandName', 'Your store')} onCommit={setIn('brandName')} /> : null}
        {!isOfferStyle ? (
          <>
            <TextRow label="Yes button" value={activePopup.allowText || 'Allow'} raw={activePopup.allowText} onCommit={setIn('allowText')} />
            <TextRow label="No button" value={activePopup.denyText || 'No thanks'} raw={activePopup.denyText} onCommit={setIn('denyText')} />
          </>
        ) : null}
        {styleRows.filter((r) => r.place === 'words').map((r) => r.node)}
      </div>
      {!isOfferStyle ? <p className="pp-q">The words after a shopper says yes are in Discounts, under Entry popup wording.</p> : null}
    </Section>
  );

  const SOURCES = [{ value: 'style', label: 'Colours of the design' }, { value: 'store', label: 'Match my store' }, { value: 'custom', label: 'My own colours' }];
  const coloursTab = (
    <Section>
      <div className="pp-s" role="radiogroup" aria-label="Colours">
        {SOURCES.map((o) => (
          <Option key={o.value} box name="pp-colours" checked={colorSource === o.value} onChange={() => setPopup((p) => ({ ...p, colorSource: o.value }))}
            hint={o.value === 'store' && colorSource === 'store' && !storeThemeColor ? 'We pick them up the next time someone opens your store.' : null}>
            {o.label}{o.value === 'store' && storeThemeColor ? <i style={{ background: storeThemeColor }} /> : null}
          </Option>
        ))}
      </div>
      {colorSource === 'custom' ? <h2 className="lo-h">Colours {where}</h2> : null}
      <div className="st-g">
        {colorSource === 'custom' && (
          <ColorRow label={style.fieldLabels?.accentColor || 'Button colour'} value={activePopup.accentColor}
            defaultValue={(style.defaultColors || {}).accentColor || '#4f46e5'}
            onChange={setIn('accentColor')} />
        )}
        {colorSource === 'custom' && (POPUP_STYLES[activeStyleId].supportedFields || []).includes('bgColor') && (
          <ColorRow label="Background" value={activePopup.bgColor}
            defaultValue={(style.defaultColors || {}).bgColor || '#ffffff'}
            onChange={setIn('bgColor')} />
        )}
        {colorSource === 'custom' && (POPUP_STYLES[activeStyleId].supportedFields || []).includes('textColor') && (
          <ColorRow label="Text color" value={activePopup.textColor}
            defaultValue={(style.defaultColors || {}).textColor || '#111827'}
            onChange={(v) => setActivePopup((p) => ({ ...p, textColor: v, textMode: 'custom' }))} />
        )}
        {styleRows.filter((r) => r.place === 'colour').map((r) => r.node)}
        {colorSource === 'custom' && <SelectRow label="Font" value={activePopup.fontFamily || 'inherit'}
          options={[
            { value: 'inherit', label: 'Store default' },
            { value: "'Arial', sans-serif", label: 'Arial' },
            { value: "'Georgia', serif", label: 'Georgia' },
            { value: "'Helvetica Neue', sans-serif", label: 'Helvetica' },
            { value: "'Times New Roman', serif", label: 'Times New Roman' },
            { value: "'Courier New', monospace", label: 'Courier New' },
            { value: "'Playfair Display', serif", label: 'Playfair Display' },
            { value: "'Montserrat', sans-serif", label: 'Montserrat' },
          ]}
          onChange={setIn('fontFamily')} />}
      </div>
    </Section>
  );

  // Phase 108i: the "Unlock offer" styles have their own corners, buttons and no image: hide settings they don't use.
  const lookRows = styleRowsIn('look', isOfferStyle ? null : (
    <>
      {activeStyleId === 'classic' && popupDevice === 'desktop' && (
        <PillsRow label="Layout" value={activePopup.layout || 'split'}
          options={[{ value: 'split', label: 'Split' }, { value: 'card', label: 'Card' }]} onChange={setIn('layout')} />
      )}
      {activeStyleId === 'classic' && (
        <PillsRow label="Text align" value={activePopup.textAlign || 'left'}
          options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]} onChange={setIn('textAlign')} />
      )}
      <RadiusRow label="Corner radius" value={activePopup.borderRadius ?? 12} onChange={setIn('borderRadius')} />
      <SelectRow label="Button style" value={activePopup.ctaStyle || 'rounded'}
        options={[
          { value: 'rounded', label: 'Rounded' }, { value: 'square', label: 'Square' },
          { value: 'pill', label: 'Pill' }, { value: 'outlined', label: 'Outlined' },
          { value: 'soft', label: 'Soft' },
        ]} onChange={setIn('ctaStyle')} />
    </>
  ), activeStyleId === 'classic' ? <SwitchRow label="Dark overlay" checked={activePopup.showOverlay !== false} onChange={setIn('showOverlay')} /> : null);
  const detailsTab = (
    <>
      <InlineStyle css={SKETCH_PREVIEW_CSS} />
      {lookRows ? <Section title={<>{POPUP_STYLES[activeStyleId].name} details</>}>{lookRows}</Section> : null}
      {!isOfferStyle ? (
        <Section>
          <div className="st-g">
            <ImageRow imageUrl={activePopup.imageUrl} imagePosition={activePopup.imagePosition} onUpload={handleImageUpload}
              onRemove={() => { setActivePopup((p) => ({ ...p, imageUrl: '' })); markImageChanged(); }} />
            {/* An uploaded picture is one long piece of data, not an address to edit. */}
            {!(activePopup.imageUrl || '').startsWith('data:') ? (
              <TextRow label="Or its web address" value={activePopup.imageUrl} placeholder="https://"
                onCommit={(v) => { setActivePopup((p) => ({ ...p, imageUrl: v })); markImageChanged(); }} />
            ) : null}
            {activePopup.imageUrl ? (
              <>
                <FocusRow value={activePopup.imagePosition || '50% 50%'} onChange={setIn('imagePosition')} />
                <TextRow label="Focus (exact)" value={activePopup.imagePosition || '50% 50%'} raw={activePopup.imagePosition} placeholder="x% y%" onCommit={setIn('imagePosition')} />
              </>
            ) : null}
          </div>
        </Section>
      ) : null}
      {STYLE_ROW_GROUPS.map(([g, title]) => {
        const rows = styleRowsIn(g);
        return rows ? <Section key={g} title={title}>{rows}</Section> : null;
      })}
    </>
  );

  // One preview, on the side Mobile or Desktop picks. Saying yes in it plays the real steps; a change starts it again.
  const popupPreviewCard = (
    <Side>
      {deviceToggle}
      <div className="pp-pv">
        <FramedStyleThumb
          key={popupDevice}
          device={popupDevice}
          styleId={activeStyleId}
          layout={popupDevice === 'desktop' ? popup.layout || 'split' : 'card'}
          cfg={popupDevice === 'desktop' ? withStoreLook(popup) : withStoreLook(mergeConfig(popup, mobilePopup))}
          styleFields={activeStyleFields}
          emailFieldEnabled={previewShowEmailField}
          waFieldEnabled={previewShowWaField}
          discountOfferText={previewDiscountOfferText}
          discountOfferHeadline={discountRules.offerHeadline}
          dismissedReason={previewStep === 'dismissed' || previewStep === 'closed' ? previewStep : null}
          previewProps={{
            step: previewStep,
            email: previewEmail,
            onEmailChange: setPreviewEmail,
            onAllow: () => setPreviewStep('setting_up'),
            onDismiss: () => setPreviewStep('dismissed'),
            wantsDiscount: previewWantsDiscount,
            unlockedInfo: previewUnlockedInfo,
            emailHint: previewEmailHint,
            offerPct: previewOfferPct,
            highlight: previewHl,
            borderOffer: popupBorderOffer,
          }}
        />
      </div>
    </Side>
  );

  async function reconnect() {
    // Inside the app: a fresh token from this session (no jump out to an OAuth page).
    setReconnecting(true);
    setReconnectError('');
    try {
      await apiSend(`/api/auth/${shop}/reconnect`, 'POST', {});
      setNeedsReauth(false);
    } catch {
      setReconnectError('Could not reconnect. Close the app, open it again from Apps, and try once more.');
    } finally {
      setReconnecting(false);
    }
  }

  // One Save for the page: each part is sent only when it changed, one after the other.
  const busy = saving || moments.busy;
  const changed = dirty || moments.dirty;
  async function save() {
    if (dirty) await saveSettings();
    if (moments.dirty) await moments.save();
  }
  function discard() {
    if (dirty) discardSettings();
    moments.discard();
    setSuccess(false);
  }
  const failed = error || moments.error;
  const foot = changed ? (
    <div className="st-un" role="region" aria-label="Unsaved changes">
      <Foot stick>
        <Button kind="l" onClick={discard} disabled={busy}>Discard</Button>
        {failed ? <p className="st-er" role="alert">{failed.startsWith('Cannot reach the backend') ? 'Not saved: the app can’t be reached. Try again in a moment.' : failed}</p> : null}
        <Button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
      </Foot>
    </div>
  ) : null;

  const loading = !!shop && baseline === null;
  const off = popupMode && !loading && !popupOn; // Phase 101c: the designs show only while the popup is on.
  const view = popupMode
    ? { design: designTab, words: wordsTab, colours: coloursTab, details: detailsTab, when: <BehaviourTab b={moments.b} set={moments.set} /> }[tab]
    : { voice: <VoiceTab voice={voice} setVoice={setVoice} examples={previews} example={example} onExample={setExample} />,
      often: <OftenTab caps={caps} setCaps={setCaps} quietHours={quietHours} setQuietHours={setQuietHours} timezone={timezone} setTimezone={setTimezone} />,
      channels: <ChannelsTab pushCount={pushCount} emailCount={emailCount} way={way} onWay={setWay} /> }[tab];
  const side = popupMode ? (tab === 'when' ? <VisitSide b={moments.b} /> : popupPreviewCard)
    : <MessageSide message={previews.find((p) => p.id === example)} way={way} from={voice.signOff || shopName || shop || 'Your store'} />;
  const tabs = popupMode ? POPUP_TABS : SETTINGS_TABS;

  return (
    <Page
      title={popupMode ? 'Popup' : 'Settings'}
      beside={!changed && (success || moments.done) ? <span className="lo-ch is-ok" role="status">Saved</span> : null}
      right={popupMode ? <span className="lo-on is-q">Show on store<Switch on={popupOn} label="Show the popup on my store" disabled={switchSaving || baseline === null} onChange={togglePopup} /></span> : null}
      note={(
        <>
          {loadError ? <Note bad>{loadError}</Note> : null}
          {popupMode && switchError ? <Note bad>{switchError}</Note> : null}
          {needsReauth ? (
            <Note bad action={<Button small onClick={reconnect} disabled={reconnecting}>{reconnecting ? 'Reconnecting…' : 'Reconnect'}</Button>}>
              {reconnectError || <><b>Discount codes need a new permission.</b> Reconnect the app to give it.</>}
            </Note>
          ) : null}
        </>
      )}
      tabs={off ? undefined : tabs.map((t) => ({ id: t.id, tone: t.tone, name: <><LookIcon d={t.d} />{t.name}</> }))}
      tab={tab}
      onTab={setTab}
      side={loading || off ? null : side}
    >
      <InlineStyle css={FIELD_CSS + (popupMode ? POPUP_CSS + BEHAVIOUR_CSS : GENERAL_CSS)} />
      {loading ? <Loading label={popupMode ? 'Loading your popup' : 'Loading your settings'} />
        : off ? <Empty title="The popup is off">Turn it on to choose a design.</Empty>
          : <div className="st-t t-look">{view}</div>}
      {foot}
    </Page>
  );
}

const POPUP_TABS = [
  { id: 'design', name: 'Design', d: 'M3.500 5h17v14h-17zM3.500 9.500h17M8 14.200h8' },
  { id: 'words', name: 'Words', tone: 'cart', d: 'M5 8V5.500h14V8M12 5.500v13M9 18.500h6' },
  { id: 'colours', name: 'Colours', tone: 'offer', d: 'M12 3.500s6.500 6.800 6.500 11a6.500 6.500 0 01-13 0c0-4.200 6.500-11 6.500-11z' },
  { id: 'details', name: 'Details', tone: 'done', d: 'M4 8h8.500M17.500 8H20M4 16h2.500M11.500 16H20M15 5.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM9 13.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z' },
  { id: 'when', name: 'When it shows', tone: 'back', d: 'M12 20.500a8.500 8.500 0 100-17 8.500 8.500 0 000 17zM12 7.500V12l3 2' },
];

// .pp-pv and .pp-th hold what the store shows: the look's own rules for buttons stay out of them.
const POPUP_CSS = `
.st-t{display:flex;flex-direction:column;flex:1;min-width:0}
.pp-pv,.pp-th{font-family:Inter,sans-serif;font-size:14px;line-height:1.4;color:#1a1a1a}.pp-pv :where(button){text-align:center}
.pp-pv{flex:1;align-self:stretch;min-height:0}
.ccf-style-focus:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@keyframes ccfPreviewSpin{to{transform:rotate(360deg)}}.ccf-preview-spin{animation:ccfPreviewSpin .9s linear infinite}
@keyframes ccfOrbitSpin{to{transform:rotate(360deg)}}.ccf-status-orbit{animation:ccfOrbitSpin 2.2s linear infinite}@media (prefers-reduced-motion:reduce){.ccf-status-orbit{animation:none}}
.pp-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.lo-rd.pp-c{position:relative;display:block;padding:0;overflow:hidden;box-shadow:none!important}.pp-c::after{content:"";position:absolute;inset:0;border-radius:14px;box-shadow:inset 0 0 0 1px #E1DFDB;pointer-events:none}.pp-c:has(input:checked)::after{box-shadow:inset 0 0 0 1px var(--c)}.pp-c .st-nm{padding:12px 14px}
.pp-th{display:grid;place-content:center;height:172px;overflow:hidden;background:#F1F0ED;pointer-events:none}.pp-c:hover .pp-th{background:#ECEAE6}.pp-z{display:block;flex:none;width:360px;zoom:.4}
.pp-gi{display:block;width:36px;height:35px}
.pp-fx{position:relative;display:block;width:100%;max-width:104px;height:30px;padding:0 6px;border-radius:7px;font-size:11px;line-height:30px;font-weight:800;text-align:center;white-space:nowrap}.pp-fx>span{display:block;overflow:hidden;text-overflow:ellipsis}
.pp-s{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:20px}.pp-s i{display:inline-block;width:12px;height:12px;margin-left:8px;border-radius:50%;vertical-align:-1px;box-shadow:0 0 0 1px rgba(28,25,23,.12)}
.pp-q{margin-top:18px;font-size:13.5px;color:#6B6560}
@media (min-width:1350px){.pp-g{grid-template-columns:repeat(4,minmax(0,1fr))}.pp-th{height:220px}.pp-z{zoom:.44}}
@media (min-width:1620px){.pp-g{gap:14px}.pp-th{height:300px}.pp-z{zoom:.47}.pp-c .st-nm{padding:14px 16px;font-size:15px}}
@media (max-width:1349px){.pp-s{grid-template-columns:minmax(0,1fr)}}
@media (max-width:759px){.pp-g{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.pp-th{height:200px}.pp-pv{height:470px;flex:none}.pp-c .st-nm{padding:11px 12px}}
`;
