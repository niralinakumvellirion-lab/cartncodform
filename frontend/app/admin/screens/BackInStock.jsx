'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiGet, apiSend } from '../../../lib/api';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import { useStoreProduct } from '../../../lib/storeProduct';
import { seenLabel } from '../components/CodButtonSetup';
import { useCurrency, useMoney } from '../components/money';
import { Phone } from '../automation/parts';
import InlineStyle from '../../components/InlineStyle';
import { Button, Empty, Field, Icon, Loading, Note, Numbers, Page, SaveBar, Section, Seg, Side, Switch, leaveFirst } from '../look';
import { AddToPage, Colour, HEX, Line, OnPage, OnStore, WidgetStyle, useBigScreen, useStoreFace } from './widgetParts';
import BackInStockPreview, { alertWords, sampleOf, RESTOCK_TEXT_DEFAULTS, RESTOCK_TEXT_MAX, PRICE_TEXT_DEFAULTS, PRICE_TEXT_MAX, EMAIL_DELAYS, whatsappPercent } from './BackInStockPreview';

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
    waIsBack: 'is back',
    off: 'Shoppers tap “Notify me” on a sold-out size, and hear from you when it is back.',
    empty: 'When a shopper taps “Notify me” on a sold-out size, it shows up here.',
    waNote: 'When the size is back, it waits for you under Waiting list: one tap sends it. {link} becomes the product link.',
    fills: '{product} and {size} are filled in for each shopper.',
    lineLabel: 'Sold-out line',
    lineHint: '{size} becomes the size, e.g. M',
    doneHint: '{size} becomes the size, e.g. M',
    block: 'back-in-stock',
    icon: 'stock',
  },
  price: {
    api: '/api/price-drop',
    title: 'Price drop',
    name: 'price drop',
    waIsBack: 'is cheaper now',
    off: 'Shoppers tap “Notify me if the price drops”, and hear from you when you lower it.',
    empty: 'When a shopper taps “Notify me if the price drops”, it shows up here.',
    waNote: 'When the price drops, it waits for you under Waiting list: one tap sends it. {link} becomes the product link.',
    fills: '{product}, {size}, {price} and {oldPrice} are filled in for each shopper.',
    lineLabel: 'Price line',
    lineHint: '{price} becomes the current price, e.g. ₹1,499',
    doneHint: '',
    block: 'price-drop',
    icon: 'drop',
  },
};
export const DROP_STEPS = [1, 3, 5, 10, 15, 20, 25, 30, 40, 50];
// Button corners as three plain choices (the stored value is still 0–24 px; 8 is the default).
export const NOTIFY_CORNERS = [[0, 'Square'], [8, 'Rounded'], [24, 'Pill']];

const WAYS = [
  { id: 'whatsapp', name: 'WhatsApp', icon: 'wa', tone: 'done', hl: 'channelWhatsapp' },
  { id: 'push', name: 'Notification', icon: 'push', tone: 'look', hl: 'channelPush' },
  { id: 'email', name: 'Email', icon: 'mail', tone: 'cart', hl: 'channelEmail' },
];

/**
 * "Back in stock" / "Price drop" (kind): on/off, who is waiting and the last 30 days, the "Notify me" box (words,
 * colour, corners), and the alerts (WhatsApp, notification, email) with their words, next to a live preview.
 */
export default function BackInStockScreen({ shop, kind = 'restock' }) {
  const storeProduct = useStoreProduct(shop);
  const currency = useCurrency(); // the store's currency
  const money = useMoney();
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
  const [highlight, setHighlight] = useState(null);
  const [boxView, setBoxView] = useState('form');
  const [openSize, setOpenSize] = useState(null); // variantId whose people list is open
  const [people, setPeople] = useState({}); // variantId → { list } | { loading } | { error }
  const [waList, setWaList] = useState(null); // WhatsApp alerts ready for the seller to send
  const [tab, setTab] = useState('list'); // list · button · alerts
  const [way, setWay] = useState(''); // the alert whose words are open
  const big = useBigScreen();
  const [panelAsked, setPanelOpen] = useState(null); // the panel's words shown: the seller's choice
  const [savedJson, setSavedJson] = useState(''); // settings as last loaded / saved, to spot unsaved changes
  const router = useRouter();
  const store = useStoreFace(shop);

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

  if (loadError) return <Page title={K.title} note={<Note bad>{loadError}</Note>}><Empty title="Nothing to show" /></Page>;
  if (!settings) return <Page title={K.title}><Loading /></Page>;

  const enabled = !!settings.enabled;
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

  async function save(next = settings) {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const d = await apiSend(`${K.api}/${shop}/config`, 'PUT', { settings: next });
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
    leaveFirst(() => router.push(`/admin/customers/${encodeURIComponent(profileId)}?shop=${encodeURIComponent(shop)}`));
  }

  // Unsaved changes: the settings differ from what was last loaded or saved.
  const dirty = savedJson !== '' && JSON.stringify(settings) !== savedJson;
  function discard() {
    setSettings(JSON.parse(savedJson));
    setError('');
    setMessage('');
  }

  // Focus or a click in the box's settings: the preview shows that state and outlines the part (data-hl).
  const pick = (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-hl]') : null;
    if (!el) { setHighlight(null); return; }
    const key = el.getAttribute('data-hl');
    setHighlight({ key });
    setBoxView(key === 'successText' ? 'done' : key === 'whatsappPercent' || key === 'partialText' ? 'wa' : 'form');
  };
  function openTab(id) {
    setTab(id);
    setHighlight(null);
  }

  function textField(label, k, opts = {}) {
    const Tag = opts.multiline ? 'textarea' : 'input';
    return (
      <Field key={k} label={label} hint={opts.hint} data-hl={k}>
        <Tag
          className="lo-i"
          type={opts.multiline ? undefined : 'text'}
          maxLength={TMAX[k]}
          value={texts[k] ?? TDEF[k]}
          onChange={(e) => setText(k, e.target.value)}
          placeholder={TDEF[k]}
          aria-label={opts.name || label}
        />
      </Field>
    );
  }

  const ov = overview && !overview.failed ? overview : null;
  const corner = cornerValue(settings.buttonRadius);
  const waPct = whatsappPercent(settings.whatsappPercent);
  const themeHref = addProductBlockUrl(shop, K.block);
  const onWays = WAYS.filter((w) => channels[w.id]);
  const shown = onWays.find((w) => w.id === way) || onWays[0];
  const delay = EMAIL_DELAYS.find(([v]) => v === (settings.emailDelayMinutes ?? 60));
  const seen = seenLabel(seenAt);
  const panelOpen = panelAsked === null ? big : panelAsked; // a big screen has room for them

  const button = (
    <div onFocusCapture={pick} onMouseDownCapture={pick} role="group" aria-label="Notify me button">
      <Section title="Button">
        <div className="lo-g">
          {textField('Words', 'triggerText', { name: 'Button on the page' })}
          <Colour value={settings.accentColor} onChange={(accentColor) => set({ accentColor })} data-hl="accentColor" />
          <div className="lo-f" data-hl="buttonRadius">Corners
            <Seg label="Button corners" value={corner} list={NOTIFY_CORNERS} onChange={(v) => set({ buttonRadius: v })} />
            {NOTIFY_CORNERS.some(([v]) => v === corner) ? null : <small>{corner} px now</small>}
          </div>
        </div>
        {!isPrice && (
          <Line name="Take the place of “Buy it now” on a sold-out size" data-hl="triggerText">
            <Switch on={settings.replaceBuyNow !== false} label="Replace Buy it now" onChange={(v) => set({ replaceBuyNow: v })} />
          </Line>
        )}
      </Section>
      <Section title="Panel that opens" right={<Button kind="l" small aria-expanded={panelOpen} onClick={() => setPanelOpen(!panelOpen)}>{panelOpen ? 'Hide the words' : 'Change the words'}</Button>}>
        {channels.whatsapp && channels.email && (
          <Line name="The % ring fills by" data-hl="whatsappPercent">
            <span className="bk-pc">
              <span>WhatsApp <Percent label="WhatsApp priority in percent" value={waPct} onChange={(v) => set({ whatsappPercent: v })} /></span>
              <input type="range" min={0} max={100} step={5} value={waPct} onChange={(e) => set({ whatsappPercent: Number(e.target.value) })} aria-label="WhatsApp priority" />
              <span>Email <Percent label="Email priority in percent" value={100 - waPct} onChange={(v) => set({ whatsappPercent: 100 - v })} /></span>
            </span>
          </Line>
        )}
        {panelOpen && (
          <div className="lo-g">
            {textField(K.lineLabel, 'boxTitle', { hint: K.lineHint })}
            {textField('Second line', 'chanceLabel')}
            {textField('Small text', 'boxText')}
            {textField('Button in the panel', 'buttonText')}
            {textField('Inside the email box', 'emailPlaceholder')}
            {channels.whatsapp && textField('Inside the WhatsApp box', 'whatsappPlaceholder')}
            {channels.whatsapp && textField('Under the WhatsApp box', 'whatsappHint')}
            {channels.whatsapp && channels.email && textField('Under the email box', 'emailHint', { hint: `{time} becomes ${delay && delay[0] ? delay[1] : 'your email wait'}` })}
            {channels.whatsapp && channels.email && textField('After one of the two', 'partialText', { hint: '{next} becomes WhatsApp or email' })}
            {textField('After signing up', 'successText', { hint: K.doneHint })}
          </div>
        )}
      </Section>
      {seen ? <Section><OnPage href={themeHref} when={seen} /></Section> : null}
    </div>
  );

  const words = {
    whatsapp: () => textField('Message', 'whatsappMessage', { name: 'WhatsApp message', multiline: true, hint: `${K.waNote}` }),
    push: () => <>
      {textField('Title', 'pushTitle', { name: 'Notification title' })}
      {textField('Message', 'pushBody', { name: 'Notification text', multiline: true, hint: K.fills })}
    </>,
    email: () => <>
      {!isPrice && (
        <Field label="When">
          <select className="lo-i" value={settings.emailDelayMinutes ?? 60} onChange={(e) => set({ emailDelayMinutes: Number(e.target.value) })} aria-label="Send email alerts after">
            {EMAIL_DELAYS.map(([v, l]) => <option key={v} value={v}>{v === 0 ? 'Right away' : `${l} after the size is back`}</option>)}
          </select>
        </Field>
      )}
      {textField('Subject', 'emailSubject', { name: 'Email subject' })}
      {textField('Message', 'emailBody', { name: 'Email text', multiline: true, hint: K.fills })}
    </>,
  };
  const whenSent = { whatsapp: 'You send it', push: 'At once', email: isPrice || !delay || delay[0] === 0 ? 'At once' : `${delay[1]} later` };

  const alerts = (
    <div role="group" aria-label="Alerts">
      {isPrice && (
        <Section>
          <Line name="Tell them when the price drops by">
            <select value={settings.minDropPercent ?? 5} onChange={(e) => set({ minDropPercent: Number(e.target.value) })} className="lo-i bk-dr" aria-label="Minimum price drop">
              {DROP_STEPS.map((v) => <option key={v} value={v}>{v}% or more</option>)}
            </select>
          </Line>
        </Section>
      )}
      <ul className="bk-wa">
        {WAYS.map((w) => {
          const on = !!channels[w.id];
          const open = on && shown && shown.id === w.id;
          return (
            <li key={w.id} className={`lo-ro${open ? ' is-now' : ''}`}>
              <div className="lo-rw">
                <span className={`lo-sq t-${w.tone}`}><Icon name={w.icon} /></span>
                {on ? <button type="button" className="lo-nm" aria-expanded={open} onClick={() => setWay(w.id)}>{w.name}</button> : <span className="lo-nm is-off">{w.name}</span>}
                {on ? <span className="lo-co">{whenSent[w.id]}</span> : null}
                {/* at least one stays on */}
                <Switch on={on} label={`Notify by ${w.id}`} disabled={on && onWays.length === 1} onChange={(v) => { setChannel(w.id, v); if (v) setWay(w.id); }} />
              </div>
              {open ? <div className="bk-fo">{words[w.id]()}</div> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );

  const list = (
    <Waiting
      K={K} isPrice={isPrice} ov={ov} failed={!!(overview && overview.failed)} currency={currency}
      waList={waList || []} onSent={markWaSent}
      openSize={openSize} people={people} onSize={toggleSize} onCustomer={openCustomer}
    />
  );
  // Off: what it does. People who asked before are still listed.
  const asked = !!(ov && (ov.waiting.length || ov.last30.sent)) || !!(waList && waList.length);

  const preview = tab === 'alerts' && enabled && shown ? (
    <div className={`lo-fo bk-ph is-${shown.id}`} style={{ '--bk': HEX.test(settings.accentColor || '') ? settings.accentColor : undefined }}>
      <Phone m={{ id: isPrice ? 'price_drop' : 'back_in_stock', ways: { whatsapp: {} } }} way={shown.id} store={store}
        words={alertWords(kind, settings, shown.id, sampleOf(storeProduct, money))} photo={shown.id !== 'whatsapp' && storeProduct ? storeProduct.image : null} />
    </div>
  ) : (
    <BackInStockPreview product={storeProduct} kind={kind} settings={settings} shopName={store.name} money={money}
      highlight={highlight} boxView={boxView} onBoxViewChange={setBoxView} />
  );

  return (
    <Page
      title={K.title}
      beside={!dirty && message ? <span className="lo-ch is-ok" role="status">{message}</span> : null}
      right={<OnStore name={K.title} on={enabled} disabled={saving} onChange={(v) => save({ ...settings, enabled: v })} />}
      note={enabled && !seenAt ? (
        <AddToPage href={themeHref} what="the Notify me button" where="Put it under Add to cart" quiet={dirty} />
      ) : !enabled && asked ? <Note icon={K.icon}><b>{K.title} is off.</b> {K.off}</Note> : null}
      tabs={enabled ? [
        { id: 'list', name: 'Waiting list', icon: 'clock', tone: 'cart', count: ov ? ov.waitingTotal : null },
        { id: 'button', name: 'Notify me button', icon: K.icon },
        { id: 'alerts', name: 'Alerts', icon: 'push', tone: 'offer' },
      ] : undefined}
      tab={tab} onTab={openTab}
      side={<Side auto={tab !== 'alerts' || !enabled}>{preview}</Side>}
    >
      <WidgetStyle />
      <InlineStyle css={CSS} />
      {!enabled ? (asked ? list : <Empty title={`${K.title} is off`}>{K.off}</Empty>)
        : tab === 'button' ? button : tab === 'alerts' ? alerts : list}
      <SaveBar dirty={dirty} saving={saving} error={error} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

/** 0 to 100, typed. */
const Percent = ({ label, value, onChange }) => (
  <span className="lo-ix"><input type="number" className="lo-i" min={0} max={100} step={1} value={value} aria-label={label}
    onChange={(e) => { if (e.target.value !== '') onChange(whatsappPercent(e.target.value)); }} /><span>%</span></span>
);

const ASKED = [['whatsapp', 'wa', 'by WhatsApp'], ['push', 'push', 'by notification'], ['email', 'mail', 'by email']];

/** WhatsApp alerts to send now, the last 30 days, and who is waiting for what. */
function Waiting({ K, isPrice, ov, failed, currency, waList, onSent, openSize, people, onSize, onCustomer }) {
  if (failed) return <div className="bk-er"><Note bad>Could not load the waiting list.</Note></div>;
  if (!ov) return <Loading label="Loading the waiting list" />;
  const quiet = !ov.last30.sent && !ov.waiting.length;
  return (
    <>
      {waList.length > 0 && (
        <section className="bk-se" aria-label="Send on WhatsApp">
          <h2 className="lo-h bk-h">Send now on WhatsApp</h2>
          <ul aria-label="WhatsApp alerts to send">
            {waList.map((w) => (
              <li key={w.id} className="lo-rw">
                <span className="lo-sq t-done"><Icon name="wa" /></span>
                <span className="lo-nm"><span>{w.phone}</span><small>{w.productTitle}{w.variantTitle ? `, ${w.variantTitle}` : ''} {K.waIsBack}</small></span>
                <Button kind="l" small href={w.waLink} external aria-label="Send on WhatsApp" onClick={() => onSent(w.id)}>Send</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {quiet ? (waList.length ? null : <Empty title="No one is waiting yet">{K.empty}</Empty>) : (
        <section aria-label="Results">
          <div className="bk-nu">
            <Numbers items={[
              { name: 'Alerts sent', value: ov.last30.sent },
              { name: 'Tapped', value: ov.last30.clicked },
              { name: 'Orders', value: ov.last30.orders },
              { name: 'Sales', value: shopMoney(ov.last30.revenue, currency), good: ov.last30.revenue > 0 },
            ]} />
            <span>Last 30 days</span>
          </div>
          {ov.waiting.length === 0 ? <Empty title="No one is waiting yet">{K.empty}</Empty> : (
            <>
              <div className="lo-hd bk" aria-hidden="true"><span>Product</span><span className="b-s">Size</span>{isPrice ? <span className="b-p">Price then</span> : null}<span className="b-b">Alert by</span><span className="b-d">Since</span><span className="b-n">Waiting</span></div>
              <ul aria-label="Waiting list">
                {ov.waiting.map((w) => {
                  const open = openSize === w.variantId;
                  const name = w.productTitle || 'Product';
                  return (
                    <li key={w.variantId} className={`lo-ro${open ? ' is-now' : ''}`}>
                      <div className="lo-rw bk">
                        <span className="lo-sq">{w.imageUrl ? <img src={w.imageUrl} alt="" /> : <Icon name={K.icon} />}</span>
                        <button type="button" className="lo-nm" aria-expanded={open} title={name}
                          aria-label={`${open ? 'Hide' : 'View'} who is waiting for ${name} ${w.variantTitle || ''}`.trim()} onClick={() => onSize(w.variantId)}>
                          <span>{name}</span><small>{[w.variantTitle, waitingSince(w.since)].filter(Boolean).join(', ')}</small>
                        </button>
                        <span className="lo-co b-s">{w.variantTitle || 'One size'}</span>
                        {isPrice ? <span className="lo-co b-p">{w.basePrice != null ? shopMoney(w.basePrice, w.currencyCode) : 'Checking…'}</span> : null}
                        <span className="lo-co b-b bk-as">{ASKED.filter(([k]) => w[k]).map(([k, icon, how]) => <span key={k} title={`${w[k]} ${how}`}><Icon name={icon} />{w[k]}<i>{how}</i></span>)}</span>
                        <span className="lo-co b-d">{waitingSince(w.since)}</span>
                        <span className="lo-vl b-n">{w.count}</span>
                      </div>
                      {open ? <WaitingPeople data={people[w.variantId]} onOpen={onCustomer} /> : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}

const WAY_OF = { push: 'Notification', whatsapp: 'WhatsApp', email: 'Email' };

/** People waiting for one size: how to reach them, logged-in customers, the day, a link to the customer. */
export function WaitingPeople({ data, onOpen }) {
  if (!data || data.loading) return <div className="lo-sub"><div>Loading…</div></div>;
  if (data.error) return <div className="lo-sub"><div className="lo-er" role="alert">Could not load who is waiting.</div></div>;
  if (!data.list.length) return <div className="lo-sub"><div>No one is waiting for this size any more.</div></div>;
  return (
    <ul className="lo-sub bk-pe" aria-label="People waiting">
      {data.list.map((p) => (
        <li key={p.id}>
          <span className="bk-ic" title={WAY_OF[p.channel] || 'Email'}><Icon name={p.channel === 'push' ? 'push' : p.channel === 'whatsapp' ? 'wa' : 'mail'} /><i>{WAY_OF[p.channel] || 'Email'}</i></span>
          <b>{p.channel === 'whatsapp' ? p.phone : (p.email || 'No email yet')}</b>
          {p.ready || p.customerId ? <span className="bk-x">{p.ready ? <span className="lo-ch is-ok">Ready to send</span> : null}{p.customerId ? <span className="lo-ch">Logged-in customer</span> : null}</span> : null}
          <span className="bk-d">{new Date(p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
          {p.profileId ? <button type="button" className="lo-a" onClick={() => onOpen(p.profileId)}>Open customer</button> : null}
        </li>
      ))}
    </ul>
  );
}

const CSS = `
.bk-er .lo-nx{margin:12px 0 0}
.bk-se{padding-bottom:10px;margin-bottom:6px;border-bottom:1px solid #EFEDE9}.bk-h{padding:12px 12px 0;margin-bottom:4px}
.bk-nu{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:6px}.bk-nu>span{padding:20px 16px 0 0;font-size:13.5px;color:#6B6560;white-space:nowrap}
.lo-hd.bk>span,.lo-rw.bk>.lo-co{flex:none}.lo-hd.bk>:first-child{flex:1}.bk .lo-nm small{display:none}
.bk>.b-s{width:86px;overflow:hidden;text-overflow:ellipsis}.bk>.b-p{width:84px}.bk>.b-b{width:146px}.bk>.b-d{width:62px}.bk>.b-n{width:52px;text-align:right}
.bk-as{display:flex;gap:14px}.bk-as>span,.bk-ic{position:relative;display:flex;align-items:center;gap:5px}.bk-as .lo-ic{width:15px;height:15px}.bk-as i,.bk-ic i{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.bk-pe>li{justify-content:flex-start!important}.bk-pe b{min-width:0;font-weight:500;color:#0B0B12;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bk-pe .bk-d{margin-left:auto;white-space:nowrap}.bk-pe .lo-a{white-space:nowrap}.bk-x{display:flex;flex-wrap:wrap;gap:6px}
.bk-pc{display:flex;align-items:center;gap:14px;font-weight:400;color:#57534E}.bk-pc>span{display:flex;align-items:center;gap:8px}.bk-pc .lo-i{width:44px;height:36px;padding:0 0 0 10px;text-align:right;appearance:textfield;-moz-appearance:textfield}.bk-pc .lo-i::-webkit-inner-spin-button{display:none}.bk-pc .lo-ix>span{padding:0 10px 0 2px}.bk-pc input[type=range]{width:120px;accent-color:#29845A}
.bk-dr.lo-i{width:150px}
.bk-wa .lo-nm.is-off{color:#6B6560}.bk-fo{display:grid;gap:14px;padding:4px 16px 16px 12px;animation:lo-in .26s var(--ease)}
.bk-ph.is-whatsapp .bu small{display:none}.bk-ph.is-whatsapp .bu p:last-of-type{padding-bottom:9px}.bk-ph .em .go{background:var(--bk,#0B0B12)}
@media (max-width:1619px){.bk-nu .lo-nu{gap:14px 30px}.bk>.b-d{display:none}.bk>.b-s{width:62px}.bk>.b-p{width:74px}.bk>.b-b{width:130px}.wg-li:has(.bk-pc){display:block}.bk-pc{margin-top:8px}.bk-pc input[type=range]{flex:1;width:auto;min-width:60px}
.bk-pe>li{display:grid!important;grid-template-columns:18px minmax(0,1fr) auto;gap:4px 12px!important;padding:8px 0}.bk-pe .bk-d{grid-column:3;grid-row:1}.bk-x{grid-column:2;grid-row:2}.bk-pe .lo-a{grid-column:3;grid-row:2}}
@media (min-width:760px) and (max-width:1619px){.bk-pe>li:has(.lo-a):not(:has(.bk-x)){grid-template-columns:18px minmax(0,1fr) auto auto}.bk-pe>li:not(:has(.bk-x)) .lo-a{grid-column:4;grid-row:1}}
@media (max-width:1099px){.lo-hd.bk,.bk>.lo-co{display:none!important}.bk .lo-nm small{display:block}.bk-pe{padding-left:12px!important}}
@media (max-width:759px){.bk-se .lo-nm small{white-space:normal}.bk-nu{flex-direction:column-reverse;gap:0}.bk-nu>span{padding:14px 12px 0}.bk-nu .lo-nu{gap:14px 22px;padding-top:4px}.bk-pc{flex-wrap:wrap;gap:10px 14px}.bk-pc input[type=range]{order:3;flex:1 0 100%}}
`;
