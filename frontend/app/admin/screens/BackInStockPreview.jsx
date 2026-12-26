'use client';

import InlineStyle from '../../components/InlineStyle';
import { useState } from 'react';
import { Places } from '../look';
import { SAMPLE_PRODUCT } from './StickyCartPreview';
import { States } from './widgetParts';

// Mirrors backend/utils/restock.js TEXT_DEFAULTS / TEXT_MAX and the storefront look (ccf-restock.js).
export const RESTOCK_TEXT_DEFAULTS = {
  boxTitle: 'Sorry, {size} is sold out',
  boxText: 'Get a message the moment it’s back.',
  buttonText: 'Notify me',
  emailPlaceholder: 'Your email',
  successText: 'Done! We’ll tell you when {size} is back.',
  pushTitle: '{product} is back in stock 🎉',
  pushBody: 'Good news! {size} is available again. Tap to grab it before it sells out.',
  emailSubject: '{product} is back in stock',
  emailBody: 'Good news! {product} ({size}) is available again. Grab it before it sells out.',
  whatsappPlaceholder: 'WhatsApp number',
  whatsappHint: 'Fastest · we message you the moment it’s back',
  emailHint: 'We email you within {time} of the restock',
  whatsappMessage: 'Hi! Good news — {product} ({size}) is back in stock. Get it here before it sells out: {link}',
  meterLabel: 'Alert priority',
  partialText: 'Done! Add {next} too to reach 100%.',
  triggerText: 'Notify me when it’s back',
  chanceLabel: 'Your chance to be notified',
};
export const RESTOCK_TEXT_MAX = {
  boxTitle: 60, boxText: 90, buttonText: 30, emailPlaceholder: 40, successText: 90,
  pushTitle: 65, pushBody: 160, emailSubject: 90, emailBody: 400,
  whatsappPlaceholder: 40, whatsappHint: 80, emailHint: 80, whatsappMessage: 300,
  meterLabel: 40, partialText: 90, triggerText: 40, chanceLabel: 50,
};
/** WhatsApp share of the priority bar (0–100, default 80); email gets the rest. */
export function whatsappPercent(v) {
  const n = Math.round(Number(v));
  return v === '' || v == null || !Number.isFinite(n) ? 80 : Math.min(100, Math.max(0, n));
}
// Mirrors backend EMAIL_DELAYS / delayLabel.
export const EMAIL_DELAYS = [[0, 'Right away'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [720, '12 hours']];
export function delayLabel(minutes) {
  const m = EMAIL_DELAYS.some(([v]) => v === Number(minutes)) ? Number(minutes) : 60;
  if (m === 0) return 'a few minutes';
  if (m < 60) return `${m} minutes`;
  return m === 60 ? '1 hour' : `${m / 60} hours`;
}
export const SAMPLE = { product: 'Cotton Kurta', size: 'M', price: '₹1,299' };
// Price drop: mirrors backend/utils/priceDrop.js TEXT_DEFAULTS / TEXT_MAX.
export const PRICE_TEXT_DEFAULTS = {
  triggerText: 'Notify me if the price drops',
  boxTitle: 'Now {price}',
  chanceLabel: 'Your chance to be notified',
  boxText: 'We’ll tell you the moment it gets cheaper.',
  buttonText: 'Notify me',
  emailPlaceholder: 'Your email',
  whatsappPlaceholder: 'WhatsApp number',
  whatsappHint: 'Fastest · we message you the moment the price drops',
  emailHint: 'We email you when the price drops',
  partialText: 'Done! Add {next} too to reach 100%.',
  successText: 'Done! We’ll tell you when the price drops.',
  pushTitle: 'Price drop! {product} is now {price}',
  pushBody: 'Was {oldPrice}, now {price}. Grab it before the sale ends.',
  emailSubject: '{product} is now {price}',
  emailBody: 'Good news! {product} dropped from {oldPrice} to {price}. Grab it before the sale ends.',
  whatsappMessage: 'Hi! Good news — {product} is now {price} (was {oldPrice}). Get it here: {link}',
};
export const PRICE_TEXT_MAX = {
  triggerText: 40, boxTitle: 60, chanceLabel: 50, boxText: 90, buttonText: 30, emailPlaceholder: 40,
  whatsappPlaceholder: 40, whatsappHint: 80, emailHint: 80, partialText: 90, successText: 90,
  pushTitle: 65, pushBody: 160, emailSubject: 90, emailBody: 400, whatsappMessage: 300,
};
export const PRICE_SAMPLE = { before: '₹1,499', after: '₹1,199' };

/** Saved text (or the default when empty) with {product} / {size} filled from the sample. */
export function restockText(texts, key, sample = SAMPLE, extra = {}, defaults = RESTOCK_TEXT_DEFAULTS) {
  const raw = texts && texts[key] != null && String(texts[key]).trim() ? texts[key] : defaults[key];
  return String(raw)
    .replace(/\{product\}/g, sample.product)
    .replace(/\{size\}/g, sample.size)
    .replace(/\{time\}/g, extra.time || '1 hour')
    .replace(/\{link\}/g, extra.link || 'your-store.com/products/cotton-kurta')
    .replace(/\{next\}/g, extra.next || 'email')
    .replace(/\{percent\}/g, extra.percent != null ? String(extra.percent) : '80')
    .replace(/\{price\}/g, extra.price || PRICE_SAMPLE.after)
    .replace(/\{oldPrice\}/g, extra.oldPrice || PRICE_SAMPLE.before);
}
export function restockRadius(v) {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n)) return '8px';
  return n >= 24 ? '999px' : `${Math.max(0, Math.round(n))}px`;
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

const CHAT = <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z" />;
const MAIL = <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>;
function Icon({ children, size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  );
}

/** Box states the preview can show: the button, the open panel, and what each sign-up gives. */
export function boxViews(channels, waPct) {
  const ch = channels || {};
  if (ch.whatsapp && ch.email) {
    return [['closed', 'Button'], ['form', 'Opened'], ['wa', `WhatsApp ${waPct}%`], ['em', `Email ${100 - waPct}%`], ['done', 'Both 100%']];
  }
  return [['closed', 'Button'], ['form', 'Opened'], ['done', 'Done']];
}

/** The store's own product, and prices in its currency; the drawn sample until it has one. */
export function sampleOf(product, money) {
  const price = product && product.price ? product.price : 0;
  const rs = (n, sample) => (money ? money(n) : sample);
  return {
    ...SAMPLE,
    product: product ? product.title : SAMPLE.product,
    price: rs(price || 1299, SAMPLE.price),
    before: rs(price || 1499, PRICE_SAMPLE.before),
    after: rs(price ? Math.round(price * 0.8) : 1199, PRICE_SAMPLE.after),
  };
}

/** The words of one message as the shopper gets it: way = push | whatsapp | email. */
export function alertWords(kind, settings, way, sample) {
  const D = kind === 'price' ? PRICE_TEXT_DEFAULTS : RESTOCK_TEXT_DEFAULTS;
  const t = (k) => restockText(settings.texts, k, sample, { price: sample.after, oldPrice: sample.before }, D);
  if (way === 'whatsapp') return { title: '', body: t('whatsappMessage') };
  return way === 'email' ? { title: t('emailSubject'), body: t('emailBody') } : { title: t('pushTitle'), body: t('pushBody') };
}

function Ring({ pct }) {
  const R = 22;
  const C = 2 * Math.PI * R;
  return (
    <span className="bp-ring" role="img" aria-label={`${pct}%`}>
      <svg width="50" height="50" viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r={R} fill="none" stroke="#F1F1EF" strokeWidth="5" />
        <circle cx="28" cy="28" r={R} fill="none" stroke="#16A34A" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={C.toFixed(1)} strokeDashoffset={(C * (1 - pct / 100)).toFixed(1)} transform="rotate(-90 28 28)" style={{ transition: 'stroke-dashoffset .6s' }} />
      </svg>
      <span className="bp-ringpct">{pct}%</span>
    </span>
  );
}

function Bell() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

/**
 * Live, view-only preview for the dark side: the "Notify me" box on the store's product page. `highlight.key`
 * outlines the part the field being edited changes; `boxView` is the state shown (boxViews above).
 */
export default function BackInStockPreview({ product = null, kind = 'restock', settings, shopName = 'Your store', money, highlight = null, boxView: boxViewProp, onBoxViewChange }) {
  // Phase 139: the store's own product name and photo (the sizes stay the sample's).
  const SAMPLE = sampleOf(product, money);
  const pic = (w) => (product ? `${product.image}${product.image.indexOf('?') === -1 ? '?' : '&'}width=${w}` : SAMPLE_PRODUCT.image);
  const thumb = <img className="bp-thumb" src={pic(120)} alt="" />;
  const [ownView, setOwnView] = useState('form');
  const boxView = boxViewProp || ownView;
  const setBoxView = onBoxViewChange || setOwnView;
  const [device, setDevice] = useState('mobile'); // most shoppers are on a phone
  const accent = HEX_RE.test(settings.accentColor || '') ? settings.accentColor : '#111827';
  const radius = restockRadius(settings.buttonRadius);
  const isPrice = kind === 'price';
  const D = isPrice ? PRICE_TEXT_DEFAULTS : RESTOCK_TEXT_DEFAULTS;
  // Box words: {price} is today's price. In the messages (alertWords) it is the lower one.
  const t = (k) => restockText(settings.texts, k, SAMPLE, { time: delayLabel(settings.emailDelayMinutes), price: SAMPLE.before }, D);
  const hl = (...keys) => (highlight && keys.includes(highlight.key) ? ' is-hl' : '');
  const ch = settings.channels || { push: true, email: true, whatsapp: false };
  const waPct = whatsappPercent(settings.whatsappPercent);
  const both = !!(ch.whatsapp && ch.email);
  const PCT = both ? { whatsapp: waPct, email: 100 - waPct } : ch.whatsapp ? { whatsapp: 100 } : ch.email ? { email: 100 } : { push: 100 };
  const views = boxViews(ch, waPct);
  const view = views.some(([v]) => v === boxView) ? boxView : 'closed';
  const got = view === 'done'
    ? { whatsapp: ch.whatsapp, email: ch.email, push: !ch.whatsapp && !ch.email }
    : { whatsapp: view === 'wa', email: view === 'em' };
  const pct = Math.min(100, Object.keys(PCT).reduce((n, k) => n + (got[k] ? PCT[k] : 0), 0));
  const complete = pct >= 100;
  const isOpen = view !== 'closed';
  // In the "open" state show WhatsApp picked (its field visible) to show the round selectors at work.
  const picked = view === 'form' ? { whatsapp: ch.whatsapp, email: !ch.whatsapp && ch.email } : {};
  const tx = (k) => restockText(settings.texts, k, SAMPLE, { price: SAMPLE.before,
    time: delayLabel(settings.emailDelayMinutes), next: got.whatsapp ? 'email' : 'WhatsApp', percent: pct,
  }, D);

  const option = (kind, channel, name, icon, badge, placeholderKey, hintKey, prefix) => {
    const done = !!got[channel];
    const on = !done && !!picked[channel];
    return (
      <div className={`bp-opt bp-opt-${kind}${on ? ' is-on' : ''}${done ? ' is-done' : ''}${hl(kind === 'wa' ? 'channelWhatsapp' : 'channelEmail')}`}>
        <div className="bp-row">
          <span className={`bp-chan bp-chan-${kind}`}><Icon>{icon}</Icon></span>
          <span className="bp-name">{name}</span>
          {badge && !done && <span className="bp-badge">{badge}</span>}
          {done
            ? <span className="bp-chip bp-added">Added</span>
            : <span className={PCT[channel] < 100 ? `bp-chip${kind === 'em' ? ' bp-chip-em' : ''}${hl('whatsappPercent')}` : 'bp-nochip'}>{PCT[channel] < 100 ? `+${PCT[channel]}%` : ''}</span>}
          <span className="bp-radio">{done ? '✓' : null}</span>
        </div>
        {on && (
          <div className="bp-field">
            <div className={`bp-inputwrap${hl(placeholderKey)}`} style={{ borderRadius: radius }}>
              {prefix && <span className="bp-cc">{prefix}</span>}
              <span className="bp-input">{t(placeholderKey)}</span>
            </div>
            {hintKey && <span className={`bp-hint${hl(hintKey, hintKey === 'emailHint' ? 'emailDelayMinutes' : hintKey)}`}>{t(hintKey)}</span>}
          </div>
        )}
      </div>
    );
  };

  const box = (
    <div className={`bp-box${isOpen ? ' is-open' : ''}${complete ? ' is-full' : ''}`}>
      <span className={`bp-trigger${hl('triggerText', 'accentColor', 'buttonRadius')}`} style={{ borderRadius: radius }}>
        {complete ? <span aria-hidden="true">✓</span> : <Bell />}
        <span className="bp-tlabel">{complete ? 'You’re on the list' : t('triggerText')}</span>
        {pct > 0 && <span className="bp-tpct">{pct}%</span>}
        <span className="bp-chev" aria-hidden="true">›</span>
      </span>
      {isOpen && (
        <div className="bp-panel">
          <div className="bp-top">
            {thumb}
            <span className="bp-topcopy">
              <span className={`bp-sold${isPrice ? ' is-price' : ''}${hl('boxTitle')}`}>{t('boxTitle')}</span>
              <span className={`bp-chance${hl('chanceLabel')}`}>{t('chanceLabel')}</span>
            </span>
            <span data-testid="preview-meter"><Ring pct={pct} /></span>
          </div>
          {complete ? (
            <div className={`bp-done${hl('successText')}`}><span aria-hidden="true">✓</span>{t('successText')}</div>
          ) : (<>
            {pct > 0 && <div className={`bp-done bp-partial${hl('partialText')}`}><span aria-hidden="true">✓</span>{tx('partialText')}</div>}
            {pct === 0 && <p className={`bp-text${hl('boxText')}`}>{t('boxText')}</p>}
            {(ch.email || ch.whatsapp) && (
              <div className="bp-opts">
                {ch.email && option('em', 'email', 'Email', MAIL, '', 'emailPlaceholder', ch.whatsapp ? 'emailHint' : '', '')}
                {ch.whatsapp && option('wa', 'whatsapp', 'WhatsApp', CHAT, 'Fastest', 'whatsappPlaceholder', 'whatsappHint', '+91')}
              </div>
            )}
            {(ch.email || ch.whatsapp) && <span className={`bp-submit${hl('buttonText')}`}>{t('buttonText')}</span>}
            {ch.push && (ch.email || ch.whatsapp)
              ? <span className={`bp-pushlink${hl('channelPush')}`}><Icon size={13}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></Icon> Also get a browser alert</span>
              : ch.push && <span className={`bp-submit${hl('buttonText', 'channelPush')}`}>{t('buttonText')}</span>}
          </>)}
        </div>
      )}
    </div>
  );

  return (
    <section className="bp" style={{ '--bp-accent': accent }} aria-label="Live preview">
      <InlineStyle css={CSS} />
      <Places label="Preview size" value={device} list={[['mobile', 'Phone'], ['desktop', 'Desktop']]} onChange={setDevice} />
      <div className={`lo-win bp-win is-${device}`}>
        <p className="bp-shop">{shopName}</p>
        <div className="bp-page bp-static" data-testid="preview-box" {...{ inert: '' }}>
          <img className="bp-photo" src={pic(700)} alt="" />
          <div>
            <b className="bp-prod">{SAMPLE.product}</b>
            <span className="bp-price">{isPrice ? SAMPLE.before : SAMPLE.price}</span>
            <div className={`bp-sizes${isPrice ? ' is-price' : ''}`} aria-hidden="true">
              {['S', 'M', 'L', 'XL'].map((s) => <span key={s} className={s === SAMPLE.size ? 'on' : ''}>{s}</span>)}
            </div>
            {isPrice ? <>
              <span className="bp-addcart">Add to cart</span>
              <span className="bp-buynow">Buy it now</span>
            </> : <>
              <span className="bp-soldout">Sold out</span>
              {settings.replaceBuyNow === false && <span className="bp-buynow">Buy it now</span>}
            </>}
            {box}
          </div>
        </div>
      </div>
      <States label="Box state" value={view} list={views} onChange={setBoxView} />
    </section>
  );
}

const CSS = `
.bp{display:contents}
.bp-win{font:14px/1.45 Inter,sans-serif;color:#1A1A1A;-webkit-font-smoothing:antialiased}.bp-win.is-mobile{width:min(100%,336px)}
.bp-shop{height:40px;border-bottom:1px solid #EFEFEF;text-align:center;font-weight:650;font-size:14px;line-height:40px}
.bp-page{padding:14px}.bp-win.is-desktop .bp-page{display:grid;grid-template-columns:38% minmax(0,1fr);gap:16px;padding:16px}
.bp-photo{display:block;width:100%;height:150px;margin-bottom:12px;border-radius:10px;object-fit:cover;object-position:50% 30%;background:#EFEBE4}.bp-win.is-desktop .bp-photo{height:auto;aspect-ratio:4/5;margin:0}
.bp-prod{display:block;font-size:15px;line-height:20px;font-weight:650}.bp-price{display:block;margin-bottom:10px;color:#6B6B6B}
.bp p{margin:0}
.bp-static{pointer-events:none;user-select:none}
.bp-thumb{width:40px;height:40px;border-radius:8px;background:linear-gradient(135deg,#E9E4DA,#D8D0C2);object-fit:cover;flex:none;display:block}
.bp-sizes{display:flex;gap:6px;margin-bottom:8px}
.bp-sizes span{min-width:34px;text-align:center;padding:6px 8px;border:1px solid #D4D4D4;border-radius:6px;font-size:12px}
.bp-sizes span.on{border-color:#1A1A1A;box-shadow:inset 0 0 0 1px #1A1A1A;text-decoration:line-through;color:#8A8A8A}
.bp-sizes span.out{text-decoration:line-through;color:#B0B0B0}
.bp-sizes.is-price span.on{text-decoration:none;color:#1A1A1A}
.bp-addcart{display:block;text-align:center;padding:9px;border:1px solid #1A1A1A;border-radius:8px;font-size:13px;font-weight:600;color:#1A1A1A}
.bp-soldout{display:block;text-align:center;padding:9px;border:1px solid #E3E3E3;border-radius:8px;font-size:13px;color:#8A8A8A;background:#FAFAFA}
.bp-box{margin-top:8px}
.bp-buynow{display:block;text-align:center;margin-top:8px;padding:9px;border-radius:8px;background:#1A1A1A;color:#fff;font-size:13px;font-weight:600}
.bp-trigger{display:flex;align-items:center;gap:8px;padding:11px 12px;background:var(--bp-accent);color:#fff;border:1px solid var(--bp-accent);font-size:13.5px;font-weight:600}
.bp-tlabel{flex:1;min-width:0}
.bp-tpct{font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.18)}
.bp-chev{width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.16);display:flex;align-items:center;justify-content:center;font-size:16px;line-height:1;transition:transform .25s}
.bp-box.is-open .bp-chev{transform:rotate(90deg)}
.bp-box.is-full .bp-trigger{background:#fff;color:#15803D;border-color:#86EFAC}
.bp-box.is-full .bp-chev,.bp-box.is-full .bp-tpct{background:#F0FDF4}
.bp-panel{margin-top:8px;padding:12px;border:1px solid #E7E5E4;border-radius:14px;background:#fff;box-shadow:0 1px 2px rgba(16,24,40,.04),0 10px 26px rgba(16,24,40,.09)}
.bp-top{display:flex;align-items:center;gap:10px}
.bp-topcopy{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.bp-sold{font-size:11.5px;font-weight:600;color:#B42318}
.bp-sold.is-price{color:#15803D;font-weight:650}
.bp-chance{font-size:13.5px;font-weight:650;line-height:1.3}
.bp-ring{position:relative;width:50px;height:50px;display:inline-block;flex-shrink:0}
.bp-ringpct{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:750;color:#15803D}
.bp-opts{margin-top:10px;border-top:1px solid #F0F0F0}
.bp-opt{border-bottom:1px solid #F0F0F0}
.bp-row{display:flex;align-items:center;gap:8px;padding:9px 2px}
.bp-name{font-size:12.5px;font-weight:600}
.bp-radio{width:18px;height:18px;border-radius:50%;border:2px solid #D4D4D8;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:10px;color:#fff}
.bp-opt.is-on .bp-radio{border-color:#16A34A;box-shadow:inset 0 0 0 3px #fff;background:#16A34A}
.bp-opt-em.is-on .bp-radio{border-color:var(--bp-accent);background:var(--bp-accent)}
.bp-opt.is-done .bp-radio{border-color:#16A34A;background:#16A34A}
.bp-added{color:#15803D}
.bp-field{padding:0 2px 10px;display:flex;flex-direction:column;gap:4px}
.bp-inputwrap{display:flex;border:1px solid #D4D4D8;background:#fff;overflow:hidden}
.bp-cc{display:flex;align-items:center;padding:0 8px;font-size:12px;font-weight:600;color:#3F3F46;background:#FAFAFA;border-right:1px solid #E4E4E7}
.bp-inputwrap .bp-input{border:none;border-radius:0}
.bp-submit{display:block;text-align:center;margin-top:10px;padding:10px;border-radius:999px;background:var(--bp-accent);color:#fff;font-size:13px;font-weight:650}
.bp-chan{width:24px;height:24px;border-radius:7px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.bp-chan-wa{background:#E7F8EE;color:#15803D}
.bp-chan-em{background:color-mix(in srgb,var(--bp-accent) 8%,#fff);color:var(--bp-accent)}
.bp-chip{margin-left:auto;font-size:11px;font-weight:700;padding:1px 8px;border-radius:999px;border:1px solid #BBF7D0;background:#F0FDF4;color:#15803D}
.bp-chip-em{border-color:#E2E8F0;background:#F8FAFC;color:#475569}
.bp-nochip{margin-left:auto}
.bp-pushlink{display:flex;justify-content:center;margin-top:9px;align-items:center;gap:5px;font-size:12px;font-weight:600;color:var(--bp-accent)}
.bp-partial{border:1px solid #BBF7D0}
.bp-text{font-size:12px;color:#6B6B6B}
.bp-input{flex:1;min-width:0;padding:9px 10px;border:1px solid #D4D4D4;background:#fff;font-size:12.5px;color:#9A9A9A}
.bp-opt{display:flex;flex-direction:column;gap:5px}
.bp-badge{font-size:9px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;padding:2px 6px;border-radius:999px;background:#DCFCE7;color:#166534}
.bp-hint{font-size:11px;color:#6B6B6B}
.bp-done{display:flex;gap:8px;align-items:center;margin-top:10px;padding:9px 10px;border-radius:9px;background:#ECFDF5;color:#065F46;font-size:12.5px;font-weight:500}
.bp .is-hl{outline:1px dashed #A5B4FC;outline-offset:2px;border-radius:6px;animation:bp-hl 1.2s ease-in-out infinite}
@keyframes bp-hl{0%,100%{outline-color:#4F46E5}50%{outline-color:#C7D2FE}}
@media (prefers-reduced-motion:reduce){.bp .is-hl{animation:none}}
@media (min-width:1100px) and (max-width:1619px){.bp-win.is-desktop .bp-page{zoom:.8}}
@media (max-width:1099px){.bp>.lo-pc{display:none}.bp-win.is-desktop .bp-page{display:block;padding:14px}.bp-win.is-desktop .bp-photo{height:120px;aspect-ratio:auto;margin-bottom:12px}}
@media (min-width:760px) and (max-width:1099px){.bp-win .bp-page{zoom:.86}}
`;
