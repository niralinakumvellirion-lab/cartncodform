'use client';
import { Section } from '../../look';
import { LAYOUT_INFO, WIRE } from './layoutWires';
import _eng from '../../lib/emailEngine';

const { DEFAULT_LAYOUT_BY_TYPE, PRESETS } = _eng || {};

export default function LayoutCard({ draft, setDraftField, saveError, onPreset, onSurprise }) {
  const chosen = draft.layout || (DEFAULT_LAYOUT_BY_TYPE && DEFAULT_LAYOUT_BY_TYPE[draft.type]) || 'letter';
  const err = saveError && typeof saveError === 'object' && saveError.field === 'layout' ? saveError.error : null;
  return (
    <>
      {PRESETS ? (
        <Section title="Ready styles">
          <div className="es-ps">
            {Object.keys(PRESETS).map((k) => (
              <button key={k} type="button" className="lo-btn is-l is-s" onClick={() => onPreset(k)}><i style={{ background: PRESETS[k].color }} />{PRESETS[k].name}</button>
            ))}
            <button type="button" className="lo-btn is-l is-s" onClick={onSurprise}>Surprise me</button>
          </div>
        </Section>
      ) : null}
      <Section title="Layout">
        <div className="es-ly" role="radiogroup" aria-label="Layout">
          {LAYOUT_INFO.map(({ k, n, d }) => (
            <label key={k} className="lo-rd is-box" title={d}>
              <svg viewBox="0 0 64 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: WIRE[k] || '' }} />
              <span className="es-ln"><input type="radio" name="email-layout" checked={chosen === k} onChange={() => setDraftField('layout', k)} />{n}</span>
            </label>
          ))}
        </div>
        {err ? <p className="lo-er" role="alert">{err}</p> : null}
      </Section>
    </>
  );
}
