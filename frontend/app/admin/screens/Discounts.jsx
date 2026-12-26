'use client';

// Discounts: upsell offers, the popup's discount, the birthday gift and the price editor, one tab each (phase 191).
import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import Offers from './Offers';
import PriceEditor from './PriceEditor';
import { Button, Empty, Field, Foot, Icon, Loading, Note, Page, Places, Seg, Side, Switch } from '../look';
import { Colours, Fold, Group, Hex, Num, PARTS_CSS, Shop, Tone, Words } from './discountParts';
import { useMoney } from '../components/money';
import { resolvePostOrderColors } from '../lib/postOrderColors';
import { resolveProductBoxColors } from '../lib/productBoxColors';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import { useWhatsAppStatus, whatsappCaptureHelp } from './WhatsAppSettings';

// ─── Banner colour helpers (mirrors backend/utils/bannerColors.js) ────────────
const BN_PRESETS = [
  { name: 'Indigo',     hex: '#3730A3' },
  { name: 'Charcoal',   hex: '#171A22' },
  { name: 'Forest',     hex: '#0F5132' },
  { name: 'Terracotta', hex: '#B4472B' },
  { name: 'Gold',       hex: '#F5C542' },
];
function bnLuminance(hex) {
  const raw = String(hex || '').replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return 0;
  const [r, g, b] = [0,2,4].map(i => parseInt(raw.slice(i,i+2),16)/255);
  const lin = c => c <= 0.04045 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4);
  return 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b);
}
function bnContrast(a, b) {
  const [la, lb] = [bnLuminance(a), bnLuminance(b)];
  return (Math.max(la,lb)+0.05)/(Math.min(la,lb)+0.05);
}
function resolveBannerColors(cfg) {
  const rawBg = String((cfg && cfg.bgColor) || '').trim();
  const bg = /^#[0-9a-fA-F]{6}$/.test(rawBg) ? rawBg : '#3730A3';
  const mode = (cfg && cfg.textColor) || 'auto';
  const fg = mode === 'white' ? '#FFFFFF'
           : mode === 'dark'  ? '#171A22'
           : (bnContrast(bg,'#FFFFFF') >= 4.5 ? '#FFFFFF' : '#171A22');
  const ctaBg = fg === '#FFFFFF' ? '#FFFFFF' : '#171A22';
  const ctaFg = fg === '#FFFFFF' ? bg : '#FFFFFF';
  let hl;
  if (fg === '#FFFFFF') {
    hl = '#FFE08A';
  } else {
    const fgR = 0x17, fgG = 0x1A, fgB = 0x22;
    const bgR = parseInt(bg.slice(1,3),16), bgG = parseInt(bg.slice(3,5),16), bgB = parseInt(bg.slice(5,7),16);
    const hlR = Math.round(fgR*0.65+bgR*0.35), hlG = Math.round(fgG*0.65+bgG*0.35), hlB = Math.round(fgB*0.65+bgB*0.35);
    hl = '#'+('00'+hlR.toString(16)).slice(-2)+('00'+hlG.toString(16)).slice(-2)+('00'+hlB.toString(16)).slice(-2);
  }
  return { bg, fg, ctaBg, ctaFg, hl, lowContrast: bnContrast(bg,fg) < 4.5 };
}

// Phone / "Email + Phone" discounts are retired: the popup only collects an
// email (see ccfShowPhoneField() in push-notifications.liquid) and the server
// always saves those two rules as disabled, so they are not shown or sent.
const DISCOUNT_ITEMS = [
  {
    key: 'pushDiscount',
    label: 'For allowing notifications',
    icon: 'push',
    tone: 'look',
    defaults: { percentage: 10, maxUses: 100, expiryDays: 7 },
    autoText: (pct) => `You get ${pct}% off as a subscriber`,
  },
  {
    key: 'emailDiscount',
    label: 'For leaving an email',
    icon: 'mail',
    tone: 'cart',
    defaults: { percentage: 15, maxUses: 100, expiryDays: 7 },
    autoText: (pct) => `Add your email to get ${pct}% off`,
  },
];

const OFFER_TEXT_MAX = 120;
const HEADLINE_MAX = 200;
const HEADLINE = 'Get a discount on your first order!'; // what the popup says until the seller writes their own

function clampPct(v, fallback) {
  const n = Number(v);
  if (v === '' || v === null || v === undefined || !Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(1, Math.round(n)));
}

// Only what PATCH /api/discounts/:shop/config accepts.
const UNLOCK_HEADLINE_MAX = 80;

function buildPayload(config) {
  const out = { offerHeadline: config.offerHeadline || '' };
  for (const item of DISCOUNT_ITEMS) {
    const d = config[item.key] || {};
    out[item.key] = {
      enabled: !!d.enabled,
      percentage: clampPct(d.percentage ?? item.defaults.percentage, item.defaults.percentage),
      maxUses: d.maxUses || item.defaults.maxUses,
      expiryDays: d.expiryDays || item.defaults.expiryDays,
      prefix: d.prefix || '',
      offerText: (d.offerText || '').slice(0, OFFER_TEXT_MAX),
    };
  }
  out.whatsappCapture = { enabled: !!(config.whatsappCapture && config.whatsappCapture.enabled) };
  // Phase 100 — Unlock your price on product pages.
  const un = config.unlock || {};
  out.unlock = {
    enabled: un.enabled !== false,
    stackWithOffers: un.stackWithOffers !== false,
    headline: String(un.headline || '').trim().slice(0, UNLOCK_HEADLINE_MAX),
  };
  const PC_KEYS = ['emailPlaceholder','captureButton','subscribedTitle','subscribedSub',
    'unlockedTitle','unlockedSub','bdSub','bdButton','bdSkip','bdOkTitle','bdOkSub'];
  const pc = config.popupCopy || {};
  out.popupCopy = {};
  for (const k of PC_KEYS) out.popupCopy[k] = (pc[k] || '').trim();
  const bcap = config.birthdayCapture || {};
  const bn = bcap.banner || {};
  const bnDismiss = Math.min(30, Math.max(1, Math.round(Number(bn.dismissDays ?? 7)) || 7));
  const pp = bcap.productPage || {};
  out.birthdayCapture = {
    popup: { enabled: !!(bcap.popup?.enabled) },
    postOrder: {
      enabled:        !!(bcap.postOrder?.enabled),
      copy: {
        pitch:  (bcap.postOrder?.copy?.pitch  || '').slice(0, 120),
        button: (bcap.postOrder?.copy?.button || '').slice(0, 30),
        skip:   (bcap.postOrder?.copy?.skip   || '').slice(0, 30),
        saved:  (bcap.postOrder?.copy?.saved  || '').slice(0, 80),
        error:  (bcap.postOrder?.copy?.error  || '').slice(0, 60),
      },
      accentColor:    /^#[0-9a-fA-F]{6}$/.test(bcap.postOrder?.accentColor || '') ? bcap.postOrder.accentColor : '',
      buttonTextMode: ['auto','white','dark'].includes(bcap.postOrder?.buttonTextMode) ? bcap.postOrder.buttonTextMode : 'auto',
      bgColor:        /^#[0-9a-fA-F]{6}$/.test(bcap.postOrder?.bgColor || '') ? bcap.postOrder.bgColor : '',
      textMode:       ['auto','white','dark'].includes(bcap.postOrder?.textMode) ? bcap.postOrder.textMode : 'auto',
    },
    banner: {
      enabled: !!(bn.enabled),
      text: (bn.text || '').trim().slice(0, 120),
      buttonText: (bn.buttonText || 'Get my gift').trim().slice(0, 40) || 'Get my gift',
      dismissDays: bnDismiss,
      bgColor: /^#[0-9a-fA-F]{6}$/.test(bn.bgColor || '') ? bn.bgColor : '#3730A3',
      textColor: ['auto', 'white', 'dark'].includes(bn.textColor) ? bn.textColor : 'auto',
      highlight: bn.highlight !== false,
    },
    productPage: {
      enabled:        !!(pp.enabled),
      copy: {
        heading:          (pp.copy?.heading          || '').slice(0, 60),
        sub:              (pp.copy?.sub              || '').slice(0, 120),
        emailPlaceholder: (pp.copy?.emailPlaceholder || '').slice(0, 40),
        consent:          (pp.copy?.consent          || '').slice(0, 80),
        button:           (pp.copy?.button           || '').slice(0, 30),
        skip:             (pp.copy?.skip             || '').slice(0, 30),
        saved:            (pp.copy?.saved            || '').slice(0, 80),
        error:            (pp.copy?.error            || '').slice(0, 60),
        emailError:       (pp.copy?.emailError       || '').slice(0, 60),
        unlockTitle:      (pp.copy?.unlockTitle      || '').slice(0, 60),
        openButton:       (pp.copy?.openButton       || '').slice(0, 30),
      },
      accentColor:    /^#[0-9a-fA-F]{6}$/.test(pp.accentColor    || '') ? pp.accentColor    : '',
      buttonTextMode: ['auto','white','dark'].includes(pp.buttonTextMode) ? pp.buttonTextMode : 'auto',
      bgColor:        /^#[0-9a-fA-F]{6}$/.test(pp.bgColor        || '') ? pp.bgColor        : '',
      textMode:       ['auto','white','dark'].includes(pp.textMode)       ? pp.textMode       : 'auto',
    },
  };
  const bd = config.birthdayDiscount || {};
  const bdPct = Number(bd.percentage ?? 15);
  const bdDays = Number(bd.expiryDays ?? 7);
  const bdLead = Number(bd.leadDays ?? 3);
  out.birthdayDiscount = {
    enabled: !!(bd.enabled),
    percentage: Number.isFinite(bdPct) ? Math.min(100, Math.max(0, bdPct)) : 15,
    expiryDays: Number.isFinite(bdDays) ? Math.min(30, Math.max(1, Math.round(bdDays))) : 7,
    leadDays: Number.isFinite(bdLead) ? Math.min(7, Math.max(0, Math.round(bdLead))) : 3,
    prefix: (String(bd.prefix || 'BDAY').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)) || 'BDAY',
    offerText: (bd.offerText || '').slice(0, OFFER_TEXT_MAX),
    consentText: (bd.consentText || '').slice(0, 200),
  };
  return out;
}

// WCAG fgOn: same formula as ccf-push.js fgOn and bannerColors.js.
function fgOn(hex) {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return '#FFFFFF';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (1.05 / (L + 0.05)) >= 4.5 ? '#FFFFFF' : '#171A22';
}

// Phase 33 — which settings each tab saves.
const TAB_KEYS = {
  popup: ['offerHeadline', 'pushDiscount', 'emailDiscount', 'whatsappCapture', 'popupCopy', 'unlock'],
  birthday: ['birthdayCapture', 'birthdayDiscount'],
};
const TABS = [
  { key: 'tiers', label: 'Upsell offers', icon: 'cart', tone: 'cart' },
  { key: 'popup', label: 'Popup offer', icon: 'push', tone: 'look' },
  { key: 'birthday', label: 'Birthday gift', icon: 'gift', tone: 'offer' },
  { key: 'prices', label: 'Price editor', icon: 'price', tone: 'done' },
];

/** The part the link names (?tab=popup|birthday|tiers|prices), else the first tab. */
function initialTab() {
  if (typeof window === 'undefined') return 'tiers';
  const t = new URLSearchParams(window.location.search).get('tab');
  return TABS.some((x) => x.key === t) ? t : 'tiers';
}

/** Which parts are on, for the tabs. offers: the upsell offers, or null while they load. */
export function whatIsOn(config, offers) {
  const c = config || {};
  return {
    tiers: Array.isArray(offers) ? offers.some((o) => o && o.enabled) : !!(c.quantityTiers && c.quantityTiers.enabled),
    popup: !!((c.pushDiscount && c.pushDiscount.enabled) || (c.emailDiscount && c.emailDiscount.enabled)),
    birthday: !!(c.birthdayDiscount && c.birthdayDiscount.enabled),
  };
}

/** Only the given keys of an object (missing ones as undefined when keepMissing, so Discard clears new values). */
function pickKeys(obj, keys, keepMissing) {
  const out = {};
  for (const k of keys) {
    if (obj && k in obj) out[k] = obj[k];
    else if (keepMissing) out[k] = undefined;
  }
  return out;
}

/** The PATCH body for one tab: the same sanitising as buildPayload, limited to that tab's settings. */
function tabPayload(config, which) {
  return pickKeys(buildPayload(config), TAB_KEYS[which]);
}

/** True when the tab has unsaved changes (compared after the same sanitising the save uses). */
function tabDirty(config, base, which) {
  if (!base) return false;
  return JSON.stringify(tabPayload(config, which)) !== JSON.stringify(tabPayload(base, which));
}

// ─── What shoppers see ───────────────────────────────────────────────────────

const STEPS = [[0, 'Discount box'], [1, 'Subscribed'], [2, 'Offer unlocked'], [3, 'Birthday step']];
const STEP_FIELDS = [
  ['emailPlaceholder', 'captureButton'],
  ['subscribedTitle', 'subscribedSub'],
  ['unlockedTitle', 'unlockedSub'],
  ['bdSub', 'bdButton', 'bdSkip', 'bdOkTitle', 'bdOkSub'],
];
const PC_MAX = {
  emailPlaceholder: 40, captureButton: 50, subscribedTitle: 40, subscribedSub: 60,
  unlockedTitle: 40, unlockedSub: 60, bdSub: 120, bdButton: 30, bdSkip: 30, bdOkTitle: 40, bdOkSub: 120,
};

const PopCard = ({ accent, bg, children }) => (
  <div style={{ background: /^#fff(fff)?$/i.test(bg) ? 'linear-gradient(145deg,#ffffff,#f8f9ff)' : bg, borderRadius: 14, padding: '14px 16px', boxShadow: '0 18px 40px rgba(0,0,0,0.28)', width: '100%', overflow: 'hidden' }}>
    <div style={{ height: 3, background: 'linear-gradient(90deg,' + accent + ',' + accent + '88,transparent)', borderRadius: 2, marginBottom: 12, marginLeft: -16, marginRight: -16, marginTop: -14 }} />
    {children}
  </div>
);

/** One step of the popup after its first screen, in the seller's words and colours. */
function PopupStep({ step, config, colours }) {
  const pc = config.popupCopy || {};
  const accent = colours.accentColor;
  const bg = colours.bgColor;
  const cardDark = !/^#fff(fff)?$/i.test(bg) && fgOn(bg) === '#FFFFFF';
  const fgText = cardDark ? '#ffffff' : '#111827';
  const fgSub = cardDark ? 'rgba(255,255,255,0.70)' : '#6b7280';
  const btnFg = fgOn(accent);
  const pct = config.emailDiscount?.percentage || config.pushDiscount?.percentage || 15;
  const days = config.emailDiscount?.expiryDays || 7;
  const lead = config.birthdayDiscount?.leadDays ?? 3;
  const say = (key, fallback, vars = {}) => {
    let text = (pc[key] || '').trim() || fallback;
    if (vars.pct !== undefined) text = text.split('{pct}').join(String(vars.pct));
    if (vars.days !== undefined) text = text.split('{days}').join(String(vars.days));
    return text;
  };
  const main = { background: accent, borderRadius: 8, padding: '9px 12px', textAlign: 'center', fontSize: 13, fontWeight: 700, color: btnFg, marginBottom: 7 };
  if (step === 1 || step === 2) {
    return (
      <PopCard accent={accent} bg={bg}>
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <div style={{ fontSize: step === 1 ? 17 : 19, fontWeight: 700, color: fgText, marginBottom: 6 }}>
            {step === 1 ? say('subscribedTitle', 'Subscribed!') : say('unlockedTitle', pct + '% OFF Unlocked!', { pct })}
          </div>
          <div style={{ fontSize: 13, color: fgSub }}>{step === 1 ? say('subscribedSub', 'Getting your discount...') : say('unlockedSub', 'Expires in ' + days + ' days', { days })}</div>
        </div>
      </PopCard>
    );
  }
  if (step === 3) {
    return (
      <PopCard accent={accent} bg={bg}>
        <div style={{ fontSize: 16, fontWeight: 700, color: fgText, marginBottom: 6 }}>{(config.birthdayDiscount?.offerText || '').trim() || 'Get a birthday gift'}</div>
        <div style={{ fontSize: 13, color: fgSub, marginBottom: 12, lineHeight: 1.5 }}>
          {say('bdSub', lead ? 'Tell us your birthday. We will send your personal code ' + lead + ' days before.' : 'Tell us your birthday. We will send your personal code a few days before.', lead ? { days: lead } : {})}
        </div>
        <div style={main}>{say('bdButton', 'Send me my gift')}</div>
        <div style={{ textAlign: 'center', fontSize: 12, color: fgSub }}>{say('bdSkip', 'No thanks')}</div>
      </PopCard>
    );
  }
  return (
    <PopCard accent={accent} bg={bg}>
      <div style={{ fontSize: 13, color: fgSub, marginBottom: 10, textAlign: 'center', lineHeight: 1.4 }}>{config.offerHeadline || HEADLINE}</div>
      <div style={{ background: cardDark ? 'rgba(255,255,255,0.10)' : '#f9fafb', border: `1px solid ${cardDark ? 'rgba(255,255,255,0.22)' : '#e5e7eb'}`, borderRadius: 8, padding: '8px 10px', fontSize: 13, color: cardDark ? '#ffffff' : '#111827', marginBottom: 8 }}>
        {say('emailPlaceholder', 'Your email')}
        {pct ? <span style={{ color: fgSub }}>{' (get ' + pct + '% off)'}</span> : null}
      </div>
      <div style={main}>Allow push notifications</div>
      <div style={{ background: 'transparent', border: '2px solid ' + accent, borderRadius: 8, padding: '8px 12px', textAlign: 'center', fontSize: 13, fontWeight: 600, color: cardDark ? '#F4F4F5' : '#171A22' }}>
        {say('captureButton', 'Get my offer')}
      </div>
    </PopCard>
  );
}

/** The popup in the colours picked on the page (mirrors ccfResolvePopupColors). */
function PopupColours({ colours: previewColors }) {
  function resolveText() {
    const dark = fgOn(previewColors.bgColor || '#ffffff') === '#FFFFFF';
    const m = previewColors.textMode || 'custom';
    if (m === 'white') return '#ffffff';
    if (m === 'dark') return '#171A22';
    if (m === 'auto') return fgOn(previewColors.bgColor || '#ffffff') === '#FFFFFF' ? '#F4F4F5' : '#171A22';
    return /^#[0-9a-fA-F]{6}$/.test(previewColors.textColor || '') ? previewColors.textColor : (dark ? '#ffffff' : '#111827');
  }
  const accent = previewColors.accentColor || '#4f46e5';
  const m = previewColors.buttonTextColor || 'auto';
  const btnFg = m === 'white' ? '#ffffff' : m === 'dark' ? '#171A22' : fgOn(accent);
  const text = resolveText();
  const btn = { borderRadius: 8, padding: '9px 12px', textAlign: 'center', fontSize: 13, fontWeight: 700 };
  return (
    <PopCard accent={accent} bg={previewColors.bgColor || '#ffffff'}>
      <div style={{ fontSize: 17, fontWeight: 700, color: text, marginBottom: 6 }}>Subscribe for offers</div>
      <div style={{ fontSize: 13, color: text, opacity: 0.65, marginBottom: 12 }}>Get 15% off your first order.</div>
      <div style={{ ...btn, background: 'linear-gradient(135deg,' + accent + ',' + accent + 'dd)', color: btnFg, marginBottom: 7 }}>Allow push notifications</div>
      <div style={{ ...btn, border: '1.5px solid ' + accent, color: text }}>Get my offer</div>
    </PopCard>
  );
}

/** The birthday question under the "Order placed" message of the COD form. state: 0 the ask, 1 a date missing, 2 saved. */
function AfterOrder({ po, gift, state }) {
  const copy = po.copy || {};
  const pct = gift.percentage ?? 15;
  const lead = gift.leadDays ?? 3;
  const c = resolvePostOrderColors({ accentColor: po.accentColor || '', bgColor: po.bgColor || '', buttonTextMode: po.buttonTextMode || 'auto', textMode: po.textMode || 'auto' });
  const bg = c?.bg || null;
  const text = c?.text || '#18181B';
  const raw = (copy.pitch || '').trim();
  const pitch = raw ? raw.split('{pct}').join(String(pct)) : 'One more thing — Share your birthday for ' + pct + '% off on the day.';
  const button = (copy.button || '').trim() || 'Save my birthday';
  const box = (bad) => ({ flex: 1, height: 38, fontSize: 14, border: bad ? '1.5px solid #dc2626' : '1px solid #d4d4d8', borderRadius: 8, background: '#fff', color: bad ? '#18181b' : text, display: 'flex', alignItems: 'center', paddingLeft: 10 });
  const main = <div style={{ background: c?.accent || '#4f46e5', color: c?.btnFg || '#FFFFFF', borderRadius: 9, padding: 11, textAlign: 'center', fontSize: 14, fontWeight: 700 }}>{button}</div>;
  return (
    <div style={{ padding: 18 }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: '#18181b', textAlign: 'center', padding: '10px 0 18px' }}>✓ Order placed!</div>
      <div style={{ background: bg || '#ffffff', borderTop: bg ? 'none' : `1px solid ${c?.sep || '#e4e4e7'}`, borderRadius: bg ? 10 : 0, padding: '16px 14px' }}>
        {state === 2 ? (
          <div style={{ fontSize: 14, color: '#16a34a', fontWeight: 600, textAlign: 'center', padding: '12px 0' }}>{(copy.saved || '').trim() || ("Birthday saved! We'll send your " + pct + '% off code ' + lead + ' days before.')}</div>
        ) : (<>
          <div style={{ fontSize: 14, fontWeight: 600, color: text, marginBottom: 10 }}>{pitch}</div>
          {state === 0 ? <div style={{ fontSize: 12, color: c?.muted || '#71717A', marginBottom: 10, lineHeight: 1.4 }}>{(gift.consentText || '').trim() || "We'll use your birthday only to send you a birthday offer."}</div> : null}
          <div style={{ display: 'flex', gap: 6, marginBottom: state === 1 ? 5 : 10 }}><div style={box(state === 1)}>Month</div><div style={box(state === 1)}>Day</div></div>
          {state === 1 ? <div style={{ fontSize: 12, color: '#dc2626', marginBottom: 8 }}>{(copy.error || '').trim() || 'Please pick a month and day.'}</div> : null}
          {main}
          {state === 0 ? <div style={{ textAlign: 'center', fontSize: 13, color: c?.skip || '#a1a1aa', paddingTop: 12 }}>{(copy.skip || '').trim() || 'No thanks'}</div> : null}
        </>)}
      </div>
    </div>
  );
}

/** The birthday box on a product page. state: -1 closed, 0 the ask, 1 email wrong, 2 date missing, 3 saved. */
function ProductBox({ pp, gift, state }) {
  const copy = pp.copy || {};
  const word = (k, fallback) => (copy[k] || '').trim() || fallback;
  const bdPct = gift.percentage ?? 15;
  const c = resolveProductBoxColors({ accentColor: pp.accentColor || '', bgColor: pp.bgColor || '', buttonTextMode: pp.buttonTextMode || 'auto', textMode: pp.textMode || 'auto' });
  const accent = c.accent || '#4F46E5';
  const btnFg = c.btnFg || '#FFFFFF';
  const stubFg = c.stubFg || '#FFFFFF';
  const seal = c.sealText || accent;
  const body = c.bodyBg || '#FFFFFF';
  const text = c.text || '#18181B';
  const muted = c.muted || '#71717A';
  const err = c.err || '#DC2626';
  const ok = c.ok || '#16A34A';
  const shadow = 'drop-shadow(0 1px 1.5px rgba(23,26,34,.2)) drop-shadow(0 8px 14px rgba(23,26,34,.12))';
  const dots = `radial-gradient(rgba(255,255,255,.18) 1px,transparent 1.6px) 0 0/14px 14px,${accent}`;

  if (state === -1) {
    return (
      <div style={{ display: 'flex', filter: shadow }}>
        <div style={{ background: `radial-gradient(circle at 50% 40%,rgba(255,255,255,.22),transparent 65%),${dots}`, width: 72, flexShrink: 0, display: 'grid', placeItems: 'center', padding: '8px 6px', borderRadius: '12px 0 0 12px', fontSize: 28, lineHeight: '34px' }}>🎁</div>
        <div style={{ flex: 1, background: body, padding: '10px 10px 10px 12px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 7, borderRadius: '0 12px 12px 0' }}>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: text, lineHeight: 1.4, letterSpacing: '-0.01em' }}>{word('unlockTitle', 'Unlock ' + bdPct + '% off your birthday gift')}</div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: accent, color: btnFg, fontSize: 9.5, fontWeight: 800, height: 28, padding: '0 10px', borderRadius: 8, boxShadow: 'inset 0 1px 0 rgba(255,255,255,.25),0 3px 7px rgba(0,0,0,.18)' }}>{word('openButton', 'Open my gift')} →</div>
        </div>
      </div>
    );
  }
  if (state === 3) {
    return (
      <div style={{ background: body, borderRadius: 16, filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.08))', padding: '16px 12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        <div style={{ position: 'relative', display: 'grid', placeItems: 'center', width: 44, height: 44, fontSize: 28, lineHeight: '34px' }}>
          🎁<div style={{ position: 'absolute', bottom: -2, right: -4, width: 16, height: 16, borderRadius: '50%', background: ok, display: 'grid', placeItems: 'center', fontSize: 9, lineHeight: 1, color: '#fff', fontWeight: 800, border: '2px solid ' + body }}>✓</div>
        </div>
        <div style={{ fontSize: 11, fontWeight: 800, color: ok, textAlign: 'center', lineHeight: 1.4 }}>{word('saved', 'Thanks! Your gift will arrive before your birthday.')}</div>
      </div>
    );
  }
  const notch = (y) => `radial-gradient(circle 11px at 0 ${y},#0000 97%,#000),radial-gradient(circle 11px at 100% ${y},#0000 97%,#000)`;
  const cut = (y) => ({ mask: notch(y), maskComposite: 'intersect', WebkitMask: notch(y), WebkitMaskComposite: 'source-in' });
  const fld = { width: '100%', height: 28, fontSize: 11, border: '1px solid ' + (c.fieldBorder || '#D4D4D8'), borderRadius: 7, background: c.fieldBg || '#FFFFFF', color: text, display: 'flex', alignItems: 'center', paddingLeft: 6 };
  const wrong = (on) => (on ? { borderColor: err } : null);
  const why = (t) => <div style={{ background: c.errBg || '#FEE2E2', borderRadius: 6, padding: '4px 7px', fontSize: 10, lineHeight: 1.4, fontWeight: 700, color: err }}>{t}</div>;
  return (
    <div style={{ filter: shadow }}>
      <div style={{ background: `radial-gradient(circle at 92% 8%,rgba(255,255,255,.22),transparent 58%),${dots}`, padding: '11px 12px 14px', display: 'flex', alignItems: 'center', gap: 10, borderRadius: '16px 16px 0 0', position: 'relative', ...cut('100%') }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: stubFg, lineHeight: 1.35, textShadow: '0 1px 0 rgba(0,0,0,.12)' }}>{word('heading', 'Get ' + bdPct + '% off on your birthday')}</div>
          <div style={{ fontSize: 9.5, color: stubFg, opacity: 0.95, lineHeight: 1.6, marginTop: 3 }}>{word('sub', "Tell us your birthday and we'll email you a gift " + (gift.leadDays ?? 3) + ' days before.')}</div>
        </div>
        <div style={{ width: 42, height: 42, borderRadius: '50%', background: '#FFFFFF', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: 'rotate(-8deg)', boxShadow: `0 0 0 3px ${c.ring || 'rgba(79,70,229,0.30)'},0 4px 8px rgba(0,0,0,.18)`, position: 'relative' }}>
          <div style={{ position: 'absolute', inset: 3, borderRadius: '50%', border: `1px dashed ${seal}` }} />
          <div style={{ fontSize: 9, lineHeight: 1.3 }}>🎁</div>
          <div style={{ fontSize: 8, lineHeight: 1.3, fontWeight: 800, color: seal, letterSpacing: '-0.02em' }}>&minus;{gift.percentage || 15}%</div>
        </div>
        <div aria-hidden="true" style={{ position: 'absolute', left: 16, right: 16, bottom: 0, borderBottom: '2px dashed ' + (stubFg === '#FFFFFF' ? 'rgba(255,255,255,0.45)' : 'rgba(23,26,34,0.45)') }} />
      </div>
      <div style={{ background: body, padding: '13px 12px 10px', color: text, borderRadius: '0 0 16px 16px', display: 'flex', flexDirection: 'column', gap: 7, ...cut('0') }}>
        <div style={{ ...fld, ...wrong(state === 1) }}>{word('emailPlaceholder', 'Your email')}</div>
        {state === 1 ? why(word('emailError', 'Enter a valid email and tick the box.')) : null}
        <div style={{ display: 'flex', gap: 5 }}>
          <div style={{ ...fld, flex: 1, ...wrong(state === 2) }}>Month</div>
          <div style={{ ...fld, width: 72, flex: 'none', ...wrong(state === 2) }}>Day</div>
        </div>
        {state === 2 ? why(word('error', 'Please select a month and day.')) : null}
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
          <div style={{ width: 11, height: 11, border: '1px solid ' + muted, borderRadius: 2, marginTop: 1, flexShrink: 0 }} />
          <div style={{ fontSize: 10, color: muted, lineHeight: 1.35 }}>{word('consent', 'Email me my birthday offer')}</div>
        </div>
        <div style={{ background: accent, color: btnFg, borderRadius: 9, padding: 6, textAlign: 'center', fontSize: 10.5, lineHeight: 1.5, fontWeight: 800, boxShadow: 'inset 0 1px 0 rgba(255,255,255,.25),0 3px 7px rgba(0,0,0,.18)' }}>{word('button', 'Save my birthday')}</div>
        <div style={{ textAlign: 'center', fontSize: 10, lineHeight: 1.5, color: muted, textDecoration: 'underline' }}>{word('skip', 'No thanks')}</div>
      </div>
    </div>
  );
}

const BAR_CSS = `
.ccf-bn-shine{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:0;}
.ccf-bn-shine::before{content:"";position:absolute;top:0;bottom:0;width:45%;background:linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0.34) 50%,rgba(255,255,255,0) 100%);transform:translateX(-120%) skewX(-18deg);animation:ccf-bn-sweep 3.8s ease-in-out infinite;}
.ccf-bn-bar-ss .ccf-bn-shine::before{background:linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0.55) 50%,rgba(255,255,255,0) 100%);}
@keyframes ccf-bn-sweep{0%{transform:translateX(-120%) skewX(-18deg);}55%{transform:translateX(320%) skewX(-18deg);}100%{transform:translateX(320%) skewX(-18deg);}}
@media (prefers-reduced-motion: reduce) { .ccf-bn-shine { display: none; } }
@supports ((-webkit-background-clip: text) or (background-clip: text)) {
  .ccf-bn-txt-on {
    background-image: linear-gradient(100deg, var(--ccf-bn-fg) 0%, var(--ccf-bn-fg) 36%, var(--ccf-bn-hl, #FFE08A) 50%, var(--ccf-bn-fg) 64%, var(--ccf-bn-fg) 100%);
    background-size: 300% 100%;
    background-position: 100% 0;
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    color: transparent;
    animation: ccf-bn-txtsweep 3.8s ease-in-out infinite;
  }
  @keyframes ccf-bn-txtsweep { 0% { background-position: 100% 0; } 55% { background-position: 0% 0; } 100% { background-position: 0% 0; } }
  @media (prefers-reduced-motion: reduce) { .ccf-bn-txt-on { animation: none; background-image: none; -webkit-text-fill-color: currentColor; color: inherit; } }
}
`;

/** The birthday bar as it stands on top of every shop page, on a phone or a desktop. */
function BannerPreview({ banner, pct, desktop }) {
  const colors = resolveBannerColors(banner);
  const text = banner.text || ('Tell us your birthday and get ' + (pct || 15) + '% off everything');
  const highlight = banner.highlight !== false;
  const [pad, size, gap, high, x] = desktop ? ['0 44px 0 12px', 14, 10, 30, [8, 16]] : ['6px 40px 6px 10px', 12.5, 8, 32, [6, 14]];
  return (
    <div className={'ccf-bn-preview-bar' + (bnContrast(colors.bg, '#FFFFFF') < 2 ? ' ccf-bn-bar-ss' : '')} style={{ position: 'relative', flex: 'none', overflow: 'hidden', background: colors.bg, color: colors.fg, minHeight: desktop ? 44 : 48, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: pad, '--ccf-bn-fg': colors.fg, '--ccf-bn-hl': colors.hl }}>
      <InlineStyle css={BAR_CSS} />
      {highlight && <div className="ccf-bn-shine" aria-hidden="true" />}
      <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap, flexWrap: 'wrap', justifyContent: 'center' }}>
        <span className={highlight ? 'ccf-bn-text ccf-bn-txt-on' : 'ccf-bn-text'} style={{ fontSize: size, fontWeight: 600 }}>{text}</span>
        <span style={{ height: high, padding: '0 15px', fontSize: 13, fontWeight: 800, borderRadius: 999, background: colors.ctaBg, color: colors.ctaFg, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center' }}>{banner.buttonText || 'Get my gift'}</span>
      </div>
      <span style={{ position: 'absolute', right: x[0], top: 0, bottom: 0, zIndex: 2, display: 'flex', alignItems: 'center', color: colors.fg, fontSize: x[1], opacity: 0.7 }}>✕</span>
    </div>
  );
}

// ─── Colours to start from ───────────────────────────────────────────────────

const ACCENT_SWATCHES = ['#4F46E5', '#7A3B74', '#171A22', '#0F5132', '#F5C542'];
const BG_SWATCHES = ['#FFFFFF', '#FFF7ED', '#F3F4F6', '#18181B', '#0F172A'];
const PO_ACCENT_SWATCHES = [
  { name: 'Indigo', hex: '#4f46e5' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Charcoal', hex: '#171A22' },
];
const PO_BG_PRESETS = [
  { name: 'Cream', hex: '#FFF7ED' },
  { name: 'Pale blue', hex: '#EEF2FF' },
  { name: 'Smoke', hex: '#F3F4F6' },
  { name: 'Navy', hex: '#0F172A' },
];
const named = (list) => list.map((hex) => ({ name: '', hex }));
const LOW = 'Low contrast: the button text is hard to read on this colour.';

/** Discard and Save under a tab, only while there is something to save. */
function SaveBar({ dirty, saving, success, error, onSave, onDiscard }) {
  if (!dirty && !error && !success && !saving) return null;
  const open = dirty || saving;
  return (
    <div data-testid="disc-savebar" className="ds-fo" role={open ? 'region' : 'status'} aria-label={open ? 'Unsaved changes' : undefined}>
      <Foot stick>
        {open ? <Button kind="l" onClick={onDiscard} disabled={saving}>Discard</Button> : null}
        <p className={error ? 'lo-er' : ''} role={error ? 'alert' : undefined}>{error || (open ? '' : 'Saved')}</p>
        {open ? <Button onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button> : null}
      </Foot>
    </div>
  );
}

export default function Discounts({ shop }) {
  const fmt = useMoney();
  const wa = useWhatsAppStatus(shop); // for the WhatsApp number help: what is really sent
  const [config, setConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [previewColors, setPreviewColors] = useState({ accentColor: '#4f46e5', bgColor: '#ffffff', textColor: '', buttonTextColor: 'auto', textMode: 'custom', styleId: 'classic' });
  const [wordingTab, setWordingTab] = useState(0);
  const [poView, setPoView] = useState(0); // 0=Wording, 1=Colours  (post-order panel)
  const [poPreviewState, setPoPreviewState] = useState(0); // 0=ask, 1=missing date, 2=saved
  const [coloursPatch, setColoursPatch] = useState({});
  const [ppView, setPpView] = useState(0);                // 0=Wording, 1=Colours
  const [ppPreviewState, setPpPreviewState] = useState(0); // 0=ask, 1=email-err, 2=date-err, 3=saved
  // Appended after the older states on purpose (tests mock useState by call order).
  // Starts on the first tab as on the server, then the link's ?tab= is applied after the first paint. Reading
  // the URL here made the server and browser draw different pages (phase 86).
  const [tab, setTab] = useState('tiers');
  const [baseCfg, setBaseCfg] = useState(null);       // config as last loaded/saved, for Discard and dirty checks
  const [basePreview, setBasePreview] = useState(null); // popup colours as last loaded/saved
  const [savedTab, setSavedTab] = useState('');        // which tab the last save/error belongs to
  const [offers, setOffers] = useState(null);          // the upsell offers, told by their tab (null = not loaded)
  const [popRow, setPopRow] = useState('');            // the setting that is open in Popup offer
  const [bdRow, setBdRow] = useState('');              // and in Birthday gift
  const [barAt, setBarAt] = useState('phone');         // the birthday bar's preview: phone or desktop
  // Phase 80: the main switch IS the Birthday gift on/off (birthdayDiscount.enabled), so the tab and this
  // page always agree. Off also turns every way of asking off.
  const bdWays = config.birthdayCapture || {};
  const bdAnyWay = !!(bdWays.popup?.enabled || bdWays.postOrder?.enabled || bdWays.productPage?.enabled || bdWays.banner?.enabled);
  const bdCollectOn = !!config.birthdayDiscount?.enabled;
  // Phase 82: Popup offer main switch = any popup discount on.
  const popOn = !!(config.pushDiscount?.enabled || config.emailDiscount?.enabled);
  // Phase 191: both main switches save at once, like the one on every other page.
  function togglePopOffer(on) {
    saveTab('popup', { ...config, pushDiscount: { ...(config.pushDiscount || {}), enabled: on }, emailDiscount: { ...(config.emailDiscount || {}), enabled: on } });
  }
  function toggleBdCollect(on) {
    const next = { ...config, birthdayDiscount: { ...(config.birthdayDiscount || {}), enabled: on } };
    if (!on) {
      const off = (k) => ({ ...(bdWays[k] || {}), enabled: false });
      next.birthdayCapture = { ...bdWays, popup: off('popup'), postOrder: off('postOrder'), productPage: off('productPage'), banner: off('banner') };
    }
    saveTab('birthday', next);
  }

  useEffect(() => { setTab(initialTab()); }, []);

  useEffect(() => {
    if (!shop) return;
    let cancelled = false;

    // Silently trade the current App Bridge session token for a fresh offline
    // Admin API token (OAuth Token Exchange). Picks up newly-added scopes
    // (write_discounts) without a re-install. Best-effort — failure is fine,
    // the reconnect banner on Settings is the fallback.
    apiSend('/api/auth/refresh-token', 'POST', {}).catch(() => {});

    apiGet(`/api/discounts/${encodeURIComponent(shop)}/config`)
      .then((data) => {
        if (cancelled) return;
        const loaded = data?.config || data || {};
        setConfig(loaded);
        setBaseCfg(loaded);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || 'Failed to load discounts');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shop]);

  // Fetch popup accentColor + bgColor for the live preview. Best-effort — falls back
  // to defaults if the request fails or the admin is not yet connected.
  useEffect(() => {
    if (!shop) return;
    let cancelled = false;
    apiGet(`/api/profiles/${encodeURIComponent(shop)}/popup`)
      .then((data) => {
        if (cancelled) return;
        const p = data?.popup || {};
        const mp = data?.mobilePopup || {};
        const hexFields = ['accentColor', 'bgColor', 'textColor'];
        const mDiffers = hexFields.some((k) => {
          const pv = /^#[0-9a-fA-F]{6}$/.test(p[k] || '') ? p[k] : null;
          const mv = /^#[0-9a-fA-F]{6}$/.test(mp[k] || '') ? mp[k] : null;
          return pv !== mv;
        }) || (['buttonTextColor', 'textMode'].some((k) => (p[k] || '') !== (mp[k] || '')));
        setPreviewColors({
          accentColor: /^#[0-9a-fA-F]{6}$/.test(p.accentColor || '') ? p.accentColor : '#4f46e5',
          bgColor: /^#[0-9a-fA-F]{6}$/.test(p.bgColor || '') ? p.bgColor : '#ffffff',
          textColor: /^#[0-9a-fA-F]{6}$/.test(p.textColor || '') ? p.textColor : '',
          buttonTextColor: ['auto', 'white', 'dark'].includes(p.buttonTextColor) ? p.buttonTextColor : 'auto',
          textMode: ['custom', 'auto', 'white', 'dark'].includes(p.textMode) ? p.textMode : 'custom',
          styleId: p.styleId || 'classic',
          _mobileDiverges: mDiffers,
        });
        setBasePreview(null); // the loaded colours are the baseline (null = whatever is on screen now)
      })
      .catch(() => {}); // silent — preview uses defaults
    return () => { cancelled = true; };
  }, [shop]);

  function updateRule(key, patch) {
    setConfig((c) => ({ ...c, [key]: { ...(c[key] || {}), ...patch } }));
  }

  // Each tab saves only its own settings (the backend leaves keys it is not sent untouched).
  async function saveTab(which, next = config) {
    setSaving(true);
    setError('');
    setSuccess(false);
    setSavedTab(which);
    try {
      const res = await apiSend(
        `/api/discounts/${encodeURIComponent(shop)}/config`,
        'PATCH',
        tabPayload(next, which)
      );
      const fresh = res?.config || null;
      // Keep the other tab's unsaved edits on screen: take only this tab's keys from the server copy.
      const keys = TAB_KEYS[which];
      const mine = pickKeys(fresh || next, keys);
      setConfig((c) => ({ ...c, ...mine }));
      setBaseCfg((b) => ({ ...(b || {}), ...mine }));
      if (which === 'popup' && Object.keys(coloursPatch).length > 0) {
        try {
          await apiSend(`/api/profiles/${encodeURIComponent(shop)}/popup`, 'PATCH', {
            ...coloursPatch, mobilePopup: coloursPatch,
          });
          setColoursPatch({});
          setBasePreview(null);
        } catch {
          setError('Discount settings saved. Colours failed to save — try again.');
          return;
        }
      }
      setSuccess(true);
    } catch (e) {
      setError(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  function discardTab(which) {
    if (!baseCfg) return;
    setConfig((c) => ({ ...c, ...pickKeys(baseCfg, TAB_KEYS[which], true) }));
    if (which === 'popup' && Object.keys(coloursPatch).length > 0) {
      if (basePreview) setPreviewColors(basePreview);
      setColoursPatch({});
      setBasePreview(null);
    }
    setSuccess(false);
    setError('');
  }

  function changeTab(next) {
    setTab(next);
    setSuccess(false);
    if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
      try {
        const u = new URL(window.location.href);
        u.searchParams.set('tab', next);
        window.history.replaceState(null, '', u.toString());
      } catch (e) { /* keep the tab even if the URL can't change */ }
    }
  }

  const dirtyPopup = tabDirty(config, baseCfg, 'popup') || Object.keys(coloursPatch).length > 0;
  const dirtyBirthday = tabDirty(config, baseCfg, 'birthday');
  const TAB_DIRTY = { popup: dirtyPopup, birthday: dirtyBirthday };

  const headline = config.offerHeadline || '';

  // ── The popup's discount ──
  const popStep = popRow === 'words' ? wordingTab : 0;
  const pc = config.popupCopy || {};
  const setPc = (patch) => setConfig((c) => ({ ...c, popupCopy: { ...(c.popupCopy || {}), ...patch } }));
  const bdStepOn = !!bdWays.popup?.enabled;
  const stepSet = (i) => STEP_FIELDS[i].some((k) => (pc[k] || '').trim());
  const Say = (key, label, placeholder, hint) => <Words label={label} placeholder={placeholder} hint={hint} value={pc[key]} max={PC_MAX[key]} onChange={(v) => setPc({ [key]: v })} />;

  const styleId = previewColors.styleId || 'classic';
  const coloursDisabled = ['flash_sale', 'story_card'].includes(styleId);
  const bgDisabled = coloursDisabled || styleId === 'top_bar';
  function setColour(key, val) {
    setBasePreview((b) => b || previewColors); // first change: remember the colours for Discard
    setPreviewColors((p) => ({ ...p, [key]: val }));
    setColoursPatch((p) => ({ ...p, [key]: val }));
  }

  // Phase 100: unlock your price on product pages.
  const un = config.unlock || {};
  const unOn = un.enabled !== false;
  const setUn = (patch) => setConfig((c) => ({ ...c, unlock: { ...(c.unlock || {}), ...patch } }));
  const unPct = Math.max(
    config.emailDiscount?.enabled ? Number(config.emailDiscount.percentage) || 0 : 0,
    config.pushDiscount?.enabled ? Number(config.pushDiscount.percentage) || 0 : 0,
  );
  const was = 1499;

  // ── The birthday gift ──
  const gift = config.birthdayDiscount || {};
  const setGift = (patch) => setConfig((c) => ({ ...c, birthdayDiscount: { ...(c.birthdayDiscount || {}), ...patch } }));
  const setWay = (way, patch) => setConfig((c) => ({
    ...c, birthdayCapture: { ...(c.birthdayCapture || {}), [way]: { ...(c.birthdayCapture?.[way] || {}), ...patch } },
  }));
  const setWayCopy = (way, patch) => setConfig((c) => {
    const w = c.birthdayCapture?.[way] || {};
    return { ...c, birthdayCapture: { ...(c.birthdayCapture || {}), [way]: { ...w, copy: { ...(w.copy || {}), ...patch } } } };
  });
  const giftPct = gift.percentage ?? 15;
  const giftLead = gift.leadDays ?? 3;
  const giftDays = gift.expiryDays ?? 7;
  const po = bdWays.postOrder || {};
  const pp = bdWays.productPage || {};
  const bn = bdWays.banner || {};
  const poColours = resolvePostOrderColors({ accentColor: po.accentColor || '', bgColor: po.bgColor || '', buttonTextMode: po.buttonTextMode || 'auto', textMode: po.textMode || 'auto' });
  const ppColours = resolveProductBoxColors({ accentColor: pp.accentColor || '', bgColor: pp.bgColor || '', buttonTextMode: pp.buttonTextMode || 'auto', textMode: pp.textMode || 'auto' });
  const days = (n) => `${n} day${Number(n) === 1 ? '' : 's'}`;
  const bdShown = bdWays[bdRow]?.enabled ? bdRow : ['popup', 'postOrder', 'productPage', 'banner'].find((w) => bdWays[w]?.enabled) || 'popup';

  /** Words or Colours of one way of asking, with a reset while something was written. */
  const twoViews = (view, setView, reset, set) => (
    <div className="ds-t">
      <Seg label="What to change" value={view} list={[[0, 'Words'], [1, 'Colours']]} onChange={setView} />
      {set && view === 0 ? <button type="button" className="lo-a" onClick={reset}>Reset wording</button> : null}
    </div>
  );
  const wordsOf = (way, list) => (
    <div className="lo-g ds-wg">
      {list.map(([key, label, max, placeholder, hint]) => (
        <Words key={key} label={label} max={max} placeholder={placeholder} hint={hint} value={bdWays[way]?.copy?.[key]} onChange={(v) => setWayCopy(way, { [key]: v })} />
      ))}
    </div>
  );
  const isSet = (way) => Object.values(bdWays[way]?.copy || {}).some((v) => String(v || '').trim());
  const clear = (way) => setWayCopy(way, Object.fromEntries(Object.keys(bdWays[way]?.copy || {}).map((k) => [k, ''])));
  const coloursOf = (way, resolved, bgLabel, none) => (<>
    <Colours label="Accent colour" list={PO_ACCENT_SWATCHES} value={bdWays[way]?.accentColor || ''} onPick={(v) => setWay(way, { accentColor: v })} />
    <Tone label="Button text" value={bdWays[way]?.buttonTextMode} onPick={(v) => setWay(way, { buttonTextMode: v })} />
    {resolved?.lowBtnContrast ? <p className="ds-w">{LOW}</p> : null}
    <Colours label={bgLabel} list={PO_BG_PRESETS} none={none} value={bdWays[way]?.bgColor || ''} onPick={(v) => setWay(way, { bgColor: v })} />
    <Tone label="Text colour" value={bdWays[way]?.textMode} onPick={(v) => setWay(way, { textMode: v })} />
    {resolved?.lowTextContrast ? <p className="ds-w">Low contrast: the text is hard to read on this background.</p> : null}
  </>);
  const themeEditorUrl = addProductBlockUrl(config._shop || shop || '', 'birthday-product');

  // ── The dark side ──
  const store = String(shop || '').split('.')[0];
  const product = <div className="ds-nm">Example product<span>{fmt(was)}</span></div>;
  const popupSeen = popRow === 'unlock' && unOn ? (
    <Shop store={store}>
      {product}
      <div className="ds-by">Add to cart</div>
      {unPct > 0 ? (
        <div className="ds-ul" aria-label="Preview">
          <div><s>{fmt(was)}</s> <b>{fmt(Math.round(was * (100 - unPct) / 100))}</b><small>{un.headline || 'Your special price is waiting'}</small></div>
          <span>Unlock this price</span>
        </div>
      ) : null}
    </Shop>
  ) : (
    <Shop store={store} over={popRow === 'colours' ? <PopupColours colours={previewColors} /> : <PopupStep step={popStep} config={config} colours={previewColors} />} />
  );
  const birthdaySeen = {
    popup: () => <Shop store={store} over={<PopupStep step={3} config={config} colours={previewColors} />} />,
    postOrder: () => (<>
      <Places label="What they see" value={poPreviewState} list={[[0, 'The ask'], [1, 'Missing date'], [2, 'After saving']]} onChange={setPoPreviewState} />
      <Shop store={store} page={<AfterOrder po={po} gift={gift} state={poPreviewState} />} />
    </>),
    productPage: () => (<>
      <Places label="What they see" value={ppPreviewState} list={[[-1, 'Closed'], [0, 'Ask'], [1, 'Email error'], [2, 'Date error'], [3, 'After saving']]} onChange={setPpPreviewState} />
      <Shop store={store}>
        {product}
        <div className="ds-by">Buy it now</div>
        <div className="ds-bx"><ProductBox pp={pp} gift={gift} state={ppPreviewState} /></div>
      </Shop>
    </>),
    banner: () => (<>
      <Places label="Where they see it" value={barAt} list={[['phone', 'Phone'], ['desktop', 'Desktop']]} onChange={setBarAt} />
      <Shop store={store} wide={barAt === 'desktop'} bar={<BannerPreview banner={bn} pct={giftPct} desktop={barAt === 'desktop'} />} />
    </>),
  };

  const isOn = whatIsOn(config, offers);
  const frame = {
    title: 'Discounts',
    tabs: TABS.map((t) => ({
      id: t.key, icon: t.icon, tone: t.tone, count: isOn[t.key] ? ' On' : null,
      name: TAB_DIRTY[t.key] ? <>{t.label}<i className="ds-un" role="img" aria-label=" not saved" title="Not saved" /></> : t.label,
    })),
    tab,
    onTab: changeTab,
  };
  const css = <InlineStyle css={PARTS_CSS + CSS} />;

  const settings = tab === 'popup' || tab === 'birthday';
  return (
    <>
      {css}
      {settings && (loading || !baseCfg && error) ? (
        <Page {...frame} note={error ? <Note bad>{error}</Note> : null}>{loading ? <Loading label="Loading your discounts" /> : <Empty title="Your discounts did not load" />}</Page>
      ) : settings ? (
        <Page
          {...frame}
          right={tab === 'popup'
            ? <span className="lo-on" id="pop-offer-title">Give a discount<Switch on={popOn} label="Give a discount in the popup" data-testid="pop-switch" disabled={saving} onChange={togglePopOffer} /></span>
            : <span className="lo-on" id="bd-collect-title">Send a birthday gift<Switch on={bdCollectOn} label="Send a birthday gift" data-testid="bd-collect-switch" disabled={saving} onChange={toggleBdCollect} /></span>}
          side={<Side auto>{tab === 'popup' ? popupSeen : birthdaySeen[bdShown]()}</Side>}
        >
          <div className="ds-p" role="tabpanel" id="disc-panel-popup" aria-label="Popup offer" hidden={tab !== 'popup'}>
            {popOn ? (
              <ul className="ds-l" data-testid="pop-ways">
                {DISCOUNT_ITEMS.map((item) => {
                  const d = config[item.key] || {};
                  const pctValue = d.percentage ?? item.defaults.percentage;
                  const pct = clampPct(pctValue, item.defaults.percentage);
                  const set = (patch) => updateRule(item.key, patch);
                  return (
                    <Fold key={item.key} id={item.key} data-testid={`pop-way-${item.key}`} icon={item.icon} tone={item.tone} name={item.label}
                      value={d.enabled ? `${pct}% off for ${days(d.expiryDays || item.defaults.expiryDays)}` : ''}
                      open={popRow} onOpen={setPopRow} on={!!d.enabled} onSwitch={(on) => set({ enabled: on })}>
                      <div className="lo-g">
                        <Num label="Discount" unit="%" min="1" max="100" step="1" value={pctValue}
                          onChange={(e) => set({ percentage: e.target.value === '' ? '' : Number(e.target.value) })}
                          onBlur={() => set({ percentage: clampPct(pctValue, item.defaults.percentage) })} />
                        <Num label="Expires after" unit="days" min="1" max="365" value={d.expiryDays || item.defaults.expiryDays} onChange={(e) => set({ expiryDays: Number(e.target.value) })} />
                        <Field label="Code starts with" hint="Each shopper gets their own code. It works once.">
                          <input className="lo-i" type="text" maxLength="10" value={d.prefix || ''} onChange={(e) => set({ prefix: e.target.value.toUpperCase() })} />
                        </Field>
                      </div>
                      <Words label="Offer text" value={d.offerText} max={OFFER_TEXT_MAX} placeholder={item.autoText(pct)} onChange={(v) => set({ offerText: v })} />
                    </Fold>
                  );
                })}
              </ul>
            ) : null}
            <ul className="ds-l">
              {popOn || bdStepOn ? (<>
                <Fold id="words" icon="words" tone="back" name="Popup words" value={STEPS.some(([i]) => stepSet(i)) || (headline && headline !== HEADLINE) ? 'Your own' : 'Ready-made'} open={popRow} onOpen={setPopRow}>
                  <div className="ds-t ds-s4">
                    <Seg label="Popup step" value={wordingTab} onChange={setWordingTab}
                      list={STEPS.map(([i, name]) => [i, stepSet(i) && i !== wordingTab ? <>{name}<i className="ds-own" role="img" aria-label=" your own words" title="Your own words" /></> : name])} />
                    {stepSet(wordingTab) ? <button type="button" className="lo-a" onClick={() => setPc(Object.fromEntries(STEP_FIELDS[wordingTab].map((k) => [k, ''])))}>Reset this step</button> : null}
                  </div>
                  {wordingTab === 0 ? (<>
                    <Words label="Heading" value={headline} max={HEADLINE_MAX} placeholder={HEADLINE}
                      hint="Shown on the desktop popup (Classic, split layout). Phones and other styles use the fields below."
                      onChange={(v) => setConfig((c) => ({ ...c, offerHeadline: v }))} />
                    <div className="lo-g">
                      {Say('emailPlaceholder', 'Email field', 'Your email')}
                      {Say('captureButton', 'Button for an email only', 'Get my offer')}
                    </div>
                  </>) : null}
                  {wordingTab === 1 ? <div className="lo-g">{Say('subscribedTitle', 'Title', 'Subscribed!')}{Say('subscribedSub', 'Text', 'Getting your discount...')}</div> : null}
                  {wordingTab === 2 ? <div className="lo-g">{Say('unlockedTitle', 'Title', '15% OFF Unlocked!', '{pct} is the discount')}{Say('unlockedSub', 'Text', 'Expires in 7 days', '{days} is how long the code works')}</div> : null}
                  {wordingTab === 3 ? (<>
                    {bdStepOn ? null : <p className="ds-w">This step is off. <button type="button" className="lo-a" onClick={() => changeTab('birthday')}>Turn it on in Birthday gift</button></p>}
                    {Say('bdSub', 'Text', 'Tell us your birthday. We will send your personal code {days} days before.', '{days} is how many days before the birthday')}
                    <div className="lo-g ds-wg">
                      {Say('bdButton', 'Button', 'Send me my gift')}
                      {Say('bdSkip', 'Skip link', 'No thanks')}
                      {Say('bdOkTitle', 'Title after saving', "You're all set")}
                      {Say('bdOkSub', 'Text after saving', "We'll send your gift code {days} days before your birthday.")}
                    </div>
                  </>) : null}
                </Fold>
                <Fold id="colours" icon="colours" tone="offer" name="Popup colours" open={popRow} onOpen={setPopRow}
                  value={<span className="ds-dots"><i style={{ background: previewColors.accentColor }} /><i style={{ background: previewColors.bgColor }} /></span>}>
                  {coloursDisabled ? <p className="ds-w">Colours are not available for this popup style.</p> : null}
                  <Colours label={styleId === 'top_bar' ? 'Bar colour' : 'Accent colour'} list={named(ACCENT_SWATCHES)} value={previewColors.accentColor} disabled={coloursDisabled} onPick={(v) => setColour('accentColor', v)} />
                  <Tone label="Button text" value={previewColors.buttonTextColor} disabled={coloursDisabled} onPick={(v) => setColour('buttonTextColor', v)} />
                  <Colours label="Popup background" list={named(BG_SWATCHES)} value={previewColors.bgColor} disabled={bgDisabled} onPick={(v) => setColour('bgColor', v)} />
                  <Tone custom label="Popup text" value={previewColors.textMode || 'custom'} disabled={coloursDisabled} onPick={(v) => setColour('textMode', v)} />
                  {(previewColors.textMode || 'custom') === 'custom' && !coloursDisabled ? <Group label="Your text colour"><Hex label="Text colour" value={previewColors.textColor} onPick={(v) => setColour('textColor', v)} /></Group> : null}
                  {previewColors._mobileDiverges && !coloursDisabled ? <p className="ds-w">Phones use other colours now (Popup page, Mobile). A change here is for both.</p> : null}
                </Fold>
              </>) : null}
              <Fold id="whatsapp" icon="wa" tone="done" name="Ask for a WhatsApp number" label="Collect WhatsApp number in the popup" say={whatsappCaptureHelp(wa.data)} open={popRow} onOpen={setPopRow}
                on={!!config.whatsappCapture?.enabled} onSwitch={(on) => setConfig((c) => ({ ...c, whatsappCapture: { ...(c.whatsappCapture || {}), enabled: on } }))} />
              <Fold id="unlock" icon="lock" tone="offer" name="Unlock price on product pages" label="Unlock your price on product pages" open={popRow} onOpen={setPopRow}
                value={unOn ? (unPct > 0 ? `${unPct}% off` : 'Needs a popup discount') : ''} on={unOn} onSwitch={(on) => setUn({ enabled: on })}>
                {unPct > 0 ? null : <p className="ds-w">Shows once an email or notification discount is on.</p>}
                {unPct > 0 && !config.emailDiscount?.enabled ? <p className="ds-w">Turn on the email discount too: iPhone, Instagram and Facebook often can’t show notifications.</p> : null}
                <Words label="Line under the price" value={un.headline} max={UNLOCK_HEADLINE_MAX} placeholder="Your special price is waiting" onChange={(v) => setUn({ headline: v })} />
                <div className="ds-sw">
                  <span>Add it on top of my offers<small>Off: shoppers get whichever discount is bigger</small></span>
                  <Switch on={un.stackWithOffers !== false} label="Add the unlock discount on top of my offers" onChange={(on) => setUn({ stackWithOffers: on })} />
                </div>
              </Fold>
            </ul>
            <SaveBar dirty={dirtyPopup} saving={saving} success={success && savedTab === 'popup'} error={savedTab === 'popup' ? error : ''} onSave={() => saveTab('popup')} onDiscard={() => discardTab('popup')} />
          </div>

          <div className="ds-p" role="tabpanel" id="disc-panel-birthday" aria-label="Birthday gift" hidden={tab !== 'birthday'}>
            {bdCollectOn ? (<>
              <ul className="ds-l">
                <Fold id="gift" data-testid="bd-gift-card" icon="gift" tone="offer" name="The gift" value={`${giftPct}% off, ${days(giftLead)} before`} open={bdRow} onOpen={setBdRow}>
                  <div className="lo-g">
                    <Num label="Discount" unit="%" min={0} max={100} value={giftPct} onChange={(e) => setGift({ percentage: e.target.value })} />
                    <Num label="Sent before the birthday" unit="days" min={0} max={7} value={giftLead} onChange={(e) => setGift({ leadDays: e.target.value })} />
                    <Num label="Expires after" unit="days" min={1} max={30} value={giftDays} onChange={(e) => setGift({ expiryDays: e.target.value })} />
                    <Field label="Code starts with"><input className="lo-i" type="text" maxLength={10} value={gift.prefix ?? 'BDAY'} onChange={(e) => setGift({ prefix: e.target.value })} /></Field>
                  </div>
                  <Words label="Heading of the birthday step" value={gift.offerText} max={OFFER_TEXT_MAX} placeholder="Get a birthday gift" onChange={(v) => setGift({ offerText: v })} />
                  <Words label="Privacy line under every birthday form" value={gift.consentText} max={200} placeholder="We'll use your birthday only to send you a birthday offer." onChange={(v) => setGift({ consentText: v })} />
                </Fold>
              </ul>
              {bdAnyWay ? <h2 className="ds-h">Where shoppers tell you their birthday</h2> : <h2 className="ds-h ds-w" data-testid="bd-no-way">Turn on at least one place where shoppers tell you their birthday</h2>}
              <ul className="ds-l" data-testid="bd-ways">
                <Fold id="popup" icon="push" tone="look" name="Entry popup" value={bdStepOn ? 'After they sign up' : ''} open={bdRow} onOpen={setBdRow} on={bdStepOn} onSwitch={(on) => setWay('popup', { enabled: on })}>
                  <div data-testid="bd-popup-details" className="ds-t">
                    <span>The popup asks “When is your birthday?”, day and month only.</span>
                    <Button kind="l" small onClick={() => { changeTab('popup'); setPopRow('words'); setWordingTab(3); }}>Edit the birthday step</Button>
                  </div>
                </Fold>
                <Fold id="postOrder" icon="done" tone="done" name="After the first COD order" value={po.enabled ? 'On “Order placed”' : ''} open={bdRow} onOpen={setBdRow} on={!!po.enabled} onSwitch={(on) => setWay('postOrder', { enabled: on })}>
                  {twoViews(poView, setPoView, () => clear('postOrder'), isSet('postOrder'))}
                  {poView === 0 ? wordsOf('postOrder', [
                    ['pitch', 'Question', 120, 'One more thing — Share your birthday for ' + giftPct + '% off on the day.', '{pct} is the discount'],
                    ['button', 'Save button', 30, 'Save my birthday'],
                    ['skip', 'Skip link', 30, 'No thanks'],
                    ['saved', 'After saving', 80, "Birthday saved! We'll send your " + giftPct + '% off code ' + giftLead + ' days before.'],
                    ['error', 'Date missing', 60, 'Please pick a month and day.'],
                  ]) : coloursOf('postOrder', poColours, 'Block background', 'None')}
                </Fold>
                <Fold id="productPage" icon="cart" tone="cart" name="Product page box" value={pp.enabled ? 'Under Buy it now' : ''} chip={<span className="lo-ch is-tap">New</span>} open={bdRow} onOpen={setBdRow} on={!!pp.enabled} onSwitch={(on) => setWay('productPage', { enabled: on })}>
                  <div className="ds-sw ds-ad">
                    <span>Add the box to your product page<small>Your theme editor opens. Put the Birthday box under Buy it now and save. On Horizon themes it goes inside Main product.</small></span>
                    {themeEditorUrl ? <Button kind="l" small href={themeEditorUrl}>Add to product page</Button> : null}
                  </div>
                  {twoViews(ppView, setPpView, () => clear('productPage'), isSet('productPage'))}
                  {ppView === 0 ? wordsOf('productPage', [
                    ['unlockTitle', 'Title while closed', 60, 'Unlock {pct}% off your birthday gift', '{pct} is the discount'],
                    ['openButton', 'Open button', 30, 'Open my gift'],
                    ['heading', 'Heading', 60, 'Get {pct}% off on your birthday'],
                    ['sub', 'Text', 120, "Tell us your birthday and we'll email you a gift {days} days before.", '{days} is how many days before'],
                    ['emailPlaceholder', 'Email field', 40, 'Your email'],
                    ['consent', 'Tick box', 80, 'Email me my birthday offer'],
                    ['button', 'Save button', 30, 'Save my birthday'],
                    ['skip', 'Skip link', 30, 'No thanks'],
                    ['saved', 'After saving', 80, 'Thanks! Your gift will arrive before your birthday.'],
                    ['error', 'Date missing', 60, 'Please select a month and day.'],
                    ['emailError', 'Email wrong', 60, 'Enter a valid email and tick the box.'],
                  ]) : coloursOf('productPage', ppColours, 'Box background', 'White')}
                </Fold>
                <Fold id="banner" icon="bar" tone="back" name="Top announcement banner" value={bn.enabled ? 'On top of every page' : ''} open={bdRow} onOpen={setBdRow} on={!!bn.enabled} onSwitch={(on) => setWay('banner', { enabled: on })}>
                  <Words label="Banner text" value={bn.text} max={120} placeholder={`Tell us your birthday and get ${giftPct}% off everything`} onChange={(v) => setWay('banner', { text: v })} />
                  <div className="lo-g">
                    <Field label="Button"><input className="lo-i" type="text" maxLength={40} value={bn.buttonText || 'Get my gift'} onChange={(e) => setWay('banner', { buttonText: e.target.value })} /></Field>
                    <Num label="Once closed, stays away for" unit="days" min={1} max={30} value={bn.dismissDays ?? 7} onChange={(e) => setWay('banner', { dismissDays: e.target.value })} />
                  </div>
                  <Colours label="Background" list={BN_PRESETS} value={/^#[0-9a-fA-F]{6}$/.test(bn.bgColor || '') ? bn.bgColor : '#3730A3'} onPick={(v) => setWay('banner', { bgColor: v })} />
                  <Tone label="Text colour" value={bn.textColor} onPick={(v) => setWay('banner', { textColor: v })} />
                  {resolveBannerColors(bn).lowContrast ? <p className="ds-w">Low contrast: the text is hard to read on this background.</p> : null}
                  <div className="ds-sw"><span>A light sweeps over the banner</span><Switch on={bn.highlight !== false} label="A light sweeps over the banner" onChange={(on) => setWay('banner', { highlight: on })} /></div>
                </Fold>
                <Fold id="signin" icon="people" name="Sign-in and registration form" locked off chip={<span className="lo-ch">Needs customer accounts</span>} on={false} onSwitch={() => {}} />
              </ul>
            </>) : (
              <Empty title="Birthday gift is off">Turn it on to ask shoppers for their birthday and send each one a discount code a few days before.</Empty>
            )}
            <SaveBar dirty={dirtyBirthday} saving={saving} success={success && savedTab === 'birthday'} error={savedTab === 'birthday' ? error : ''} onSave={() => saveTab('birthday')} onDiscard={() => discardTab('birthday')} />
          </div>
        </Page>
      ) : null}

      {/* Upsell offers save by themselves and stay in the page, so an open offer survives a look at another tab. */}
      <div role="tabpanel" id="disc-panel-tiers" aria-label="Upsell offers" hidden={tab !== 'tiers'}>
        <Offers shopDomain={shop} frame={frame} onOffers={setOffers} />
      </div>
      {tab === 'prices' ? <div role="tabpanel" id="disc-panel-prices" aria-label="Price editor"><PriceEditor shopDomain={shop} frame={frame} /></div> : null}
    </>
  );
}

const CSS = `
.ds-dots{display:inline-flex;gap:5px;vertical-align:middle}.ds-dots i{width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(28,25,23,.16)}
.ds-ul{display:flex;align-items:center;gap:10px;padding:12px 14px;border:1.5px solid #e5e7eb;border-radius:12px;background:#f9fafb;font-size:15px;color:#111827}.ds-ul>div{flex:1}.ds-ul s{color:#6b7280}.ds-ul small{display:block;margin-top:2px;font-size:12px;line-height:16px;color:#6b7280}.ds-ul>span{padding:8px 12px;border-radius:8px;background:#303030;color:#fff;font-size:13px;font-weight:700;white-space:nowrap}
.ds-bx{zoom:1.22;margin-top:4px}
.ds-s4{flex-wrap:wrap;container-type:inline-size}
@container (max-width:490px){.ds-s4 .lo-seg{display:grid;grid-template-columns:1fr 1fr;width:100%;border-radius:18px}.ds-s4 .lo-seg button{text-align:center}}
@media (max-width:759px){.ds-ad{flex-wrap:wrap}}
`;

export { buildPayload, tabPayload, tabDirty, pickKeys, TAB_KEYS, TABS };
