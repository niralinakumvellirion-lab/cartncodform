'use client';

import { useEffect, useRef, useState } from 'react';
import PhoneFrame from './PhoneFrame';
import { PAGE_CSS } from './GamesPlayground';

// "Find my size" on the marketing page: a store's product page in a phone running the real storefront
// size finder (public/ccf-size.js, a synced copy of the theme extension's script). Its calls to the app
// are answered inside the page by the real size maths (public/ccf-size-math.js = backend/utils/sizeFinder.js)
// with the default size charts: no server, nothing saved. Re-sync both with `npm run sync:size`.

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const IN_STOCK = ['XS', 'S', 'M', 'L', 'XL'];

const SIZE_CSS = `
fieldset{border:0;margin:16px 0 0;padding:0}legend{padding:0;font-size:13px;font-weight:500}
.sz{flex-wrap:wrap}.sz label{flex:1 0 calc(33.3% - 8px)}.sz input{position:absolute;opacity:0;pointer-events:none}
.sz label span{width:100%}.sz input:checked+span{border-color:#1c1917;box-shadow:inset 0 0 0 1px #1c1917;font-weight:600}
button.bt{width:100%;font:inherit;font-size:15px;font-weight:600;cursor:pointer;background:#fff;color:#1c1917}
button.bt.ok{background:#2F5D50;border-color:#2F5D50;color:#fff}
#ccf-sf-root{margin-top:12px}
.tapdot{position:fixed;z-index:2147483647;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(79,70,229,.28);border:2px solid rgba(79,70,229,.75);pointer-events:none;animation:tap .7s ease-out forwards}
@keyframes tap{0%{transform:scale(.4);opacity:0}30%{transform:scale(1);opacity:1}100%{transform:scale(1.25);opacity:0}}
`;

// Answers the size finder's calls to the app (/apps/cartncodform/size-finder/...) with the same maths the server uses.
const FETCH_STUB = `
(function () {
  try { localStorage.removeItem('ccf_size_answers_preview'); } catch (e) {}
  var real = window.fetch;
  var DOC = { enabled: true, storeType: 'clothing' };
  function reply(body, status) {
    return Promise.resolve(new Response(JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } }));
  }
  window.fetch = function (url, opts) {
    var u = String(url);
    if (u.indexOf('/apps/cartncodform/size-finder') !== 0) return real.apply(this, arguments);
    var M = window.__ccfSizeMath;
    var p = decodeURIComponent((u.split('&p=')[1] || '').replace(/\\+/g, ' '));
    if (u.indexOf('/config') !== -1) return reply({ ok: true, settings: M.publicSettings(DOC, p) });
    if (u.indexOf('/recommend') !== -1) {
      var a = M.sanitizeAnswers(JSON.parse((opts && opts.body) || '{}'));
      if (!a) return reply({ ok: false, error: 'Check your height and weight and try again.' }, 400);
      var r = M.recommendSize(M.withDefaults(DOC).charts[a.gender], M.estimateBody(a), a.fit);
      return reply({ ok: true, size: r.size, outOfRange: r.outOfRange, reasons: r.reasons, saved: false });
    }
    return reply({ ok: true, images: [] });
  };
  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var b = document.getElementById('add');
    var n = document.getElementById('count');
    var size = (document.querySelector('input[name="Size"]:checked') || {}).value || '';
    n.textContent = String(Number(n.textContent) + 1);
    b.textContent = 'Added size ' + size + ' to cart';
    b.className = 'bt add ok';
    setTimeout(function () { b.textContent = 'Add to cart'; b.className = 'bt add'; }, 2200);
  });
})();
`;

function pageDoc() {
  const ic = (d) => `<svg class="ic" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const pills = SIZES.map((s) => (
    `<label><input type="radio" name="Size" value="${s}"${s === 'S' ? ' checked' : ''}${IN_STOCK.includes(s) ? '' : ' disabled'}><span${IN_STOCK.includes(s) ? '' : ' class="x"'}>${s}</span></label>`
  )).join('');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css">'
    + `<style>${PAGE_CSS}${SIZE_CSS}</style></head><body>`
    + `<div class="hd">${ic('M4 7h16M4 12h16M4 17h16')}<b>My store</b><span class="cart">${ic('M6 7h12l-1 13H7L6 7zM9 7a3 3 0 016 0')}<i id="count">2</i></span></div>`
    + '<div class="ph" style="background-color:#DDE7DF;background-image:radial-gradient(circle at 10px 10px,#2F5D50 2px,transparent 2.5px),radial-gradient(circle at 0 0,#8FB39C 1.5px,transparent 2px)"><span class="tag">New</span><div class="dots"><span></span><span></span><span></span><span></span></div></div>'
    + '<div class="in">'
    + '<div class="br">My store</div>'
    + '<div class="rt"><b>★★★★★</b> 4.7 · 63 reviews</div>'
    + '<div class="pr">₹1,299<s>₹1,599</s><em>19% off</em></div>'
    + '<div class="tx">Inclusive of all taxes</div>'
    + '<form action="/cart/add" method="post">'
    + `<fieldset><legend>Size</legend><div class="sz">${pills}</div></fieldset>`
    + `<div id="ccf-sf-root" data-shop="preview" data-tags="" data-size-option="Size" data-size-values="${SIZES.join('|')}" data-size-instock="${IN_STOCK.join('|')}" data-product-id="1" data-product-title="Cotton printed kurti" data-product-type="Kurti" data-product-price="₹1,299" data-design-mode="false"></div>`
    + '<button type="submit" name="add" id="add" class="bt add">Add to cart</button>'
    + '</form>'
    + '<div class="bt buy">Buy with Cash on Delivery</div>'
    + '<ul class="pts"><li>Soft cotton, printed by hand</li><li>Free shipping on prepaid orders</li><li>Easy 7-day returns</li></ul>'
    + '</div>'
    + `<script>${FETCH_STUB}</script>`
    + '<script src="/ccf-size-math.js"></script><script src="/ccf-size.js"></script></body></html>';
}

const STEPS = [
  ['Tap “Find my ideal size”', 'It sits under the sizes on the product page.'],
  ['Answer 3 quick questions', 'Woman or man, height and weight, and body build.'],
  ['Get the size', 'Close, recommended and roomy sizes, then add to cart in one tap.'],
];

// The demo that plays by itself: the same taps a shopper makes, with a finger mark on each one.
// It stops for good the moment the seller touches the phone, so they can carry on by hand.
const AUTO = [
  [1600, /^Find my ideal size/],
  [1500, /^Woman/],
  [2600, /^Continue$/],
  [1500, /^Balanced/],
  [800, /^Continue$/],
  [6200, /^Add to cart$/],
  [3200, null], // start again
];

function useAutoplay(frameRef, round, auto, onLoop) {
  useEffect(() => {
    if (!auto) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let stopped = false;
    let timer;
    const doc = () => frameRef.current && frameRef.current.contentDocument;
    const tap = (el) => {
      const d = doc();
      const r = el.getBoundingClientRect();
      const dot = d.createElement('div');
      dot.className = 'tapdot';
      dot.style.left = `${r.left + r.width / 2}px`;
      dot.style.top = `${r.top + r.height / 2}px`;
      d.body.appendChild(dot);
      setTimeout(() => dot.remove(), 800);
    };
    const step = (i) => {
      if (stopped) return;
      const [ms, re] = AUTO[i];
      timer = setTimeout(() => {
        if (stopped) return;
        if (!re) { onLoop(); return; }
        const d = doc();
        const btn = d && [...d.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));
        if (btn) {
          tap(btn);
          setTimeout(() => { if (!stopped) btn.click(); }, 260);
        }
        step(i + 1);
      }, ms);
    };
    step(0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [frameRef, round, auto, onLoop]);
}

export default function SizePlayground() {
  const [round, setRound] = useState(0);
  const [auto, setAuto] = useState(true);
  const frameRef = useRef(null);
  const loopRef = useRef(() => setRound((r) => r + 1));
  useAutoplay(frameRef, round, auto, loopRef.current);
  // A real touch or key press inside the phone hands it over to the seller.
  const onLoad = () => {
    const d = frameRef.current && frameRef.current.contentDocument;
    if (!d) return;
    const mine = (e) => { if (e.isTrusted) setAuto(false); };
    d.addEventListener('pointerdown', mine, true);
    d.addEventListener('keydown', mine, true);
  };
  return (
    <div className="grid gap-8 md:grid-cols-[auto_1fr] md:items-center">
      <div className="flex flex-col items-center">
        <PhoneFrame width={290}>
          <iframe
            key={round}
            ref={frameRef}
            onLoad={onLoad}
            title="Find my size on a product page, clickable demo"
            srcDoc={pageDoc()}
            className="h-full w-full border-0 bg-white"
          />
        </PhoneFrame>
        {auto ? (
          <p className="mt-4 flex items-center gap-2 text-[13px] text-stone-700">
            <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2F5D50] opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-[#2F5D50]" /></span>
            Playing by itself. Tap the phone to try it.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => { setAuto(true); setRound((r) => r + 1); }}
            className="mt-4 text-[13px] text-stone-700 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-700"
          >
            Watch the demo again
          </button>
        )}
      </div>
      <div>
        <p className="text-[15px] font-medium text-stone-900">Try it in the phone</p>
        <ol className="mt-4 space-y-2">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="flex gap-3 rounded-xl bg-white/70 px-3.5 py-3">
              <span className="font-display text-[22px] leading-none text-stone-400">{i + 1}</span>
              <span>
                <span className="block text-[14px] font-medium text-stone-900">{t}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-stone-600">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[12px] leading-relaxed text-stone-600">
          The real size finder with a sample size chart. Your own charts work the same way. Nothing you enter here is sent or saved.
        </p>
      </div>
    </div>
  );
}
