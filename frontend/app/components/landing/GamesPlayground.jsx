'use client';

import { useState } from 'react';
import PhoneFrame from './PhoneFrame';

// All seven Play & win games on the marketing page. The phone shows a store's product page with the real
// "Play & win" strip under the price (public/landing/ccf-game.js, the newest game script, in demo mode: no
// server calls, no real codes, nothing saved). Tapping Play opens the game, exactly as a shopper would see it.
// On this page a win goes straight to "Added to your cart" (email step filled in, no code shown).
// Same game setup as the admin preview (app/admin/screens/PlayWinPreview.jsx demoDoc).
const GAMES = [
  { key: 'wheel', name: 'Spin the wheel', line: 'One spin, every spin wins.', kind: 'Luck' },
  { key: 'scratch', name: 'Scratch card', line: 'Scratch the foil to see the prize.', kind: 'Luck' },
  { key: 'gift', name: 'Pick a gift box', line: 'Choose 1 of 3 boxes. Every box has a prize.', kind: 'Luck' },
  { key: 'lantern', name: 'Lantern pop', line: 'Tap a rising lantern. Every lantern wins.', kind: 'Luck' },
  { key: 'catch', name: 'Catch the product', line: 'Move the basket, catch the product. 30 seconds.', kind: 'Skill' },
  { key: 'tap', name: 'Tap the product', line: 'Tap it as it pops up, dodge the bombs. 20 seconds.', kind: 'Skill' },
  { key: 'cards', name: 'Find the product', line: 'Follow the product card as the cards shuffle.', kind: 'Skill' },
  { key: 'fly', name: 'Fly the bag', line: 'Tap to fly through the gaps. More gaps, bigger discount.', kind: 'Skill' },
  { key: 'truck', name: 'Deliver the order', line: 'Drive the product to the warehouse, dodge the cars.', kind: 'Skill' },
  { key: 'pop', name: 'Pop & pick', line: 'Pop 3 of a colour to pick the products inside.', kind: 'Skill' },
];

// Demo only: the win card shows no discount code (it goes into the cart by itself), just "Added to your cart".
const NO_CODE_CSS = '.ccf-pw-code,.ccf-pw-code+p,.ccf-pw-code~.ccf-pw-err{display:none!important}';

// Demo only: when the game asks for an email, fill it in and go on, so the visitor sees the code.
const SKIP_EMAIL = `(function(){var done=false;new MutationObserver(function(){var i=document.getElementById('ccf-pw-email');
if(!i){done=false;return}if(done)return;done=true;i.value='you@example.com';var c=document.querySelector('.ccf-pw-consent input');
if(c)c.checked=true;var b=[].slice.call(document.querySelectorAll('button')).filter(function(x){return /get my code/i.test(x.textContent)})[0];
if(b)b.click()}).observe(document.documentElement,{childList:true,subtree:true})})();`;

const PRIZES = [
  { minScore: 100, percent: 5 },
  { minScore: 250, percent: 10 },
  { minScore: 400, percent: 15 },
];

export const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A mobile product page of a sample store, with the app's Play & win block under the price.
export const PAGE_CSS = `
*{box-sizing:border-box}html{scrollbar-width:none}::-webkit-scrollbar{display:none}html,body{margin:0;background:#fff;color:#1c1917;font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.hd{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;height:52px;padding:0 16px;background:#fff;border-bottom:1px solid #eee}
.hd b{font-size:16px;letter-spacing:.14em;text-transform:uppercase;font-weight:600}
.ic{width:22px;height:22px;stroke:#1c1917;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.cart{position:relative}.cart i{position:absolute;top:-5px;right:-7px;width:16px;height:16px;border-radius:50%;background:#1c1917;color:#fff;font:600 10px/16px Inter,sans-serif;text-align:center;font-style:normal}
.ph{position:relative;height:380px;background-color:#F0DDD3;background-image:radial-gradient(circle at 10px 10px,#B4532A 2px,transparent 2.5px),radial-gradient(circle at 0 0,#5E2A17 1.5px,transparent 2px);background-size:20px 20px}
.ph:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,0) 60%,rgba(0,0,0,.06))}
.tag{position:absolute;left:14px;top:14px;z-index:1;background:#2F5D50;color:#fff;font-size:12px;font-weight:600;padding:5px 9px;border-radius:6px}
.dots{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);z-index:1;display:flex;gap:6px}.dots span{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.85)}.dots span:first-child{background:#1c1917}
.in{padding:16px 16px 28px}
.br{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#78716c}
.br+.rt{margin-top:6px}
h1{margin:6px 0 0;font-size:20px;line-height:1.3;font-weight:500}
.rt{margin-top:8px;font-size:13px;color:#57534e}.rt b{color:#C9822B;font-weight:400;letter-spacing:1px}
.pr{margin-top:10px;font-size:22px;font-weight:600}.pr s{margin-left:8px;font-size:15px;font-weight:400;color:#a8a29e}.pr em{margin-left:8px;font-size:14px;font-style:normal;font-weight:500;color:#2F5D50}
.tx{margin-top:2px;font-size:12px;color:#78716c}
.lb{margin-top:16px;font-size:13px;font-weight:500;display:flex;justify-content:space-between}.lb u{font-weight:400;color:#4f46e5}
.sz{margin-top:8px;display:flex;gap:8px}.sz span{flex:1;height:42px;display:flex;align-items:center;justify-content:center;border:1px solid #d6d3d1;border-radius:8px;font-size:14px}.sz .on{border-color:#1c1917;box-shadow:inset 0 0 0 1px #1c1917;font-weight:600}.sz .x{color:#c4c0bc;text-decoration:line-through}
.bt{margin-top:10px;height:50px;display:flex;align-items:center;justify-content:center;border-radius:10px;font-size:15px;font-weight:600}
.add{border:1.5px solid #1c1917}.buy{background:#1c1917;color:#fff}
.pts{margin:18px 0 0;padding:0;list-style:none;font-size:13px;color:#44403c}.pts li{padding:9px 0;border-top:1px solid #eee}
#ccf-pw-root{margin-top:6px}
`;

function pageDoc(game) {
  const cfg = {
    game,
    item: 'gift',
    title: 'Play & win extra off',
    accentColor: '#F5C518',
    prizes: PRIZES,
    codeDays: 7,
    cardLevels: { easy: 5, normal: 10, hard: 15 },
    cardSmall: 3,
    flyPrizes: [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }, { gaps: 15, percent: 15 }, { gaps: 20, percent: 20 }],
    truckPrizes: { first: 5, half: 10, warehouse: 15 },
    popPrizes: { two: 5, four: 10, six: 15 },
  };
  const ic = (d) => `<svg class="ic" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css">'
    + `<style>${PAGE_CSS}${NO_CODE_CSS}</style></head><body>`
    + `<div class="hd">${ic('M4 7h16M4 12h16M4 17h16')}<b>My store</b><span class="cart">${ic('M6 7h12l-1 13H7L6 7zM9 7a3 3 0 016 0')}<i>2</i></span></div>`
    + '<div class="ph"><span class="tag">17% off</span><div class="dots"><span></span><span></span><span></span><span></span></div></div>'
    + '<div class="in">'
    + '<div class="br">My store</div>'
    + '<div class="rt"><b>★★★★★</b> 4.6 · 41 reviews</div>'
    + '<div class="pr">₹2,499<s>₹2,999</s><em>17% off</em></div>'
    + '<div class="tx">Inclusive of all taxes</div>'
    + `<div id="ccf-pw-root" data-shop="preview" data-shop-name="My store" data-product-image="/landing/play-icon.svg" data-demo="1" data-demo-config="${esc(JSON.stringify(cfg))}"></div>`
    + '<div class="lb">Size <u>Find my size</u></div>'
    + '<div class="sz"><span>S</span><span class="on">M</span><span>L</span><span class="x">XL</span></div>'
    + '<div class="bt add">Add to cart</div><div class="bt buy">Buy with Cash on Delivery</div>'
    + '<ul class="pts"><li>Pure muslin cotton with hand mirror work</li><li>Free shipping on prepaid orders</li><li>Easy 7-day returns</li></ul>'
    + '</div>'
    + `<script>${SKIP_EMAIL}</script><script src="/landing/ccf-game.js"></script></body></html>`;
}

export default function GamesPlayground() {
  const [game, setGame] = useState('wheel');
  const [round, setRound] = useState(0); // bump to reload the page in the phone
  const current = GAMES.find((g) => g.key === game);

  return (
    <div className="grid gap-8 md:grid-cols-[auto_1fr] md:items-center">
      {/* phone first: left on wide screens, on top on phones */}
      <div className="flex flex-col items-center">
        <PhoneFrame width={290}>
          <iframe
            key={`${game}-${round}`}
            title={`${current.name} on a product page, playable demo`}
            srcDoc={pageDoc(game)}
            className="h-full w-full border-0 bg-white"
          />
        </PhoneFrame>
        <button
          type="button"
          onClick={() => setRound((r) => r + 1)}
          className="mt-4 text-[13px] text-stone-700 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-700"
        >
          Reset the page
        </button>
      </div>

      <div>
        <p className="text-[15px] font-medium text-stone-900">Choose a game</p>
        <p className="mt-1 text-[13px] leading-relaxed text-stone-600">
          It appears under the price on the product page. Tap <span className="font-medium text-stone-800">Play</span> in
          the phone to play it as your shopper would.
        </p>
        <ul className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-1" role="tablist" aria-label="Games">
          {GAMES.map((g) => {
            const on = g.key === game;
            return (
              <li key={g.key}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => { setGame(g.key); setRound((r) => r + 1); }}
                  className={`h-full w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    on ? 'border-stone-900 bg-white shadow-sm' : 'border-transparent bg-white/55 hover:bg-white/85'
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[14px] font-medium text-stone-900">{g.name}</span>
                    <span className="text-[11px] text-stone-500">{g.kind}</span>
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-stone-600">{g.line}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
