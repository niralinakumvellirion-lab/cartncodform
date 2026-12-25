'use client';

import Icon from '../../components/landing/icons';
import { WhatsAppIcon } from '../../components/landing/whatsapp';

// The website's icon set (24px grid, 1.5 stroke) has no icon for these three apps.
const MORE = {
  gift: 'M4 11h16v9H4zM3 7.5h18V11H3zM12 7.5V20M12 7.5S10.8 3.5 8.4 3.5a2 2 0 000 4H12zM12 7.5s1.2-4 3.6-4a2 2 0 010 4H12z',
  ticket: 'M3.5 7h17v3.2a1.8 1.8 0 000 3.6V17h-17v-3.2a1.8 1.8 0 000-3.6V7zM14 7v2M14 11v2M14 15v2',
  pencil: 'M4 20l1-4.2L16.2 4.6a1.7 1.7 0 012.4 0l.8.8a1.7 1.7 0 010 2.4L8.2 19 4 20zM14.5 6.3l3.2 3.2',
};

export function Glyph({ name }) {
  if (name === 'whatsapp') return <WhatsAppIcon className="g-svg" />;
  if (MORE[name]) {
    return (
      <svg className="g-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={MORE[name]} />
      </svg>
    );
  }
  return <Icon name={name} className="g-svg" />;
}

/** An app's icon on its colour. off: a quiet one. */
export function AppMark({ icon, color, off = false, title }) {
  return <span className={`g-ic${off ? ' is-off' : ''}`} style={{ '--c': color }} title={title} aria-hidden="true"><Glyph name={icon} /></span>;
}

/** The white button of the website. busy: a spinner instead of the arrow. */
export function Pill({ children, onClick, disabled = false, busy = false, arrow = true, type = 'button', ...rest }) {
  return (
    <button type={type} className={`g-pill${busy ? ' is-busy' : ''}`} onClick={onClick} disabled={disabled} aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="g-spin" aria-hidden="true" /> : null}
      <span>{children}</span>
      {!busy && arrow ? <Glyph name="arrow" /> : null}
    </button>
  );
}
