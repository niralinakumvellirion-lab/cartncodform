import { goalById } from '../../admin/guide/guideData';
import { Glyph } from '../../admin/guide/parts';

/** What the seller picked in the setup guide (phase 180), one small icon each; the name shows on hover. */
export default function Wants({ goals = [] }) {
  if (!goals.length) return <span className="text-[#5A6070]">—</span>;
  return (
    <ul className="flex gap-1">
      {goals.map((id) => goalById[id]).filter(Boolean).map((g) => (
        <li key={g.id} title={g.name} className="flex h-6 w-6 items-center justify-center rounded-md [&_svg]:h-3.5 [&_svg]:w-3.5"
          style={{ color: g.color, background: `${g.color}1A` }}>
          <Glyph name={g.icon} /><span className="sr-only">{g.name}</span>
        </li>
      ))}
    </ul>
  );
}
