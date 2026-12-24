'use client';

/**
 * Phase 162: how the prepaid button looks and moves. Ready-made looks, then every setting they fill in.
 * The choices, looks and drawing come from lib/prepaidButton.js (the store's own code); the server checks
 * every value again (backend/utils/prepaidOffer.sanitizeSettings).
 */
import React from 'react';
import CORE from '../../../lib/prepaidButton';

const STYLES = [['solid', 'Solid'], ['gradient', 'Gradient'], ['glow', 'Glow'], ['glass', 'Glass'], ['outline', 'Outline'], ['raised', '3D raised'], ['tint', 'Soft tint']];
const SHAPES = [['pill', 'Pill'], ['rounded', 'Rounded'], ['square', 'Square']];
const SIZES = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']];
const ICONS = [['none', 'None'], ['phone', 'UPI / phone'], ['card', 'Card'], ['bolt', 'Lightning'], ['gift', 'Gift'], ['percent', 'Percent']];
const MOVES = [['none', 'None'], ['shine', 'Shine'], ['pulse', 'Pulse'], ['bounce', 'Bounce'], ['shake', 'Shake'], ['heartbeat', 'Heartbeat'], ['gradient', 'Moving gradient'], ['border', 'Glowing border']];
const PLACES = [['top', 'At the top of the form'], ['bottom', 'Just above Place order']];

/** The look whose values are all on now, or ''. */
export function activeLook(form) {
  const hit = CORE.LOOKS.find((l) => Object.keys(l.values).every((k) => String(form[k]) === String(l.values[k])));
  return hit ? hit.id : '';
}

function Section({ title, children }) {
  return (
    <section className="ppd-sec" aria-label={title}>
      <h2 className="ppd-h">{title}</h2>
      {children}
    </section>
  );
}

export function Radios({ name, label, hideLabel = false, value, options, onChange, grid = '' }) {
  return (
    <div role="radiogroup" aria-label={label} className="ppd-field">
      {hideLabel ? null : <span className="ppd-lbl">{label}</span>}
      <div className={`ppd-radios ${grid}`}>
        {options.map(([v, l]) => (
          <label key={v} className="ppd-radio">
            <input type="radio" name={`ppd-${name}`} checked={value === v} onChange={() => onChange(v)} />
            {name === 'icon' && CORE.ICONS[v] ? <span className="ppd-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CORE.ICONS[v] }} /> : null}
            {l}
          </label>
        ))}
      </div>
    </div>
  );
}

/** Swatch + code. `auto`: the colour used while the field is empty (left out when a colour is a must). */
function ColorField({ label, value, shown, auto, onChange }) {
  const ok = CORE.HEX.test(value || '') || (auto !== undefined && !value);
  return (
    <div className="ppd-field">
      <span className="ppd-lblrow">
        <span className="ppd-lbl">{label}</span>
        {auto !== undefined && value ? <button type="button" className="ppd-link" aria-label={`${label}: automatic`} onClick={() => onChange('')}>Auto</button> : null}
      </span>
      <span className="ppd-color">
        <input type="color" aria-label={`Pick the ${label.toLowerCase()}`} value={(value ? shown : auto) || shown} onChange={(e) => onChange(e.target.value.toUpperCase())} />
        <input type="text" className={ok ? 'ppd-in' : 'ppd-in is-bad'} aria-label={`${label} code`} aria-invalid={!ok} maxLength={7}
          placeholder="Auto" value={value} onChange={(e) => onChange(e.target.value.trim())} />
      </span>
      {ok ? null : <span className="ppd-bad">Type a full colour code, like #15803D.</span>}
    </div>
  );
}

/** add: what "Add saving" puts at the end ({saving} becomes the real amount). */
function TextField({ label, value, max, onChange, add = '' }) {
  const next = `${String(value).trim()}${add}`.trim();
  return (
    <div className="ppd-field">
      <span className="ppd-lblrow">
        <span className="ppd-lbl">{label}</span>
        {add && !String(value).includes('{saving}') && next.length <= max
          ? <button type="button" className="ppd-link" aria-label={`Add saving to the ${label.toLowerCase()}`} onClick={() => onChange(next)}>Add saving</button>
          : null}
      </span>
      <input type="text" className="ppd-in" aria-label={label} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Check({ label, checked, onChange }) {
  return <label className="ppd-radio"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}

/** form: the settings being edited; shown: the same with complete colours only; set(patch). */
export default function PrepaidButtonDesign({ form, shown, set }) {
  const k = CORE.colors(shown);
  const on = activeLook(form);
  return (
    <>
      <Section title="Ready-made looks">
        <div role="radiogroup" aria-label="Ready-made looks" className="ppd-looks">
          {CORE.LOOKS.map((l) => {
            const v = { ...l.values, attention: 'none', buttonSize: 'small', showPrice: false };
            return (
              <label key={l.id} className={on === l.id ? 'ppd-look is-on' : 'ppd-look'}>
                {/* The real button, drawn small and still: the preview shows it move. */}
                <span className="ccf-pp ppd-mini" aria-hidden="true" style={cssVars(CORE.vars(v))} dangerouslySetInnerHTML={{ __html: CORE.buttonHtml(v, { main: 'Pay online' }, true) }} />
                <span className="ppd-radio"><input type="radio" name="ppd-look" aria-label={l.label} checked={on === l.id} onChange={() => set(l.values)} />{l.label}</span>
              </label>
            );
          })}
        </div>
      </Section>

      <Section title="Button">
        <div className={k.two ? 'ppd-cols ppd-cols4' : 'ppd-cols'}>
          <label className="ppd-field">
            <span className="ppd-lbl">Style</span>
            <select className="ppd-in" value={form.buttonStyle} onChange={(e) => set({ buttonStyle: e.target.value })}>
              {STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <ColorField label="Button colour" value={form.accentColor} shown={shown.accentColor} onChange={(v) => set({ accentColor: v })} />
          {k.two ? <ColorField label="Second colour" value={form.gradientTo} shown={shown.gradientTo || k.c2} auto={CORE.colors({ ...shown, gradientTo: '' }).c2} onChange={(v) => set({ gradientTo: v })} /> : null}
          <ColorField label="Text colour" value={form.buttonTextColor} shown={shown.buttonTextColor || k.text} auto={k.autoText} onChange={(v) => set({ buttonTextColor: v })} />
        </div>
        <div className="ppd-cols ppd-cols2">
          <Radios name="shape" label="Shape" value={form.buttonShape} options={SHAPES} onChange={(v) => set({ buttonShape: v })} />
          <Radios name="size" label="Size" value={form.buttonSize} options={SIZES} onChange={(v) => set({ buttonSize: v })} />
        </div>
        <Radios name="icon" label="Icon" grid="ppd-grid6" value={form.buttonIcon} options={ICONS} onChange={(v) => set({ buttonIcon: v })} />
      </Section>

      <Section title="Text">
        <div className="ppd-cols ppd-cols2">
          {form.layout === 'button' ? null : <TextField label="Heading" max={60} value={form.heading} onChange={(v) => set({ heading: v })} />}
          <TextField label="Button text" max={40} add=", save {saving}" value={form.buttonText} onChange={(v) => set({ buttonText: v })} />
          {form.showBadge ? <TextField label="Badge text" max={30} add=" {saving}" value={form.badgeText} onChange={(v) => set({ badgeText: v })} /> : null}
        </div>
        <div className="ppd-radios">
          <Check label="Price on the button" checked={form.showPrice} onChange={(v) => set({ showPrice: v })} />
          <Check label="Savings badge" checked={form.showBadge} onChange={(v) => set({ showBadge: v })} />
        </div>
      </Section>

      <Section title="Movement">
        <Radios name="move" label="Movement" hideLabel grid="ppd-grid4" value={form.attention} options={MOVES} onChange={(v) => set({ attention: v })} />
        {form.attention === 'none' ? null : (
          <label className="ppd-range">
            <span className="ppd-lbl">Repeat every {form.attentionEvery} seconds</span>
            <input type="range" min={CORE.EVERY.min} max={CORE.EVERY.max} step="1" value={form.attentionEvery} onChange={(e) => set({ attentionEvery: Number(e.target.value) })} />
          </label>
        )}
      </Section>

      <Section title="Position">
        <Radios name="place" label="Position" hideLabel value={form.position} options={PLACES} onChange={(v) => set({ position: v })} />
      </Section>
    </>
  );
}

// "--pp-c:#fff;--pp-t:#000" -> { '--pp-c': '#fff', … } for a React style.
function cssVars(text) {
  return Object.fromEntries(text.split(';').map((p) => [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)]));
}

export const DESIGN_CSS = `
.ppd-sec{padding:16px 20px;border-bottom:1px solid #EBEBEB;display:flex;flex-direction:column;gap:12px}
.ppd-h{font-size:15px;font-weight:700;margin:0}
.ppd-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 16px}
.ppd-cols2{grid-template-columns:repeat(2,minmax(0,1fr))}
.ppd-cols4{grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.ppd-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.ppd-lbl{font-size:13px;font-weight:600;color:#303030;white-space:nowrap}
.ppd-lblrow{display:flex;align-items:baseline;justify-content:space-between;gap:4px}
.ppd-link{border:0;background:none;padding:0;font:inherit;font-size:12.5px;font-weight:600;color:#005BD3;cursor:pointer}
.ppd-in{height:38px;width:100%;box-sizing:border-box;border:1px solid #D1D5DB;border-radius:8px;padding:0 10px;font:inherit;font-size:14px;color:#111827;background:#fff}
.ppd-in.is-bad{border-color:#D72C0D}
.ppd-bad{font-size:12px;color:#D72C0D}
.ppd-color{display:flex;gap:6px}
.ppd-color .ppd-in{padding:0 8px}
.ppd-color input[type=color]{flex:0 0 auto;width:36px;height:38px;box-sizing:border-box;padding:3px;border:1px solid #D1D5DB;border-radius:8px;background:#fff;cursor:pointer}
.ppd-radios{display:flex;flex-wrap:wrap;gap:8px 18px;min-height:24px;align-items:center}
.ppd-grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.ppd-grid6{display:grid;grid-template-columns:repeat(6,auto);justify-content:space-between;gap:8px}
.ppd-radio{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;color:#303030;cursor:pointer;line-height:1.3;white-space:nowrap}
.ppd-radio input{width:16px;height:16px;margin:0;flex:0 0 auto;accent-color:#303030;cursor:pointer}
.ppd-ic{display:inline-flex}.ppd-ic svg{width:16px;height:16px}
.ppd-looks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.ppd-look{display:flex;flex-direction:column;gap:10px;min-width:0;padding:12px;border:1px solid #E3E3E3;border-radius:10px;cursor:pointer}
.ppd-look.is-on{border-color:#303030}
.ppd-mini.ccf-pp{display:block;border:0;background:none;padding:0;pointer-events:none}
.ppd-look .ppd-mini.ccf-pp .ccf-pp-btn{margin:0;font-size:13px;gap:6px;padding:0 4px;flex-wrap:nowrap}
.ppd-look .ccf-pp-line{white-space:nowrap!important;gap:6px!important}
.ppd-range{display:flex;align-items:center;gap:14px}
.ppd-range input{flex:1;max-width:280px;accent-color:#303030}
.ppd-page{display:flex;flex-direction:column}
.ppd-page>button{align-self:flex-start}
.ppd-footer{position:sticky;bottom:0;z-index:4;border-radius:0 0 14px 14px;border-top:1px solid #EBEBEB;margin-top:-1px}
@media (max-width:1060px){
  .ppd-grid6{grid-template-columns:repeat(3,minmax(0,1fr));justify-content:stretch}
}
@media (max-width:1000px){
  .ppd-cols4,.ppd-looks,.ppd-grid4{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:899px){
  .ppd-page{padding:12px 12px 40px!important}
  .ppd-sec{padding:14px}
  .ppd-footer{padding:12px 14px!important}
  .ppd-cols,.ppd-cols2{grid-template-columns:minmax(0,1fr)}
  .ppd-cols4,.ppd-grid4,.ppd-grid6{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ppd-page input,.ppd-page select{font-size:16px!important}
  .ppd-range{flex-direction:column;align-items:stretch;gap:6px}.ppd-range input{max-width:none}
  .ppd-wrap{flex-direction:column;flex-wrap:nowrap!important;gap:12px!important}
  .ppd-main{width:100%;flex:none!important}
  .ppd-side{order:-1;position:sticky;top:0;z-index:5;flex:none!important;box-sizing:border-box;width:calc(100% + 24px);margin:0 -12px;padding:8px 12px;background:#F1F1F1;border-bottom:1px solid #E3E3E3}
  .ppd-side>div{position:static!important}
  .ppd-sample,.ppd-why{display:none!important}
  .ppd-why.is-none{display:block!important}
  .ppd-numbers{order:9;margin-top:16px}
  .ppd-stats{flex-direction:column;flex-wrap:nowrap!important;gap:0!important;margin:0!important;background:#fff;border:1px solid #E5E7EB;border-radius:14px}
  .ppd-stats>div{display:flex;flex:none!important;flex-direction:row-reverse;justify-content:space-between;align-items:center;border:0!important;border-radius:0!important;background:none!important;padding:10px 14px!important}
  .ppd-stats>div+div{border-top:1px solid #EBEBEB!important}
}
@media (max-width:359px){.ppd-cols4{grid-template-columns:minmax(0,1fr)}}
@media (max-width:899px) and (max-height:480px){.ppd-side,.ppd-footer{position:static}}
`;
