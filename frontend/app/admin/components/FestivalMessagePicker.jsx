'use client';
import InlineStyle from '../../components/InlineStyle';
import LineIcon from './LineIcon'; // has an icon for each kind's key

/**
 * Phase 161: "What do you want to send?" in the festival message popup.
 * The words come from the backend with each festival (messages: { wishes, offer, gifts, collection, thanks },
 * utils/festivalMessages.js); a festival of mourning or remembrance only has wishes.
 */
export const KINDS = [
  { key: 'wishes', label: 'Best wishes', help: 'Only a greeting. No offer.' },
  { key: 'offer', label: 'Special offer', help: 'Tell shoppers about a sale.' },
  { key: 'gifts', label: 'Gift ideas', help: 'Help them find a gift.' },
  { key: 'collection', label: 'New collection', help: 'Show new products.' },
  { key: 'thanks', label: 'Thank you', help: 'Thank your customers.' },
  { key: 'own', label: 'Write my own', help: 'Start from empty.' },
];

function wordsOf(f) {
  // The saved copy of the calendar (used when the backend can't be reached) has no ready-made words.
  return (f && f.messages) || {
    wishes: { title: `${f.name} ${f.emoji || ''}`.trim(), body: `Warm wishes to you and your family on ${f.name}.` },
  };
}

export function kindsFor(f) {
  const words = wordsOf(f);
  return KINDS.filter((k) => k.key === 'own' || words[k.key]);
}

/** The title and message for a kind. offer and code are what the seller typed for a special offer. */
export function textFor(f, kind, { offer = '', code = '' } = {}) {
  const w = wordsOf(f)[kind];
  if (!w) return { title: '', body: '' };
  if (kind !== 'offer') return { title: w.title, body: w.body };
  const o = offer.trim();
  const c = code.trim();
  // split/join: a typed "$&" must stay as typed
  const fill = (s) => s.split('{offer}').join(o).split('{code}').join(c);
  return {
    title: o ? fill(w.filledTitle) : w.title,
    body: (o ? fill(w.filledBody) : w.body) + (c ? fill(w.codeLine) : ''),
  };
}

export default function FestivalMessagePicker({ festival, kind, onKind, offer, code, onOffer }) {
  return (
    <div className="fmk">
      <InlineStyle css={CSS} />
      <div className="fmk-q" id="fmk-q">What do you want to send?</div>
      <div className="fmk-grid" role="radiogroup" aria-labelledby="fmk-q">
        {kindsFor(festival).map((k) => (
          <label key={k.key} className="fmk-card lo-rd is-box">
            <input type="radio" name="festival-kind" checked={kind === k.key} onChange={() => onKind(k.key)} />
            <span>{k.label}<small>{k.help}</small></span>
            <LineIcon name={k.key} size={18} />
          </label>
        ))}
      </div>
      {kind === 'offer' ? (
        <div className="fmk-offer">
          <label className="lo-f">Your offer
            <input className="lo-i" value={offer} maxLength={25} placeholder="20% off" onChange={(e) => onOffer({ offer: e.target.value, code })} />
          </label>
          <label className="lo-f">Discount code (optional)
            <input className="lo-i" value={code} maxLength={20} placeholder="FEST20" onChange={(e) => onOffer({ offer, code: e.target.value })} />
          </label>
          <p>This only writes the message. Create the discount in Shopify first, so it works at checkout.</p>
        </div>
      ) : null}
    </div>
  );
}

const CSS = `
.fmk{display:grid;gap:12px}.fmk-q{font-weight:550;color:#1C1917}
.fmk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}.fmk-card>span{flex:1}.fmk-card>svg{color:#78716C}
.fmk-offer{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px 14px}.fmk-offer p{grid-column:1/-1;margin:0;font-size:13px;line-height:18px;color:#6B6560}
`;
