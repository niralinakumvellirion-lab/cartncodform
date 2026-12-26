'use client';
import { Section, Switch } from '../../look';
import { PALETTE, COLORS, brandShades } from './palette';
import _eng from '../../lib/emailEngine';

const { bgDefaults, DEFAULT_LAYOUT_BY_TYPE } = _eng || {};

const isLight = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 160;
};

const Swatch = ({ colour, name, on, onClick }) => (
  <button type="button" className={`es-sw${on ? ' on' : ''}${isLight(colour) ? ' is-li' : ''}`} style={{ '--sw': colour }}
    aria-pressed={on} aria-label={name || colour} title={name || colour} onClick={onClick} />
);

/** The colour the app picks itself: the store's, or the one that goes with the layout. */
const Own = ({ on, colour, onClick, children }) => (
  <button type="button" className={`es-au${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}><i style={{ background: colour }} />{children}</button>
);

const errorOf = (saveError, field) => (saveError && typeof saveError === 'object' && saveError.field === field ? saveError.error : null);

function Ground({ title, field, own, shades, draft, setDraftField, saveError }) {
  const error = errorOf(saveError, field);
  return (
    <Section title={title}>
      <div className="es-sws">
        <Own on={!draft[field]} colour={own} onClick={() => setDraftField(field, null)}>Same as the layout</Own>
        <div>
          {shades.map(({ name, value }) => <Swatch key={name} colour={value} name={name} on={draft[field] === value} onClick={() => setDraftField(field, value)} />)}
          {PALETTE.flatMap((g) => g.c).map(([name, hex]) => <Swatch key={hex} colour={hex} name={name} on={draft[field] === hex} onClick={() => setDraftField(field, hex)} />)}
        </div>
      </div>
      {error ? <p className="lo-er" role="alert">{error}</p> : null}
    </Section>
  );
}

export default function ColourCard({ draft, setDraftField, store, saveError }) {
  const storeColour = (store && store.primaryColor) || '#4f46e5';
  const colour = draft.color || storeColour;
  const shades = brandShades(colour);
  const layout = draft.layout || (DEFAULT_LAYOUT_BY_TYPE && DEFAULT_LAYOUT_BY_TYPE[draft.type]) || 'letter';
  const defaults = bgDefaults ? bgDefaults(layout, colour) : { page: '#f2f2f4', card: '#ffffff' };
  const error = errorOf(saveError, 'color');
  const ground = { shades, draft, setDraftField, saveError };
  return (
    <>
      <Section title="Main colour">
        <div className="es-sws">
          <Own on={!draft.color} colour={storeColour} onClick={() => setDraftField('color', null)}>Your store&apos;s colour</Own>
          <div>
            {COLORS.map((hex) => <Swatch key={hex} colour={hex} on={draft.color === hex} onClick={() => setDraftField('color', hex)} />)}
            <label className={`es-sw es-cu${draft.color && !COLORS.includes(draft.color) ? ` on${isLight(draft.color) ? ' is-li' : ''}` : ''}`} title="Another colour"
              style={{ '--sw': draft.color && !COLORS.includes(draft.color) ? draft.color : undefined }}>
              <input type="color" aria-label="Another colour" value={colour} onChange={(e) => setDraftField('color', e.target.value)} />
            </label>
          </div>
        </div>
        {error ? <p className="lo-er" role="alert">{error}</p> : null}
      </Section>
      <Ground title="Page background" field="pageBg" own={defaults.page} {...ground} />
      <Ground title="Email background" field="cardBg" own={defaults.card} {...ground} />
      <Section>
        <div className="lo-on">
          <Switch on={!!draft.showLogo} label="Show your logo" onChange={(on) => setDraftField('showLogo', on)} />Show your logo
          {draft.showLogo && store && !store.logoUrl ? <span className="lo-ch is-wait">No logo in your store settings</span> : null}
        </div>
      </Section>
    </>
  );
}
