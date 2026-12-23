'use client';

import InlineStyle from '../../components/InlineStyle';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ShimmerCard } from '../components/Shimmer';
import { useRouter } from 'next/navigation';
import { apiGet, apiSend } from '../../../lib/api';
import { seenLabel } from '../components/CodButtonSetup';
import { useStoreProduct } from '../../../lib/storeProduct';
import ThemeBlockSetup from '../components/ThemeBlockSetup';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import BackInStockPreview, { RESTOCK_TEXT_DEFAULTS, RESTOCK_TEXT_MAX, PRICE_TEXT_DEFAULTS, PRICE_TEXT_MAX, EMAIL_DELAYS, whatsappPercent } from './BackInStockPreview';
import { fitScale } from './SizeFinder';
import { useCurrency } from '../components/money';

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/** Corner value 0–24 (24 = round); the default is 8. */
export function cornerValue(v) {
  const n = Number(v);
  return v === undefined || v === null || v === '' || !Number.isFinite(n) ? 8 : Math.min(24, Math.max(0, Math.round(n)));
}
export function formatMoney(n, code) {
  return shopMoney(Math.round(Number(n) || 0), code);
}
export function shopMoney(n, code) {
  const c = /^[A-Z]{3}$/.test(String(code || '')) ? code : 'INR';
  const v = Number(n) || 0;
  try {
    return new Intl.NumberFormat(c === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: c, maximumFractionDigits: v % 1 ? 2 : 0 }).format(v);
  } catch (e) {
    return `${c} ${v}`;
  }
}
export function waitingSince(date, now = Date.now()) {
  const days = Math.floor((now - new Date(date).getTime()) / (24 * 3600 * 1000));
  if (!(days >= 1)) return 'today';
  return days === 1 ? '1 day' : `${days} days`;
}

// What differs between the two "Notify me" features that share this screen.
export const KINDS = {
  restock: {
    api: '/api/restock',
    title: 'Back in stock',
    name: 'back in stock',
    intro: 'When a size is sold out, shoppers tap “Notify me”. When it’s back, WhatsApp shoppers hear first, then push, then email.',
    showing: 'Showing on sold-out sizes',
    waCardText: 'These sizes are back. Tap Send: WhatsApp opens with the message ready — just press send there.',
    waIsBack: 'is back',
    waitingTitle: 'Waiting list · restock these first',
    emptyTip: 'No one is waiting yet. When shoppers tap “Notify me” on a sold-out size, it shows up here.',
    offText: 'Turn it on to show a “Notify me” box on sold-out sizes and set the messages, with a live preview.',
    boxText: 'On a sold-out size: a Notify me button; its arrow opens a small panel with a % ring and Email / WhatsApp choices.',
    waSwitch: 'Shoppers leave their number. When the size is back we remind you at once, and you send it from this page in one tap.',
    emailSwitch: 'Sent later, after WhatsApp and push get the first chance.',
    lineLabel: 'Sold-out line',
    lineHint: '{size} becomes the size, e.g. M',
    messagesTitle: 'Message when it’s back',
    messagesText: 'Sent once, as soon as the size can be bought again. {product} and {size} are filled in.',
    tip: 'WhatsApp shoppers come first (you get a reminder at once), then push, then email after your wait. Automatic alerts go out in small groups (25 every 5 minutes); quiet hours and your plan’s monthly message limit apply.',
    block: { handle: 'back-in-stock', name: 'Back in stock', whenLive: 'Shoppers see the box on sold-out sizes once Back in stock is turned on and saved.' },
  },
  price: {
    api: '/api/price-drop',
    title: 'Price drop',
    name: 'price drop',
    intro: 'Shoppers tap “Notify me if the price drops”. When you lower the price, WhatsApp shoppers hear first, then push and email.',
    showing: 'Showing on in-stock products',
    waCardText: 'These prices dropped. Tap Send: WhatsApp opens with the message ready — just press send there.',
    waIsBack: 'is cheaper now',
    waitingTitle: 'Waiting list · discount these to sell them',
    emptyTip: 'No one is waiting yet. When shoppers tap “Notify me if the price drops”, it shows up here.',
    offText: 'Turn it on to show a “Notify me if the price drops” button on products and set the messages, with a live preview.',
    boxText: 'Under the buy buttons: a Notify me button; its arrow opens a small panel with the price, a % ring and Email / WhatsApp choices.',
    waSwitch: 'Shoppers leave their number. When the price drops we remind you at once, and you send it from this page in one tap.',
    emailSwitch: 'Sent as soon as the price drops.',
    lineLabel: 'Price line',
    lineHint: '{price} becomes the current price, e.g. ₹1,499',
    messagesTitle: 'Message when the price drops',
    messagesText: 'Sent once, when the price falls by your minimum drop. {product}, {size}, {price} and {oldPrice} are filled in.',
    tip: 'Just change the price in Shopify as usual — we check prices every 5 minutes. WhatsApp shoppers come first (you get a reminder at once). Quiet hours and your plan’s monthly message limit apply.',
    block: { handle: 'price-drop', name: 'Price drop', whenLive: 'Shoppers see the button on products once Price drop is turned on and saved.' },
  },
};
export const DROP_STEPS = [1, 3, 5, 10, 15, 20, 25, 30, 40, 50];
// Button corners as three plain choices (the stored value is still 0–24 px; 8 is the default).
export const NOTIFY_CORNERS = [[0, 'Square'], [8, 'Rounded'], [24, 'Pill']];
export function notifyCornerName(v) {
  const n = cornerValue(v);
  const hit = NOTIFY_CORNERS.find(([c]) => c === n);
  return hit ? hit[1] : `${n} px`;
}

/**
 * "Back in stock" / "Price drop" (kind): on/off, the "Notify me" box (words, colour, corners, push/email), the message
 * texts, a live preview, the waiting list and last-30-day results.
 */
export default function BackInStockScreen({ shop, kind = 'restock' }) {
  const storeProduct = useStoreProduct(shop);
  const currency = useCurrency(); // the store's currency
  const K = KINDS[kind] || KINDS.restock;
  const isPrice = kind === 'price';
  const TDEF = isPrice ? PRICE_TEXT_DEFAULTS : RESTOCK_TEXT_DEFAULTS;
  const TMAX = isPrice ? PRICE_TEXT_MAX : RESTOCK_TEXT_MAX;
  const [settings, setSettings] = useState(null);
  const [overview, setOverview] = useState(null);
  const [seenAt, setSeenAt] = useState(null); // phase 158: the block was seen on the store
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [previewShow, setPreviewShow] = useState('both');
  const [highlight, setHighlight] = useState(null);
  const [boxView, setBoxView] = useState('form');
  const [openSize, setOpenSize] = useState(null); // variantId whose people list is open
  const [people, setPeople] = useState({}); // variantId → { list } | { loading } | { error }
  const [waList, setWaList] = useState(null); // WhatsApp alerts ready for the seller to send
  const [section, setSection] = useState(''); // the section open ('' = none): box · alerts · messages · live
  const [panelOpen, setPanelOpen] = useState(false); // "Panel text" fields shown
  const [savedJson, setSavedJson] = useState(''); // settings as last loaded / saved, to spot unsaved changes
  const router = useRouter();
  const fitRef = useRef(null);
  const layoutRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  const loaded = settings !== null;
  const enabled = !!(settings && settings.enabled);

  useEffect(() => {
    const el = fitRef.current;
    if (!el || typeof window === 'undefined') return undefined;
    const update = () => {
      const height = el.offsetHeight;
      const layout = layoutRef.current;
      const below = layout
        ? Math.max(0, document.documentElement.scrollHeight - (layout.getBoundingClientRect().bottom + window.scrollY))
        : 0;
      const scale = fitScale(height, window.innerHeight - below);
      setFit((f) => (f.scale === scale && f.height === height ? f : { scale, height }));
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [loaded, enabled]);

  useEffect(() => {
    if (!shop) return;
    apiGet(`${K.api}/${shop}/config`)
      .then((d) => { setSettings(d.settings); setSavedJson(JSON.stringify(d.settings)); setSeenAt(d.seenAt || null); })
      .catch((e) => setLoadError(e.message || `Could not load the ${K.name} settings`));
    apiGet(`${K.api}/${shop}/overview`)
      .then((d) => setOverview(d))
      .catch(() => setOverview({ failed: true }));
    apiGet(`${K.api}/${shop}/whatsapp`)
      .then((d) => setWaList(d.toSend || []))
      .catch(() => setWaList([]));
  }, [shop]);

  if (loadError) return <p style={ui.error} role="alert">{loadError}</p>;
  // Loading skeleton instead of plain "Loading…" text (phase 76)
  if (!settings) return (
    <div aria-busy="true" aria-label="Loading" style={{ maxWidth: 1280, margin: '0 auto', padding: '16px 16px 0' }}>
      <ShimmerCard rows={2} /><ShimmerCard rows={4} /><ShimmerCard rows={3} />
    </div>
  );

  const texts = settings.texts || {};
  const channels = settings.channels || { push: true, email: true };

  function set(patch) {
    setSettings((s) => ({ ...s, ...patch }));
    setMessage('');
  }
  function setText(k, v) { set({ texts: { ...texts, [k]: v } }); }
  function setChannel(k, v) {
    const next = { ...channels, [k]: v };
    if (!next.push && !next.email && !next.whatsapp) return; // keep at least one
    set({ channels: next });
  }

  async function save() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const d = await apiSend(`${K.api}/${shop}/config`, 'PUT', { settings });
      setSettings(d.settings);
      setSavedJson(JSON.stringify(d.settings));
      setMessage('Saved');
    } catch (e) {
      setError(e.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  }

  function toggleSize(variantId) {
    if (openSize === variantId) { setOpenSize(null); return; }
    setOpenSize(variantId);
    setPeople((p) => ({ ...p, [variantId]: { loading: true } }));
    apiGet(`${K.api}/${shop}/waiting?variantId=${encodeURIComponent(variantId)}`)
      .then((d) => setPeople((p) => ({ ...p, [variantId]: { list: d.people || [] } })))
      .catch(() => setPeople((p) => ({ ...p, [variantId]: { error: true } })));
  }
  // The link opens WhatsApp in a new tab (an <a>, so it is never blocked); then we mark it sent.
  function markWaSent(id) {
    setWaList((l) => (l || []).filter((x) => x.id !== id));
    apiSend(`${K.api}/${shop}/whatsapp/${id}/sent`, 'POST', {}).catch(() => {});
  }
  function openCustomer(profileId) {
    router.push(`/admin/customers/${encodeURIComponent(profileId)}?shop=${encodeURIComponent(shop)}`);
  }

  // Unsaved changes: the settings differ from what was last loaded or saved.
  const dirty = savedJson !== '' && JSON.stringify(settings) !== savedJson;
  function discard() {
    setSettings(JSON.parse(savedJson));
    setError('');
    setMessage('');
  }

  // Focus/click in a section → preview shows that part and outlines the field's element (data-hl).
  function focusArea(area) {
    const pick = (e) => {
      setPreviewShow(area);
      const el = e.target && e.target.closest ? e.target.closest('[data-hl]') : null;
      if (!el) { setHighlight(null); return; }
      const key = el.getAttribute('data-hl');
      setHighlight({ key, label: el.getAttribute('data-hl-label') || '' });
      if (key === 'successText') setBoxView('done');
      else if (key === 'whatsappPercent' || key === 'partialText') setBoxView('wa');
      else if (area === 'box') setBoxView('form');
    };
    return { onFocusCapture: pick, onMouseDownCapture: pick };
  }

  function textField(label, k, opts = {}) {
    const Tag = opts.multiline ? 'textarea' : 'input';
    return (
      <label key={k} style={ui.field} data-hl={k} data-hl-label={label}>{label}
        <Tag
          type={opts.multiline ? undefined : 'text'}
          maxLength={TMAX[k]}
          value={texts[k] ?? TDEF[k]}
          onChange={(e) => setText(k, e.target.value)}
          placeholder={TDEF[k]}
          style={opts.multiline ? { ...ui.input, height: 76, padding: '8px 10px', resize: 'vertical', maxWidth: 'none' } : ui.input}
          aria-label={label}
        />
        {opts.hint && <span style={ui.hint}>{opts.hint}</span>}
      </label>
    );
  }
  function channelSwitch(k, title, text) {
    const on = channels[k];
    return (
      <div key={k} className="bis-switchrow" data-hl={{ push: 'channelPush', email: 'channelEmail', whatsapp: 'channelWhatsapp' }[k]} data-hl-label={title}>
        <span className="bis-switchcopy">
          <span className="bis-switchname">{title}</span>
          <span className="bis-help">{text}</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`Notify by ${k}`}
          onClick={() => setChannel(k, !on)}
          style={{ ...ui.toggle, background: on ? '#29845A' : '#B5B5B5', flexShrink: 0 }}
        >
          <span style={{ ...ui.knob, transform: on ? 'translateX(14px)' : 'translateX(0)' }} />
        </button>
      </div>
    );
  }

  const ov = overview && !overview.failed ? overview : null;
  const corner = cornerValue(settings.buttonRadius);
  const waPct = whatsappPercent(settings.whatsappPercent);

  // ── Phase 49: the same simple page as Find my size — checklist, four sections (one open), one preview. ──
  const channelNames = [channels.whatsapp && 'WhatsApp', channels.push && 'push', channels.email && 'email'].filter(Boolean);
  const channelList = channelNames.length > 1 ? `${channelNames.slice(0, -1).join(', ')} and ${channelNames[channelNames.length - 1]}` : channelNames[0] || '';
  const delay = EMAIL_DELAYS.find(([v]) => v === (settings.emailDelayMinutes ?? 60));
  const MESSAGE_KEYS = ['pushTitle', 'pushBody', 'whatsappMessage', 'emailSubject', 'emailBody'];
  const changed = (keys) => keys.filter((k) => typeof texts[k] === 'string' && texts[k].trim() && texts[k].trim() !== TDEF[k]).length;
  const PANEL_KEYS = ['boxTitle', 'chanceLabel', 'boxText', 'buttonText', 'emailPlaceholder', 'whatsappPlaceholder', 'whatsappHint', 'emailHint', 'partialText', 'successText'];
  const panelChanged = changed(PANEL_KEYS);
  const messagesChanged = changed(MESSAGE_KEYS);
  const sections = [
    { id: 'box', title: 'Notify me button', icon: 'bell',
      summary: [`“${texts.triggerText ?? TDEF.triggerText}”`, !isPrice && settings.replaceBuyNow !== false ? 'replaces Buy it now' : '', `${notifyCornerName(settings.buttonRadius)} corners`].filter(Boolean).join(' · ') },
    { id: 'alerts', title: 'How shoppers get alerts', icon: 'send',
      summary: [`By ${channelList}`, isPrice ? `when the price drops ${settings.minDropPercent ?? 5}% or more` : '', !isPrice && channels.email && delay ? (delay[0] === 0 ? 'email right away' : `email ${delay[1]} later`) : ''].filter(Boolean).join(' · ') },
    { id: 'messages', title: 'Alert messages', icon: 'chat',
      summary: messagesChanged ? `${messagesChanged} message line${messagesChanged === 1 ? '' : 's'} changed` : 'Ready-made messages · change them if you like' },
    { id: 'live', title: 'Where it shows', icon: 'pin', summary: isPrice ? 'Under the buy buttons on in-stock products' : 'On sold-out sizes, under the Add to cart button' },
  ];
  function openSection(id) {
    const next = section === id ? '' : id;
    setSection(next);
    setHighlight(null);
    if (next === 'messages') setPreviewShow('messages');
    else if (next) setPreviewShow('box');
  }
  const pmode = previewShow === 'messages' ? 'messages' : 'box';
  const themeHref = addProductBlockUrl(shop, K.block.handle);

  const sectionBody = {
    box: (
      <div {...focusArea('box')} role="group" aria-label="Notify me box">
        {!isPrice && (
        <div className="bis-switchrow" style={{ marginBottom: 14 }} data-hl="triggerText" data-hl-label="Replace Buy it now">
          <span className="bis-switchcopy">
            <span className="bis-switchname">Replace “Buy it now”</span>
            <span className="bis-help">On a sold-out size, hide the theme’s Buy it now button so the Notify me button takes its place.</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.replaceBuyNow !== false}
            aria-label="Replace Buy it now"
            onClick={() => set({ replaceBuyNow: settings.replaceBuyNow === false })}
            style={{ ...ui.toggle, background: settings.replaceBuyNow !== false ? '#29845A' : '#B5B5B5', flexShrink: 0 }}
          >
            <span style={{ ...ui.knob, transform: settings.replaceBuyNow !== false ? 'translateX(14px)' : 'translateX(0)' }} />
          </button>
        </div>
        )}
        {textField('Button on the page', 'triggerText')}
        <div className="bis-btnrow">
          <div style={ui.field} data-hl="accentColor" data-hl-label="Colour">
            <span>Colour</span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="color" value={HEX_RE.test(settings.accentColor) ? settings.accentColor : '#111827'} onChange={(e) => set({ accentColor: e.target.value })} style={ui.color} aria-label="Colour picker" />
              <input type="text" maxLength={7} value={settings.accentColor} onChange={(e) => set({ accentColor: e.target.value })} style={{ ...ui.input, width: 96 }} aria-label="Colour hex" />
            </span>
          </div>
          <div style={ui.field} data-hl="buttonRadius" data-hl-label="Button corners">
            <span>Corners</span>
            <span className="bis-seg" role="group" aria-label="Button corners">
              {NOTIFY_CORNERS.map(([v, l]) => (
                <button key={v} type="button" aria-pressed={corner === v} onClick={() => set({ buttonRadius: v })}>{l}</button>
              ))}
            </span>
          </div>
        </div>
        <div className="bis-more">
          <button type="button" className="bis-moretoggle" aria-expanded={panelOpen} onClick={() => setPanelOpen(!panelOpen)}>
            <span>
              <span className="bis-switchname">Panel text <span className="bis-opt">optional</span></span>
              <span className="bis-help">{panelChanged ? `${panelChanged} line${panelChanged === 1 ? '' : 's'} changed` : 'The words inside the panel that opens. The default words work well.'}</span>
            </span>
            <span className="bis-action">{panelOpen ? 'Hide' : 'Change'}</span>
          </button>
          {panelOpen && (
            <div className="bis-morebody">
              <div className="bis-grid2">
                {textField(K.lineLabel, 'boxTitle', { hint: K.lineHint })}
                {textField('Chance label', 'chanceLabel')}
                {textField('Small text', 'boxText')}
                {textField('Panel button', 'buttonText')}
                {textField('Email box hint', 'emailPlaceholder')}
                {channels.whatsapp && textField('WhatsApp box hint', 'whatsappPlaceholder')}
                {channels.whatsapp && textField('WhatsApp note', 'whatsappHint')}
                {channels.whatsapp && channels.email && textField('Email note', 'emailHint', { hint: '{time} becomes your email wait, e.g. 1 hour' })}
                {channels.whatsapp && channels.email && textField('After one option', 'partialText', { hint: '{next} becomes WhatsApp or email' })}
              </div>
              {textField('After sign-up', 'successText', { hint: '{size} becomes the size, e.g. M' })}
            </div>
          )}
        </div>
      </div>
    ),
    alerts: (
      <div {...focusArea('box')} role="group" aria-label="How shoppers get the alert">
        <div className="bis-switches">
          {channelSwitch('whatsapp', 'WhatsApp · fastest', K.waSwitch)}
          {channelSwitch('push', 'Push notification', 'Sent at once. One tap, no typing. Needs the “ShopiReachBoost AI Push” app embed on.')}
          {channelSwitch('email', 'Email', K.emailSwitch)}
        </div>
        <p className="bis-help" style={{ margin: '6px 0 14px' }}>Keep at least one on.</p>
        {isPrice && (
          <label style={ui.field} data-hl="minDropPercent" data-hl-label="Minimum drop">Minimum price drop
            <span style={ui.hint}>Only alert when the price falls at least this much below what the shopper saw.</span>
            <select value={settings.minDropPercent ?? 5} onChange={(e) => set({ minDropPercent: Number(e.target.value) })} style={{ ...ui.input, maxWidth: 260 }} aria-label="Minimum price drop">
              {DROP_STEPS.map((v) => <option key={v} value={v}>{v}% or more</option>)}
            </select>
          </label>
        )}
        {!isPrice && channels.email && (
          <label style={ui.field} data-hl="emailDelayMinutes" data-hl-label="Email wait">Send email alerts
            <select value={settings.emailDelayMinutes ?? 60} onChange={(e) => set({ emailDelayMinutes: Number(e.target.value) })} style={{ ...ui.input, maxWidth: 260 }} aria-label="Send email alerts after">
              {EMAIL_DELAYS.map(([v, l]) => <option key={v} value={v}>{v === 0 ? 'Right away' : `${l} after the restock`}</option>)}
            </select>
          </label>
        )}
        {channels.whatsapp && channels.email && (
          <div style={ui.field} data-hl="whatsappPercent" data-hl-label="Priority split">
            <span>Priority split</span>
            <span style={ui.hint}>Shoppers see a priority bar. WhatsApp adds this much, email adds the rest.</span>
            <div style={ui.split} aria-hidden="true">
              <span style={{ ...ui.splitWa, width: `${waPct}%` }}>{waPct >= 12 ? `WhatsApp ${waPct}%` : ''}</span>
              <span style={{ ...ui.splitEm, width: `${100 - waPct}%` }}>{100 - waPct >= 12 ? `Email ${100 - waPct}%` : ''}</span>
            </div>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <input type="range" min={0} max={100} step={5} value={waPct} onChange={(e) => set({ whatsappPercent: Number(e.target.value) })} style={{ flex: 1, minWidth: 140, maxWidth: 300, accentColor: '#1FA855' }} aria-label="WhatsApp priority" />
              <span style={ui.pctBox}>
                WhatsApp
                <input type="number" min={0} max={100} step={1} value={waPct} onChange={(e) => { if (e.target.value !== '') set({ whatsappPercent: whatsappPercent(e.target.value) }); }} style={{ ...ui.input, width: 64, textAlign: 'center' }} aria-label="WhatsApp priority in percent" />%
              </span>
              <span style={ui.pctBox}>
                Email
                <input type="number" min={0} max={100} step={1} value={100 - waPct} onChange={(e) => { if (e.target.value !== '') set({ whatsappPercent: 100 - whatsappPercent(e.target.value) }); }} style={{ ...ui.input, width: 64, textAlign: 'center' }} aria-label="Email priority in percent" />%
              </span>
            </span>
          </div>
        )}
      </div>
    ),
    messages: (
      <div {...focusArea('messages')} role="group" aria-label="Messages">
        <p className="bis-help" style={{ margin: '0 0 12px' }}>{K.messagesText}</p>
        {channels.push && (<>
          <p className="bis-sublabel">Push notification</p>
          {textField('Push title', 'pushTitle')}
          {textField('Push text', 'pushBody', { multiline: true })}
        </>)}
        {channels.whatsapp && (<>
          <p className="bis-sublabel">WhatsApp <span>you send it</span></p>
          {textField('WhatsApp message', 'whatsappMessage', { multiline: true, hint: '{link} becomes the product link' })}
        </>)}
        {channels.email && (<>
          <p className="bis-sublabel">Email</p>
          {textField('Email subject', 'emailSubject')}
          {textField('Email text', 'emailBody', { multiline: true })}
        </>)}
        <p style={ui.tip}>{K.tip}</p>
      </div>
    ),
    live: (
      <div {...focusArea('box')} role="group" aria-label="Where it shows">
        <ThemeBlockSetup
          shop={shop}
          handle={K.block.handle}
          blockName={K.block.name}
          place="under the Add to cart button"
          whenLive={K.block.whenLive}
        />
      </div>
    ),
  };

  const results = (
    <section style={ui.card} aria-label="Results">
      <h2 className="bis-cardtitle">Results <span className="bis-opt">last 30 days</span></h2>
      <div className="bis-stats">
        <Stat label="Waiting now" value={ov ? ov.waitingTotal : '—'} />
        <Stat label="Alerts sent" value={ov ? ov.last30.sent : '—'} />
        <Stat label="Clicked" value={ov ? ov.last30.clicked : '—'} />
        <Stat label="Sales" value={ov ? shopMoney(ov.last30.revenue, currency) : '—'} sub={ov ? `${ov.last30.orders} order${ov.last30.orders === 1 ? '' : 's'}` : ''} />
      </div>
      <p className="bis-sublabel" style={{ marginTop: 18 }}>{K.waitingTitle}</p>
      {overview && overview.failed && <p style={ui.error}>Could not load the waiting list.</p>}
      {ov && ov.waiting.length === 0 && (
        <p style={ui.tip}>{K.emptyTip}</p>
      )}
      {ov && ov.waiting.length > 0 && (
        <div className="bis-tablewrap">
        <table style={ui.table} aria-label="Waiting list">
          <thead>
            <tr>
              <th style={ui.th}>Product</th>
              <th style={ui.th}>Size</th>
              {isPrice && <th style={ui.th}>Price then</th>}
              <th style={{ ...ui.th, textAlign: 'right' }}>Waiting</th>
              <th style={ui.th}>By</th>
              <th style={ui.th}>Since</th>
              <th style={ui.th}><span style={ui.srOnly}>People</span></th>
            </tr>
          </thead>
          <tbody>
            {ov.waiting.map((w) => (<Fragment key={w.variantId}>
              <tr>
                <td style={ui.td}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {w.imageUrl
                      ? <img src={w.imageUrl} alt="" width={28} height={28} style={{ borderRadius: 6, objectFit: 'cover' }} />
                      : <span style={ui.thumb} />}
                    {w.productTitle || 'Product'}
                  </span>
                </td>
                <td style={ui.td}>{w.variantTitle || '—'}</td>
                {isPrice && <td style={{ ...ui.td, color: '#616161' }}>{w.basePrice != null ? shopMoney(w.basePrice, w.currencyCode) : 'checking…'}</td>}
                <td style={{ ...ui.td, textAlign: 'right', fontWeight: 600 }}>{w.count}</td>
                <td style={{ ...ui.td, color: '#616161' }}>{[w.whatsapp ? `${w.whatsapp} WhatsApp` : '', w.push ? `${w.push} push` : '', w.email ? `${w.email} email` : ''].filter(Boolean).join(' · ')}</td>
                <td style={{ ...ui.td, color: '#616161' }}>{waitingSince(w.since)}</td>
                <td style={{ ...ui.td, textAlign: 'right' }}>
                  <button
                    type="button"
                    style={ui.linkBtn}
                    aria-expanded={openSize === w.variantId}
                    aria-label={`${openSize === w.variantId ? 'Hide' : 'View'} who is waiting for ${w.productTitle || 'Product'} ${w.variantTitle || ''}`.trim()}
                    onClick={() => toggleSize(w.variantId)}
                  >
                    {openSize === w.variantId ? 'Hide' : 'View'}
                  </button>
                </td>
              </tr>
              {openSize === w.variantId && (
                <tr>
                  <td colSpan={isPrice ? 7 : 6} style={{ ...ui.td, background: '#FAFAFA', padding: '6px 10px 10px' }}>
                    <WaitingPeople data={people[w.variantId]} onOpen={openCustomer} />
                  </td>
                </tr>
              )}
            </Fragment>))}
          </tbody>
        </table>
        </div>
      )}
    </section>
  );

  return (
    <div style={ui.page}>
      <InlineStyle css={LAYOUT_CSS} />
      <div className={`bis-layout${enabled ? '' : ' is-off'}`} ref={layoutRef}>
        <div className="bis-main">
          {dirty && (
            <div className="bis-unsaved" role="region" aria-label="Unsaved changes">
              <span className="bis-unsavedtext">Unsaved changes</span>
              {error && <span className="bis-unsavederr" role="alert">{error}</span>}
              <span className="bis-unsavedbtns">
                <button type="button" className="bis-discard" onClick={discard} disabled={saving}>Discard</button>
                <button type="button" onClick={save} disabled={saving} style={ui.saveLight}>{saving ? 'Saving…' : 'Save'}</button>
              </span>
            </div>
          )}
          <header className="bis-pagehead">
            <div style={{ minWidth: 0 }}>
              <div className="bis-titlerow">
                <h1 className="bis-h1">{K.title}</h1>
                <span className={`bis-badge${enabled ? ' is-on' : ''}`}>{enabled ? 'On' : 'Off'}</span>
                {!dirty && message && <span style={ui.ok} role="status">✓ {message}</span>}
              </div>
              <p className="bis-subtitle">{K.intro}</p>
            </div>
            <label className="bis-switchwrap">
              <span>Show on store</span>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={`Turn on ${K.title}`}
                onClick={() => set({ enabled: !enabled })}
                style={{ ...ui.toggle, background: enabled ? '#29845A' : '#B5B5B5' }}
              >
                <span style={{ ...ui.knob, transform: enabled ? 'translateX(14px)' : 'translateX(0)' }} />
              </button>
            </label>
          </header>

          {waList && waList.length > 0 && (
            <section style={{ ...ui.card, boxShadow: 'inset 0 0 0 1px #86EFAC', background: '#F0FDF4' }} aria-label="Send on WhatsApp">
              <h2 className="bis-cardtitle">Send on WhatsApp · {waList.length} waiting</h2>
              <p className="bis-help" style={{ margin: '2px 0 12px' }}>{K.waCardText}</p>
              <ul style={ui.people} aria-label="WhatsApp alerts to send">
                {waList.map((w) => (
                  <li key={w.id} style={ui.person}>
                    <span style={{ ...ui.personIcon, background: '#DCFCE7', color: '#166534' }} aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS.chat}</svg>
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={ui.personMain}>{w.phone}</span>
                      <span style={ui.hint}>{w.productTitle}{w.variantTitle ? ` · ${w.variantTitle}` : ''} {K.waIsBack}</span>
                    </span>
                    <a href={w.waLink} target="_blank" rel="noopener noreferrer" style={ui.waBtn} onClick={() => markWaSent(w.id)}>
                      Send on WhatsApp
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!enabled ? (
            <section style={ui.offCard} aria-label={`${K.title} is off`}>
              <span style={ui.offIcon} aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{ICONS.bell}</svg>
              </span>
              <p style={ui.offTitle}>{K.title} is off</p>
              <p style={ui.offText}>{K.offText}</p>
              <button type="button" style={ui.save} onClick={() => set({ enabled: true })}>Turn on {K.title}</button>
            </section>
          ) : (<>
            <section style={ui.card} aria-label="Setup checklist">
              <h2 className="bis-cardtitle">Set up in 3 steps</h2>
              <ol className="bis-checks">
                <li className="is-done">
                  <span className="bis-checkmark" aria-hidden="true">✓</span>
                  <span className="bis-checklabel">Turn on {K.title}<span className="bis-sr"> (done)</span></span>
                </li>
                <li className="is-done">
                  <span className="bis-checkmark" aria-hidden="true">✓</span>
                  <span className="bis-checklabel">
                    Choose how shoppers get alerts<span className="bis-sr"> (done)</span>
                    <span className="bis-help">By {channelList}. Change it in “How shoppers get alerts”.</span>
                  </span>
                </li>
                <li className={seenAt ? 'is-done' : ''}>
                  <span className="bis-checkmark" aria-hidden="true">{seenAt ? '✓' : 3}</span>
                  <span className="bis-checklabel">
                    Add the Notify me button to your product page{seenAt ? <span className="bis-sr"> (done)</span> : null}
                    <span className="bis-help">{seenAt ? `On your store · seen ${seenLabel(seenAt)}.` : 'Do this once in your theme editor, then click Save there. The tick comes when the page is next opened.'}</span>
                  </span>
                  {themeHref && !seenAt && <a href={themeHref} target="_blank" rel="noreferrer" className="bis-checkbtn">Add to product page ↗</a>}
                </li>
              </ol>
            </section>

            <section style={{ ...ui.card, padding: 0 }} aria-label="Settings">
              {sections.map((s) => {
                const open = section === s.id;
                return (
                  <div key={s.id} className={`bis-section${open ? ' is-open' : ''}`}>
                    <button type="button" className="bis-sectionhead" aria-expanded={open} aria-label={s.title} onClick={() => openSection(s.id)}>
                      <span className="bis-sectionicon" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ICONS[s.icon]}</svg>
                      </span>
                      <span className="bis-sectioncopy">
                        <span className="bis-sectiontitle">{s.title}</span>
                        <span className="bis-sectionsummary">{s.summary}</span>
                      </span>
                      <span className="bis-sectionaction">{open ? 'Close' : 'Edit'}</span>
                    </button>
                    {open && <div className="bis-sectionbody">{sectionBody[s.id]}</div>}
                  </div>
                );
              })}
            </section>
          </>)}

          {results}
        </div>
        {enabled && (
          <aside className="bis-side" style={fit.height ? { height: Math.ceil(fit.height * fit.scale) } : undefined}>
            <div ref={fitRef} className="bis-fit" style={{ transform: `scale(${fit.scale})`, width: `${100 / fit.scale}%` }}>
              <BackInStockPreview
                product={storeProduct}
                kind={kind}
                settings={settings}
                show={pmode}
                highlight={highlight}
                boxView={boxView}
                onBoxViewChange={setBoxView}
                simple
                toolbar={(
                  <div className="bp-modes" role="group" aria-label="What shoppers see">
                    {[['box', 'Button'], ['messages', 'Messages']].map(([m, l]) => (
                      <button key={m} type="button" aria-pressed={pmode === m} onClick={() => { setPreviewShow(m); setHighlight(null); }}>{l}</button>
                    ))}
                  </div>
                )}
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/** People waiting for one size: email (or push), logged-in customer badge, date, link to the customer. */
export function WaitingPeople({ data, onOpen }) {
  if (!data || data.loading) return <p style={{ ...ui.hint, margin: 0 }}>Loading…</p>;
  if (data.error) return <p style={{ ...ui.error, margin: 0 }}>Could not load who is waiting.</p>;
  if (!data.list.length) return <p style={{ ...ui.hint, margin: 0 }}>No one is waiting for this size any more.</p>;
  return (
    <ul style={ui.people} aria-label="People waiting">
      {data.list.map((p) => (
        <li key={p.id} style={ui.person}>
          <span style={ui.personIcon} aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {p.channel === 'push' ? ICONS.bell : p.channel === 'whatsapp' ? ICONS.chat : <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>}
            </svg>
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={ui.personMain}>{p.channel === 'whatsapp' ? p.phone : (p.email || 'Push subscriber (no email yet)')}</span>
            <span style={ui.hint}>
              {p.channel === 'push' ? 'Push' : p.channel === 'whatsapp' ? (p.ready ? 'WhatsApp · ready to send' : 'WhatsApp') : 'Email'}
              {p.customerId ? ' · Logged-in customer' : ''}
              {' · '}{new Date(p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
            </span>
          </span>
          {p.profileId && (
            <button type="button" style={ui.linkBtn} onClick={() => onOpen(p.profileId)}>Open customer</button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div style={ui.stat}>
      <span style={ui.statLabel}>{label}</span>
      <span style={ui.statValue}>{value}</span>
      {sub ? <span style={ui.hint}>{sub}</span> : null}
    </div>
  );
}

const ICONS = {
  bell: <><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  send: <path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />,
  chat: <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z" />,
  chart: <path d="M3 3v18h18M7 15l4-4 3 3 5-6" />,
  pin: <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
};

const LAYOUT_CSS = `
.bis-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.9fr);gap:20px;align-items:start;min-height:100vh}
.bis-layout.is-off{grid-template-columns:minmax(0,1fr);min-height:0}
.bis-main{display:flex;flex-direction:column;gap:16px;min-width:0;padding-bottom:40px}
.bis-side{position:sticky;top:16px;min-width:0;overflow:visible}
.bis-fit{transform-origin:top left}
.bis-main input[type=text],.bis-main input[type=number],.bis-main textarea{transition:border-color .15s,box-shadow .15s;font-family:inherit}
.bis-main input[type=text]:focus,.bis-main input[type=number]:focus,.bis-main textarea:focus{outline:none;border-color:#303030;box-shadow:0 0 0 3px rgba(48,48,48,.12)}
.bis-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 14px}
.bis-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
@media (max-width:640px){.bis-grid2{grid-template-columns:minmax(0,1fr)}.bis-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.bis-main tbody tr:hover td{background:#FAFAFA}
.bis-tablewrap{overflow-x:auto}
.bis-pagehead{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:4px 2px 0}
.bis-titlerow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.bis-h1{font-size:20px;line-height:28px;font-weight:650;margin:0;color:#303030;letter-spacing:-.01em}
.bis-subtitle{font-size:13px;line-height:20px;color:#616161;margin:2px 0 0}
.bis-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;background:#E3E3E3;color:#303030;font-size:12px;font-weight:550}
.bis-badge.is-on{background:#CDFEE1;color:#0C5132}
.bis-switchwrap{display:inline-flex;align-items:center;gap:10px;font-size:13px;color:#303030;flex-shrink:0;margin-top:4px;cursor:pointer}
.bis-cardtitle{font-size:14px;line-height:20px;font-weight:650;margin:0;color:#303030}
.bis-help{display:block;font-size:13px;line-height:20px;color:#616161;margin:0;font-weight:450}
.bis-opt{font-weight:400;color:#8A8A8A;margin-left:4px;font-size:12px}
.bis-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.bis-sublabel{font-size:12px;font-weight:650;color:#616161;margin:4px 0 8px}
.bis-sublabel span{font-weight:400;color:#8A8A8A;margin-left:4px}
.bis-unsaved{position:sticky;top:8px;z-index:5;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px 10px 16px;border-radius:12px;background:#1A1A1A;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18)}
.bis-unsavedtext{font-size:13px;font-weight:600;flex:1}
.bis-unsavederr{font-size:13px;color:#FEC1B5;flex-basis:100%;order:3}
.bis-unsavedbtns{display:flex;gap:8px}
.bis-discard{height:32px;padding:0 12px;border-radius:8px;border:1px solid #4A4A4A;background:transparent;color:#fff;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.bis-discard:hover{background:#303030}
.bis-unsaved button:focus-visible{outline:2px solid #8CC4FF;outline-offset:2px}
.bis-checks{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column}
.bis-checks li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid #F1F1F1}
.bis-checks li:first-child{border-top:0}
.bis-checkmark{width:24px;height:24px;border-radius:50%;border:1.5px solid #B5B5B5;color:#616161;font-size:12px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.bis-checks li.is-done .bis-checkmark{border-color:#0C5132;background:#CDFEE1;color:#0C5132}
.bis-checks li.is-done .bis-checklabel{color:#616161}
.bis-checklabel{flex:1;min-width:0;font-size:13px;line-height:20px;font-weight:550;color:#303030}
.bis-checkbtn{height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;background:#303030;color:#fff;font-size:13px;font-weight:550;text-decoration:none;white-space:nowrap}
.bis-checkbtn:hover{background:#1A1A1A}
.bis-checkbtn:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
@media (max-width:640px){.bis-checks li{flex-wrap:wrap}.bis-checklabel{flex-basis:calc(100% - 40px)}.bis-checks .bis-checkbtn{margin-left:36px}}
.bis-section{border-top:1px solid #EBEBEB}
.bis-section:first-child{border-top:0}
.bis-sectionhead{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;border-radius:12px}
.bis-sectionhead:hover{background:#FAFAFA}
.bis-sectionhead:focus-visible{outline:2px solid #005BD3;outline-offset:-2px}
.bis-sectionicon{width:32px;height:32px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.bis-section.is-open .bis-sectionicon{background:#303030;color:#fff}
.bis-sectioncopy{display:flex;flex-direction:column;flex:1;min-width:0}
.bis-sectiontitle{font-size:14px;line-height:20px;font-weight:650;color:#303030}
.bis-sectionsummary{font-size:13px;line-height:20px;color:#616161}
.bis-sectionaction,.bis-action{font-size:13px;font-weight:550;color:#303030;flex-shrink:0;height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3;background:#fff}
.bis-section.is-open .bis-sectionaction{box-shadow:none;background:transparent;color:#616161}
.bis-sectionbody{padding:0 16px 16px 60px}
.bis-sectionbody .bis-sectionbody section{margin:0}
@media (max-width:640px){.bis-sectionbody{padding:0 12px 14px}.bis-sectionhead{padding:12px}}
.bis-switches{border:1px solid #EBEBEB;border-radius:10px;overflow:hidden}
.bis-switchrow{display:flex;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid #EBEBEB;background:#fff}
.bis-switches .bis-switchrow:first-child{border-top:0}
div.bis-switchrow:not(.bis-switches > *){border:1px solid #EBEBEB;border-radius:10px}
.bis-switchcopy{display:flex;flex-direction:column;flex:1;min-width:0}
.bis-switchname{font-size:13px;line-height:20px;font-weight:550;color:#303030}
.bis-btnrow{display:flex;gap:16px 24px;flex-wrap:wrap}
.bis-seg{display:inline-flex;background:#F1F1F1;border-radius:8px;padding:2px;align-self:flex-start}
.bis-seg button{background:transparent;color:#616161;border:0;border-radius:6px;padding:0 12px;height:28px;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.bis-seg button[aria-pressed=true]{background:#fff;color:#303030;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px #E3E3E3}
.bis-seg button:focus-visible,.bis-moretoggle:focus-visible{outline:2px solid #005BD3;outline-offset:1px}
.bis-more{border:1px solid #EBEBEB;border-radius:10px;margin-top:4px}
.bis-moretoggle{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit}
.bis-moretoggle > span:first-child{display:flex;flex-direction:column;flex:1;min-width:0}
.bis-moretoggle:hover{background:#FAFAFA}
.bis-moretoggle .bis-action{box-shadow:none;background:transparent;color:#005BD3;padding:0}
.bis-morebody{padding:12px 14px 4px;border-top:1px solid #EBEBEB}
@media (max-width:1100px){.bis-layout{grid-template-columns:minmax(0,1fr)}.bis-side{position:static;height:auto!important}.bis-fit{transform:none!important;width:100%!important}}
`;

const ui = {
  page: { fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif", WebkitFontSmoothing: 'antialiased', color: '#303030', maxWidth: 1280, margin: '0 auto', padding: '16px 16px 0', display: 'flex', flexDirection: 'column', gap: 16 },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 },
  h1: { fontSize: 20, fontWeight: 550, margin: '0 0 4px', color: '#303030' },
  card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)' },
  muted: { fontSize: 13, color: '#616161', margin: '4px 0 12px' },
  hint: { fontSize: 12, color: '#616161', fontWeight: 400 },
  field: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: '#303030', fontWeight: 500, marginBottom: 16 },
  input: { height: 36, padding: '0 10px', border: '1px solid #D4D4D4', borderRadius: 8, fontSize: 14, width: '100%', maxWidth: 420, background: '#fff', color: '#303030' },
  color: { width: 36, height: 36, border: '1px solid #D1D5DB', borderRadius: 6, padding: 2 },
  row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 },
  segOn: { background: '#303030', color: '#fff', border: '1px solid #303030', borderRadius: 8, padding: '6px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  segOff: { background: '#fff', color: '#303030', border: '1px solid #D4D4D4', borderRadius: 8, padding: '6px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '8px 6px', fontSize: 11, color: '#616161', fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', borderBottom: '1px solid #E3E3E3' },
  td: { padding: '8px 6px', fontSize: 13, borderBottom: '1px solid #F1F1F1' },
  split: { display: 'flex', height: 26, borderRadius: 8, overflow: 'hidden', maxWidth: 420, fontSize: 11.5, fontWeight: 600, margin: '4px 0' },
  splitWa: { background: '#1FA855', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'width .3s', whiteSpace: 'nowrap', overflow: 'hidden' },
  splitEm: { background: '#E2E8F0', color: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'width .3s', whiteSpace: 'nowrap', overflow: 'hidden' },
  pctBox: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#303030' },
  waBtn: { background: '#1FA855', color: '#fff', borderRadius: 8, padding: '7px 12px', fontSize: 13, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' },
  linkBtn: { background: 'none', border: 'none', padding: 0, color: '#2C6ECB', fontSize: 13, fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap' },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' },
  people: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 },
  person: { display: 'flex', alignItems: 'center', gap: 10, background: '#fff', border: '1px solid #EBEBEB', borderRadius: 8, padding: '8px 10px' },
  personIcon: { width: 28, height: 28, borderRadius: '50%', background: '#F1F1F1', color: '#303030', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  personMain: { display: 'block', fontSize: 13, fontWeight: 500, color: '#303030', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  thumb: { width: 28, height: 28, borderRadius: 6, background: '#EEE', display: 'inline-block' },
  save: { background: '#303030', color: '#fff', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 550, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', boxShadow: '0 1px 0 rgba(0,0,0,.2), inset 0 1px 0 rgba(255,255,255,.12)' },
  saveLight: { background: '#fff', color: '#1A1A1A', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' },
  ok: { fontSize: 13, color: '#0C5132' },
  error: { fontSize: 13, color: '#DC2626' },
  pill: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500, borderRadius: 999, padding: '3px 10px' },
  pillOn: { background: '#ECFDF5', color: '#065F46' },
  pillOff: { background: '#FFF7ED', color: '#9A3412' },
  dot: { width: 7, height: 7, borderRadius: '50%' },
  sectionHead: { display: 'flex', gap: 12, alignItems: 'flex-start', margin: '0 0 16px', flex: 1, minWidth: 0 },
  sectionIcon: { width: 34, height: 34, borderRadius: 10, background: '#F1F1F1', color: '#303030', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  sectionTitle: { display: 'block', fontSize: 15, fontWeight: 600, color: '#303030' },
  sectionText: { display: 'block', fontSize: 13, color: '#616161', marginTop: 2 },
  group: { fontSize: 12.5, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: '#303030', margin: '8px 0 10px' },
  toggles: { display: 'flex', flexDirection: 'column', gap: 8 },
  toggleRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, background: '#F7F7F7', borderRadius: 10, padding: '10px 12px' },
  stat: { display: 'flex', flexDirection: 'column', gap: 2, background: '#F7F7F7', borderRadius: 10, padding: '10px 12px' },
  statLabel: { fontSize: 12, color: '#616161' },
  statValue: { fontSize: 20, fontWeight: 600, color: '#303030' },
  offCard: { background: '#fff', borderRadius: 12, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 0 0 1px rgba(0,0,0,.06)', padding: '32px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 },
  offIcon: { width: 44, height: 44, borderRadius: 12, background: '#F1F1F1', color: '#303030', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  offTitle: { fontSize: 16, fontWeight: 600, margin: 0, color: '#303030' },
  offText: { fontSize: 13.5, color: '#616161', margin: '0 0 6px', maxWidth: 440, lineHeight: 1.5 },
  tip: { fontSize: 12.5, color: '#616161', background: '#F7F7F7', borderRadius: 8, padding: '8px 12px', margin: '0 0 4px' },
  switchWrap: { display: 'inline-flex', alignItems: 'center', gap: 10, flexShrink: 0 },
  switchText: { fontSize: 13, fontWeight: 600 },
  toggle: { position: 'relative', display: 'inline-flex', alignItems: 'center', width: 32, height: 18, borderRadius: 9, border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0 },
  knob: { position: 'absolute', left: 2, width: 14, height: 14, background: '#fff', borderRadius: '50%', transition: 'transform 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,.2)' },
};
