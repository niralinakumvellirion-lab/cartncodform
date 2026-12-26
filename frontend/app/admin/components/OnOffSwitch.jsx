'use client';

/** The app's On/Off switch (phase 153), as on the Automation page since phase 191: look/styles.js. */
export default function OnOffSwitch({ checked, onChange, label, disabled = false }) {
  return (
    <button type="button" role="switch" className={`lo-sw${checked ? ' on' : ''}`} aria-checked={!!checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} />
  );
}
