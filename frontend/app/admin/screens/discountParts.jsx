'use client';

// The parts the four Discounts tabs share (phase 191): a setting that opens in place, colour and word fields, and the
// shop page a preview stands in.
import { useState } from 'react';
import { Field, Icon, Seg, Switch } from '../look';

const HEX = /^#[0-9a-fA-F]{6}$/;
const DOWN = 'M6 9.500l6 6 6-6';
/** Icons the shared set doesn't have. */
export const OWN = {
  words: 'M5 7h14M5 12h14M5 17h8',
  colours: 'M12 4c3.500 4 5.500 6.800 5.500 9.500a5.500 5.500 0 01-11 0C6.500 10.800 8.500 8 12 4z',
  bar: 'M3.500 5.500h17v5h-17zM6 15h12M6 18.500h8',
};
const TICK = 'm6 12.500 4 4 8-8.500';

/**
 * One line per setting: its name, what it is set to, and a switch or an arrow. Pressing the name opens the fields under it.
 * A line with a switch has fields only while it is on. The fields stay in the page while closed (hidden). say: always shown.
 */
export function Fold({ id, icon, tone, name, value, chip, open, onOpen, on, onSwitch, label, off, locked, say, children, ...more }) {
  const has = !!children && (onSwitch ? !!on : true);
  const now = has && open === id;
  return (
    <li className={`lo-ro${now ? ' is-now' : ''}${tone ? ` t-${tone}` : ''}`} {...more}>
      <div className="lo-rw">
        <span className="lo-sq"><Icon name={icon} d={OWN[icon]} /></span>
        <span className="ds-nv">
          {has
            ? <button type="button" className="lo-nm" aria-expanded={now} onClick={() => onOpen(now ? '' : id)}>{name}</button>
            : <span className={`lo-nm${locked ? ' is-q' : ''}`}>{name}</span>}
          {value ? <span className="ds-v">{value}</span> : null}
        </span>
        {chip}
        {onSwitch ? <Switch on={on} label={label || name} disabled={off} onChange={(v) => { onSwitch(v); if (children) onOpen(v ? id : ''); }} />
          : has ? <span className={`ds-ar${now ? ' is-up' : ''}`}><Icon d={DOWN} /></span> : null}
      </div>
      {say ? <p className="ds-q ds-sy">{say}</p> : null}
      {has ? <div className="ds-in" hidden={!now}>{children}</div> : null}
    </li>
  );
}

/** A label over something that isn't one field (a <label> would press its first button). */
export const Group = ({ label, plain, children }) => <div className="lo-f" {...(plain ? {} : { role: 'group', 'aria-label': label })}>{label}{children}</div>;

/** One line of shop text. The room left shows only near the end. */
export const Words = ({ label, value, max, hint, onChange, ...input }) => (
  <Field className={`lo-f${max >= 80 ? ' is-w' : max >= 60 ? ' is-m' : ''}`} label={label} hint={(value || '').length > max * 0.8 ? `${(value || '').length} of ${max}` : hint}>
    <input className="lo-i" type="text" value={value || ''} maxLength={max} onChange={(e) => onChange(e.target.value)} {...input} />
  </Field>
);

/** A number with its unit in the same box. */
export const Num = ({ label, unit, hint, error, ...input }) => (
  <Field label={label} hint={hint} error={error}>
    <span className="lo-ix"><input className="lo-i" type="number" {...input} /><span>{unit}</span></span>
  </Field>
);

/** #RRGGBB, typed or picked. Only a whole colour is passed on. */
export function Hex({ label, pick, value, disabled, onPick }) {
  const [typed, setTyped] = useState(null);
  const shown = HEX.test(value || '') ? value : '';
  return (
    <span className="lo-ix ds-hx">
      <input type="color" aria-label={pick || `Pick ${label.toLowerCase()}`} disabled={disabled} value={shown || '#ffffff'} onChange={(e) => onPick(e.target.value)} />
      <input className="lo-i" type="text" aria-label={label} disabled={disabled} maxLength={7} placeholder="#" value={typed === null ? shown : typed}
        onChange={(e) => { const v = e.target.value; setTyped(v); if (HEX.test(v)) onPick(v); }} onBlur={() => setTyped(null)} />
    </span>
  );
}

const isLight = (hex) => [1, 3, 5].reduce((n, i, k) => n + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][k], 0) > 170;

/** Ready colours, then one of your own. list: [{ name, hex }]. none: the word for "no colour". */
export const Colours = ({ label, list, value, none, disabled, onPick }) => (
  <Group label={label}>
    <div className="ds-cs">
      {none ? <button type="button" className={`ds-no${value ? '' : ' on'}`} aria-pressed={!value} disabled={disabled} onClick={() => onPick('')}>{none}</button> : null}
      {list.map(({ name, hex }) => {
        const on = (value || '').toLowerCase() === hex.toLowerCase();
        return (
          <button type="button" key={hex} className={`ds-c${isLight(hex) ? ' is-li' : ''}`} style={{ background: hex }} title={name} aria-label={name || hex} aria-pressed={on} disabled={disabled} onClick={() => onPick(hex)}>
            {on ? <Icon d={TICK} /> : null}
          </button>
        );
      })}
      <Hex label={label} value={value} disabled={disabled} onPick={onPick} />
    </div>
  </Group>
);

/** Auto, White or Dark for the text on a colour. */
export const Tone = ({ label, value, custom, disabled, onPick }) => (
  <Group label={label}>
    <fieldset className="ds-fs" disabled={disabled}><Seg label={label} value={value || 'auto'} list={[['auto', 'Auto'], ['white', 'White'], ['dark', 'Dark'], ...(custom ? [['custom', 'Custom']] : [])]} onChange={onPick} /></fieldset>
  </Group>
);

/** The products picked in Shopify's own picker. */
export const Picked = ({ label, list, onRemove, removeLabel, onPick, button, error }) => (
  <div aria-label={label} className="ds-pr">
    {list.map((p) => (
      <div key={p.id} className="ds-pi">
        <span className="lo-sq">{p.image ? <img src={p.image} alt="" /> : <Icon name="cart" />}</span>
        <span>{p.title || `Product ${p.id}`}</span>
        <button type="button" className="lo-xx" aria-label={removeLabel(p)} onClick={() => onRemove(p)}><Icon name="close" /></button>
      </div>
    ))}
    <button type="button" className="lo-btn is-l is-s" onClick={onPick}>{button}</button>
    {error ? <small className="lo-er" role="alert">{error}</small> : null}
  </div>
);

/** The seller's shop as a shopper sees it. bar: on top of the page. over: a popup on it. children: what a product page shows under its price. */
export const Shop = ({ store, bar, over, wide, page, photo, children }) => (
  <div className={`lo-win ds-sh${wide ? ' is-wide' : ''}`}>
    {bar}
    <div className="ds-st">{store}</div>
    {page || (
      <div className="ds-pg">
        <div className="ds-ph">{photo ? <img src={photo} alt="" /> : <Icon name="cart" />}</div>
        <div className="ds-tx">{children || <><b /><i /><i className="is-s" /></>}</div>
      </div>
    )}
    {over ? <div className="ds-ov"><div>{over}</div></div> : null}
  </div>
);

export const PARTS_CSS = `
.ds-sh button{text-align:center}
.ds-p{display:flex;flex-direction:column;flex:1;min-width:0}.ds-p[hidden],.ds-in[hidden]{display:none}
.ds-nv{display:flex;align-items:center;gap:12px;flex:1;min-width:0}.ds-l .lo-nm{flex:0 0 250px}.ds-l .lo-nm.is-q{color:#78716C}.ds-l .lo-nm:last-child{flex:1}
.ds-v{flex:1;min-width:0;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ds-ar{flex:none;width:36px;display:grid;place-items:center;color:#78716C}.ds-ar .lo-ic{width:16px;height:16px;transition:transform .2s}.ds-ar.is-up .lo-ic{transform:rotate(180deg)}
.ds-in{display:grid;gap:18px;padding:6px 16px 20px 56px;animation:lo-in .26s var(--ease)}
.ds-in .lo-g{grid-template-columns:repeat(auto-fit,minmax(168px,1fr))}
.ds-in .ds-wg{grid-template-columns:repeat(2,minmax(0,1fr))}.ds-wg .is-w{grid-column:1/-1}.ds-in .lo-ix>.lo-i{height:38px}.ds-p>.ds-l:last-of-type{padding-bottom:16px}
.ds-h{padding:26px 12px 8px;font-weight:400;font-size:14.5px;line-height:20px;color:#57534E}
.ds-t{display:flex;align-items:center;justify-content:space-between;gap:12px}.ds-q{font-size:13px;line-height:18px;color:#6B6560}.ds-q code{font:inherit;color:#0B0B12}
.ds-sy{margin:-4px 0 0;padding:0 70px 12px 56px}.ds-w{color:#8A5300}
.ds-op{display:flex;flex-wrap:wrap;gap:12px 26px}.ds-col{display:grid;gap:12px}
.ds-sw{display:flex;align-items:center;justify-content:space-between;gap:16px;font-weight:550;color:#1C1917}.ds-sw small{display:block;font-size:13px;line-height:18px;font-weight:400;color:#6B6560}
.ds-cs{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ds-c{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;color:#fff;box-shadow:inset 0 0 0 1px rgba(28,25,23,.14)}.ds-c.is-li{color:#0B0B12}.ds-c .lo-ic{width:15px;height:15px;stroke-width:2.4}.ds-c:disabled,.ds-fs:disabled,.ds-hx:has(:disabled){opacity:.45}
.ds-no{height:30px;padding:0 13px;border-radius:99px;font-size:13.5px;font-weight:550;color:#57534E;box-shadow:inset 0 0 0 1px #D6D3CE;white-space:nowrap}.ds-no.on{color:#0B0B12;box-shadow:inset 0 0 0 1px var(--ac)}
.ds-hx{width:128px}.ds-hx .lo-i{height:34px;padding:0 10px 0 8px;font-size:13.5px}.ds-hx input[type=color]{flex:none;width:22px;height:22px;margin-left:8px;padding:0;border:0;border-radius:50%;background:none;cursor:pointer}.ds-hx input[type=color]::-webkit-color-swatch-wrapper{padding:0}.ds-hx input[type=color]::-webkit-color-swatch{border:0;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(28,25,23,.18)}
.ds-fs{border:0;margin:0;padding:0;min-width:0}
.ds-pr{display:grid;gap:8px;justify-items:start}.ds-pi{display:flex;align-items:center;gap:12px;width:100%;min-height:36px;color:#0B0B12}.ds-pi>span:nth-child(2){flex:1;min-width:0}
.ds-ad .lo-btn{flex:none}
.ds-un{width:7px;height:7px;border-radius:50%;background:#D97706}
.ds-own{display:inline-block;width:6px;height:6px;margin-left:6px;border-radius:50%;background:#0B0B12;vertical-align:2px}
.ds-fo{display:contents}.ds-fo .lo-foot p.lo-er{color:#B42318;font-weight:500}
.lo-rw>.lo-xx{position:relative;z-index:1;margin:0 -6px}
.ds-sh{position:relative;max-width:372px;flex:none;min-height:520px;display:flex;flex-direction:column}.ds-sh.is-wide{max-width:none}
.ds-st{flex:none;padding:16px 18px 13px;text-align:center;font:600 15px/20px var(--disp);letter-spacing:-.02em;color:#0B0B12;text-transform:capitalize;border-bottom:1px solid #EFEDE9}
.ds-pg{padding:16px 18px 22px;display:grid;gap:14px;align-content:start;flex:1}.is-wide .ds-pg{grid-template-columns:1fr 1.2fr}
.ds-ph{display:grid;place-items:center;height:140px;border-radius:12px;background:#F1F0ED;color:#B9B5AF}.ds-ph{overflow:hidden}.ds-ph img{width:100%;height:100%;object-fit:cover}.ds-ph .lo-ic{width:44px;height:44px;stroke-width:1.1}
.ds-tx{display:grid;gap:10px;align-content:start}.ds-tx>b:empty,.ds-tx>i{display:block;height:13px;border-radius:7px;background:#EAE8E4;width:62%}.ds-tx>i{height:10px;width:88%}.ds-tx>i.is-s{width:70%}
.ds-nm{font-weight:600;font-size:16px;line-height:22px;color:#0B0B12}.ds-nm span{display:block;font-weight:500;font-size:15px;color:#57534E}
.ds-by{display:grid;place-items:center;height:42px;border-radius:9px;background:#1C1917;color:#fff;font-weight:600}
.ds-ov{position:absolute;inset:0;display:grid;place-items:center;padding:18px;background:rgba(11,11,18,.42)}.ds-ov>div{width:100%;max-width:312px}
@media (min-width:1620px){.ds-l .lo-nm{flex-basis:270px}.ds-sh{max-width:400px;min-height:640px}.ds-ph{height:190px}}
@media (max-width:1619px){.ds-wg .is-m{grid-column:1/-1}}
@media (min-width:1100px) and (max-width:1619px){.ds-l .lo-nm{flex-basis:200px}}
@media (max-width:1099px){.ds-nv{display:block;padding:7px 0}.ds-l .lo-nm,.ds-v{display:block;width:100%;text-align:left}.ds-v{font-size:13px;line-height:18px}.ds-in{padding-left:12px}.ds-sy{padding:0 64px 12px 56px}.ds-in .ds-wg{grid-template-columns:repeat(2,minmax(0,1fr))}.ds-wg .is-w{grid-column:1/-1}.ds-in .lo-ix>.lo-i{height:38px}.ds-p>.ds-l:last-of-type{padding-bottom:16px}
.ds-h{padding-top:20px}}
@media (max-width:759px){.ds-in .lo-g:has(.lo-ix){grid-template-columns:repeat(2,minmax(0,1fr));align-items:end}.ds-in .ds-wg{grid-template-columns:minmax(0,1fr)}.ds-in{padding:4px 10px 18px}.ds-sh{margin:0 auto;width:100%}.ds-sh{min-height:440px}.ds-ph{height:130px}.ds-hx .lo-i{height:38px;font-size:16px}.ds-hx{width:138px}.ds-c{width:34px;height:34px}}
`;
