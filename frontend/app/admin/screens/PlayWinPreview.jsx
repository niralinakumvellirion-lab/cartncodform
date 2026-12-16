'use client';

import InlineStyle from '../../components/InlineStyle';
import React from 'react';

/** Falling item per choice — same emoji as the storefront game (ccf-game.js). */
export const ITEMS = [
  ['tee', '👕', 'T-shirt'],
  ['saree', '🥻', 'Saree'],
  ['kurti', '👗', 'Kurti / dress'],
  ['shoe', '👟', 'Shoe'],
  ['bag', '👜', 'Bag'],
  ['jewel', '💍', 'Jewellery'],
  ['gift', '🎁', 'Gift'],
];
const ICON = Object.fromEntries(ITEMS.map(([k, e]) => [k, e]));

/** Phase 83a — the games a merchant can pick: [key, emoji, title, one line, kind]. Same keys as the server. */
export const GAMES = [
  ['catch', '🧺', 'Catch the product', 'Move the basket and catch the product for points. 30 seconds.', 'skill'],
  ['wheel', '🎡', 'Spin the wheel', 'One spin and every spin wins. Quick and simple.', 'luck'],
  ['scratch', '🎟️', 'Scratch card', 'Scratch the silver foil to see the prize. Every card wins.', 'luck'],
  ['gift', '🎁', 'Pick a gift box', 'Choose 1 of 3 gift boxes. Every box has a prize.', 'luck'],
  ['tap', '👆', 'Tap the product', 'Tap the product as it pops up, avoid the bombs. 20 seconds.', 'skill'],
  ['cards', '🃏', 'Find the product', 'Three cards are shuffled; shoppers follow the product card. Harder levels win a bigger discount.', 'cards'],
  ['fly', '🎈', 'Fly the bag', 'Tap to fly the bag through the gaps. More gaps win a bigger discount.', 'fly'],
  ['truck', '🚚', 'Deliver the order', 'Drive the truck with the product to the warehouse, dodging cars and bikes. Further = bigger discount.', 'truck'],
  ['lantern', '🏮', 'Lantern pop', 'Five lanterns float up; tap one to see the prize. Every lantern wins.', 'luck'],
  ['pop', '🫧', 'Pop & pick', 'Shoot balls to pop 3 or more of a colour and pick the products inside. More products = bigger discount.', 'pop'],
];
export const gameInfo = (key) => GAMES.find(([k]) => k === key) || GAMES[0];
export const isLuck = (key) => gameInfo(key)[4] === 'luck';
export const isCards = (key) => key === 'cards'; // phase 83d
export const isFly = (key) => key === 'fly'; // phase 99
export const isTruck = (key) => key === 'truck'; // phase 113
export const isPop = (key) => key === 'pop'; // phase 114
/** Phase 114 — Pop & pick: discount for picking 2, 4 and all 6 products. */
export const POP_DEFAULTS = { two: 5, four: 10, six: 15 };
export const popPrizesOf = (s) => {
  const t = (s && s.popPrizes) || POP_DEFAULTS;
  return { two: Number(t.two), four: Number(t.four), six: Number(t.six) };
};
/** Phase 113 — Deliver the order: discount at the first stop, half way and the warehouse. */
export const TRUCK_DEFAULTS = { first: 5, half: 10, warehouse: 15 };
export const truckPrizesOf = (s) => {
  const t = (s && s.truckPrizes) || TRUCK_DEFAULTS;
  return { first: Number(t.first), half: Number(t.half), warehouse: Number(t.warehouse) };
};
/** Phase 99 — Fly the bag: gaps passed → discount, 1 to 4 levels. */
export const FLY_DEFAULTS = [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }, { gaps: 15, percent: 15 }, { gaps: 20, percent: 20 }];
export const flyPrizesOf = (s) => (s && Array.isArray(s.flyPrizes) && s.flyPrizes.length ? s.flyPrizes : FLY_DEFAULTS).map((l) => ({ gaps: Number(l.gaps), percent: Number(l.percent) }));
export const flyTop = (levels) => Math.max(0, ...levels.map((l) => Number(l.percent) || 0));
/** Seconds of the skill games (catch 30, tap 20). */
export const skillSeconds = (key) => (key === 'tap' ? 20 : 30);
export const CARD_DEFAULTS = { easy: 5, normal: 10, hard: 15 };
export const cardLevelsOf = (s) => ({ ...CARD_DEFAULTS, ...((s && s.cardLevels) || {}) });
export const cardSmallOf = (s) => (s && Number.isFinite(Number(s.cardSmall)) && s.cardSmall !== null && s.cardSmall !== '' ? Number(s.cardSmall) : 3);
/** Words for the luck games: "every spin / card / box wins". */
const LUCK_WORDS = { wheel: { noun: 'spin', verb: 'Spin', long: 'spin' }, scratch: { noun: 'card', verb: 'Scratch', long: 'scratch card' }, gift: { noun: 'box', verb: 'Pick a box', long: 'gift box' }, lantern: { noun: 'lantern', verb: 'Pop a lantern', long: 'lantern pop' } };
export const luckWord = (key) => LUCK_WORDS[key] || LUCK_WORDS.wheel;

/**
 * The 6 slices of the wheel, low → high prize, the smallest discount on more slices (it comes up most often).
 * Same layout as the storefront wheel (ccf-game.js wheelSlices).
 */
export function wheelSlices(prizes) {
  const p = (prizes || []).map((x) => Number(x.percent)).filter((n) => n > 0).sort((a, b) => a - b);
  if (!p.length) return [];
  if (p.length === 1) return [p[0], p[0], p[0], p[0], p[0], p[0]];
  if (p.length === 2) return [p[0], p[1], p[0], p[0], p[1], p[0]];
  return [p[0], p[1], p[0], p[2], p[0], p[1]];
}

const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The real storefront game (public/ccf-game.js, a synced copy) in preview mode: data-demo="1" means no server
 * calls, no real codes and no storage; the popup opens by itself so the merchant can play it here.
 */
export function demoDoc(s, shopName = 'Your store') {
  const cfg = {
    game: s.game || 'catch', item: s.item || 'tee', title: s.title, buttonText: s.buttonText,
    accentColor: /^#[0-9A-Fa-f]{6}$/.test(s.accentColor || '') ? s.accentColor : '#F5C518',
    prizes: (s.prizes || []).map((p) => ({ minScore: Number(p.minScore), percent: Number(p.percent) })), codeDays: Number(s.codeDays) || 7,
    cardLevels: cardLevelsOf(s), cardSmall: cardSmallOf(s), flyPrizes: flyPrizesOf(s), truckPrizes: truckPrizesOf(s), popPrizes: popPrizesOf(s),
  };
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css">'
    + '<style>html,body{margin:0;font-family:Inter,system-ui,sans-serif;background:#fff;color:#111}.pg{padding:14px}</style></head><body>'
    + `<div class="pg"><div id="ccf-pw-root" data-shop="preview" data-shop-name="${esc(shopName)}" data-demo="1" data-demo-open="1" data-demo-config="${esc(JSON.stringify(cfg))}"></div></div>`
    + '<script src="/ccf-game.js"></script></body></html>';
}

function WheelSvg({ prizes, accent, ink, size = 220 }) {
  const slices = wheelSlices(prizes);
  const r = size / 2;
  const n = slices.length || 6;
  const arc = (i) => {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2;
    const a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
    const p = (a) => `${r + (r - 6) * Math.cos(a)},${r + (r - 6) * Math.sin(a)}`;
    return `M${r},${r} L${p(a0)} A${r - 6},${r - 6} 0 0 1 ${p(a1)} Z`;
  };
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Prize wheel" data-testid="pwp-wheel">
      <circle cx={r} cy={r} r={r - 2} fill="#111" />
      {slices.map((pct, i) => {
        const mid = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2;
        return (
          <g key={i}>
            <path d={arc(i)} fill={i % 2 ? '#FFFBEA' : accent} stroke="#111" strokeWidth="2" />
            <text x={r + (r * 0.62) * Math.cos(mid)} y={r + (r * 0.62) * Math.sin(mid) + 5} textAnchor="middle" fontSize="15" fontWeight="800" fill={i % 2 ? '#111' : ink}>{pct}%</text>
          </g>
        );
      })}
      <circle cx={r} cy={r} r={r * 0.2} fill="#fff" stroke="#111" strokeWidth="3" />
      <path d={`M${r - 10},2 L${r + 10},2 L${r},24 Z`} fill="#E11D48" stroke="#111" strokeWidth="2" />
    </svg>
  );
}
const NAME = { tee: 'tee', saree: 'saree', kurti: 'kurti', shoe: 'shoe', bag: 'bag', jewel: 'jewel', gift: 'gift' };

/** Same rule as the storefront strip: "Play & win extra off" -> "Play & win extra 10% off". */
export function stripTitle(title, top) {
  const t = String(title || 'Play & win extra off').trim();
  if (/%/.test(t)) return t;
  if (/\boff$/i.test(t)) return t.replace(/\s*off$/i, ` ${top}% off`);
  return `${t} · up to ${top}% off`;
}

export function topPercent(prizes) {
  return Math.max(0, ...(prizes || []).map((p) => Number(p.percent) || 0));
}

function inkOn(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#111';
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150 ? '#111' : '#fff';
}
function rgba(hex, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xF5C518;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * "What shoppers see": the strip on the product page, the game's start card, or the prize card.
 * Props: settings, mode ('strip' | 'game' | 'prize'), toolbar (mode chips), shopName.
 */
export default function PlayWinPreview({ settings, mode = 'strip', toolbar = null, shopName = 'Your store' }) {
  const s = settings || {};
  const accent = /^#[0-9A-Fa-f]{6}$/.test(s.accentColor || '') ? s.accentColor : '#F5C518';
  const ink = inkOn(accent);
  const top = isCards(s.game) ? cardLevelsOf(s).hard : isFly(s.game) ? flyTop(flyPrizesOf(s)) : isTruck(s.game) ? truckPrizesOf(s).warehouse : isPop(s.game) ? popPrizesOf(s).six : topPercent(s.prizes);
  const icon = ICON[s.item] || ICON.tee;
  const prizes = s.prizes || [];
  const luck = isLuck(s.game);

  const strip = (
    <div className="pwp-strip" style={{ borderColor: rgba(accent, 0.65), background: rgba(accent, 0.14) }} data-testid="pwp-strip">
      <span className="pwp-ico" style={{ background: rgba(accent, 0.35) }} aria-hidden="true">{icon}</span>
      <span className="pwp-txt">
        <span className="pwp-t1">{stripTitle(s.title, top)}</span>
        <span className="pwp-t2">{isCards(s.game) ? 'Find the product · when you pay online' : isFly(s.game) ? 'Fly the bag · when you pay online' : isTruck(s.game) ? 'Deliver your order · when you pay online' : isPop(s.game) ? 'Pop & pick · when you pay online' : luck ? `${luckWord(s.game).verb} to win · when you pay online` : `${skillSeconds(s.game)}-second game · when you pay online`}</span>
      </span>
      <span className="pwp-play">{s.buttonText || 'Play'}</span>
    </div>
  );

  return (
    <section className="pwp" aria-label="Preview">
      <InlineStyle css={CSS} />
      <div className="pwp-head">
        <span className="pwp-title">What shoppers see</span>
        {toolbar}
      </div>
      <div className="pwp-device">
        {mode === 'strip' && (
          <div className="pwp-page">
            <div className="pwp-img" aria-hidden="true" />
            <p className="pwp-name">Your product</p>
            <p className="pwp-price">₹999</p>
            {strip}
            <div className="pwp-cart" aria-hidden="true">Add to cart</div>
          </div>
        )}
        {mode === 'game' && (
          <iframe
            key={JSON.stringify([s.game, s.item, s.title, s.buttonText, accent, prizes, s.codeDays, s.cardLevels, s.cardSmall])}
            title="Play the game (preview)"
            data-testid="pwp-play"
            srcDoc={demoDoc(s, shopName)}
            style={{ display: 'block', width: '100%', height: 640, border: 0 }}
          />
        )}
        {mode === 'prize' && luck && (
          <div className="pwp-game" data-testid="pwp-wheelgame">
            <div className="pwp-stage" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              {mode === 'game' ? (
                <>
                  <div className="pwp-card" style={{ position: 'static', margin: 0 }} data-testid="pwp-intro">
                    {s.game === 'scratch' ? (<>
                      <h3>Scratch <span style={{ background: accent, color: ink }}>to win</span></h3>
                      <p>Scratch the silver foil to see your prize. Every card wins an extra discount when you pay online.</p>
                    </>) : (<>
                      <h3>Spin the <span style={{ background: accent, color: ink }}>wheel</span></h3>
                      <p>One spin. Every spin wins an extra discount when you pay online.</p>
                    </>)}
                  </div>
                  {s.game === 'scratch' ? (
                    <div className="pwp-scratch" data-testid="pwp-scratch" style={{ borderColor: '#111' }}>
                      <div className="pwp-scratchprize" style={{ background: accent, color: ink }}><small>You won</small><b>{top}% off</b></div>
                      <div className="pwp-foil" aria-hidden="true"><span>SCRATCH HERE</span></div>
                    </div>
                  ) : <WheelSvg prizes={prizes} accent={accent} ink={ink} />}
                  <span className="pwp-btn" style={{ minWidth: 160 }}>{s.game === 'scratch' ? 'Get my card' : 'Spin'}</span>
                </>
              ) : (
                <div className="pwp-card" style={{ position: 'static', margin: 0 }} data-testid="pwp-prize">
                  <div className="pwp-win" style={{ background: accent, color: ink }}>
                    <small>You won</small>
                    <b>Extra {top}% off</b>
                    <small>when you pay online</small>
                  </div>
                  <p className="pwp-applied" style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700, color: '#0C5132' }}>✓ Added to your cart</p>
                  <p>Pay online at checkout · valid {s.codeDays || 7} day{Number(s.codeDays) === 1 ? '' : 's'}.</p>
                  <span className="pwp-btn">Go to cart</span>
                </div>
              )}
            </div>
          </div>
        )}
        {mode === 'prize' && !luck && (
          <div className="pwp-game">
            {isPop(s.game)
              ? <div className="pwp-hud"><span><small>PRODUCTS</small><b>6/6</b></span><span><small>DISCOUNT</small><b>{top}%</b></span></div>
              : isTruck(s.game)
              ? <div className="pwp-hud"><span><small>DELIVERED</small><b>100%</b></span><span><small>DISCOUNT</small><b>{top}%</b></span></div>
              : isFly(s.game)
              ? <div className="pwp-hud"><span><small>GAPS</small><b>{Math.max(0, ...flyPrizesOf(s).map((l) => l.gaps))}</b></span><span><small>DISCOUNT</small><b>{top}%</b></span></div>
              : <div className="pwp-hud"><span><small>SCORE</small><b>{mode === 'prize' ? prizes.length ? prizes[prizes.length - 1].minScore : 0 : 0}</b></span><span><small>TIME</small><b>{mode === 'prize' ? 0 : 30}</b></span></div>}
            <div className="pwp-stage">
              {mode === 'game' ? (
                <div className="pwp-card" data-testid="pwp-intro">
                  <h3>Catch the <span style={{ background: accent, color: ink }}>{NAME[s.item] || 'tee'}</span></h3>
                  <ul>
                    <li><span>{icon}</span>Catch {NAME[s.item] || 'tee'}s for 10 points</li>
                    <li><span>⭐</span>Gold stars are worth 30</li>
                    <li><span>💣</span>Dodge bombs: they take 20 away</li>
                    <li><span>⏱</span>You have 30 seconds</li>
                  </ul>
                  <div className="pwp-chips">{prizes.map((p) => <span key={p.minScore}>{p.minScore} pts → {p.percent}% off</span>)}</div>
                  <span className="pwp-btn">Play</span>
                </div>
              ) : (
                <div className="pwp-card" data-testid="pwp-prize">
                  <div className="pwp-win" style={{ background: accent, color: ink }}>
                    <small>Reward unlocked</small>
                    <b>Extra {top}% off</b>
                    <small>when you pay online</small>
                  </div>
                  <p className="pwp-applied" style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700, color: '#0C5132' }}>✓ Added to your cart</p>
                  <p>Pay online at checkout · valid {s.codeDays || 7} day{Number(s.codeDays) === 1 ? '' : 's'}.</p>
                  <span className="pwp-btn">Go to cart</span>
                </div>
              )}
              {!isFly(s.game) && !isTruck(s.game) && !isPop(s.game) && <div className="pwp-basket" style={{ background: accent, color: ink }}>{String(shopName).trim().split(/[\s-]+/)[0].slice(0, 7).toUpperCase()}</div>}
            </div>
          </div>
        )}
      </div>
      <p className="pwp-foot">{mode === 'game' ? 'This is the real game — play it here. It is a preview: no real codes are made and nothing is saved.' : luck ? (s.game === 'scratch' ? 'A preview. Shoppers scratch the foil with a finger or the mouse (or tap Reveal). They enter an email and tick a consent box before they see the code.' : s.game === 'gift' ? 'A preview. Shoppers pick one of three gift boxes; every box has a prize. They enter an email and tick a consent box before they see the code.' : s.game === 'lantern' ? 'A preview. Five lanterns float up into a night sky; shoppers tap one and it bursts into their prize. Every lantern wins. They enter an email and tick a consent box, then the discount goes into their cart.' : 'A preview. The photo of the product the shopper is viewing sits in the middle of the wheel. Shoppers enter an email and tick a consent box before they see the code.') : isPop(s.game) ? 'A preview. Shoppers shoot balls to pop 3 or more of a colour; the balls holding your product are picked. More products, bigger discount. After an email and a consent tick, the code goes into their cart by itself.' : isTruck(s.game) ? 'A preview. Shoppers steer the truck with the product past cars and bikes. The further they drive, the bigger the discount: first stop, half way, then the warehouse. After an email and a consent tick, the code goes into their cart by itself.' : isFly(s.game) ? 'A preview. Shoppers tap to fly the bag through the gaps; the more gaps, the bigger the discount. After an email and a consent tick, the code goes into their cart by itself.' : 'A preview. In the game, the photo of the product the shopper is viewing falls from the top. Shoppers enter an email and tick a consent box before they see the code.'}</p>
    </section>
  );
}

const CSS = `
.pwp{background:#fff;border-radius:12px;padding:16px;box-shadow:0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04)}
.pwp-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.pwp-title{font-size:14px;font-weight:650;color:#303030}
.pwp-device{max-width:380px;margin:0 auto;border:1px solid #E3E3E3;border-radius:16px;overflow:hidden;background:#fff}
.pwp-page{padding:16px;font-family:inherit;color:#111}
.pwp-img{height:150px;border-radius:10px;background:linear-gradient(135deg,#F1F1F1,#E3E3E3)}
.pwp-name{margin:12px 0 2px;font-size:16px;font-weight:650}
.pwp-price{margin:0;font-size:15px}
.pwp-strip{display:flex;align-items:center;gap:10px;margin:12px 0;padding:10px 12px;border:1px solid;border-radius:12px}
.pwp-ico{width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0}
.pwp-txt{display:flex;flex-direction:column;flex:1;min-width:0}
.pwp-t1{font-weight:700;font-size:14px;line-height:1.3}
.pwp-t2{font-size:12px;opacity:.75}
.pwp-play{background:#111;color:#fff;border-radius:8px;padding:8px 14px;font-weight:700;font-size:12.5px;flex-shrink:0}
.pwp-cart{border:1px solid #111;border-radius:6px;padding:11px;text-align:center;font-size:13px}
.pwp-game{background:#2347D6;background-image:radial-gradient(rgba(255,255,255,.12) 1.5px,transparent 1.5px);background-size:16px 16px;padding:12px}
.pwp-hud{display:flex;gap:8px}
.pwp-hud span{flex:1;background:#111;color:#fff;border-radius:8px;padding:5px;text-align:center}
.pwp-hud small{display:block;font-size:9.5px;letter-spacing:.08em;opacity:.7}
.pwp-hud b{font-size:16px}
.pwp-stage{position:relative;height:400px;margin-top:10px;border-radius:12px;background:rgba(255,255,255,.06)}
.pwp-card{position:absolute;left:18px;right:18px;top:24px;background:#FFFBEA;border:2px solid #111;border-radius:14px;padding:14px;box-shadow:5px 5px 0 #111;color:#111}
.pwp-card h3{margin:0 0 8px;font-size:19px;font-weight:800;text-transform:uppercase}
.pwp-card h3 span{padding:0 6px;border-radius:4px}
.pwp-card ul{list-style:none;margin:0 0 10px;padding:0}
.pwp-card li{display:flex;gap:8px;font-size:12.5px;margin:4px 0}
.pwp-card li span{width:20px;text-align:center}
.pwp-card p{font-size:12.5px;margin:0 0 8px}
.pwp-chips{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px}
.pwp-chips span{font-size:11px;border:1px solid #111;border-radius:999px;padding:2px 7px;background:#fff}
.pwp-btn{display:block;background:#111;color:#fff;border-radius:10px;padding:10px;text-align:center;font-weight:800;font-size:13px;letter-spacing:.05em;text-transform:uppercase}
.pwp-win{border-radius:10px;padding:8px 10px;margin-bottom:10px}
.pwp-win small{display:block;font-size:11.5px}
.pwp-win b{display:block;font-size:21px;font-weight:900;text-transform:uppercase}
.pwp-basket{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);width:66px;height:34px;border:3px solid #111;border-radius:4px 4px 10px 10px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800}
.pwp-foot{font-size:12px;color:#616161;margin:10px 0 0;text-align:center}
.pwp-scratch{position:relative;width:240px;height:130px;border:3px solid #111;border-radius:14px;overflow:hidden;box-shadow:5px 5px 0 #111;background:#fff}
.pwp-scratchprize{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.pwp-scratchprize small{font-size:12px}
.pwp-scratchprize b{font-size:30px;font-weight:900;text-transform:uppercase}
.pwp-foil{position:absolute;inset:0;background:linear-gradient(135deg,#C9CED6,#EEF0F3 40%,#B8BEC8 60%,#E3E6EA);clip-path:polygon(0 0,100% 0,100% 100%,62% 100%,48% 62%,30% 82%,22% 50%,0 70%);display:flex;align-items:flex-start;justify-content:center;padding-top:22px}
.pwp-foil span{font-weight:900;font-size:15px;letter-spacing:.12em;color:#5B6472}
`;
