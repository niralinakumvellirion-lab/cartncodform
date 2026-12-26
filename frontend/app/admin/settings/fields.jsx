'use client';

// The fields of the Popup and Settings pages (phase 191). Settings.jsx holds the values and saves them.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, Field, Seg, Switch } from '../look';

/** A name on the left, its control on the right. */
export const Line = ({ label, children }) => <div className="st-ln"><span>{label}</span><div>{children}</div></div>;

export const SwitchRow = ({ label, checked, onChange }) => <Line label={label}><Switch on={checked} label={label} onChange={onChange} /></Line>;

/** The preview follows while you type. Enter is done, Escape puts back what was there.
 *  value: what is shown. raw: what is stored, when that can differ (nothing stored yet shows the usual words). */
export function TextRow({ label, value, raw = value, placeholder, maxLength, onCommit }) {
  const [draft, setDraft] = useState(null); // only while you type, so an emptied field stays empty
  const before = useRef(raw);
  return (
    <Field label={label}>
      <input
        className="lo-i"
        type="text"
        value={draft ?? (value || '')}
        placeholder={placeholder}
        maxLength={maxLength}
        onFocus={() => { before.current = raw; }}
        onChange={(e) => { setDraft(e.target.value); onCommit(e.target.value); }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
          else if (e.key === 'Escape' && draft !== null) { e.preventDefault(); onCommit(before.current); setDraft(null); }
        }}
      />
    </Field>
  );
}

export function ColorRow({ label, value, defaultValue, onChange }) {
  const v = value || defaultValue;
  return (
    <Field label={label}>
      <span className="lo-i st-co"><input type="color" value={v} onChange={(e) => onChange(e.target.value)} aria-label={`${label} colour`} />{v}</span>
    </Field>
  );
}

export const SelectRow = ({ label, value, options, onChange }) => (
  <Field label={label}>
    <select className="lo-i" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </Field>
);

export const PillsRow = ({ label, value, options, onChange }) => (
  <div className="lo-f"><span>{label}</span><Seg label={label} value={value} list={options.map((o) => [o.value, o.label])} onChange={onChange} /></div>
);

export const RadiusRow = ({ label, value, min = 0, max = 24, onChange }) => (
  <Field label={label}>
    <span className="lo-ix"><input className="lo-i" type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} /><span>px</span></span>
  </Field>
);

/** Choices you pick by seeing them. options: [{ value, label, picture }] */
export function PictureRow({ label, value, options, onChange }) {
  const name = useId();
  return (
    <div className="lo-f st-w">
      <span>{label}</span>
      <div className="st-pics" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <label key={o.value} className="lo-rd is-box st-pic">
            <span className="st-see" aria-hidden="true">{o.picture}</span>
            <span className="st-nm"><input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />{o.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

// Nine places to keep in view. A value typed by hand still counts; it just matches none of these.
const FOCUS = [
  ['0% 0%', '↖'], ['50% 0%', '↑'], ['100% 0%', '↗'],
  ['0% 50%', '←'], ['50% 50%', '•'], ['100% 50%', '→'],
  ['0% 100%', '↙'], ['50% 100%', '↓'], ['100% 100%', '↘'],
];
export const FocusRow = ({ value, onChange }) => (
  <div className="lo-f"><span>Focus</span>
    <div className="st-fo" role="group" aria-label="Focus">
      {FOCUS.map(([pos, glyph]) => <button key={pos} type="button" className={value === pos ? 'on' : ''} aria-label={`Focus ${pos}`} aria-pressed={value === pos} onClick={() => onChange(pos)}>{glyph}</button>)}
    </div>
  </div>
);

export function ImageRow({ imageUrl, imagePosition, onUpload, onRemove }) {
  return (
    <div className="lo-f"><span>Image</span>
      <div className="st-im">
        {imageUrl ? <img src={imageUrl} alt="" style={{ objectPosition: imagePosition || '50% 50%' }} /> : null}
        <label className="lo-btn is-l is-s">{imageUrl ? 'Change image' : 'Upload image'}<input type="file" accept="image/*" onChange={onUpload} /></label>
        {imageUrl ? <Button kind="bad" small onClick={onRemove}>Remove</Button> : null}
      </div>
    </div>
  );
}

// UTC offset of `tz` right now, e.g. "UTC+05:30", so a merchant can check a zone against their own clock.
function tzOffsetLabel(tz) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName');
    return (part?.value || '').replace('GMT', 'UTC');
  } catch {
    return '';
  }
}
const zoneName = (z) => `${z} (${tzOffsetLabel(z)})`;

/** A searchable list of time zones under a button with the current one. A browser without Intl.supportedValuesOf offers just the current one. */
export function TimezoneCombobox({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const idBase = useId();
  const listboxId = `${idBase}-listbox`;

  const zones = useMemo(() => {
    try {
      const list = Intl.supportedValuesOf('timeZone');
      // Some browsers leave out a name the app itself saves ('Asia/Kolkata' next to 'Asia/Calcutta'): the saved zone is always in its own list.
      return value && !list.includes(value) ? [value, ...list] : list;
    } catch {
      return value ? [value] : [];
    }
  }, [value]);
  const filtered = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? zones.filter((z) => z.toLowerCase().includes(f)) : zones;
  }, [zones, filter]);

  function openPanel() {
    setFilter('');
    setActiveIndex(Math.max(zones.indexOf(value), 0));
    setOpen(true);
  }
  const closePanel = () => setOpen(false);
  function selectZone(z) { onChange(z); closePanel(); }

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  // Keeps the marked row in view, also right when the list opens.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  useEffect(() => { setActiveIndex(0); }, [filter]);

  // A press outside closes it without a change.
  useEffect(() => {
    if (!open) return undefined;
    const onDocMouseDown = (e) => { if (containerRef.current && !containerRef.current.contains(e.target)) closePanel(); };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open]);

  function onInputKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[activeIndex]) selectZone(filtered[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePanel();
    }
  }

  return (
    <div ref={containerRef} className="st-tz">
      <button
        type="button"
        className="lo-sel"
        onClick={() => (open ? closePanel() : openPanel())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            openPanel();
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Time zone: ${zoneName(value)}`}
      >
        {zoneName(value)}
      </button>

      {open && (
        <div className="st-tzl">
          <input
            ref={inputRef}
            className="lo-i"
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-activedescendant={filtered[activeIndex] ? `${idBase}-opt-${activeIndex}` : undefined}
            aria-autocomplete="list"
            aria-label="Search time zones"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search"
          />
          <div ref={listRef} id={listboxId} role="listbox" aria-label="Time zones">
            {filtered.length === 0 ? <p>No matches</p> : filtered.map((z, i) => (
              <div
                key={z}
                id={`${idBase}-opt-${i}`}
                data-index={i}
                role="option"
                aria-selected={z === value}
                className={i === activeIndex ? 'on' : ''}
                onMouseEnter={() => setActiveIndex(i)}
                onClick={() => selectZone(z)}
              >
                {zoneName(z)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export const FIELD_CSS = `
.st-un{display:contents}.lo-foot .st-er{margin:0 auto 0 8px;font-weight:500;color:#B42318;overflow-wrap:anywhere}
.st-ln{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:54px;padding:6px 0;font-weight:550;color:#1C1917}.st-ln>div{display:flex;align-items:center;justify-content:flex-end;gap:10px;min-width:0;font-weight:400}
.st-li{padding:4px 12px}.st-li>.st-ln+.st-ln{border-top:1px solid #EFEDE9}.st-ln .lo-i{width:300px}.st-ln b{font-weight:550;color:#0B0B12}
.st-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.st-w{grid-column:1/-1}.st-g+.st-sw{margin-top:10px}
.st-sw{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 40px}.st-sw .st-ln{min-height:44px}
.st-co{display:flex;align-items:center;gap:10px;font-variant-numeric:tabular-nums;text-transform:uppercase;cursor:pointer}.st-co input{appearance:none;-webkit-appearance:none;flex:none;width:22px;height:22px;padding:0;border:0;border-radius:50%;background:none;box-shadow:0 0 0 1px rgba(28,25,23,.16);overflow:hidden;cursor:pointer}.st-co input::-webkit-color-swatch-wrapper{padding:0}.st-co input::-webkit-color-swatch{border:0}.st-co input::-moz-color-swatch{border:0}
.st-pics{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}
.st-pic{display:flex;flex-direction:column;align-items:stretch;gap:12px}.st-see{display:grid;place-items:center;min-height:36px}.st-nm{display:flex;align-items:center;gap:9px;white-space:nowrap}.st-nm input{margin:0!important}
.st-fo{display:grid;grid-template-columns:repeat(3,28px);gap:4px}.st-fo button{height:28px;border-radius:8px;box-shadow:inset 0 0 0 1px #E1DFDB;text-align:center;color:#6B6560}.st-fo button.on{box-shadow:inset 0 0 0 1px var(--c);color:var(--c)}
.st-im{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.st-im img{width:100%;height:120px;border-radius:12px;object-fit:cover}.st-im input{display:none}
.st-tz{position:relative}.st-tzl{position:absolute;z-index:20;top:calc(100% + 8px);right:0;width:320px;padding:8px;border-radius:16px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.1),0 24px 50px -16px rgba(28,25,23,.35)}
.st-ln .st-tzl .lo-i{width:100%}.st-tzl [role=listbox]{max-height:250px;margin-top:6px;overflow-y:auto}.st-tzl [role=option],.st-tzl p{padding:8px 12px;border-radius:9px;cursor:pointer}.st-tzl .on{background:#F4F3F0}.st-tzl [aria-selected=true]{font-weight:600;color:#0B0B12}
.st-g .lo-seg{display:flex;width:100%}.st-g .lo-seg button{flex:1;height:34px;text-align:center}
@media (min-width:1620px){.st-ln{min-height:60px;font-size:15px}.st-sw .st-ln{min-height:48px}}
@media (max-width:1099px){.st-ln .lo-i{width:220px}}
@media (max-width:759px){.st-li{padding:2px 10px}.st-g,.st-sw{grid-template-columns:minmax(0,1fr)}.st-ln .lo-i{width:200px}.st-tzl{width:280px}.st-ln.is-up{flex-direction:column;align-items:flex-start;gap:8px;padding:12px 0}}
`;
