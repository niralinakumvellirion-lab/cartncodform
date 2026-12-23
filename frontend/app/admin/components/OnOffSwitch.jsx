'use client';

/** The app's On/Off switch (phase 153): the same look on every feature screen. */
export default function OnOffSwitch({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        position: 'relative', width: 36, height: 20, borderRadius: 10, border: 0, padding: 0, flexShrink: 0,
        background: checked ? '#29845A' : '#B5B5B5', opacity: disabled ? 0.45 : 1, cursor: disabled ? 'not-allowed' : 'pointer', transition: 'background .15s',
      }}
    >
      <span style={{
        position: 'absolute', top: 2, left: 2, width: 16, height: 16, borderRadius: '50%', background: '#fff',
        boxShadow: '0 1px 2px rgba(0,0,0,.25)', transform: checked ? 'translateX(16px)' : 'none', transition: 'transform .15s',
      }} />
    </button>
  );
}
