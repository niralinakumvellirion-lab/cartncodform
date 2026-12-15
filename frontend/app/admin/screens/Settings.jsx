'use client';

import { useState, useEffect, useRef, useMemo, useId } from 'react';
import { Banner, Button } from '@shopify/polaris';
import { apiGet, apiSend, BACKEND_URL } from '../../../lib/api';
import { useWhatsAppStatus, WhatsAppSettingsCard, whatsappSummary } from './WhatsAppSettings';
import PopupBehaviourCard from './PopupBehaviourCard';
import { POPUP_STYLES, STYLE_ORDER, getStyle, getStyleFieldValue, resolveStyleId, MOBILE_ONLY_STYLE_IDS, resolveColorSource, raysLook, RAYS_KEYS, withDesktopRays, offerFieldGroup } from '../lib/popupStyles';

const DS = {
  page: {
    maxWidth: 960,
    margin: '0 auto',
    padding: '24px 20px',
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  card: {
    background: '#ffffff',
    border: '1px solid #e5e7eb',
    borderRadius: 14,
    padding: '20px 24px',
    boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
    marginBottom: 16,
  },
  cardFlat: {
    background: '#ffffff',
    border: '1px solid #f0f0f0',
    borderRadius: 14,
    padding: '20px 24px',
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: 650,
    color: '#303030',
    margin: 0,
    letterSpacing: '-0.3px',
  },
  pageSubtitle: {
    fontSize: 13,
    color: '#616161',
    margin: '4px 0 0',
    fontWeight: 400,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: '#9ca3af',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 10,
  },
  primary: '#303030',
  primaryLight: '#F1F1F1',
  success: '#16a34a',
  successLight: '#dcfce7',
  warning: '#d97706',
  warningLight: '#fef3c7',
  danger: '#dc2626',
  dangerLight: '#fee2e2',
  gray50: '#f9fafb',
  gray100: '#f3f4f6',
  gray200: '#e5e7eb',
  gray400: '#9ca3af',
  gray600: '#4b5563',
  gray900: '#111827',
  btnPrimary: {
    background: '#303030',
    color: '#fff',
    border: 'none',
    borderRadius: 9,
    padding: '10px 20px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnSecondary: {
    background: '#f3f4f6',
    color: '#374151',
    border: '1px solid #e5e7eb',
    borderRadius: 9,
    padding: '8px 16px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
};

const TONES = ['friendly', 'direct', 'playful'];
const LANGS = [
  { value: 'en', label: 'English' },
  { value: 'hinglish', label: 'Hinglish' },
  { value: 'hi', label: 'Hindi' },
  { value: 'gu', label: 'Gujarati' },
];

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
  // image-section-redesign: pencil ("change image") and trash ("remove
  // image") — replacing the old text-only "Change"/"Remove" links on the
  // Image row.
  if (name === 'pencil') {
    return <svg {...common}><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></svg>;
  }
  if (name === 'trash') {
    return (
      <svg {...common}>
        <path d="M3 6h18" />
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" />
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
                  color: '#9ca3af', fontSize: 13, border: '1px dashed #e5e7eb', borderRadius: 12 }}>
      {reason === 'closed'
        ? 'Subscribed — popup closed (no discount configured).'
        : 'Popup dismissed.'}
    </div>
  );
}

// --- Compact popup-customizer rows ---------------------------------------
// One shared visual shell (label | control | ...) for every setting row in
// the redesigned popup editor. ~36px tall so many fit without scrolling.
const rowShell = {
  display: 'flex', alignItems: 'center', gap: 10, minHeight: 36, padding: '2px 0',
};
const rowLabelStyle = { width: 108, flexShrink: 0, fontSize: 12, color: '#6b7280' };
const rowFocusInputStyle = {
  flex: 1, padding: '5px 8px', fontSize: 13, border: '1px solid #E3E3E3',
  borderRadius: 6, outline: 'none', color: '#111827', minWidth: 0,
};

function SectionHeading({ children }) {
  return (
    <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase',
                  letterSpacing: '0.06em', margin: '16px 0 4px' }}>
      {children}
    </div>
  );
}

// Pencil-reveals-input pattern — only free-text fields use this (Headline,
// Subtext, Brand name, Allow/Deny button text). Enter/blur commits, Escape
// restores the value the row had when editing started.
function TextEditRow({ fieldKey, label, value, placeholder, onCommit, maxLength, editingField, onStartEdit, onStopEdit, editable = true, staticText }) {
  const editing = editable && editingField === fieldKey;
  const [draft, setDraft] = useState(value || '');
  useEffect(() => { if (editing) setDraft(value || ''); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = () => { onCommit(draft); onStopEdit(); };
  const cancel = () => onStopEdit();

  // image-url-display-fix: a base64 data: URI is meaningless as editable
  // text — show a plain, non-interactive label instead and skip the
  // pencil. The stored value itself is untouched; this only changes what
  // renders when not in edit mode.
  if (!editable) {
    return (
      <div style={rowShell}>
        <div style={rowLabelStyle}>{label}</div>
        <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: '#9ca3af', padding: '5px 2px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {staticText ?? (value || placeholder || '—')}
        </div>
      </div>
    );
  }

  if (editing) {
    return (
      <div style={rowShell}>
        <div style={rowLabelStyle}>{label}</div>
        <input
          autoFocus
          value={draft}
          maxLength={maxLength}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
          }}
          className="ccf-style-focus"
          style={rowFocusInputStyle}
        />
      </div>
    );
  }
  // pencil-removed: the value button is now the only click target — the
  // pencil was redundant with it. Hover feedback (row tint + blue value
  // text) replaces the icon as the "this is editable" signal; done via a
  // CSS class (ccf-text-row) since inline styles can't express :hover.
  return (
    <div style={rowShell} className="ccf-text-row">
      <div style={rowLabelStyle}>{label}</div>
      <button
        type="button"
        onClick={() => onStartEdit(fieldKey)}
        aria-label={`Edit ${label}`}
        className="ccf-style-focus ccf-text-row-value"
        style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none',
          padding: '5px 2px', fontSize: 13, color: value ? '#111827' : '#9ca3af', cursor: 'pointer',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {value || placeholder || '—'}
      </button>
    </div>
  );
}

function ColorRow({ label, value, defaultValue, onChange }) {
  const v = value || defaultValue;
  return (
    <div style={rowShell}>
      <div style={rowLabelStyle}>{label}</div>
      <input
        type="color"
        value={v}
        onChange={(e) => onChange(e.target.value)}
        aria-label={`${label} colour`}
        style={{ width: 26, height: 26, padding: 0, border: '1px solid #e5e7eb', borderRadius: '50%',
          cursor: 'pointer', overflow: 'hidden' }}
      />
      <span style={{ fontSize: 12, color: '#6b7280', fontFamily: 'monospace' }}>{v}</span>
    </div>
  );
}

// UTC offset of `tz` right now, e.g. "UTC+05:30" — lets a merchant sanity
// check a zone against their own clock. Falls back to '' for a bad zone
// string (the <select> itself only ever offers real Intl-recognised zones,
// so this really only matters for a stale/invalid saved value).
function tzOffsetLabel(tz) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName');
    return (part?.value || '').replace('GMT', 'UTC');
  } catch {
    return '';
  }
}

// Searchable IANA timezone combobox: a button showing the current zone +
// offset; clicking it opens a panel (search input on top, filtered results
// below, one control) right under the button. Intl.supportedValuesOf
// ('timeZone') needs no new dependency; a browser without it (old Safari)
// falls back to offering just the current value.
function TimezoneCombobox({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const idBase = useId();
  const listboxId = `${idBase}-listbox`;

  const zones = useMemo(() => {
    try {
      const list = Intl.supportedValuesOf('timeZone');
      // Some ICU builds omit an alias the app itself defaults to/stores
      // (e.g. this browser's list has 'Asia/Calcutta' but not the identical
      // 'Asia/Kolkata') — without this, the merchant's own saved zone could
      // be unfindable in its own picker: never highlighted, never scrolled
      // into view on open, and indistinguishable from "no zone selected".
      return value && !list.includes(value) ? [value, ...list] : list;
    } catch {
      return value ? [value] : [];
    }
  }, [value]);
  const filtered = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? zones.filter((z) => z.toLowerCase().includes(f)) : zones;
  }, [zones, filter]);

  function openPanel() {
    setFilter('');
    setActiveIndex(Math.max(zones.indexOf(value), 0));
    setOpen(true);
  }
  function closePanel() {
    setOpen(false);
  }
  function selectZone(z) {
    onChange(z);
    closePanel();
  }

  // Focus the search box the moment the panel opens.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Keep the highlighted row in view as the merchant arrows through it (also
  // scrolls the current selection into view right on open).
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  // A new filter always re-highlights the top result.
  useEffect(() => {
    setActiveIndex(0);
  }, [filter]);

  // Click outside the button+panel closes without changing the selection.
  useEffect(() => {
    if (!open) return undefined;
    const onDocMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) closePanel();
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open]);

  function onInputKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[activeIndex]) selectZone(filtered[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePanel();
    }
  }

  const activeOptionId = filtered[activeIndex] ? `${idBase}-opt-${activeIndex}` : undefined;

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => (open ? closePanel() : openPanel())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            openPanel();
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="ccf-style-focus"
        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px',
          borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', fontSize: 13,
          color: '#374151', cursor: 'pointer', minWidth: 260, justifyContent: 'space-between' }}
      >
        <span>{value} ({tzOffsetLabel(value)})</span>
        <span aria-hidden="true" style={{ color: '#9ca3af', fontSize: 10,
          transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }}>▾</span>
      </button>

      {open && (
        <div style={{ position: 'absolute', zIndex: 20, top: 'calc(100% + 4px)', left: 0, width: 300,
          background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
          boxShadow: '0 8px 24px rgba(0,0,0,0.14)', padding: 6, boxSizing: 'border-box' }}>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label="Search timezones"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search timezones…"
            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #e5e7eb',
              fontSize: 13, boxSizing: 'border-box', marginBottom: 6 }}
          />
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Timezones"
            style={{ maxHeight: 240, overflowY: 'auto' }}
          >
            {filtered.length === 0 ? (
              <div style={{ padding: '8px', fontSize: 12, color: '#9ca3af' }}>No matches</div>
            ) : filtered.map((z, i) => {
              const active = i === activeIndex;
              const selected = z === value;
              return (
                <div
                  key={z}
                  id={`${idBase}-opt-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActiveIndex(i)}
                  onClick={() => selectZone(z)}
                  style={{ padding: '6px 8px', borderRadius: 6, fontSize: 13, cursor: 'pointer',
                    background: active ? '#F1F1F1' : 'transparent',
                    color: selected ? '#005BD3' : '#374151', fontWeight: selected ? 700 : 400 }}
                >
                  {z} ({tzOffsetLabel(z)})
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SelectRow({ label, value, options, onChange }) {
  return (
    <div style={rowShell}>
      <div style={rowLabelStyle}>{label}</div>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="ccf-style-focus"
        style={{ flex: 1, padding: '5px 8px', fontSize: 12, border: '1px solid #e5e7eb',
          borderRadius: 6, background: '#fff', color: '#374151', cursor: 'pointer', minWidth: 0 }}>
        {options.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
      </select>
    </div>
  );
}

function PillsRow({ label, value, options, onChange }) {
  return (
    <div style={{ ...rowShell, alignItems: 'flex-start' }}>
      <div style={{ ...rowLabelStyle, marginTop: 6 }}>{label}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 }}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button key={opt.value} type="button" onClick={() => onChange(opt.value)}
              aria-pressed={active} className="ccf-style-focus"
              style={{ padding: '4px 10px', fontSize: 11, fontWeight: active ? 700 : 500,
                color: active ? '#fff' : '#374151', background: active ? '#303030' : '#f9fafb',
                border: '1px solid', borderColor: active ? '#303030' : '#e5e7eb',
                borderRadius: 999, cursor: 'pointer' }}>
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// real-switch: same shape as the Discounts screen's own toggle (track
// 36x20, knob 16, radius 10), blue when on / grey when off instead of
// that screen's green — a real <button role="switch"> (Discounts' own
// is a plain <div onClick>), so this one gets keyboard support for free
// from native <button> Enter/Space activation, no extra handler needed.
function ToggleRow({ label, checked, onChange }) {
  return (
    <div style={rowShell}>
      <div style={rowLabelStyle}>{label}</div>
      <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" role="switch" aria-checked={checked} aria-label={label}
          onClick={() => onChange(!checked)} className="ccf-style-focus"
          style={{ width: 36, height: 20, borderRadius: 10, border: 'none', padding: 0,
            background: checked ? '#29845A' : '#d1d5db', position: 'relative',
            cursor: 'pointer', flexShrink: 0, transition: 'background 0.15s' }}>
          <span aria-hidden="true" style={{ position: 'absolute', top: 2, left: checked ? 18 : 2,
            width: 16, height: 16, borderRadius: '50%', background: '#fff',
            transition: 'left 0.15s', boxShadow: '0 1px 3px rgba(0,0,0,0.25)' }} />
        </button>
      </div>
    </div>
  );
}

function RadiusRow({ label, value, min = 0, max = 24, onChange }) {
  return (
    <div style={rowShell}>
      <div style={rowLabelStyle}>{label}</div>
      <input type="number" min={min} max={max} value={value}
        onChange={(e) => onChange(Number(e.target.value))} className="ccf-style-focus"
        style={{ width: 56, padding: '5px 8px', fontSize: 12, border: '1px solid #e5e7eb',
          borderRadius: 6, color: '#374151' }} />
      <span style={{ fontSize: 12, color: '#9ca3af' }}>px</span>
    </div>
  );
}

// 3x3 segmented grid — the task's spec for "Image position" ("small
// segmented pills"), replacing the old free-drag crosshair widget. A
// previously-set custom (drag-produced) value still applies and still
// loads/saves correctly — it just won't highlight any one cell as
// selected unless it exactly matches a preset; clicking a cell always
// writes a clean preset value going forward.
const IMAGE_POSITION_PRESETS = [
  ['0% 0%', '↖'], ['50% 0%', '↑'], ['100% 0%', '↗'],
  ['0% 50%', '←'], ['50% 50%', '•'], ['100% 50%', '→'],
  ['0% 100%', '↙'], ['50% 100%', '↓'], ['100% 100%', '↘'],
];
function ImagePositionGrid({ value, onChange }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 24px)', gap: 3 }}>
      {IMAGE_POSITION_PRESETS.map(([pos, glyph]) => {
        const active = value === pos;
        return (
          <button key={pos} type="button" onClick={() => onChange(pos)} aria-label={`Focus ${pos}`}
            aria-pressed={active} className="ccf-style-focus"
            style={{ width: 24, height: 24, fontSize: 11, lineHeight: '24px', textAlign: 'center',
              padding: 0, border: '1px solid', borderColor: active ? '#303030' : '#e5e7eb',
              borderRadius: 4, background: active ? '#F1F1F1' : '#fff',
              color: active ? '#005BD3' : '#9ca3af', cursor: 'pointer' }}>
            {glyph}
          </button>
        );
      })}
    </div>
  );
}

// image-section-redesign: a bigger, clearly-visible preview (was a 28px
// swatch) with a checkerboard backdrop so transparent PNGs read
// correctly, and icon-only pencil/trash buttons overlaid on the corner
// instead of "Change"/"Remove" text links.
const CCF_CHECKERBOARD_BG = {
  backgroundColor: '#fff',
  backgroundImage: 'linear-gradient(45deg,#e5e7eb 25%,transparent 25%),' +
    'linear-gradient(-45deg,#e5e7eb 25%,transparent 25%),' +
    'linear-gradient(45deg,transparent 75%,#e5e7eb 75%),' +
    'linear-gradient(-45deg,transparent 75%,#e5e7eb 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0,0 8px,8px -8px,-8px 0',
};
function ImageRow({ label, imageUrl, imagePosition, onUpload, onRemove }) {
  const iconBtnStyle = {
    width: 28, height: 28, borderRadius: '50%', background: 'rgba(255,255,255,0.95)',
    border: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,0.15)', padding: 0,
  };
  return (
    <div style={{ padding: '2px 0' }}>
      <div style={rowLabelStyle}>{label}</div>
      <div style={{ position: 'relative', marginTop: 6 }}>
        <div style={{ width: '100%', height: 96, borderRadius: 10, overflow: 'hidden',
          border: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center',
          ...(imageUrl ? CCF_CHECKERBOARD_BG : { background: '#f9fafb' }) }}>
          {imageUrl ? (
            // image-focus-thumbnail-fix: was missing objectPosition, so the
            // thumbnail never moved when a focus preset (or the exact x%/y%
            // override) changed, even though the stored value and the live
            // preview below were both already correct.
            <img src={imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover',
              objectPosition: imagePosition || '50% 50%' }} />
          ) : (
            <span style={{ fontSize: 12, color: '#9ca3af' }}>No image</span>
          )}
        </div>
        <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6 }}>
          <label className="ccf-style-focus" style={iconBtnStyle}
            aria-label={imageUrl ? 'Change image' : 'Upload image'}
            title={imageUrl ? 'Change image' : 'Upload image'}>
            <Icon name="pencil" size={14} color="#005BD3" />
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={onUpload} />
          </label>
          {imageUrl && (
            <button type="button" onClick={onRemove} className="ccf-style-focus"
              aria-label="Remove image" title="Remove image" style={iconBtnStyle}>
              <Icon name="trash" size={14} color="#dc2626" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Real anchor / real width (px, in the frame's own viewport) / real overlay of
// each gallery style, taken from ccf-push.js. Desktop viewport is 1280x720,
// phone viewport 390x746; the whole frame is scaled down as one unit.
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
function DeviceFrameThumb({ device, spec, children, maxH = 210, rays = null }) {
  const phone = device === 'mobile';
  const W = phone ? 410 : 1280;
  const H = phone ? 800 : 776;
  const hostRef = useRef(null);
  const [k, setK] = useState(phone ? 0.25 : 0.2);
  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (w > 0) setK(phone ? Math.min(w / W, maxH / H) : w / W);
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
        {[0, 1, 2].map((i) => (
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
          <style>{CCF_RAYS_CSS}</style>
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
    <div style={{ width: W, height: H, borderRadius: 54, background: '#111827', padding: 10, boxSizing: 'border-box' }}>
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
    <div style={{ width: W, height: H, borderRadius: 20, border: '2px solid #d1d5db', background: '#fff',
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
    <div ref={hostRef} style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
      <style>{'.ccf-frame-pop > * { width: 100% !important; max-width: none !important; box-sizing: border-box; }'}</style>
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

// A style-gallery card: a small, LIVE (not static) preview of the actual
// style/layout, scaled down via CSS transform so it's the merchant's real
// current settings, not a screenshot.
function GalleryCard({ card, selected, mobileOnly, previewNode, onClick, usedOn }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="ccf-style-card"
      style={{
        textAlign: 'left', padding: 10, borderRadius: 12,
        border: selected ? '2px solid #303030' : '1px solid #e5e7eb',
        background: selected ? '#F1F1F1' : '#fff',
        cursor: 'pointer',
        display: 'flex', flexDirection: 'column', gap: 8,
      }}
    >
      <div style={{ pointerEvents: 'none', borderRadius: 8, overflow: 'hidden', background: '#f3f4f6',
        padding: '8px 0' }}>
        {previewNode}
      </div>
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#111827', display: 'flex',
          alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {card.name}
          {card.isNew && (
            <span style={{ fontSize: 9, fontWeight: 700, color: '#ffffff', background: '#16a34a',
              borderRadius: 999, padding: '1px 7px', letterSpacing: '0.04em' }}>
              NEW
            </span>
          )}
          {mobileOnly && (
            <span style={{ fontSize: 9, fontWeight: 700, color: '#005BD3', background: '#F1F1F1',
              border: '1px solid #E3E3E3', borderRadius: 999, padding: '1px 6px', letterSpacing: '0.02em' }}>
              Mobile only
            </span>
          )}
          {selected && <span style={{ fontSize: 10, fontWeight: 700, color: '#005BD3' }}>✓ {usedOn || 'Selected'}</span>}
        </div>
        <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2, lineHeight: 1.4 }}>
          {card.desc}
        </div>
      </div>
    </button>
  );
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
    return <div aria-hidden="true" className={className} style={{ ...style, cursor: 'default' }}>{children}</div>;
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
          <defs><path id="ccfp-border-path" d={`M${x0 + rx},${y0} ${seg} ${seg}`} /></defs>
          <text fill={ink} dominantBaseline="central"
            style={{ font: '700 9.5px system-ui,-apple-system,Segoe UI,sans-serif', letterSpacing: '0.16em', whiteSpace: 'pre' }}>
            <textPath ref={tpRef} href="#ccfp-border-path" startOffset="0" textLength={P.toFixed(1)} lengthAdjust="spacing">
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
        <style>{SKETCH_PREVIEW_CSS}</style>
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

/**
 * Phase 101: mode 'popup' is the Popup page (its own menu item): the popup
 * customizer plus an on/off switch. mode 'settings' (default) no longer shows
 * the popup.
 */
export default function Settings({ shop, mode = 'settings' }) {
  const popupMode = mode === 'popup';
  // Phase 59: unsaved-changes tracking + one section open at a time.
  const needBaseline = useRef(false);
  const [baseline, setBaseline] = useState(null);
  const [section, setSection] = useState('');
  const [voice, setVoice] = useState({});
  const [caps, setCaps] = useState({});
  const [quietHours, setQuietHours] = useState({});
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  // The Signals grid moved to "What to act on" and is not rendered here —
  // `configs` is still loaded so nothing downstream that reads it breaks.
  // The popup customizer, unlike an earlier version of this comment used to
  // claim, IS fully implemented and rendered in this same file — see
  // `popupCard`/`popupPreviewCard` below, toggled by `showPopupCustomizer`.
  const [configs, setConfigs] = useState([]);
  const [popup, setPopup] = useState({});
  // popup-responsive: separate mobile (<=600px) override config + device tab.
  const [mobilePopup, setMobilePopup] = useState({});
  const [popupDevice, setPopupDevice] = useState('desktop');
  // Phase 107: the store's own button colour (seen on the storefront).
  const [storeThemeColor, setStoreThemeColor] = useState('');
  // Phase 108s: the seller's offer words for the popup border.
  const [popupBorderOffer, setPopupBorderOffer] = useState([]);
  // Phase 108m: the editor preview is sized to the window height so the
  // whole popup preview (and its Save button) fits with no scrollbar.
  const [viewH, setViewH] = useState(800);
  // Phase 108o: which part of the preview to flash after a change.
  const [previewHl, setPreviewHl] = useState(null);
  const hlPrevRef = useRef(null);
  useEffect(() => {
    const read = () => setViewH(window.innerHeight || 800);
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  // settings-image-skip: tracks whether the merchant uploaded/removed/pasted
  // a new image this session, so saveSettings() only re-sends the (large)
  // base64 imageUrl when it actually changed instead of on every save.
  const [popupImageChanged, setPopupImageChanged] = useState(false);
  const [mobileImageChanged, setMobileImageChanged] = useState(false);
  const [pushCount, setPushCount] = useState(0);
  // Phase W2: WhatsApp section, shown only when the backend says it is available (beta shops).
  const wa = useWhatsAppStatus(popupMode ? '' : shop);
  const [emailCount, setEmailCount] = useState(0);
  const [showPopupCustomizer, setShowPopupCustomizer] = useState(popupMode);
  const [switchSaving, setSwitchSaving] = useState(false);
  const [switchError, setSwitchError] = useState('');
  // popup-customizer-redesign: which of the two steps is showing (gallery
  // of style cards, or the editor for whichever one was clicked), and
  // which single compact row (if any) is in inline-edit mode. Re-opening
  // the customizer always starts at the gallery — see the close handler
  // below.
  const [popupEditorOpen, setPopupEditorOpen] = useState(false);
  // gallery-close-button: tracks whether the editor has been opened at
  // least once THIS time the customizer is open — distinguishes "picked
  // a card, then came back to the gallery via Popup theme" (there's an
  // editor to return to, show the gallery's ✕) from "just opened the
  // customizer fresh" (no editor to go back to yet). Reset whenever the
  // whole customizer closes, so the next open starts clean.
  const [hasVisitedEditor, setHasVisitedEditor] = useState(false);
  const [stylePick, setStylePick] = useState(null); // Phase 109e
  const [editingField, setEditingField] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  // discount-feature: true when a Shopify Admin API call was rejected with
  // ACCESS_DENIED (installed token predates write_discounts). Prompt reconnect.
  const [needsReauth, setNeedsReauth] = useState(false);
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

  // popup-responsive: mobile-first layout switch (admin viewport <= 768px).
  const [isMobileView, setIsMobileView] = useState(false);
  useEffect(() => {
    const check = () => setIsMobileView(window.innerWidth <= 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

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
    ]).then(([s, c, pop, ps, prof, disc]) => {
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
      } else {
        setError(s.reason?.message || 'Failed to load settings');
      }
      if (c.status === 'fulfilled') {
        setConfigs(Array.isArray(c.value?.configs) ? c.value.configs : []);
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
        setPushCount(ps.value?.attemptedLast7d || 0);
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
      signal: 'Keeps coming back',
      msg: `Still thinking about ${PRODUCT}? Take another look whenever you're ready${
        voice.emoji ? ' ✨' : ''
      }.`,
    },
    {
      signal: 'Cart left behind',
      msg: `You left ${PRODUCT} in your cart${
        voice.emoji ? ' 🧡' : ''
      }. Complete your order when you're ready.`,
    },
    {
      signal: 'Stopped at the price',
      msg: `Have a question about ${PRODUCT}? See the details and reviews before you decide.`,
    },
    {
      signal: 'Going quiet',
      msg: `It's been a while. Come back and browse the store any time.`,
    },
  ];
  // The merchant's own store (not an invented one) under each example.
  const previewFrom = voice.signOff || shop || 'your store';

  const channels = [
    {
      name: 'Push',
      status: 'working',
      detail: `Working — ${pushCount || 0} reachable browsers`,
    },
    {
      name: 'Email',
      status: 'working',
      detail: `Working — ${emailCount || 0} addresses`,
    },
  ];

  const rowLabel = {
    width: '120px',
    fontSize: '13px',
    color: '#374151',
    fontWeight: '500',
  };
  const pill = (active) => ({
    padding: '6px 16px',
    fontSize: '13px',
    fontWeight: active ? '600' : '400',
    color: active ? '#fff' : '#374151',
    background: active ? '#111827' : '#f9fafb',
    border: '1px solid',
    borderColor: active ? '#111827' : '#e5e7eb',
    borderRadius: '20px',
    cursor: 'pointer',
  });
  const numBtn = (active) => ({
    width: '36px',
    height: '36px',
    fontSize: '13px',
    fontWeight: active ? '700' : '400',
    color: active ? '#fff' : '#374151',
    background: active ? '#111827' : '#f9fafb',
    border: '1px solid',
    borderColor: active ? '#111827' : '#e5e7eb',
    borderRadius: '8px',
    cursor: 'pointer',
  });
  const card = {
    ...DS.card,
    padding: isMobileView ? '16px' : DS.card.padding,
  };

  // popup-responsive: each card is a variable so the mobile (single-column)
  // and desktop (2-column) layouts can arrange them without duplicating JSX.
  const voiceCard = (
    <div>
            {/* Tone */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginBottom: '16px',
              }}
            >
              <div style={rowLabel}>Tone</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: isMobileView ? 'wrap' : 'nowrap' }}>
                {TONES.map((t) => (
                  <button
                    key={t}
                    onClick={() => setVoice((v) => ({ ...v, tone: t }))}
                    style={{
                      ...pill(voice.tone === t),
                      textTransform: 'capitalize',
                    }}
                  >
                    {t === 'friendly'
                      ? 'Warm'
                      : t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {/* Language */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginBottom: '16px',
              }}
            >
              <div style={rowLabel}>Language</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {LANGS.map((lang) => (
                  <button
                    key={lang.value}
                    onClick={() =>
                      setVoice((v) => ({ ...v, lang: lang.value }))
                    }
                    style={pill(voice.lang === lang.value)}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Emoji */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginBottom: '16px',
              }}
            >
              <div style={rowLabel}>Emoji</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  onClick={() => setVoice((v) => ({ ...v, emoji: !v.emoji }))}
                  style={{
                    width: '44px',
                    height: '24px',
                    borderRadius: '12px',
                    background: voice.emoji ? '#29845A' : '#d1d5db',
                    position: 'relative',
                    cursor: 'pointer',
                    transition: 'background 0.2s',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: '3px',
                      left: voice.emoji ? '23px' : '3px',
                      width: '18px',
                      height: '18px',
                      borderRadius: '50%',
                      background: '#fff',
                      transition: 'left 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                    }}
                  />
                </div>
                <span style={{ fontSize: '13px', color: '#9ca3af' }}>
                  {voice.emoji ? 'A little' : 'Off'}
                </span>
              </div>
            </div>

            {/* Sign off */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={rowLabel}>Sign off as</div>
              <input
                value={voice.signOff || ''}
                onChange={(e) =>
                  setVoice((v) => ({ ...v, signOff: e.target.value }))
                }
                placeholder="e.g. The team at your store"
                style={{
                  flex: 1,
                  padding: '8px 12px',
                  fontSize: '13px',
                  border: '1px solid #e5e7eb',
                  borderRadius: '8px',
                  outline: 'none',
                  color: '#374151',
                }}
              />
            </div>
          </div>
  );

  const howOftenCard = (
    <div>
            {/* Per day */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginBottom: '16px',
              }}
            >
              <div style={{ width: '180px', fontSize: '13px', color: '#374151' }}>
                Per customer, per day
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    onClick={() => setCaps((c) => ({ ...c, perDay: n }))}
                    aria-label={`${n} per day`}
                    aria-pressed={caps.perDay === n}
                    style={numBtn(caps.perDay === n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Per week */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginBottom: '16px',
              }}
            >
              <div style={{ width: '180px', fontSize: '13px', color: '#374151' }}>
                Per customer, per week
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                {[2, 3, 5, 7].map((n) => (
                  <button
                    key={n}
                    onClick={() => setCaps((c) => ({ ...c, perWeek: n }))}
                    aria-label={`${n} per week`}
                    aria-pressed={caps.perWeek === n}
                    style={numBtn(caps.perWeek === n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Timezone — drives quiet hours, computeRunAt, the weights hour
                buckets and the poller's quiet-hours check (all read
                store.timezone), so this is a real setting, not just display. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '16px' }}>
              <div style={{ width: '180px', fontSize: '13px', color: '#374151' }}>
                Timezone
              </div>
              <TimezoneCombobox value={timezone || 'Asia/Kolkata'} onChange={setTimezone} />
            </div>

            {/* Quiet hours */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginBottom: '16px',
              }}
            >
              <div style={{ width: '180px', fontSize: '13px', color: '#374151' }}>
                Quiet hours
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#374151' }}>
                {/* A <select> of 0-23 can't submit an out-of-range value —
                    matches the backend's own integer 0-23 check on save. */}
                <select
                  value={quietHours.start ?? 22}
                  onChange={(e) => setQuietHours((q) => ({ ...q, start: Number(e.target.value) }))}
                  style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid #e5e7eb', fontSize: '13px' }}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                  ))}
                </select>
                <span>–</span>
                <select
                  value={quietHours.end ?? 8}
                  onChange={(e) => setQuietHours((q) => ({ ...q, end: Number(e.target.value) }))}
                  style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid #e5e7eb', fontSize: '13px' }}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                  ))}
                </select>
                <span style={{ color: '#9ca3af' }}>{timezone || 'Asia/Kolkata'}</span>
              </div>
            </div>

            {/* Stop pushing after */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={{ width: '180px', fontSize: '13px', color: '#374151' }}>
                Stop pushing after
              </div>
              <div style={{ fontSize: '13px', color: '#374151' }}>
                <span style={{ fontWeight: '500' }}>
                  {caps.maxUnopenedPush || 5} unopened in a row
                </span>
                <span style={{ color: '#9ca3af' }}>
                  {' '}
                  — protects the channel from being blocked
                </span>
              </div>
            </div>
          </div>
  );

  // save-status-banner: shared by both Save buttons (the standalone
  // saveCard below, and the one embedded in popupPreviewCard while the
  // customizer is open) — a full-width block ABOVE the button row, not an
  // inline sibling of the button, so a long error can never squash the
  // button's width. error/success are never both true (saveSettings
  // resets both before every attempt), so this only ever renders one.
  const isNetworkError = error.startsWith('Cannot reach the backend');
  const saveStatusBanner = success ? (
    <div style={{ marginBottom: 12, background: '#f0fdf4', border: '1px solid #86efac',
      borderRadius: 8, padding: 12, fontSize: 13, color: '#166534' }}>
      ✓ Saved
    </div>
  ) : error ? (
    <div style={{ marginBottom: 12, background: '#fef2f2', border: '1px solid #fca5a5',
      borderRadius: 8, padding: 12, fontSize: 13, color: '#991b1b', overflowWrap: 'anywhere' }}>
      {isNetworkError ? (
        <>
          <div style={{ fontWeight: 600 }}>Couldn't save — can't reach the server.</div>
          <div style={{ marginTop: 2 }}>The app's backend may be starting up. Wait a moment and try again.</div>
          <div style={{ marginTop: 6, fontSize: 11, color: '#b91c1c', opacity: 0.85 }}>{error}</div>
        </>
      ) : error}
    </div>
  ) : null;

  // The popup card is either the compact "Customize popup" trigger or the
  // full customizer panel, depending on showPopupCustomizer.
  // Phase 108b: the gallery offers only the "Unlock offer" family. Older
  // styles still render on the storefront for shops that saved one.
  const GALLERY_CARDS = ['offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon', 'offer_header',
    'offer_editorial', 'offer_mint', 'offer_side']
    .map((id) => ({ key: id, styleId: id, layout: null, name: POPUP_STYLES[id].name,
      desc: POPUP_STYLES[id].shortDescription }));

  // Same image-upload handler as before (canvas resize/compress to keep the
  // PATCH body small) — unchanged, just relocated into the compact ImageRow.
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

  // Phase 109e: pick a style, then where it shows.
  const phoneStyleId = resolveStyleId((popup.mobileStyleOverride && mobilePopup.styleId) || popup.styleId || 'classic', 'mobile');
  function applyStyleOn(id, where) {
    if (where === 'mobile') {
      setMobilePopup((m) => ({ ...m, styleId: id }));
      setPopup((p) => ({ ...p, mobileStyleOverride: true }));
      setPopupDevice('mobile');
    } else if (where === 'desktop') {
      // Phones keep the look they had.
      if (!popup.mobileStyleOverride) {
        setMobilePopup((m) => ({ ...m, styleId: phoneStyleId,
          styleFields: m.styleFields && Object.keys(m.styleFields).length ? m.styleFields : (popup.styleFields || {}) }));
      }
      setPopup((p) => ({ ...p, styleId: id, mobileStyleOverride: true }));
      setPopupDevice('desktop');
    } else {
      setPopup((p) => ({ ...p, styleId: id, mobileStyleOverride: false }));
      setPopupDevice('desktop');
    }
    setStylePick(null);
    setPopupEditorOpen(true);
    setHasVisitedEditor(true);
  }

  const deviceToggle = (
    <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', background: '#f3f4f6',
                  borderRadius: '10px', padding: '4px' }}>
      {[{ key: 'desktop', label: '🖥 Desktop' }, { key: 'mobile', label: '📱 Mobile' }].map((tab) => (
        <button
          key={tab.key}
          onClick={() => setPopupDevice(tab.key)}
          style={{
            flex: 1, padding: '8px', fontSize: '13px',
            fontWeight: popupDevice === tab.key ? '600' : '400',
            color: popupDevice === tab.key ? '#005BD3' : '#6b7280',
            background: popupDevice === tab.key ? '#fff' : 'transparent',
            border: 'none', borderRadius: '8px', cursor: 'pointer',
            boxShadow: popupDevice === tab.key ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
            transition: 'all 0.15s',
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  // --- STEP 1: style gallery -------------------------------------------
  // gallery-close-button: the plain "← Back" link is gone (see the prior
  // task's note on that trade-off); this small ✕ replaces it for the one
  // case where there IS somewhere to go back to — the merchant already
  // had a style open in the editor and came here via "Popup theme". On a
  // fresh "Customize popup" open (hasVisitedEditor still false) there's no
  // editor to return to yet, so it's hidden — picking a card or the outer
  // "←" (closes the whole customizer) remain the only options there.
  const popupGalleryView = (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div>
          {/* Phase 108n: the card title already says what this is. */}
        </div>
        {hasVisitedEditor && (
          <button type="button" onClick={() => setPopupEditorOpen(true)} aria-label="Close style picker"
            className="ccf-style-focus"
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16,
              color: '#9ca3af', padding: 4, lineHeight: 1, flexShrink: 0 }}>
            ✕
          </button>
        )}
      </div>
      {/* gallery-device-toggle: same popupDevice/setPopupDevice state the
          editor's own toggle uses (see deviceToggle above) — switching
          here carries into the editor and vice versa, for free. Without
          this the gallery was stuck showing whichever device it opened
          on (always 'desktop' on a fresh "Customize popup" open, since
          the ONLY other place this toggle rendered was inside the
          editor — unreachable until a style was already picked), so the
          4 mobile-only styles had no discovery path at all. */}
      {/* Phase 109e: one gallery of every style for both devices; Desktop or
          Mobile is chosen after a style is clicked (stylePick dialog). */}
      <p style={{ margin: '0 0 12px', fontSize: 13, color: '#616161' }}>Pick a style, then choose where it shows: computers, phones or both.</p>
      <div style={{ display: 'grid',
        gridTemplateColumns: isMobileView ? 'repeat(2, 1fr)' : 'repeat(auto-fill, minmax(250px, 1fr))',
        gap: '12px' }}>
        {GALLERY_CARDS
          // mobile-only-visibility: hide these 4 cards entirely on the
          // Desktop tab (approved Q2) — the defensive resolveStyleId
          // fallback above covers every OTHER path to a mobile-only id
          // ending up in a desktop context; this is the "don't even offer
          // it" UX layer for the one path a merchant actually takes.
          // Classic-Split has no mobile layout (mobilePopup.layout is card only),
          // so it is not offered on the Mobile tab at all.
          .map((c) => {
          const onDesk = resolveStyleId(popup.styleId || 'classic', 'desktop') === c.styleId;
          const onPhone = phoneStyleId === c.styleId;
          const selected = onDesk || onPhone;
          const usedOn = onDesk && onPhone ? 'Desktop & mobile' : onDesk ? 'On desktop' : onPhone ? 'On mobile' : '';
          const thumbDevice = MOBILE_ONLY_STYLE_IDS.includes(c.styleId) ? 'mobile' : 'desktop';
          const commonPreviewProps = {
            step: 'prompt', email: '', onEmailChange: () => {}, onAllow: () => {}, onDismiss: () => {},
            wantsDiscount: previewWantsDiscount, unlockedInfo: previewUnlockedInfo,
            emailHint: previewEmailHint, offerPct: previewOfferPct, borderOffer: popupBorderOffer,
            // gallery-nested-button-fix: this card's own live preview sits
            // inside GalleryCard's <button>, so its close X can't be a real
            // <button> too — see ClosePreviewButton's interactive prop.
            interactive: false,
          };
          const galleryCfg = withStoreLook(thumbDevice === 'mobile' ? mergeConfig(popup, mobilePopup) : popup, c.styleId);
          const previewNode = (
            <FramedStyleThumb device={thumbDevice} styleId={c.styleId} layout={c.layout}
              cfg={galleryCfg} styleFields={activeStyleFields} emailFieldEnabled={previewShowEmailField}
              discountOfferText={previewDiscountOfferText} discountOfferHeadline={discountRules.offerHeadline}
              previewProps={commonPreviewProps} />
          );
          return (
            <GalleryCard key={c.key} card={c} selected={selected} usedOn={usedOn}
              mobileOnly={MOBILE_ONLY_STYLE_IDS.includes(c.styleId)}
              previewNode={previewNode}
              onClick={() => setStylePick(c.styleId)} />
          );
        })}
      </div>
      {stylePick ? (
        <div role="dialog" aria-modal="true" aria-label="Where should this style show?"
          onClick={(e) => { if (e.target === e.currentTarget) setStylePick(null); }}
          style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.35)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 20, width: '100%', maxWidth: 400,
            boxShadow: '0 12px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#1a1a1a' }}>
              Where should {POPUP_STYLES[stylePick].name} show?
            </div>
            <div style={{ fontSize: 13, color: '#616161', margin: '4px 0 16px' }}>
              {MOBILE_ONLY_STYLE_IDS.includes(stylePick)
                ? 'This style is made for phones, so it shows on mobile only.'
                : 'You can change the details for each one after this.'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(MOBILE_ONLY_STYLE_IDS.includes(stylePick)
                ? [['mobile', 'Mobile']]
                : [['both', 'Desktop and mobile'], ['desktop', 'Desktop only'], ['mobile', 'Mobile only']]
              ).map(([where, label]) => (
                <button key={where} type="button" onClick={() => applyStyleOn(stylePick, where)}
                  style={{ textAlign: 'left', padding: '12px 14px', minHeight: 44, borderRadius: 8, fontSize: 14,
                    fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid #c9c9c9',
                    background: '#fff', color: '#303030' }}>
                  {label}
                </button>
              ))}
              <button type="button" onClick={() => setStylePick(null)}
                style={{ padding: '10px', minHeight: 40, borderRadius: 8, fontSize: 14, cursor: 'pointer',
                  fontFamily: 'inherit', border: 'none', background: 'none', color: '#616161' }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );

  // --- STEP 2: editor (preview on top, compact settings below) ---------
  // Phase 109e: rows split into the style's own and the shared groups.
  const STYLE_ROW_GROUPS = [['border', 'Discount border'], ['background', 'Background behind popup'],
    ['button', 'Button'], ['form', 'Card and form boxes']];
  function styleRowsIn(group) {
    const fields = POPUP_STYLES[activeStyleId].extraFields;
    return styleExtraFieldRows.filter((row, i) => row && offerFieldGroup(fields[i].key) === group);
  }
  const isOfferStyle = POPUP_STYLES[activeStyleId].family === 'offer';
  const styleExtraFieldRows = POPUP_STYLES[activeStyleId].extraFields.map((f) => {
    if (f.showWhen) {
      const [depKey, depVal] = Object.entries(f.showWhen)[0];
      if (getStyleFieldValue(POPUP_STYLES[activeStyleId], activeStyleFields, depKey) !== depVal) return null;
    }
    const value = getStyleFieldValue(POPUP_STYLES[activeStyleId], activeStyleFields, f.key);
    // Phase 108z4: a sunburst change on the Mobile tab keeps the sunburst it
    // was showing (maybe the computer's) and makes it the Mobile tab's own.
    const raysCarry = mobileUsesOwnStyle && RAYS_KEYS.includes(f.key)
      ? Object.fromEntries(RAYS_KEYS.filter((k) => k in activeStyleFields).map((k) => [k, activeStyleFields[k]])) : {};
    const setField = (v) => setActiveStyle((p) => ({ ...p, styleFields: { ...(p.styleFields || {}), ...raysCarry, [f.key]: v } }));
    if (f.type === 'boolean') {
      return <ToggleRow key={f.key} label={f.label} checked={!!value} onChange={setField} />;
    }
    // Phase 108o: corner radius of the "Unlock offer" card.
    if (f.type === 'radius') {
      const own = activeStyleId === 'offer_sheet' ? 14 : activeStyleId === 'offer_editorial' ? 8 : 10;
      return <RadiusRow key={f.key} label={f.label} max={32} value={typeof value === 'number' ? value : own}
        onChange={(v) => setField(Math.max(0, Math.min(32, Number.isFinite(v) ? v : own)))} />;
    }
    const rowAcc = (colorSource === 'custom' && activePopup.accentColor)
      || (colorSource === 'store' && storeThemeColor)
      || (POPUP_STYLES[activeStyleId].defaultColors || {}).accentColor || '#111827';
    // Phase 108p: colour rows (an empty default follows the button colour).
    if (f.type === 'color') {
      // Phase 108w: text colour with no pick reads well on the border colour.
      let def = f.default || rowAcc;
      if (f.autoInk) {
        const under = getStyleFieldValue(POPUP_STYLES[activeStyleId], activeStyleFields, f.autoInk) || rowAcc;
        def = isDarkColor(under) ? '#ffffff' : '#111827';
      }
      return <ColorRow key={f.key} label={f.label} value={value} defaultValue={def} onChange={setField} />;
    }
    // Phase 108p: pick the Gift Box icon by seeing it.
    if (f.type === 'icon') {
      const cur = value || f.default;
      return (
        <div key={f.key} className="ccf-settings-full" style={{ ...rowShell, alignItems: 'flex-start' }}>
          <div style={rowLabelStyle}>{f.label}</div>
          <div role="radiogroup" aria-label={f.label} style={{ flex: 1, display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 8 }}>
            {f.options.map((o) => {
              const on = cur === o.value;
              return (
                <button key={o.value} type="button" role="radio" aria-checked={on} data-icon-option={o.value}
                  onClick={() => setField(o.value)} className="ccf-style-focus"
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 4px 6px',
                    borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
                    border: on ? '2px solid #111827' : '1px solid #e5e7eb', background: on ? '#f9fafb' : '#ffffff' }}>
                  <span aria-hidden="true" style={{ display: 'block', width: 36, height: 35 }}
                    dangerouslySetInnerHTML={{ __html: giftIconSvg(o.value, rowAcc).replace('width="60" height="58"', 'width="36" height="35"') }} />
                  <span style={{ fontSize: 12, fontWeight: on ? 700 : 500, color: '#111827' }}>{o.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }
    // Phase 108j: pick the button effect by seeing it — small live buttons.
    if (f.key === 'buttonEffect') {
      const acc = rowAcc;
      const btnLabel = activeStyleFields.ofButtonText || 'Get my offer';
      const own = activeStyleId === 'offer_editorial' ? '' : activeStyleId === 'offer_mint' ? 'ring' : 'shine';
      // Phase 108q: an old saved "Shine" shows as Style's own.
      const cur = value === 'shine' ? 'style' : (value || f.default);
      return (
        <div key={f.key} className="ccf-settings-full" style={{ ...rowShell, alignItems: 'flex-start' }}>
          <div style={rowLabelStyle}>{f.label}</div>
          <div role="radiogroup" aria-label={f.label} style={{ flex: 1, display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 8 }}>
            <style>{SKETCH_PREVIEW_CSS}</style>
            {f.options.map((o) => {
              const fx = o.value === 'style' ? own : o.value === 'none' ? '' : o.value;
              const on = cur === o.value;
              return (
                <button key={o.value} type="button" role="radio" aria-checked={on}
                  data-effect-option={o.value} onClick={() => setField(o.value)}
                  className="ccf-style-focus"
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '12px 8px 8px',
                    borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
                    border: on ? '2px solid #111827' : '1px solid #e5e7eb', background: on ? '#f9fafb' : '#ffffff' }}>
                  <span className={fx ? 'ccfp-' + fx : undefined} style={{ position: 'relative', overflow: fx === 'ring' ? 'visible' : 'hidden',
                    display: 'block', width: '100%', maxWidth: 96, height: 28, lineHeight: '28px', borderRadius: 6, background: acc,
                    color: isDarkColor(acc) ? '#ffffff' : '#111827', fontSize: 11, fontWeight: 800, textAlign: 'center',
                    '--ccfp-ring': acc + '80', whiteSpace: 'nowrap', textOverflow: 'ellipsis', padding: '0 4px', boxSizing: 'border-box' }}>{btnLabel}</span>
                  <span style={{ fontSize: 12, fontWeight: on ? 700 : 500, color: '#111827' }}>{o.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }
    if (f.type === 'select') {
      const onSelect = f.presets
        ? (v) => { setField(v); if (f.presets[v]) setActivePopup((p) => ({ ...p, ...f.presets[v] })); }
        : setField;
      return <SelectRow key={f.key} label={f.label} value={value || f.default} options={f.options} onChange={onSelect} />;
    }
    if (f.type === 'datetime') {
      // popup-customizer-2col: datetime/text style-option rows go full
      // width — a date picker and free-text values both read awkwardly
      // squeezed into a half column next to an unrelated toggle/select.
      return (
        <div key={f.key} className="ccf-settings-full" style={rowShell}>
          <div style={rowLabelStyle}>{f.label}</div>
          <input type="datetime-local" value={value || ''} onChange={(e) => setField(e.target.value)}
            className="ccf-style-focus" style={rowFocusInputStyle} />
        </div>
      );
    }
    // text
    return (
      <div key={f.key} className="ccf-settings-full">
        <TextEditRow fieldKey={`style-${f.key}`} label={f.label} value={value || ''}
          placeholder="" maxLength={f.maxLength} onCommit={setField}
          editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
      </div>
    );
  });

  // Sticky on desktop so it stays visible while scrolling the options.
  // popup-customizer-redesign: embedded directly inside the editor view
  // below (between the device toggle and the compact settings form) —
  // no longer a separate sticky right-column card. Its own former
  // "Desktop preview"/"Mobile preview" heading was dropped since the
  // editor's device toggle right above it already says which one this is.
  const popupPreviewCard = (
    <div>

            {/* step-bar-replay-removed: the step bar and Replay button are
                gone — clicking Allow below still drives previewStep through
                the same setting_up -> subscribed -> unlocked -> redirecting
                chain (see commonProps.onAllow below), and Deny/X still sets
                'dismissed'. Returning to Prompt is now entirely the job of
                the previewResetKey effect above (fires on style/device/
                setting changes) — there is no other way back to Prompt. */}

            {/* Single preview driven by the Desktop/Mobile toggle above.
                The container is a plain block element (no flex alignItems:center)
                so DeviceFrameThumb's hostRef width:'100%' measures the real
                container width and ResizeObserver computes the correct scale.
                Mobile is constrained to maxWidth:340 and centred; desktop fills
                the available preview-card width. */}
            {popupDevice === 'desktop' ? (
              <FramedStyleThumb
                device="desktop"
                styleId={activeStyleId}
                layout={popup.layout || 'split'}
                cfg={withStoreLook(popup)}
                styleFields={activeStyleFields}
                emailFieldEnabled={previewShowEmailField}
                waFieldEnabled={previewShowWaField}
                discountOfferText={previewDiscountOfferText}
                discountOfferHeadline={discountRules.offerHeadline}
                maxH={Math.max(220, Math.min(800, viewH - 150))}
                dismissedReason={previewStep === 'dismissed' || previewStep === 'closed'
                  ? (previewStep === 'closed' ? 'closed' : 'dismissed') : null}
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
            ) : (
              <div style={{ maxWidth: 290, margin: '0 auto' }}>
                <FramedStyleThumb
                  device="mobile"
                  styleId={activeStyleId}
                  layout="card"
                  cfg={withStoreLook(mergeConfig(popup, mobilePopup))}
                  styleFields={activeStyleFields}
                  emailFieldEnabled={previewShowEmailField}
                  waFieldEnabled={previewShowWaField}
                  discountOfferText={previewDiscountOfferText}
                  discountOfferHeadline={discountRules.offerHeadline}
                  maxH={Math.max(260, Math.min(620, viewH - 150))}
                  dismissedReason={previewStep === 'dismissed' || previewStep === 'closed'
                    ? (previewStep === 'closed' ? 'closed' : 'dismissed') : null}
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
            )}

            {/* Phase 108n: Save lives in the top bar (Unsaved changes). */}
            {!popupMode && <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #f3f4f6' }}>
              {saveStatusBanner}
              <button onClick={saveSettings} disabled={saving}
                style={{ ...DS.btnPrimary, width: '100%', padding: '12px 24px', fontSize: '14px',
                  background: saving ? DS.gray400 : DS.primary, cursor: saving ? 'not-allowed' : 'pointer' }}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>}
    </div>
  );

  const popupEditorView = (
    <>
      {deviceToggle}


      {/* Phase 108k: two columns on wide screens — the live preview stays
          put on the left, only the details on the right scroll. Narrow
          screens stack them as before (.ccf-editor-2col CSS below). */}
      <div className="ccf-editor-2col">
      <div className="ccf-editor-preview" style={{ background: '#f9fafb', border: '1px solid #f3f4f6', borderRadius: '12px',
        padding: '16px' }}>
        {popupPreviewCard}
      </div>
      <div className="ccf-editor-details" data-editor-details="1">
      {/* Phase 109e: this style's own details first, under its name. */}
      <div style={{ fontSize: 13, color: '#616161', marginBottom: 4 }}>
        Editing <b style={{ color: '#1a1a1a' }}>{POPUP_STYLES[activeStyleId].name}</b> on {popupDevice === 'mobile' ? 'mobile' : 'desktop'}
        {popupDevice === 'mobile' && !popup.mobileStyleOverride ? ' (same style as desktop)' : ''}
      </div>
      {styleRowsIn('own').length > 0 && (
        <>
          <SectionHeading>{POPUP_STYLES[activeStyleId].name} details</SectionHeading>
          <div className="ccf-settings-grid">{styleRowsIn('own')}</div>
        </>
      )}

      {/* BELOW: compact settings. popup-customizer-2col: rows inside each
          group flow into two columns above ~900px (.ccf-settings-grid);
          Headline/Subtext/Image URL/Focus (exact) are marked full-width
          (.ccf-settings-full) since they read poorly squeezed to half —
          see the audit for the complete list. */}
      <SectionHeading>Content</SectionHeading>
      <div className="ccf-settings-grid">
        <div className="ccf-settings-full">
          <TextEditRow fieldKey="headline" label="Headline" value={activePopup.headline}
            placeholder="e.g. Don't miss out on this offer"
            onCommit={(v) => setActivePopup((p) => ({ ...p, headline: v }))}
            editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
        </div>
        <div className="ccf-settings-full">
          <TextEditRow fieldKey="subtext" label="Subtext" value={activePopup.subtext}
            placeholder="e.g. Get notified when prices drop"
            onCommit={(v) => setActivePopup((p) => ({ ...p, subtext: v }))}
            editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
        </div>
        {activeStyleId === 'classic' && (
          <TextEditRow fieldKey="brandName" label="Brand name" value={activePopup.brandName}
            placeholder="e.g. SILK HOUSE"
            onCommit={(v) => setActivePopup((p) => ({ ...p, brandName: v }))}
            editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
        )}
      </div>

      <SectionHeading>Appearance</SectionHeading>
      <div className="ccf-settings-grid">
        {activeStyleId === 'classic' && popupDevice === 'desktop' && (
          <PillsRow label="Layout" value={activePopup.layout || 'split'}
            options={[{ value: 'split', label: 'Split' }, { value: 'card', label: 'Card' }]}
            onChange={(v) => setActivePopup((p) => ({ ...p, layout: v }))} />
        )}
        <div className="ccf-settings-full">
          <PillsRow label="Colours" value={colorSource}
            options={[{ value: 'style', label: 'Style colours' }, { value: 'store', label: 'Match my store' }, { value: 'custom', label: 'My own colours' }]}
            onChange={(v) => setPopup((p) => ({ ...p, colorSource: v }))} />
          <div style={{ fontSize: 12, color: '#6b7280', margin: '-2px 0 10px' }}>
            {colorSource === 'store'
              ? (storeThemeColor
                ? <>Button colour and font follow your store theme <span aria-hidden="true" style={{ display: 'inline-block',
                    width: 10, height: 10, borderRadius: 3, background: storeThemeColor, verticalAlign: 'middle' }} /> {storeThemeColor}.</>
                : 'Button colour and font follow your store theme. We pick it up the next time someone opens your store.')
              : colorSource === 'style' ? null : 'You choose the colours below.'}
          </div>
        </div>
        {colorSource === 'custom' && (
          <ColorRow label={POPUP_STYLES[activeStyleId]?.fieldLabels?.accentColor || 'Button colour'} value={activePopup.accentColor}
            defaultValue={(POPUP_STYLES[activeStyleId].defaultColors || {}).accentColor || '#4f46e5'}
            onChange={(v) => setActivePopup((p) => ({ ...p, accentColor: v }))} />
        )}
        {colorSource === 'custom' && (POPUP_STYLES[activeStyleId].supportedFields || []).includes('bgColor') && (
          <ColorRow label="Background" value={activePopup.bgColor}
            defaultValue={(POPUP_STYLES[activeStyleId].defaultColors || {}).bgColor || '#ffffff'}
            onChange={(v) => setActivePopup((p) => ({ ...p, bgColor: v }))} />
        )}
        {colorSource === 'custom' && (POPUP_STYLES[activeStyleId].supportedFields || []).includes('textColor') && (
          <ColorRow label="Text color" value={activePopup.textColor}
            defaultValue={(POPUP_STYLES[activeStyleId].defaultColors || {}).textColor || '#111827'}
            onChange={(v) => setActivePopup((p) => ({ ...p, textColor: v, textMode: 'custom' }))} />
        )}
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
          onChange={(v) => setActivePopup((p) => ({ ...p, fontFamily: v }))} />}
        {/* Phase 108i: the "Unlock offer" styles have their own corners,
            buttons and no image — hide settings they don't use. */}
        {!isOfferStyle && <RadiusRow label="Border radius" value={activePopup.borderRadius ?? 12}
          onChange={(v) => setActivePopup((p) => ({ ...p, borderRadius: v }))} />}
        {activeStyleId === 'classic' && (
          <PillsRow label="Text align" value={activePopup.textAlign || 'left'}
            options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]}
            onChange={(v) => setActivePopup((p) => ({ ...p, textAlign: v }))} />
        )}
        {activeStyleId === 'classic' && (
          <ToggleRow label="Dark overlay" checked={activePopup.showOverlay !== false}
            onChange={(v) => setActivePopup((p) => ({ ...p, showOverlay: v }))} />
        )}
      </div>

      {!isOfferStyle && (<>
      <SectionHeading>Buttons</SectionHeading>
      <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 8 }}>
        Wording for later steps (discount box, subscribed, offer unlocked, birthday) is in <strong>Discounts &rarr; Entry popup wording</strong>.
      </div>
      <div className="ccf-settings-grid">
        <TextEditRow fieldKey="allowText" label="Allow button" value={activePopup.allowText || 'Allow'}
          placeholder="Allow"
          onCommit={(v) => setActivePopup((p) => ({ ...p, allowText: v }))}
          editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
        <TextEditRow fieldKey="denyText" label="Deny button" value={activePopup.denyText || 'No thanks'}
          placeholder="No thanks"
          onCommit={(v) => setActivePopup((p) => ({ ...p, denyText: v }))}
          editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
        {/* 5 pills (Rounded/Square/Pill/Outlined/Soft) need the room. */}
        <div className="ccf-settings-full">
          <PillsRow label="Button style" value={activePopup.ctaStyle || 'rounded'}
            options={[
              { value: 'rounded', label: 'Rounded' }, { value: 'square', label: 'Square' },
              { value: 'pill', label: 'Pill' }, { value: 'outlined', label: 'Outlined' },
              { value: 'soft', label: 'Soft' },
            ]}
            onChange={(v) => setActivePopup((p) => ({ ...p, ctaStyle: v }))} />
        </div>
      </div>

      <SectionHeading>Image</SectionHeading>
      <div className="ccf-settings-grid">
        <ImageRow label="Image" imageUrl={activePopup.imageUrl} imagePosition={activePopup.imagePosition}
          onUpload={handleImageUpload}
          onRemove={() => { setActivePopup((p) => ({ ...p, imageUrl: '' })); markImageChanged(); }} />
        {activePopup.imageUrl && (
          <div style={rowShell}>
            <div style={rowLabelStyle}>Focus</div>
            <ImagePositionGrid value={activePopup.imagePosition || '50% 50%'}
              onChange={(v) => setActivePopup((p) => ({ ...p, imagePosition: v }))} />
          </div>
        )}
        <div className="ccf-settings-full">
          {/* image-url-display-fix: an uploaded image's imageUrl is a
              base64 data: URI — unreadable and meaningless to edit as
              text, so show a plain "Uploaded image" label and no pencil.
              A real http(s) URL (pasted, not uploaded) stays as-is:
              pencil-editable, CSS-truncated with ellipsis. */}
          <TextEditRow fieldKey="imageUrl" label="Image URL" value={activePopup.imageUrl}
            placeholder="Paste an image URL"
            editable={!(activePopup.imageUrl || '').startsWith('data:')}
            staticText="Uploaded image"
            onCommit={(v) => { setActivePopup((p) => ({ ...p, imageUrl: v })); markImageChanged(); }}
            editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
        </div>
        {activePopup.imageUrl && (
          // image-focus-restore: the 3x3 grid only covers 9 presets — a
          // merchant who previously drag-set a custom value (e.g.
          // "38% 72%") needs a way to see/edit that exact value too, since
          // the storefront still honours whatever string is stored here.
          <div className="ccf-settings-full">
            <TextEditRow fieldKey="imagePosition" label="Focus (exact)"
              value={activePopup.imagePosition || '50% 50%'} placeholder="x% y%"
              onCommit={(v) => setActivePopup((p) => ({ ...p, imagePosition: v }))}
              editingField={editingField} onStartEdit={setEditingField} onStopEdit={() => setEditingField(null)} />
          </div>
        )}
      </div>
      </>)}

      {/* Phase 109e: the shared "Unlock offer" rows, grouped. The style's own
          rows sit at the top of the details (styleOwnRows). */}
      {STYLE_ROW_GROUPS.map(([g, title]) => {
        const rows = styleRowsIn(g);
        return rows.length ? (
          <div key={g}>
            <SectionHeading>{title}</SectionHeading>
            <div className="ccf-settings-grid">{rows}</div>
          </div>
        ) : null;
      })}

      {popupDevice === 'mobile' && (
        <>
          <SectionHeading>Mobile</SectionHeading>
          <div className="ccf-settings-grid">
            <ToggleRow label="Different style on mobile" checked={!!popup.mobileStyleOverride}
              onChange={(v) => setPopup((p) => ({ ...p, mobileStyleOverride: v }))} />
          </div>
        </>
      )}
      </div>
      </div>
    </>
  );

  const popupCard = !showPopupCustomizer ? (
    <div
      style={{
        ...card,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <div>
        <div style={{ fontSize: '15px', fontWeight: '600', color: '#111827', marginBottom: '4px' }}>
          Popup customization
        </div>
        <div style={{ fontSize: '13px', color: '#9ca3af' }}>
          Control how the notification prompt looks on your store.
        </div>
      </div>
      <button
        onClick={() => { setShowPopupCustomizer(true); setPopupEditorOpen(false); }}
        style={{ ...DS.btnPrimary, padding: '8px 18px', flexShrink: 0, marginLeft: '16px' }}
      >
        Customize popup
      </button>
    </div>
  ) : (
    <div style={{ ...card }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: '12px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          {!popupMode && <button
            onClick={() => { setShowPopupCustomizer(false); setPopupEditorOpen(false); setHasVisitedEditor(false); }}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px',
              color: '#9ca3af', padding: '0', lineHeight: 1, flexShrink: 0 }}
          >
            ←
          </button>}
          <div>
            <div style={{ fontSize: '16px', fontWeight: '600', color: '#111827' }}>
              Popup customization
            </div>

          </div>
        </div>
        {/* style-button-header: replaces the old "← Back to styles" link
            that used to live inside popupEditorView — same destination
            (opens the gallery), styled as a secondary button showing the
            currently selected style. Only shown in the editor; the
            gallery has its own "← Back" affordance above instead. */}
        {/* style-button-label: fixed "Popup theme" label — not the
            current style/layout name — same click target (opens the
            gallery), same styling. */}
        {popupEditorOpen && (
          <button
            type="button"
            onClick={() => setPopupEditorOpen(false)}
            aria-label="Change popup style"
            className="ccf-style-focus"
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px',
              fontSize: 12, fontWeight: 600, color: '#fff', background: '#303030',
              border: 'none', borderRadius: 9, cursor: 'pointer', flexShrink: 0 }}
          >
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%',
              background: 'rgba(255,255,255,0.85)', flexShrink: 0 }} />
            Change style
            <span aria-hidden="true" style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>▾</span>
          </button>
        )}
      </div>

      {popupEditorOpen ? popupEditorView : popupGalleryView}
    </div>
  );

  const pushPreviewCard = (
    <div style={card}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: '600',
                color: '#111827',
                marginBottom: '16px',
              }}
            >
              Preview
            </div>

            <p style={{ fontSize: '11px', color: '#6b7280', lineHeight: '1.5', margin: '-8px 0 12px' }}>
              Examples. {PRODUCT} is filled in from your store. Messages never mention stock levels,
              deadlines or new arrivals your store has not shown.
            </p>
            {previews.map((preview, i) => (
              <div key={i} style={{ marginBottom: '12px' }}>
                <div
                  style={{
                    fontSize: '11px',
                    color: '#9ca3af',
                    marginBottom: '4px',
                  }}
                >
                  {preview.signal}
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: '10px',
                    alignItems: 'flex-start',
                    background: '#f9fafb',
                    borderRadius: '8px',
                    padding: '10px 12px',
                  }}
                >
                  {/* Product photo stand-in (phase 76: grey photo icon instead of a black square) */}
                  <div
                    aria-hidden="true"
                    data-testid="push-preview-thumb"
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      background: '#E3E3E3',
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A8A8A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="9" cy="9" r="1.8" /><path d="m21 15-4.5-4.5L8 19" /></svg>
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: '#111827',
                        lineHeight: '1.4',
                      }}
                    >
                      {preview.msg}
                    </div>
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#9ca3af',
                        marginTop: '2px',
                      }}
                    >
                      {previewFrom} · now
                    </div>
                  </div>
                </div>
              </div>
            ))}
    </div>
  );

  const channelsCard = (
    <div>
            {channels.map((ch) => (
              <div
                key={ch.name}
                style={{
                  display: 'flex',
                  gap: '12px',
                  marginBottom: '14px',
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background:
                      ch.status === 'working' ? '#16a34a' : '#d1d5db',
                    flexShrink: 0,
                    marginTop: '4px',
                  }}
                />
                <div>
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: '500',
                      color: ch.status === 'working' ? '#111827' : '#9ca3af',
                    }}
                  >
                    {ch.name}
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      color: ch.status === 'working' ? '#6b7280' : '#9ca3af',
                    }}
                  >
                    {ch.detail}
                  </div>
                </div>
              </div>
            ))}
    </div>
  );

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

  const popupSwitchCard = (
    <section className="st-card" aria-label="Popup on or off" style={{ padding: '12px 16px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 650, color: '#303030' }}>
            Popup is {popupOn ? 'on' : 'off'}
          </div>
          {!popupOn && <div style={{ fontSize: 13, color: '#616161', marginTop: 2 }}>Turn it on to choose a style.</div>}
          {switchError ? <div role="alert" style={{ fontSize: 12, color: '#DC2626', marginTop: 4 }}>{switchError}</div> : null}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={popupOn}
          aria-label="Show the popup on my store"
          disabled={switchSaving || baseline === null}
          onClick={togglePopup}
          style={{ width: 44, height: 24, borderRadius: 12, border: 'none', padding: 0, cursor: switchSaving ? 'wait' : 'pointer', background: popupOn ? '#29845A' : '#d1d5db', position: 'relative', transition: 'background 0.2s', flexShrink: 0, opacity: baseline === null ? 0.6 : 1 }}
        >
          <span style={{ position: 'absolute', top: 2, left: popupOn ? 22 : 2, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
        </button>
      </div>
      {/* Phase 109b: always on, no switch — just say how it works. */}
      {popupOn && (
        <div style={{ fontSize: 12, color: '#616161', marginTop: 10, paddingTop: 10, borderTop: '1px solid #f1f1f1' }}>
          Tier prices unlock after shoppers fill the popup.
        </div>
      )}
    </section>
  );

  const sum = settingsSummaries({ voice, caps, quietHours, timezone, popup, pushCount, emailCount });
  const sections = [
    // Phase 101: the popup has its own page (menu: Popup), not a Settings section.
    { id: 'voice', icon: 'voice', title: 'Your voice', summary: sum.voice, action: 'Edit', help: 'Every message is written in this voice. Change it and everything changes.', body: voiceCard },
    { id: 'often', icon: 'clock', title: 'How often', summary: sum.often, action: 'Edit', help: 'Most customers hear from you far less than this. These are ceilings, not targets.', body: howOftenCard },
    { id: 'channels', icon: 'send', title: 'Channels', summary: sum.channels, action: 'View', body: channelsCard },
    ...(wa.data && wa.data.available
      ? [{ id: 'whatsapp', icon: 'whatsapp', title: 'WhatsApp', summary: whatsappSummary(wa.data), action: 'Manage', help: 'Send order updates from your own WhatsApp Business number. Meta bills you for each message.', body: <WhatsAppSettingsCard shop={shop} data={wa.data} reload={wa.reload} setData={wa.setData} /> }]
      : []),
  ];

  return (
    <div style={DS.page}>
      <style>{
        '.ccf-style-card:focus-visible,.ccf-style-focus:focus-visible{' +
        'outline:2px solid #303030;outline-offset:2px;}' +
        // Matches ccf-push.js's own @keyframes ccfSpin/.ccf-spin exactly —
        // the preview's loader icon should spin the same way a real
        // customer's does.
        '@keyframes ccfPreviewSpin{to{transform:rotate(360deg);}}' +
        '.ccf-preview-spin{animation:ccfPreviewSpin 0.9s linear infinite;}' +
        '@keyframes ccfOrbitSpin{to{transform:rotate(360deg);}}' +
        '.ccf-status-orbit{animation:ccfOrbitSpin 2.2s linear infinite;}' +
        '@media (prefers-reduced-motion:reduce){.ccf-status-orbit{animation:none;}}' +
        // popup-customizer-2col: single column below ~900px (today's
        // layout), two columns above it. Rows opt into full-width via
        // .ccf-settings-full; group headings sit outside the grid so they
        // always span the full panel width.
        '.ccf-settings-grid{display:grid;grid-template-columns:1fr;' +
        'column-gap:24px;row-gap:0;}' +
        '.ccf-settings-full{grid-column:1/-1;}' +
        '@media (min-width:900px){.ccf-settings-grid{grid-template-columns:1fr 1fr;}}' +
        // Phase 108k: editor = sticky preview left, scrolling details right.
        '.ccf-editor-preview{margin-bottom:20px;}' +
        '@media (min-width:960px){' +
        // Phase 108l: the page scrolls normally; the preview is pinned
        // (sticky) so it stays in view while the details move past it.
        '.ccf-editor-2col{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:24px;align-items:start;}' +
        '.ccf-editor-preview{margin-bottom:0;position:sticky;top:12px;}' +
        // min-height: a full screen, so the pinned preview never slides up
        // at the end of the page (sticky stops at its container's bottom).
        '.ccf-editor-details{padding-bottom:24px;min-height:100vh;}' +
        '.ccf-editor-details .ccf-settings-grid{grid-template-columns:1fr;}' +
        '.ccf-editor-details>:first-child{margin-top:0 !important;}}' +
        // pencil-removed: hover is now the only "this is editable" signal
        // on a TextEditRow, since the pencil icon is gone — a subtle tint
        // on the row plus the value text switching to accent blue. The
        // !important is needed because the value's own inline `color`
        // (dark vs muted-placeholder) would otherwise always win over a
        // plain stylesheet rule.
        '.ccf-text-row{border-radius:6px;transition:background 0.12s;}' +
        '.ccf-text-row:hover{background:#f9fafb;}' +
        '.ccf-text-row:hover .ccf-text-row-value{color:#005BD3 !important;}' + ST_CSS
      }</style>
      {dirty && (
        <div className="st-unsaved" role="region" aria-label="Unsaved changes">
          <span className="st-unsavedtext">{saving ? 'Saving…' : 'Unsaved changes'}</span>
          {error ? <span className="st-unsavederr" role="alert">{error}</span> : null}
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="st-discard" onClick={discardSettings} disabled={saving}>Discard</button>
            <button type="button" className="st-save" onClick={saveSettings} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </span>
        </div>
      )}
      {/* Phase 108n: the Popup page starts straight with its cards (sketch). */}
      <header className="st-head" style={popupMode ? { marginBottom: 12 } : undefined}>
        {!popupMode && <div className="st-titlerow">
          <h1 className="st-h1">{popupMode ? 'Popup' : 'Settings'}</h1>
          {!dirty && success && <span className="st-ok" role="status">✓ Saved</span>}
        </div>}
        {popupMode && <h1 style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>Popup</h1>}
        {popupMode && !dirty && success && <span className="st-ok" role="status">✓ Saved</span>}
        {!popupMode && <p className="st-help">How messages sound and how often customers hear from you.</p>}
        {!dirty && error ? <p className="st-err" role="alert">{error}</p> : null}
      </header>

      {needsReauth && (
        <div style={{ marginBottom: '16px' }}>
          <Banner tone="warning" title="Reconnect to enable discounts">
            <p>
              Automatic discount codes need an updated permission. Reconnect the
              app to grant it.
            </p>
            <div style={{ marginTop: '10px' }}>
              <Button
                onClick={() => {
                  const url = `${BACKEND_URL}/api/auth/install?shop=${encodeURIComponent(
                    shop
                  )}`;
                  if (window.top) window.top.location.href = url;
                  else window.location.href = url;
                }}
              >
                Reconnect
              </Button>
            </div>
          </Banner>
        </div>
      )}

      {showPopupCustomizer ? (
        // popup-customizer-redesign: the gallery/editor is now a single,
        // self-contained flow (its own embedded preview, top-to-bottom) —
        // it no longer shares the page's normal left-form/right-sticky-
        // preview split, so it gets the full page width instead of being
        // squeezed into the narrow left column while the right column
        // sits unused.
        <div style={{ maxWidth: '960px', margin: '0 auto' }}>
          {popupMode ? popupSwitchCard : null}
          {/* Phase 109c: when the popup shows — saved on its own. */}
          {popupMode && popupOn ? (
            <PopupBehaviourCard shop={shop} initial={popup.behaviour} onSaved={(bh) => {
              setPopup((p) => ({ ...p, behaviour: bh }));
              setBaseline((bl) => {
                if (bl === null) return bl;
                const o = JSON.parse(bl);
                o.popup = { ...(o.popup || {}), behaviour: bh };
                return JSON.stringify(o);
              });
            }} />
          ) : null}
          {/* Phase 101c: popup styles show only while the popup is on. */}
          {!popupMode || popupOn ? popupCard : null}
        </div>
      ) : (
        <div className={isMobileView ? 'st-layout is-narrow' : 'st-layout'}>
          <section className="st-card" aria-label="Settings sections">
            {sections.map((sct) => {
              const open = section === sct.id;
              return (
                <div key={sct.id} className={`st-section${open ? ' is-open' : ''}`}>
                  <button
                    type="button"
                    className="st-sectionhead"
                    aria-expanded={sct.opens ? undefined : open}
                    aria-label={sct.title}
                    onClick={() => (sct.opens ? sct.opens() : setSection(open ? '' : sct.id))}
                  >
                    <span className="st-sectionicon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ST_ICONS[sct.icon]}</svg>
                    </span>
                    <span className="st-sectioncopy">
                      <span className="st-sectiontitle">{sct.title}</span>
                      <span className="st-sectionsummary">{sct.summary}</span>
                    </span>
                    <span className="st-sectionaction">{sct.opens ? sct.action : open ? 'Close' : sct.action}</span>
                  </button>
                  {open && sct.body ? (
                    <div className="st-sectionbody">
                      {sct.help ? <p className="st-help" style={{ margin: '0 0 14px' }}>{sct.help}</p> : null}
                      {sct.body}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </section>
          <aside className="st-side">{pushPreviewCard}</aside>
        </div>
      )}
    </div>
  );
}

/** Plain one-line summaries for the Settings sections (phase 59). */
export function settingsSummaries({ voice = {}, caps = {}, quietHours = {}, timezone, popup = {}, pushCount = 0, emailCount = 0 }) {
  const tone = voice.tone === 'direct' ? 'Direct' : voice.tone === 'playful' ? 'Playful' : 'Warm';
  const lang = (LANGS.find((l) => l.value === voice.lang) || LANGS[0]).label;
  const hh = (h) => `${String(h).padStart(2, '0')}:00`;
  const styleId = popup.styleId || 'classic';
  const styleName = styleId === 'classic'
    ? `Classic — ${popup.layout === 'card' ? 'Card' : 'Split'}`
    : ((POPUP_STYLES[styleId] && POPUP_STYLES[styleId].name) || 'Classic — Split');
  return {
    popup: `${styleName} · asks to allow notifications and offers your discount`,
    voice: `${tone} · ${lang} · emoji ${voice.emoji ? 'on' : 'off'}${voice.signOff ? ` · signs off as “${voice.signOff}”` : ''}`,
    often: `Up to ${caps.perDay || 1} a day and ${caps.perWeek || 3} a week · quiet ${hh(quietHours.start ?? 22)}–${hh(quietHours.end ?? 8)} · ${timezone || 'Asia/Kolkata'}`,
    channels: `Push: ${pushCount || 0} reachable browsers · Email: ${emailCount || 0} addresses`,
  };
}

const ST_ICONS = {
  popup: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h10M7 13h6" /></>,
  voice: <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  send: <path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />,
  whatsapp: <><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z" /><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5" /></>,
};

const ST_CSS =
  '.st-head{padding:4px 2px 0;margin-bottom:16px}' +
  '.st-titlerow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
  '.st-h1{font-size:20px;line-height:28px;font-weight:650;margin:0;color:#303030;letter-spacing:-.01em}' +
  '.st-help{display:block;font-size:13px;line-height:20px;color:#616161;margin:2px 0 0;font-weight:450}' +
  '.st-ok{font-size:13px;color:#0C5132}' +
  '.st-err{font-size:13px;color:#8E1F0B;background:#FEE9E8;border-radius:8px;padding:8px 12px;margin:10px 0 0;overflow-wrap:anywhere}' +
  '.st-unsaved{position:sticky;top:8px;z-index:20;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px 10px 16px;margin-bottom:16px;border-radius:12px;background:#1A1A1A;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18)}' +
  '.st-unsavedtext{font-size:13px;font-weight:600;flex:1}' +
  '.st-unsavederr{font-size:13px;color:#FEC1B5;flex-basis:100%;order:3;overflow-wrap:anywhere}' +
  '.st-discard{height:32px;padding:0 12px;border-radius:8px;border:1px solid #4A4A4A;background:transparent;color:#fff;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}' +
  '.st-save{height:32px;padding:0 16px;border-radius:8px;border:0;background:#fff;color:#1A1A1A;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit}' +
  '.st-unsaved button:focus-visible{outline:2px solid #8CC4FF;outline-offset:2px}' +
  '.st-layout{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:16px;align-items:start}' +
  '.st-layout.is-narrow{grid-template-columns:minmax(0,1fr)}' +
  '.st-side{position:sticky;top:16px;min-width:0}' +
  '.st-layout.is-narrow .st-side{position:static}' +
  '.st-card{background:#fff;border-radius:12px;box-shadow:0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04);min-width:0}' +
  '.st-section{border-top:1px solid #EBEBEB}' +
  '.st-section:first-child{border-top:0}' +
  '.st-sectionhead{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;border-radius:12px}' +
  '.st-sectionhead:hover{background:#FAFAFA}' +
  '.st-sectionhead:focus-visible{outline:2px solid #005BD3;outline-offset:-2px}' +
  '.st-sectionicon{width:32px;height:32px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}' +
  '.st-section.is-open .st-sectionicon{background:#303030;color:#fff}' +
  '.st-sectioncopy{display:flex;flex-direction:column;flex:1;min-width:0}' +
  '.st-sectiontitle{font-size:14px;line-height:20px;font-weight:650;color:#303030}' +
  '.st-sectionsummary{font-size:13px;line-height:20px;color:#616161}' +
  '.st-sectionaction{font-size:13px;font-weight:550;color:#303030;flex-shrink:0;height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3;background:#fff}' +
  '.st-section.is-open .st-sectionaction{box-shadow:none;background:transparent;color:#616161}' +
  '.st-sectionbody{padding:0 16px 18px 60px}' +
  '@media (max-width:640px){.st-sectionbody{padding:0 12px 16px}.st-sectionhead{padding:12px}}';
