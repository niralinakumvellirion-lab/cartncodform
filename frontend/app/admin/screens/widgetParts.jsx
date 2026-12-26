'use client';

// What the Store widgets pages share (phase 191), so Reels, Play & win, Sticky add to cart, Find my size,
// Pincode checker, Back in stock, Price drop and Reviews have one shape. The frame itself is in look/.
import { useEffect, useState } from 'react';
import { apiGet } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { Button, Note, Switch } from '../look';
import { SAMPLE_PRODUCT } from './StickyCartPreview';

export const HEX = /^#[0-9A-Fa-f]{6}$/;

/** The store's name and logo for the previews; its address until they are known. */
export function useStoreFace(shop) {
  const [face, setFace] = useState({ name: String(shop || '').split('.')[0] || 'Your store' });
  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    apiGet(`/api/profiles/${encodeURIComponent(shop)}/settings`)
      .then((d) => { if (live && d && d.shopName) setFace({ name: d.shopName, logoUrl: d.logoUrl || null }); })
      .catch(() => {});
    return () => { live = false; };
  }, [shop]);
  return face;
}

/** A big desktop (1620 px and up): there is room for what stays folded elsewhere. */
export function useBigScreen() {
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const q = window.matchMedia('(min-width:1620px)');
    const see = () => setBig(!!q.matches);
    see();
    if (q.addEventListener) q.addEventListener('change', see);
    return () => { if (q.removeEventListener) q.removeEventListener('change', see); };
  }, []);
  return big;
}

/** The page's own on/off switch, at the end of the title line. It saves at once, on every page. */
export const OnStore = ({ name, on, onChange, disabled, children = 'Show on store' }) => (
  <span className="lo-on">{children}<Switch on={on} label={`Turn on ${name}`} disabled={disabled} onChange={onChange} /></span>
);

/** Discard on the left, Save on the right, under the settings while something is not saved yet. */
export function SaveFoot({ dirty, saving, error, onSave, onDiscard }) {
  if (!dirty) return error ? <div className="lo-foot is-stick wg-foot"><p className="lo-er" role="alert">{error}</p></div> : null; // the switch could not be saved
  return (
    <div className="lo-foot is-stick wg-foot" role="region" aria-label="Unsaved changes">
      {error ? <p className="lo-er" role="alert">{error}</p> : null}
      <Button kind="l" onClick={onDiscard} disabled={saving}>Discard</Button>
      <Button onClick={() => onSave()} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
    </div>
  );
}

/** Until the widget was seen on the store: the one step in the theme editor. where: "Put it under Add to cart". */
export const AddToPage = ({ href, what, where, quiet }) => (
  <Note icon="home" action={href ? <Button kind={quiet ? 'l' : ''} small href={href} external>Add to product page</Button> : null}>
    <b>Add {what} to your product page.</b> {where} in the theme editor, then click Save there.
  </Note>
);

/** After it was seen: a quiet line with a link to the same place, without adding the block a second time. */
export const OnPage = ({ href, when }) => (
  <Line name="On your product page" note={when ? `Seen ${when}` : ''}>
    <Button kind="l" small href={href.split('&addAppBlockId=')[0]} external>Open theme editor</Button>
  </Line>
);

/** One setting on one line: its name on the left, its control on the right. */
export const Line = ({ name, note, children, ...more }) => (
  <div className="wg-li" {...more}><span>{name}{note ? <small>{note}</small> : null}</span>{children}</div>
);

/** A colour: the picker and its code in one field. */
export const Colour = ({ label = 'Colour', value, onChange, fallback = '#111827', picker = 'Colour picker', hex = 'Colour hex', error, hint, ...more }) => (
  <div className="lo-f" {...more}>{label}
    <span className="lo-ix wg-co">
      <input type="color" value={HEX.test(value || '') ? value : fallback} onChange={(e) => onChange(e.target.value)} aria-label={picker} />
      <input type="text" className="lo-i" maxLength={7} value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={hex} aria-invalid={error ? true : undefined} />
    </span>
    {error ? <small className="lo-er" role="alert">{error}</small> : hint ? <small>{hint}</small> : null}
  </div>
);

/** A discount: a small number field with % after it. */
export const Percent = ({ label, value, onChange, max = 100, min = 1 }) => (
  <span className="lo-ix wg-pc"><input type="number" className="lo-i" min={min} max={max} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} /><span>%</span></span>
);

/** Ready-made colours as dots; the picker and its code stay for any other. list: [[hex, name]] */
export const Dots = ({ label, list, value, onChange }) => (
  <div className="wg-dots" role="radiogroup" aria-label={label}>
    {list.map(([hex, name]) => <button key={hex} type="button" role="radio" aria-checked={String(value).toUpperCase() === hex} aria-label={name} title={name} onClick={() => onChange(hex)}><i style={{ background: hex }} /></button>)}
  </div>
);

/** One of several, each with a small picture or none. list: [[value, name, picture]] */
export const Choices = ({ label, list, value, onChange }) => (
  <div className="wg-ch" role="radiogroup" aria-label={label}>
    {list.map(([v, name, picture]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}><i />{picture ? <span aria-hidden="true">{picture}</span> : null}{name}</button>)}
  </div>
);

/** What shoppers see, one state after the other: under the preview on the dark side. list: [[value, name]] */
export const States = ({ label, value, list, onChange }) => (
  <div className="wg-st" role="group" aria-label={label}>
    {list.map(([v, name]) => <button type="button" key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{/ \d+%$/.test(name) ? <>{name.replace(/ \d+%$/, '')}<i>{name.match(/ \d+%$/)[0]}</i></> : name}</button>)}
  </div>
);

/** The store's product page on the dark side, with the widget between the price and Add to cart. */
export const ShopPage = ({ name, product, price, after, children }) => (
  <div className="lo-win wg-pg">
    <p>{name}</p>
    <img src={product ? `${product.image}${product.image.indexOf('?') === -1 ? '?' : '&'}width=700` : SAMPLE_PRODUCT.image} alt="" />
    <b>{product ? product.title : 'Cotton Kurta'}</b>
    <span>{price}</span>
    {children}
    <div className="wg-ac" aria-hidden="true">Add to cart</div>
    {after}
  </div>
);

export const WidgetStyle = () => <InlineStyle css={CSS} />;

const CSS = `
.lo-foot.wg-foot{flex-wrap:wrap}.wg-foot .lo-er{flex:1 0 100%;color:#B42318;font-weight:500}
.wg-li{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:40px;font-weight:550;color:#1C1917}.wg-li small{display:block;font-size:13px;line-height:18px;font-weight:400;color:#6B6560}.wg-li+.wg-li:not(p){margin-top:10px}.lo-g+.wg-li,.wg-li+.lo-g{margin-top:14px}
.wg-co>input[type=color]{flex:none;width:26px;height:26px;margin-left:8px;padding:0;border:0;border-radius:8px;background:none;cursor:pointer}.wg-co>input[type=color]::-webkit-color-swatch-wrapper{padding:0}.wg-co>input[type=color]::-webkit-color-swatch{border:1px solid rgba(11,11,18,.14);border-radius:8px}.wg-co>.lo-i{padding-left:10px}
.wg-pc{width:78px}.wg-pc>.lo-i{padding:0 2px 0 12px;text-align:right;appearance:textfield;-moz-appearance:textfield}.wg-pc>.lo-i::-webkit-inner-spin-button{display:none}.wg-pc>.lo-i{height:38px}.wg-pc>span:last-child{padding:0 12px 0 2px}
.wg-dots{display:flex;flex-wrap:wrap;gap:4px;margin-left:-5px}.wg-dots button{display:grid;place-items:center;width:36px;height:36px;border-radius:50%}.wg-dots i{width:26px;height:26px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(11,11,18,.12)}.wg-dots button[aria-checked=true]{box-shadow:inset 0 0 0 1px var(--ac)}
.wg-ch{display:flex;flex-wrap:wrap;gap:8px}.wg-ch button{display:flex;align-items:center;gap:8px;height:40px;padding:0 16px 0 12px;border-radius:99px;font-weight:500;color:#292524;white-space:nowrap;box-shadow:inset 0 0 0 1px #E1DFDB;transition:box-shadow .16s}.wg-ch button:hover{box-shadow:inset 0 0 0 1px #B9B5AF}.wg-ch button[aria-checked=true]{box-shadow:inset 0 0 0 1px var(--ac);color:#0B0B12}
.wg-ch i,.wg-ro{flex:none;width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1.5px #B9B5AF;transition:box-shadow .16s}.wg-ch [aria-checked=true]>i,[aria-checked=true]>.wg-ro{box-shadow:inset 0 0 0 5px var(--ac)}
.wg-pg{max-width:360px;padding:0 16px 16px;font-family:system-ui,sans-serif}.wg-pg>p:first-child{height:40px;margin:0 -16px 14px;border-bottom:1px solid #EFEFEF;text-align:center;font-weight:650;line-height:40px}.wg-pg>img{display:block;width:100%;height:230px;margin-bottom:12px;border-radius:10px;object-fit:cover;object-position:50% 30%;background:#EFEBE4}.wg-pg>b,.wg-pg>span{display:block;font-size:16px;font-weight:650;line-height:22px}.wg-pg>span{font-weight:400}.wg-ac{display:grid;place-items:center;height:44px;margin-top:12px;border:1px solid #111;border-radius:6px;font-weight:500}
.wg-st{position:relative;z-index:3;display:flex;flex-wrap:wrap;justify-content:center;gap:2px;margin-top:auto;padding:3px;border-radius:19px;background:rgba(255,255,255,.12)}
.wg-st button{height:30px;padding:0 13px;border-radius:99px;font-size:13.5px;font-weight:550;color:rgba(255,255,255,.76);white-space:nowrap}.wg-st button.on{background:#fff;color:#0B0B12}.wg-st button:not(.on):hover{color:#fff}
.lo-f>.lo-seg{display:flex;padding:3px}.lo-f>.lo-seg button{flex:1;height:34px;padding:0 8px;text-align:center}.wg-co>.lo-i{height:38px}
@media (max-width:759px){.lo-top .lo-on{gap:0;font-size:0}.lo-nx p{flex-basis:240px}.lo-f>.lo-seg button{height:38px}.wg-co>.lo-i{height:42px}}
.wg-st i{white-space:pre;font-style:normal}
@media (max-width:1619px){.wg-st button{padding:0 9px;font-size:13px}}
@media (max-width:1099px){.wg-st i{display:none}}
@media (min-width:760px) and (max-width:1099px){.wg-st button{padding:0 7px;font-size:12.5px}}
`;
