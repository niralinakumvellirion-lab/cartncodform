'use client';

/**
 * Phase 162: how the prepaid button looks and moves. Ready-made looks, then every setting they fill in.
 * The choices, looks and drawing come from lib/prepaidButton.js (the store's own code); the server checks
 * every value again (backend/utils/prepaidOffer.sanitizeSettings).
 */
import React from 'react';
import InlineStyle from '../../components/InlineStyle';
import CORE from '../../../lib/prepaidButton';
import { Field, Option, Section } from '../look';
import { Colour } from './CodParts';

const STYLES = [['solid', 'Solid'], ['gradient', 'Gradient'], ['glow', 'Glow'], ['glass', 'Glass'], ['outline', 'Outline'], ['raised', '3D raised'], ['tint', 'Soft tint']];
const SHAPES = [['pill', 'Pill'], ['rounded', 'Rounded'], ['square', 'Square']];
const SIZES = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']];
const ICONS = [['none', 'None'], ['phone', 'UPI / phone'], ['card', 'Card'], ['bolt', 'Lightning'], ['gift', 'Gift'], ['percent', 'Percent']];
const MOVES = [['none', 'None'], ['shine', 'Shine'], ['pulse', 'Pulse'], ['bounce', 'Bounce'], ['shake', 'Shake'], ['heartbeat', 'Heartbeat'], ['gradient', 'Moving gradient'], ['border', 'Glowing border']];

/** The look whose values are all on now, or ''. */
export function activeLook(form) {
  const hit = CORE.LOOKS.find((l) => Object.keys(l.values).every((k) => String(form[k]) === String(l.values[k])));
  return hit ? hit.id : '';
}

export function Radios({ name, label, hideLabel = false, value, options, onChange, grid = false }) {
  return (
    <div role="radiogroup" aria-label={label} className="pp-f">
      {hideLabel ? null : <span>{label}</span>}
      <div className={`cf-ops${grid ? ' is-g' : ''}`}>
        {options.map(([v, l]) => (
          <Option key={v} name={`ppd-${name}`} checked={value === v} onChange={() => onChange(v)}>
            {name === 'icon' && CORE.ICONS[v] ? <i className="pp-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CORE.ICONS[v] }} /> : null}
            {l}
          </Option>
        ))}
      </div>
    </div>
  );
}

/** Swatch + code. `auto`: the colour used while the field is empty (left out when a colour is a must). */
function ColorField({ label, value, shown, auto, onChange }) {
  const ok = CORE.HEX.test(value || '') || (auto !== undefined && !value);
  return (
    <Colour label={label} picker={`Pick the ${label.toLowerCase()}`} name={`${label} code`} value={value} shown={(value ? shown : auto) || shown} bad={!ok} placeholder="Auto" onChange={onChange}
      action={auto !== undefined && value ? <button type="button" className="lo-a" aria-label={`${label}: automatic`} onClick={() => onChange('')}>Auto</button> : null} />
  );
}

/** add: what "Add saving" puts at the end ({saving} becomes the real amount). */
function TextField({ label, value, max, onChange, add = '' }) {
  const next = `${String(value).trim()}${add}`.trim();
  return (
    <div className="lo-f">
      <span className="cf-lb">{label}
        {add && !String(value).includes('{saving}') && next.length <= max
          ? <button type="button" className="lo-a" aria-label={`Add saving to the ${label.toLowerCase()}`} onClick={() => onChange(next)}>Add saving</button>
          : null}
      </span>
      <input type="text" className="lo-i" aria-label={label} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

const Check = ({ label, checked, onChange }) => <Option type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)}>{label}</Option>;

/** form: the settings being edited; shown: the same with complete colours only; set(patch). */
export default function PrepaidButtonDesign({ form, shown, set }) {
  const k = CORE.colors(shown);
  const on = activeLook(form);
  return (
    <>
      <Section title="Ready-made looks">
        <div role="radiogroup" aria-label="Ready-made looks" className="pp-ls">
          {CORE.LOOKS.map((l) => {
            const v = { ...l.values, attention: 'none', buttonSize: 'small', showPrice: false };
            return (
              <label key={l.id} className="lo-rd is-box pp-lk">
                {/* The real button, drawn small and still: the preview shows it move. */}
                <span className="ccf-pp pp-mini" aria-hidden="true" style={cssVars(CORE.vars(v))} dangerouslySetInnerHTML={{ __html: CORE.buttonHtml(v, { main: 'Pay online' }, true) }} />
                <span><input type="radio" name="ppd-look" aria-label={l.label} checked={on === l.id} onChange={() => set(l.values)} />{l.label}</span>
              </label>
            );
          })}
        </div>
      </Section>

      <Section title="Button">
        <div className="lo-g cf-g">
          <Field label="Style">
            <select className="lo-i" aria-label="Style" value={form.buttonStyle} onChange={(e) => set({ buttonStyle: e.target.value })}>
              {STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <ColorField label="Button colour" value={form.accentColor} shown={shown.accentColor} onChange={(v) => set({ accentColor: v })} />
          {k.two ? <ColorField label="Second colour" value={form.gradientTo} shown={shown.gradientTo || k.c2} auto={CORE.colors({ ...shown, gradientTo: '' }).c2} onChange={(v) => set({ gradientTo: v })} /> : null}
          <ColorField label="Text colour" value={form.buttonTextColor} shown={shown.buttonTextColor || k.text} auto={k.autoText} onChange={(v) => set({ buttonTextColor: v })} />
        </div>
        <Radios name="shape" label="Shape" value={form.buttonShape} options={SHAPES} onChange={(v) => set({ buttonShape: v })} />
        <Radios name="size" label="Size" value={form.buttonSize} options={SIZES} onChange={(v) => set({ buttonSize: v })} />
        <Radios name="icon" label="Icon" value={form.buttonIcon} options={ICONS} onChange={(v) => set({ buttonIcon: v })} />
      </Section>

      <Section title="Text">
        <div className="lo-g cf-g">
          {form.layout === 'button' ? null : <TextField label="Heading" max={60} value={form.heading} onChange={(v) => set({ heading: v })} />}
          <TextField label="Button text" max={40} add=", save {saving}" value={form.buttonText} onChange={(v) => set({ buttonText: v })} />
          {form.showBadge ? <TextField label="Badge text" max={30} add=" {saving}" value={form.badgeText} onChange={(v) => set({ badgeText: v })} /> : null}
        </div>
        <div className="cf-ops">
          <Check label="Price on the button" checked={form.showPrice} onChange={(v) => set({ showPrice: v })} />
          <Check label="Savings badge" checked={form.showBadge} onChange={(v) => set({ showBadge: v })} />
        </div>
      </Section>

      <Section title="Movement">
        <Radios name="move" label="Movement" hideLabel grid value={form.attention} options={MOVES} onChange={(v) => set({ attention: v })} />
        {form.attention === 'none' ? null : (
          <label className="pp-ev">Repeat every {form.attentionEvery} seconds
            <input type="range" min={CORE.EVERY.min} max={CORE.EVERY.max} step="1" value={form.attentionEvery} onChange={(e) => set({ attentionEvery: Number(e.target.value) })} />
          </label>
        )}
      </Section>
      <InlineStyle css={DESIGN_CSS} />
    </>
  );
}

// "--pp-c:#fff;--pp-t:#000" -> { '--pp-c': '#fff', … } for a React style.
function cssVars(text) {
  return Object.fromEntries(text.split(';').map((p) => [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)]));
}

const DESIGN_CSS = `
.pp-f{display:grid;gap:10px}.pp-f>span{font-weight:550;color:#1C1917}.lo-g+.pp-f,.pp-f+.pp-f{margin-top:18px}.pp-f+.lo-g{margin-top:16px}
.pp-ic{display:inline-block;width:16px;height:16px;margin-right:6px;vertical-align:-3px}.pp-ic svg{display:block;width:16px;height:16px}
.pp-ls{display:grid;grid-template-columns:repeat(auto-fill,minmax(134px,1fr));gap:10px}
.lo-rd.pp-lk{flex-direction:column;gap:12px;min-width:0;padding:12px}.pp-lk>span:last-child{display:flex;gap:9px;white-space:nowrap}
.pp-mini.ccf-pp{display:block;width:100%;border:0;background:none;padding:0;pointer-events:none}
.pp-lk .pp-mini.ccf-pp .ccf-pp-btn{margin:0;font-size:13px;gap:6px;padding:0 4px;flex-wrap:nowrap}.pp-lk .ccf-pp-line{white-space:nowrap!important;gap:6px!important}
.pp-ev{display:flex;align-items:center;gap:8px 16px;margin-top:18px;font-weight:550}.pp-ev input{flex:1;max-width:280px;accent-color:#0B0B12}
@media (max-width:759px){.pp-ev{display:grid}.pp-ev input{max-width:none}}
`;
