import Icon from './icons';
import { WhatsAppIcon } from './whatsapp';

// One app's icon: its group colour as a soft square with the glyph in full colour,
// or `solid` (filled square, white glyph) for the dark hero.
export default function AppIcon({ app, size = 36, solid = false }) {
  const glyph = Math.round(size * 0.52);
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: solid ? app.color : `${app.color}14`,
        color: solid ? '#fff' : app.color,
      }}
      aria-hidden="true"
    >
      <span className="block" style={{ width: glyph, height: glyph }}>
        {app.icon === 'whatsapp' ? <WhatsAppIcon className="h-full w-full" /> : <Icon name={app.icon} className="h-full w-full" />}
      </span>
    </span>
  );
}
