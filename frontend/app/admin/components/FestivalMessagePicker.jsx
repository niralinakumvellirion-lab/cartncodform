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
          <label key={k.key} className={`fmk-card${kind === k.key ? ' is-on' : ''}`}>
            <input type="radio" name="festival-kind" checked={kind === k.key} onChange={() => onKind(k.key)} />
            <span className="fmk-icon"><LineIcon name={k.key} size={18} /></span>
            <span className="fmk-copy"><b>{k.label}</b><small>{k.help}</small></span>
          </label>
        ))}
      </div>
      {kind === 'offer' ? (
        <div className="fmk-offer">
          <label>Your offer
            <input value={offer} maxLength={25} placeholder="e.g. 20% off" onChange={(e) => onOffer({ offer: e.target.value, code })} />
          </label>
          <label>Discount code (optional)
            <input value={code} maxLength={20} placeholder="e.g. FEST20" onChange={(e) => onOffer({ offer, code: e.target.value })} />
          </label>
          <p>This only writes the message. Create the discount in Shopify first, so it works at checkout.</p>
        </div>
      ) : null}
    </div>
  );
}

const CSS = `
.fmk{margin-bottom:16px}
.fmk *{box-sizing:border-box}
.fmk-q{font-size:13px;font-weight:650;color:#303030;margin-bottom:8px}
.fmk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px}
.fmk-card{position:relative;display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #E3E3E3;border-radius:10px;background:#fff;cursor:pointer}
.fmk-card:hover{background:#FAFAFA}
.fmk-card.is-on{border-color:#303030;box-shadow:inset 0 0 0 1px #303030;background:#F7F7F7}
.fmk-card input{position:absolute;opacity:0;width:1px;height:1px}
.fmk-card:focus-within{outline:2px solid #005BD3;outline-offset:1px}
.fmk-icon{width:34px;height:34px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:background .15s,color .15s}
.fmk-card.is-on .fmk-icon{background:#303030;color:#fff}
.fmk-copy{min-width:0}
.fmk-copy b{display:block;font-size:13px;line-height:18px;font-weight:600;color:#303030}
.fmk-copy small{display:block;font-size:12px;line-height:16px;color:#616161}
.fmk-offer{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;padding:12px;background:#F7F7F7;border-radius:10px}
.fmk-offer label{font-size:12px;font-weight:600;color:#4A4A4A}
.fmk-offer input{display:block;width:100%;margin-top:4px;padding:8px 10px;border:1px solid #D4D4D4;border-radius:8px;font-size:13px;font-family:inherit;background:#fff}
.fmk-offer p{grid-column:1/-1;margin:0;font-size:12px;line-height:16px;color:#616161}
`;
