'use client';

/**
 * Phase 95 — Sticky add to cart: settings screen (phase 191: the Automation page's look, App Bridge save bar).
 * The bar shows on product pages once the theme's own button scrolls away. Rules live in the backend
 * (utils/stickyCart.js); this screen fetches, edits and renders.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { useStoreProduct } from '../../../lib/storeProduct';
import { apiGet, apiSend } from '../../../lib/api';
import CORE from '../../../lib/stickyCartCore';
import { useMoney } from '../components/money';
import useEmbedSetup from '../components/useEmbedSetup';
import { Button, Field, Loading, Note, Option, Page, Places, Section, Seg, Side, Switch } from '../look';
import StickyCartPreview from './StickyCartPreview';
import { Choices, Colour, Line, OnStore, SaveFoot, States, WidgetStyle, useStoreFace } from './widgetParts';


export const STYLE_OPTIONS = [
  { value: 'solid', label: 'Solid' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'glow', label: 'Glow' },
  { value: 'raised', label: '3D raised' },
  { value: 'outline', label: 'Outline' },
];

/** Ready-made looks: one click sets style, shape, bar and effects together. */
export const PRESETS = [
  { id: 'classic', label: 'Classic', values: { buttonStyle: 'solid', buttonShape: 'rounded', barTheme: 'light', shine: false, attention: 'none' } },
  { id: 'shine', label: 'Shiny pill', values: { buttonStyle: 'solid', buttonShape: 'pill', barTheme: 'light', shine: true, shineSpeed: 'normal', attention: 'none' } },
  { id: 'bold', label: 'Bold gradient', values: { buttonStyle: 'gradient', buttonShape: 'pill', barTheme: 'glass', shine: true, shineSpeed: 'fast', attention: 'pulse' } },
  { id: 'glow', label: 'Glow', values: { buttonStyle: 'glow', buttonShape: 'pill', barTheme: 'dark', shine: true, shineSpeed: 'slow', attention: 'none' } },
  { id: 'pop', label: '3D pop', values: { buttonStyle: 'raised', buttonShape: 'rounded', barTheme: 'tint', shine: false, attention: 'bounce' } },
  { id: 'minimal', label: 'Minimal', values: { buttonStyle: 'outline', buttonShape: 'square', barTheme: 'light', shine: false, attention: 'none' } },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const NAME = 'Sticky add to cart';
const ATTENTION = [['none', 'None'], ['pulse', 'Pulse'], ['shake', 'Shake'], ['bounce', 'Bounce'], ['heartbeat', 'Heartbeat']];
// Where a field the server refuses stands, so the seller sees it.
const TAB_OF = { buttonColor: 'look', buttonTextColor: 'look', gradientTo: 'look', attentionEvery: 'move', buttonText: 'content', soldOutText: 'content', subtext: 'content' };

function sameSettings(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A button look as one choice, drawn with the shared core: how it looks, then its radio and its name. */
function StyleTile({ label, selected, onClick, settings }) {
  const html = `<button type="button" tabindex="-1" class="${CORE.buttonClass(settings)}" style="min-width:0;width:100%;min-height:38px;font-size:13px;padding:0 10px;pointer-events:none"><span>Add to cart</span></button>`;
  return (
    <button type="button" role="radio" aria-checked={selected} aria-label={label} className="sc-ti" onClick={onClick}>
      <span aria-hidden="true" className={`ccfsa${settings.barTheme === 'dark' ? ' is-dk' : ''}`} dangerouslySetInnerHTML={{ __html: html }} />
      <span><i className="wg-ro" />{label}</span>
    </button>
  );
}

/** One thing the bar can show. */
const Shows = ({ name, on, onChange, disabled }) => <Line name={name}><Switch on={on} label={name} disabled={disabled} onChange={onChange} /></Line>;

export default function StickyCart({ shop }) {
  const storeProduct = useStoreProduct(shop);
  const embed = useEmbedSetup(shop);
  const store = useStoreFace(shop);
  const money = useMoney();
  const [tab, setTab] = useState('look');
  const [saved, setSaved] = useState(null);
  const [s, setS] = useState(null);
  const [themeColor, setThemeColor] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null); // { message, field }
  const [toast, setToast] = useState('');
  const [device, setDevice] = useState('mobile');
  const [soldOut, setSoldOut] = useState(false);

  useEffect(() => {
    if (!shop) return;
    apiGet(`/api/sticky-cart/${shop}/config`)
      .then((d) => { setSaved(d.settings); setS(d.settings); setThemeColor(d.themeColor || ''); })
      .catch(() => setLoadError('Could not load the sticky add to cart settings. Reload the page to try again.'));
  }, [shop]);

  const dirty = !!s && !!saved && !sameSettings(s, saved);
  const set = useCallback((patch) => { setS((prev) => ({ ...prev, ...patch })); setError(null); setToast(''); }, []);

  const save = useCallback(async (override) => {
    const body = override || s;
    setSaving(true);
    setError(null);
    try {
      const d = await apiSend(`/api/sticky-cart/${shop}/config`, 'PUT', { settings: body });
      setSaved(d.settings);
      setS(d.settings);
      setThemeColor(d.themeColor || '');
      setToast('Saved');
    } catch (e) {
      setError({ message: (e && e.message) || 'Could not save. Try again.', field: e && e.field });
      if (e && TAB_OF[e.field]) setTab(TAB_OF[e.field]);
    } finally {
      setSaving(false);
    }
  }, [s, shop]);

  const discard = useCallback(() => { setS(saved); setError(null); }, [saved]);

  const errorFor = (field) => (error && error.field === field ? error.message : undefined);
  const activePreset = useMemo(() => {
    if (!s) return '';
    const p = PRESETS.find((x) => Object.keys(x.values).every((k) => s[k] === x.values[k]));
    return p ? p.id : '';
  }, [s]);

  if (loadError) return <Page title={NAME}><Note bad>{loadError}</Note></Page>;
  if (!s) return <Page title={NAME}><Loading /></Page>;

  const words = (label, k, max, more = {}) => (
    <Field label={label} error={errorFor(k)}>
      <input type="text" className="lo-i" value={s[k]} maxLength={max} autoComplete="off" aria-label={label} aria-invalid={errorFor(k) ? true : undefined} onChange={(e) => set({ [k]: e.target.value })} {...more} />
    </Field>
  );
  const choice = (k, v, name, hint) => <Option name={k} checked={s[k] === v} hint={hint} onChange={() => set({ [k]: v })}>{name}</Option>;
  const colour = (label, k, more = {}) => (
    <Colour label={label} value={s[k]} picker={`${label} picker`} hex={label} fallback="#000000" error={errorFor(k)} onChange={(v) => set({ [k]: v.toUpperCase() })} {...more} />
  );

  const look = (
    <>
      <Section title="Ready-made looks">
        <div className="sc-ts" role="radiogroup" aria-label="Ready-made looks">
          {PRESETS.map((p) => (
            <StyleTile key={p.id} label={p.label} selected={activePreset === p.id} onClick={() => set(p.values)} settings={{ ...s, ...p.values }} />
          ))}
        </div>
      </Section>
      <Section title="Button">
        <div className="sc-ts is-5" role="radiogroup" aria-label="Button style">
          {STYLE_OPTIONS.map((o) => (
            <StyleTile key={o.value} label={o.label} selected={s.buttonStyle === o.value} onClick={() => set({ buttonStyle: o.value })} settings={{ ...s, buttonStyle: o.value, attention: 'none' }} />
          ))}
        </div>
        <div className="lo-g sc-g">
          <div className="lo-f">Shape<Seg label="Shape" value={s.buttonShape} list={[['pill', 'Pill'], ['rounded', 'Rounded'], ['square', 'Square']]} onChange={(v) => set({ buttonShape: v })} /></div>
          <Field label="Bar background">
            <select className="lo-i" value={s.barTheme} onChange={(e) => set({ barTheme: e.target.value })}>
              <option value="light">White</option><option value="dark">Dark</option><option value="glass">Frosted glass</option><option value="tint">Soft tint of the button colour</option>
            </select>
          </Field>
        </div>
      </Section>
      <Section title="Colour">
        <div className="sc-op" role="radiogroup" aria-label="Button colour">
          {choice('colorMode', 'theme', 'Match my store', HEX_RE.test(themeColor || '') ? undefined : 'Shows here after you open a product page of your store once')}
          {choice('colorMode', 'custom', 'Choose my own')}
        </div>
        {s.colorMode === 'custom' ? (
          <div className="lo-g sc-g sc-cs">
            {colour('Button', 'buttonColor')}
            {colour('Button text', 'buttonTextColor')}
            {s.buttonStyle === 'gradient' ? colour('Gradient end', 'gradientTo', { hint: 'Empty: a shade of the button colour' }) : null}
          </div>
        ) : null}
      </Section>
    </>
  );

  const move = (
    <>
      <Section>
        <Line name="Shine"><Switch on={s.shine} label="Shine" onChange={(v) => set({ shine: v })} /></Line>
        {s.shine ? <Line name="Shine speed"><Seg label="Shine speed" value={s.shineSpeed} list={[['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]} onChange={(v) => set({ shineSpeed: v })} /></Line> : null}
      </Section>
      <Section title="Movement of the button">
        <Choices label="Attention move" value={s.attention} list={ATTENTION} onChange={(v) => set({ attention: v })} />
        {s.attention === 'shake' || s.attention === 'bounce' || s.attention === 'heartbeat' ? (
          <Line name="Repeat every">
            <label className="sc-ev"><input type="range" min={3} max={20} value={s.attentionEvery} aria-label="Repeat every" onChange={(e) => set({ attentionEvery: Number(e.target.value) })} /><output>{s.attentionEvery} seconds</output></label>
          </Line>
        ) : null}
        {errorFor('attentionEvery') ? <p className="lo-er" role="alert">{errorFor('attentionEvery')}</p> : null}
      </Section>
      <Section>
        <Line name="How the bar appears"><Seg label="How the bar appears" value={s.appear} list={[['slide', 'Slide in'], ['fade', 'Fade in']]} onChange={(v) => set({ appear: v })} /></Line>
      </Section>
    </>
  );

  const content = (
    <>
      <Section title="Words">
        <div className="lo-g">
          {words('Button text', 'buttonText', 30)}
          {words('Sold out text', 'soldOutText', 30)}
        </div>
        <div className="sc-g">{words('Small line under the price (computers)', 'subtext', 60, { placeholder: 'e.g. Free delivery · Cash on delivery available' })}</div>
      </Section>
      <Section title="The bar shows">
        <div className="sc-sh">
          <Shows name="Product photo" on={s.showImage} onChange={(v) => set({ showImage: v })} />
          <Shows name="Product name" on={s.showTitle} onChange={(v) => set({ showTitle: v })} />
          <Shows name="Price" on={s.showPrice} onChange={(v) => set({ showPrice: v })} />
          <Shows name="Old price, crossed out" on={s.showComparePrice} disabled={!s.showPrice} onChange={(v) => set({ showComparePrice: v })} />
          <Shows name="Savings badge" on={s.showSavings} disabled={!s.showPrice} onChange={(v) => set({ showSavings: v })} />
          {s.showSavings && s.showPrice ? (
            <Line name="Savings badge says"><Seg label="Savings badge says" value={s.savingsFormat} list={[['percent', 'Save 33%'], ['amount', `Save ${money(500)}`]]} onChange={(v) => set({ savingsFormat: v })} /></Line>
          ) : null}
          <Shows name="Cart icon on the button" on={s.showIcon} onChange={(v) => set({ showIcon: v })} />
          <Shows name="Size / colour choice (computers)" on={s.showVariant} onChange={(v) => set({ showVariant: v })} />
          <Shows name="Quantity (computers)" on={s.showQuantity} onChange={(v) => set({ showQuantity: v })} />
        </div>
      </Section>
    </>
  );

  const where = (
    <>
      <Section>
        <div className="lo-g">
          <Field label="Show on">
            <select className="lo-i" value={s.devices} onChange={(e) => set({ devices: e.target.value })}>
              <option value="both">Phones and computers</option><option value="mobile">Phones only</option><option value="desktop">Computers only</option>
            </select>
          </Field>
          <Field label="Position on computers">
            <select className="lo-i" value={s.desktopPosition} disabled={s.devices === 'mobile'} onChange={(e) => set({ desktopPosition: e.target.value })}>
              <option value="bottom">Bottom of the screen</option><option value="top">Top of the screen</option>
            </select>
          </Field>
        </div>
      </Section>
      <Section title="Show the bar">
        <div className="sc-op" role="radiogroup" aria-label="Show the bar">
          {choice('showWhen', 'scroll', 'After the page’s own Add to cart button scrolls away')}
          {choice('showWhen', 'always', 'All the time')}
        </div>
      </Section>
      {s.devices !== 'desktop' ? (
        <Section title="On phones">
          <div className="sc-op" role="radiogroup" aria-label="On phones">
            {choice('mobileLayout', 'bar', 'Photo, price and button')}
            {choice('mobileLayout', 'button', 'Full-width button with the price')}
          </div>
        </Section>
      ) : null}
      <Section title="When tapped">
        <div className="sc-op" role="radiogroup" aria-label="When tapped">
          {choice('action', 'cart', 'Add to cart (your theme’s cart opens as usual)')}
          {choice('action', 'checkout', 'Buy now (add and go straight to checkout)')}
        </div>
      </Section>
    </>
  );

  // The bar is set to show on the other device only.
  const notHere = (s.devices === 'mobile' && device === 'desktop' && 'phones') || (s.devices === 'desktop' && device === 'mobile' && 'computers');

  return (
    <Page
      title={NAME}
      beside={!dirty && toast ? <span className="lo-ch is-ok" role="status">{toast}</span> : null}
      right={<OnStore name={NAME} on={s.enabled} disabled={saving} onChange={(enabled) => save({ ...s, enabled })} />}
      note={(
        <>
          {error ? <Note bad onClose={() => setError(null)}>{error.message}</Note> : null}
          {embed.done === false ? (
            <Note icon="home" action={<Button small onClick={embed.openEditor}>Switch it on</Button>}><b>The bar needs the ShopiReachBoost app embed switched on in your theme.</b></Note>
          ) : null}
        </>
      )}
      tabs={[
        { id: 'look', name: 'Look', icon: 'look' },
        { id: 'move', name: 'Movement', icon: 'again', tone: 'offer' },
        { id: 'content', name: 'Content', icon: 'cart', tone: 'cart' },
        { id: 'where', name: 'Where and when', icon: 'clock', tone: 'done' },
      ]}
      tab={tab} onTab={setTab}
      side={(
        <Side auto>
          <Places label="Preview size" value={device} list={[['mobile', 'Phone'], ['desktop', 'Desktop']]} onChange={setDevice} />
          <StickyCartPreview settings={s} themeColor={themeColor} device={device} soldOut={soldOut} product={storeProduct} shopName={store.name} />
          {notHere ? <p className="sc-no">Only shows on {notHere}</p> : null}
          <States label="Preview state" value={soldOut ? 'out' : 'in'} list={[['in', 'In stock'], ['out', 'Sold out']]} onChange={(v) => setSoldOut(v === 'out')} />
        </Side>
      )}
    >
      <WidgetStyle />
      <InlineStyle css={CSS} />
      {tab === 'look' ? look : tab === 'move' ? move : tab === 'content' ? content : where}
      <SaveFoot dirty={dirty} saving={saving} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

const CSS = `
.sc-ts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.sc-ti{display:grid;min-width:0;padding:1px;border-radius:14px;box-shadow:inset 0 0 0 1px #E1DFDB;transition:box-shadow .16s}.sc-ti:hover{box-shadow:inset 0 0 0 1px #B9B5AF}.sc-ti[aria-checked=true]{box-shadow:inset 0 0 0 1px var(--ac)}
.sc-ti>span:last-child{display:flex;align-items:center;gap:8px;padding:11px 12px;font-weight:500;color:#1C1917;white-space:nowrap}.sc-ti[aria-checked=true] .wg-ro{box-shadow:inset 0 0 0 5px var(--ac)}
.sc-ti>.ccfsa{position:static;z-index:auto;display:block;padding:16px 14px;border-radius:13px 13px 0 0;background:#F5F4F1;transform:none;opacity:1;box-shadow:none;border:0;overflow:hidden}.sc-ti>.ccfsa.is-dk{background:#121212}
.sc-g{margin-top:16px}.sc-op{display:grid;gap:12px;justify-items:start}.sc-cs{padding-left:29px}
.sc-ev{display:flex;align-items:center;gap:12px;font-weight:500;color:#57534E}.sc-ev input{width:180px;accent-color:#0B0B12}.sc-ev output{min-width:76px;text-align:right;font-variant-numeric:tabular-nums}.wg-ch+.wg-li{margin-top:14px}
.sc-sh{display:grid;gap:0 44px}.sc-sh>.wg-li+.wg-li{margin-top:0}.sc-sh>.wg-li{min-height:46px;border-top:1px solid #EFEDE9}.sc-sh>.wg-li:first-child{border-top:0}
.sc-no{color:rgba(255,255,255,.76)}
@media (min-width:1620px){.sc-ts{gap:10px}.sc-ts.is-5{grid-template-columns:repeat(5,minmax(0,1fr))}.sc-sh{grid-template-columns:1fr 1fr}.sc-sh>.wg-li:nth-child(2){border-top:0}}
@media (max-width:759px){.sc-ts{grid-template-columns:1fr 1fr}.sc-cs{padding-left:0}.sc-ev input{width:120px}}
`;
