'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { Section, Seg } from '../../look';
import _eng from '../../lib/emailEngine';

const { FONT_ORDER, FONTS } = _eng || {};

const fontName = (key) => (FONTS && FONTS[key] ? FONTS[key].n : key);
const fontStack = (key) => (FONTS && FONTS[key] ? FONTS[key].st : 'inherit');

/** A list of fonts, each written in itself. */
function FontPicker({ id, label, value, onChange, headingOnly, error }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const chosen = value || 'arial'; // what an email without a font of its own uses

  // Close on outside click
  useEffect(() => {
    if (!open) return undefined;
    function handler(e) {
      if (popRef.current && !popRef.current.contains(e.target) &&
          btnRef.current && !btnRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleKeyDown = useCallback((e) => {
    if (!open) return;
    const pop = popRef.current;
    if (!pop) return;
    const opts = Array.from(pop.querySelectorAll('[role="option"]'));
    // Where the keyboard is, or the chosen font before the first arrow key
    const cur = opts.includes(document.activeElement) ? document.activeElement : pop.querySelector('[aria-selected="true"]') || opts[0];
    let next = null;

    if (e.key === 'ArrowDown') { next = opts[opts.indexOf(cur) + 1] || opts[0]; }
    else if (e.key === 'ArrowUp') { next = opts[opts.indexOf(cur) - 1] || opts[opts.length - 1]; }
    else if (e.key === 'Home') { next = opts[0]; }
    else if (e.key === 'End') { next = opts[opts.length - 1]; }
    else if (e.key === 'Enter' || e.key === ' ') {
      if (cur) { onChange(cur.dataset.value); setOpen(false); btnRef.current && btnRef.current.focus(); }
      e.preventDefault(); return;
    } else if (e.key === 'Escape') { setOpen(false); btnRef.current && btnRef.current.focus(); return; }
    else return;

    e.preventDefault();
    if (next) { next.focus(); next.scrollIntoView({ block: 'nearest' }); }
  }, [open, onChange]);

  const all = FONT_ORDER || [];
  const fonts = headingOnly ? all : all.filter((k) => !(FONTS && FONTS[k] && FONTS[k].head));

  return (
    <div className="lo-f es-fo" onKeyDown={handleKeyDown}>
      <span id={`${id}-lb`}>{label}</span>
      <button ref={btnRef} id={`${id}-btn`} type="button" className="lo-i" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-pop`}
        aria-labelledby={`${id}-lb ${id}-btn`} style={{ fontFamily: fontStack(chosen) }} onClick={() => setOpen((o) => !o)}>{fontName(chosen)}</button>
      {open ? (
        <div ref={popRef} id={`${id}-pop`} role="listbox" aria-labelledby={`${id}-lb`}>
          {fonts.map((k) => (
            <div key={k} role="option" tabIndex={0} data-value={k} aria-selected={chosen === k} style={{ fontFamily: fontStack(k) }}
              onClick={() => { onChange(k); setOpen(false); }}>{fontName(k)}</div>
          ))}
        </div>
      ) : null}
      {error ? <small className="lo-er" role="alert">{error}</small> : null}
    </div>
  );
}

const errorOf = (saveError, field) => (saveError && typeof saveError === 'object' && saveError.field === field ? saveError.error : null);

export default function FontCard({ draft, setDraftField, saveError }) {
  return (
    <>
      <Section>
        <div className="lo-g">
          <FontPicker id="hfont" label="Headline" headingOnly value={draft.hFont} error={errorOf(saveError, 'hFont')} onChange={(v) => setDraftField('hFont', v || null)} />
          <FontPicker id="bfont" label="Text" value={draft.bFont} error={errorOf(saveError, 'bFont')} onChange={(v) => setDraftField('bFont', v || null)} />
        </div>
      </Section>
      <Section title="Corners">
        <Seg label="Corners" value={draft.radius || 'round'} list={[['round', 'Rounded'], ['sharp', 'Sharp']]} onChange={(v) => setDraftField('radius', v)} />
      </Section>
    </>
  );
}
