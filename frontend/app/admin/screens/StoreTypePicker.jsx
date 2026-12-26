'use client';

import InlineStyle from '../../components/InlineStyle';
import { useMemo, useRef, useState } from 'react';
import { backToListStart } from '../lib/stickySearch';

/**
 * "What does your store sell?" — the search at the top of the Find my size page.
 * The catalog (types + search words) comes from the backend (GET /api/size-finder/:shop/config → storeTypes).
 * Display + picking only; the chosen type is saved with the other settings.
 */

/** Matches for what the seller typed: each type once, best first, with the word that matched. */
export function searchStoreTypes(catalog, query) {
  const q = String(query || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!q || !Array.isArray(catalog)) return [];
  const out = [];
  catalog.forEach((t) => {
    let best = null;
    [t.name.toLowerCase(), ...t.words].forEach((w) => {
      // 0 exact · 1 word starts with it · 2 word contains it · 3 the text contains the word ("silver rings for women")
      const rank = w === q ? 0 : w.startsWith(q) ? 1 : w.includes(q) ? 2 : (w.length > 2 && q.includes(w)) ? 3 : 9;
      if (rank < 9 && (!best || rank < best.rank)) best = { rank, word: w };
    });
    if (best) out.push({ type: t, word: best.word, rank: best.rank });
  });
  return out.sort((a, b) => a.rank - b.rank);
}

const PATHS = {
  clothing: <path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z" />,
  baby: <><path d="M9 3h6l1 3 4 2-2 4-2-1v9H8v-9l-2 1-2-4 4-2z" /><path d="M10 6c.6.7 1.2 1 2 1s1.4-.3 2-1" /></>,
  shoes: <><path d="M3 16.5V8.5c0-.8.7-1.5 1.5-1.5H7l2 3.5c.9 1.6 2.6 2.5 4.4 2.5H15l4 1.2c1.2.4 2 1.4 2 2.6v.7H3z" /><path d="M3 19h18" /></>,
  rings: <><circle cx="12" cy="14.5" r="6" /><path d="M9.5 8.8 8 5.5h8l-1.5 3.3" /><path d="M10 5.5 12 3l2 2.5" /></>,
  bangles: <><ellipse cx="12" cy="12" rx="8.5" ry="4.5" /><ellipse cx="12" cy="12" rx="5.5" ry="2.6" /></>,
  none: <><rect x="4" y="7" width="16" height="13" rx="2" /><path d="M4 11h16M9 4h6l1 3H8z" /></>,
};
const TONES = { clothing: 't-look', baby: 't-back', shoes: 't-done', rings: 't-cart', bangles: 't-offer' };
export function TypeIcon({ id, size = 32 }) {
  return (
    <span aria-hidden="true" className={`stp-ic ${TONES[id] || ''}`} style={{ width: size, height: size, borderRadius: size * 0.31 }}>
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{PATHS[id] || PATHS.none}</svg>
    </span>
  );
}

const TRY = ['Kurta', 'Baby clothes', 'Sneakers', 'Rings', 'Mobile phones'];

export default function StoreTypePicker({ catalog, current, onPick, onCancel }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listStart = useRef(null); // right above the search bar
  const matches = useMemo(() => searchStoreTypes(catalog, query), [catalog, query]);
  const typed = query.trim().length > 0;

  function choose(id) { onPick(id, query.trim()); }
  function onKey(e) {
    if (!matches.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(matches.length - 1, a + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); choose(matches[Math.min(active, matches.length - 1)].type.id); }
  }

  return (
    <section className="stp" aria-label="What does your store sell?">
      <InlineStyle css={CSS} />
      <h2 className="stp-h">What does your store sell?</h2>
      <div ref={listStart} />
      <div className="stp-bar">
        <div className="stp-searchwrap">
          <span className="stp-sicon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </span>
          <input
            ref={inputRef}
            type="search"
            className="stp-input"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); backToListStart(listStart.current); }}
            onKeyDown={onKey}
            placeholder="e.g. kurtis, sneakers, silver rings, mobile covers"
            aria-label="Search what your store sells"
            role="combobox"
            aria-expanded={typed}
            aria-controls="stp-results"
            autoComplete="off"
            autoFocus
          />
          {typed && (
            <button type="button" className="stp-clear" aria-label="Clear search" onClick={() => { setQuery(''); if (inputRef.current) inputRef.current.focus(); }}>×</button>
          )}
        </div>
      </div>
      <div className="stp-under">
        {typed && (
          <div className="stp-results" id="stp-results" role="listbox" aria-label="Matches">
            {matches.length ? matches.map((m, i) => (
              <button
                key={m.type.id}
                type="button"
                role="option"
                aria-selected={i === active}
                className={`stp-result${i === active ? ' is-active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(m.type.id)}
              >
                <TypeIcon id={m.type.id} />
                <span className="stp-rcopy"><b>{m.type.name}</b><small>{m.type.blurb}</small></span>
                <span className="stp-match">matches “{m.word}”</span>
              </button>
            )) : (
              <p className="stp-none">No match for “{query.trim()}”. Pick the closest one below.</p>
            )}
          </div>
        )}

        {!typed && (
          <p className="stp-try">
            Try:
            {TRY.map((w) => (
              <button key={w} type="button" className="stp-chip" onClick={() => { setQuery(w); setActive(0); }}>{w}</button>
            ))}
          </p>
        )}
      </div>

      <div className="stp-all">
        <h3>Or choose one</h3>
        <div className="stp-list">
          {(catalog || []).map((t) => (
            <button
              key={t.id}
              type="button"
              className="stp-result"
              aria-pressed={current === t.id}
              onClick={() => choose(t.id)}
            >
              <TypeIcon id={t.id} />
              <span className="stp-rcopy"><b>{t.name}</b><small>{t.blurb}</small></span>
              {current === t.id && <span className="stp-cur">Current</span>}
            </button>
          ))}
        </div>
        {onCancel && <button type="button" className="stp-btn" onClick={onCancel}>Cancel</button>}
      </div>
    </section>
  );
}

/** The chosen type at the top of the page, with Change. */
export function StoreTypeCard({ type, onChange }) {
  if (!type) return null;
  return (
    <section className="stp-chosen" aria-label="Your store type">
      <InlineStyle css={CSS} />
      <TypeIcon id={type.id} />
      <span className="stp-rcopy"><small>Your store sells</small><b>{type.name}</b></span>
      <button type="button" className="stp-btn" onClick={onChange}>Change</button>
    </section>
  );
}

/** For stores whose products have no sizes: say so, and point at features that help them. */
export function NotNeededCard({ shop, query }) {
  const q = encodeURIComponent(shop || '');
  const links = [
    ['back-in-stock', 'Back in stock', 'Let shoppers ask to be told when a sold-out product returns.'],
    ['price-drop', 'Price drop', 'Tell interested shoppers when a price goes down.'],
    ['reviews', 'Reviews', 'Show product reviews and ask buyers for one.'],
  ];
  return (
    <section className="stp-nn" aria-label="Find my size isn't needed">
      <InlineStyle css={CSS} />
      <h2 className="stp-h">Find my size isn&apos;t needed for {query ? `“${query}”` : 'your products'}</h2>
      <p>Shoppers won&apos;t see a size button. These fit your store better.</p>
      <div className="stp-list">
        {links.map(([path, title, text]) => (
          <a key={path} className="stp-result" href={`/admin/${path}?shop=${q}`}>
            <span className="stp-rcopy"><b>{title}</b><small>{text}</small></span>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
          </a>
        ))}
      </div>
    </section>
  );
}

// Its own white sheet on a bare page; inside a sheet of the look it has no frame of its own.
const CSS = `
.stp,.stp-chosen,.stp-nn{padding:24px;border-radius:22px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.09),0 26px 40px -20px rgba(28,25,23,.12);font-size:14px;line-height:20px;color:#292524}
.lo-b .stp,.lo-b .stp-nn{padding:12px;border-radius:0;box-shadow:none}.lo-b .stp-chosen{padding:10px 12px;border-radius:0;box-shadow:none}
.stp *,.stp-chosen *,.stp-nn *{box-sizing:border-box}.stp button,.stp-chosen button{font:inherit;cursor:pointer}
.stp-h{margin:0;font-family:var(--disp,inherit);font-size:19px;line-height:26px;font-weight:600;letter-spacing:-.02em;color:#0B0B12}
.stp-bar{position:sticky;top:0;z-index:20;padding:14px 0 10px;background:#fff}
.stp-searchwrap{position:relative;max-width:620px}
.stp-sicon{position:absolute;left:14px;top:50%;transform:translateY(-50%);display:flex;color:#78716C}
.stp-input{display:block;width:100%;height:44px;padding:0 44px 0 42px;border:1px solid #D6D3CE;border-radius:12px;background:#fff;font:inherit;font-size:15px;color:#0B0B12}
.stp-input:hover{border-color:#B9B5AF}.stp-input::placeholder{color:#A8A29E}.stp-input::-webkit-search-cancel-button{display:none}
.stp-clear{position:absolute;right:8px;top:50%;display:grid;place-items:center;width:28px;height:28px;padding:0;transform:translateY(-50%);border:0;border-radius:50%;background:#F1F0ED;color:#57534E}
.stp-ic{display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--c,#57534E) 9%,#fff);color:var(--c,#57534E)}
.stp-results,.stp-list{margin:0 -12px}
.stp .stp-result,.stp-nn .stp-result{display:flex;align-items:center;gap:12px;width:100%;min-height:50px;padding:8px 12px;border:0;border-radius:12px;background:none;color:#57534E;text-align:left;text-decoration:none}
.stp .stp-result:hover,.stp .stp-result.is-active,.stp-nn .stp-result:hover{background:#F7F6F4}
.stp-rcopy{display:flex;flex:1;align-items:baseline;gap:12px;min-width:0}
.stp-rcopy b{flex:none;font-weight:550;color:#0B0B12}.stp-rcopy small{font-size:13.5px;line-height:20px;color:#6B6560}
.stp-match{flex:none;font-size:13.5px;color:#6B6560;white-space:nowrap}
.stp-none{margin:0;padding:12px;color:#6B6560}
.stp-try{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0;color:#6B6560}
.stp .stp-chip{height:30px;padding:0 12px;border:1px solid #E1DFDB;border-radius:99px;background:#fff;font-size:13.5px;color:#292524;white-space:nowrap}.stp .stp-chip:hover{border-color:#B9B5AF}
.stp-all{margin-top:20px;padding-top:18px;border-top:1px solid #EFEDE9}.stp-all h3{margin:0 0 6px;font-size:14px;line-height:20px;font-weight:550;color:#0B0B12}
.stp-cur{flex:none;padding:0 10px;border-radius:99px;background:#F1F0ED;font-size:13px;line-height:24px;font-weight:550;color:#57534E}
.stp .stp-btn,.stp-chosen .stp-btn{flex:none;height:34px;padding:0 16px;border:1px solid #D6D3CE;border-radius:99px;background:#fff;font-weight:600;color:#0B0B12;white-space:nowrap}.stp .stp-btn:hover,.stp-chosen .stp-btn:hover{background:#F4F3F0}
.stp .stp-btn{margin-top:14px}
.stp-chosen{display:flex;align-items:center;gap:12px;padding:12px 16px}.stp-chosen .stp-rcopy{gap:8px}
.stp-nn p{margin:4px 0 14px;color:#6B6560}
@media (max-width:759px){.stp,.stp-nn{padding:18px 16px}.stp-input{font-size:16px}.stp-match{display:none}.stp-all .stp-rcopy,.stp-results .stp-rcopy,.stp-nn .stp-rcopy{flex-direction:column;gap:0}}
`;
