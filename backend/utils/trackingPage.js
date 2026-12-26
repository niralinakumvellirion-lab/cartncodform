'use strict';

/**
 * Phase 144 — the shopper's tracking page (approved preview docs/previews/order-tracking-preview.html).
 * One page, used twice: inside the store's theme (trackingLiquid, through the App Proxy) and as the live
 * preview in the admin (previewDocument, with a made-up order).
 *
 * The storefront version is Liquid. Nothing a shopper or seller typed goes into it except checked colours and
 * the checked proxy path; order data arrives later by fetch and is escaped in the browser. With "Match my
 * store" the page takes the theme's fonts and text colour, and copies its button colour and corners.
 */

const ICONS = {
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5"/>',
  truck: '<path d="M3 6h11v10H3zM14 9.5h4l3 3.5v3h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  home: '<path d="M4 11l8-7 8 7v9H4zM10 20v-5.5h4V20"/>',
  alert: '<path stroke-width="2.6" d="M12 5v8.5M12 18.8h.01"/>',
  stop: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  out: '<path d="M8 16L17 7M9.5 7H17v7.5"/>',
  cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 12h.01M17.5 12h.01"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  bag: '<path d="M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  gift: '<path d="M4 11h16v9H4zM3 7.5h18V11H3zM12 7.5V20M12 7.5S11 3 8.3 3a2.2 2.2 0 0 0 0 4.5zM12 7.5S13 3 15.7 3a2.2 2.2 0 0 1 0 4.5z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
};
const icon = (n) => `<svg class="ccft-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

const BOX = `<svg class="ccft-box" viewBox="0 0 200 206" aria-hidden="true"><ellipse cx="102" cy="180" rx="84" ry="19" fill="#000" opacity=".07"/><path d="M20 78l80 40v84l-80-40z" fill="#CFA271"/><path d="M180 78l-80 40v84l80-40z" fill="#B98754"/><path d="M100 38l80 40-80 40-80-40z" fill="#E4BF93"/><path d="M53.6 61.2l12.8-6.4 80 40-12.8 6.4z" fill="#F4E3CB"/><path d="M133.6 101.2l12.8-6.4v25l-12.800 6.4z" fill="#E3CDAF"/><path d="M33 128l34 17v25l-34-17z" fill="#FFFDF9"/><path d="M39 138l22 11M39 145l14 7" stroke="#B9AB9A" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="100" cy="78" rx="13" ry="6" fill="#000" opacity=".16"/><path d="M100 78C88 60 78 48 78 34a22 22 0 0 1 44 0c0 14-10 26-22 44z" class="ccft-pin" fill="#241C15"/><circle cx="100" cy="34" r="8.500" fill="#FFFDF9"/></svg>`;

const CSS = `
.ccft{--btn:#1A1A1A;--btnt:#FFFFFF;--r:10px;--bad:#B42318;--warn:#B45309;--mut:color-mix(in srgb,currentColor 68%,transparent);--line:color-mix(in srgb,currentColor 14%,transparent);--edge:color-mix(in srgb,currentColor 32%,transparent);container:ccft/inline-size;width:100%;font-size:16px;line-height:1.5;letter-spacing:normal;text-align:left}
.ccft.is-dark{--bad:#FDA29B;--warn:#D97706}
.ccft *,.ccft *::before{box-sizing:border-box}
.ccft [hidden]{display:none!important}
.ccft .ccft-in{max-width:1160px;margin:0 auto;padding:32px 20px 48px}
.ccft .ccft-ic{display:block;flex:none;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.ccft .ccft-h1{margin:0;padding:0;font-size:32px;line-height:1.14;outline:0}
.ccft .ccft-h2{margin:0;padding:0;font-size:17px;line-height:1.4;font-family:inherit;font-weight:600;letter-spacing:normal;text-transform:none}
.ccft .ccft-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:0;min-height:50px;margin:0;padding:8px 24px;border:1px solid var(--btn);border-radius:var(--r);background:var(--btn);color:var(--btnt);font:inherit;font-size:16px;font-weight:600;line-height:1.25;text-align:center;text-decoration:none;cursor:pointer;box-shadow:none}
.ccft .ccft-btn .ccft-ic{width:17px;height:17px;stroke-width:2}
.ccft .ccft-btn:disabled{opacity:.6;cursor:default}
.ccft .ccft-btn.is-2{border-color:currentColor;background:none;color:inherit}
.ccft .ccft-btn:focus-visible,.ccft .ccft-link:focus-visible,.ccft .ccft-copy:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.ccft .ccft-link{margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:15px;font-weight:500;text-decoration:underline;text-underline-offset:4px;cursor:pointer}
.ccft .ccft-form{display:grid;justify-items:center;margin:0}
.ccft .ccft-form .ccft-h1{text-align:center}
.ccft .ccft-box{display:block;width:148px;height:auto;margin:4px 0 20px}
.ccft.is-dark .ccft-pin{fill:#F6F1EA}
.ccft.is-dark .ccft-pin+circle{fill:#241C15}
.ccft .ccft-fields{display:grid;gap:16px;width:100%;margin-top:26px}
.ccft .ccft-f label{display:block;margin:0 0 7px;padding:0;font-size:15px;font-weight:600;color:inherit;position:static}
.ccft .ccft-inp{display:flex;align-items:center;height:52px;border:1px solid var(--edge);border-radius:var(--r);overflow:hidden}
.ccft .ccft-inp:focus-within{border-color:currentColor;outline:1px solid currentColor}
.ccft .ccft-inp span{padding-left:16px;color:var(--mut)}
.ccft .ccft-inp input{flex:1;width:100%;min-width:0;height:100%;margin:0;padding:0 16px;border:0;border-radius:0;outline:0;background:none;box-shadow:none;color:inherit;font:inherit;font-size:17px}
.ccft .ccft-inp span+input{padding-left:8px}
.ccft .ccft-inp input::placeholder{color:currentColor;opacity:.45}
.ccft .ccft-inp.is-bad{border-color:var(--bad)}
.ccft .ccft-err{display:flex;align-items:flex-start;gap:8px;margin:0;color:var(--bad);font-size:15px;line-height:1.4}
.ccft .ccft-err .ccft-ic{width:18px;height:18px;margin-top:1px}
.ccft .ccft-fields .ccft-btn{width:100%}
.ccft .ccft-res{display:grid;gap:26px;grid-template-areas:"head" "cash" "main" "cour" "sum" "again"}
.ccft .ccft-res.no-cash{grid-template-areas:"head" "main" "cour" "sum" "again"}
.ccft .ccft-res.no-cour{grid-template-areas:"head" "cash" "main" "sum" "again"}
.ccft .ccft-res.no-cash.no-cour{grid-template-areas:"head" "main" "sum" "again"}
.ccft .ccft-head{grid-area:head;display:grid;gap:8px}
.ccft .ccft-sub{margin:0;color:var(--mut)}
.ccft .ccft-sub b{color:var(--ink,inherit);font-weight:600}
.ccft .ccft-cash{grid-area:cash;display:flex;align-items:center;gap:12px;padding:16px 18px;border:1px solid var(--line);border-radius:min(var(--r),16px)}
.ccft .ccft-cash span{flex:1;font-weight:500}
.ccft .ccft-cash b{font-family:var(--hf,inherit);font-size:23px;font-weight:600;line-height:1}
.ccft .ccft-res>.ccft-steps{grid-area:main}
.ccft .ccft-steps{list-style:none;margin:0;padding:0}
.ccft .ccft-step{position:relative;display:grid;grid-template-columns:40px 1fr;gap:0 14px;margin:0;padding:0 0 26px;list-style:none}
.ccft .ccft-step:last-child{padding-bottom:0}
.ccft .ccft-step::before{content:"";position:absolute;left:19px;top:40px;bottom:0;width:2px;background:var(--line)}
.ccft .ccft-step.to-done::before{background:var(--btn)}
.ccft .ccft-step.to-link::before{background:repeating-linear-gradient(var(--btn) 0 5px,transparent 5px 10px)}
.ccft .ccft-step:last-child::before{display:none}
.ccft .ccft-dot{display:grid;place-items:center;width:40px;height:40px;border:1px solid var(--edge);border-radius:50%;color:var(--mut)}
.ccft .is-done .ccft-dot{border-color:var(--btn);background:var(--btn);color:var(--btnt)}
.ccft .is-warn .ccft-dot{border-color:var(--warn);background:var(--warn);color:#fff}
.ccft .is-stop .ccft-dot{border-color:#B42318;background:#B42318;color:#fff}
.ccft .is-linkstep .ccft-dot{border-style:dashed;border-color:currentColor;color:inherit}
.ccft .ccft-when{align-self:center;display:flex;flex-wrap:wrap;align-items:baseline;align-content:center;justify-content:space-between;gap:0 12px;min-height:40px}
.ccft .ccft-when b{font-weight:600}
.ccft .ccft-when small{color:var(--mut);font-size:14px}
.ccft .is-next .ccft-when b{color:var(--mut);font-weight:500}
.ccft .is-linkstep .ccft-btn{justify-self:start;min-height:44px;margin-top:-2px}
.ccft .ccft-cour{grid-area:cour;display:grid;gap:16px;align-content:start;padding-top:24px;border-top:1px solid var(--line)}
.ccft .ccft-track{display:grid;gap:14px}
.ccft .ccft-cline{display:flex;align-items:center;gap:10px;min-width:0}
.ccft .ccft-cline .ccft-h2{margin-right:auto}
.ccft .ccft-num{min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:15px;color:var(--mut);font-variant-numeric:tabular-nums}
.ccft .ccft-copy{display:grid;place-items:center;flex:none;width:36px;height:36px;min-width:0;min-height:0;margin:-8px -8px -8px -6px;padding:0;border:0;border-radius:8px;background:none;color:inherit;cursor:pointer}
.ccft .ccft-copy .ccft-ic{width:18px;height:18px}
.ccft .ccft-cta{display:grid;gap:10px}
.ccft .ccft-hist{display:none}
.ccft .ccft-side{grid-area:sum;display:grid;gap:22px;align-content:start;min-width:0}
.ccft .ccft-sum{padding-top:24px;border-top:1px solid var(--line)}
.ccft .ccft-offer{position:relative;display:grid;justify-items:center;padding:22px 16px 0;border-radius:min(calc(var(--r) + 8px),20px);overflow:hidden;background:radial-gradient(90% 80% at 80% 0,#6D63F5,transparent 70%),#1B1740;color:#fff;text-align:center;text-decoration:none}
.ccft .ccft-offer.is-open{background:radial-gradient(90% 80% at 80% 0,#F472B6,transparent 70%),#9D174D}
.ccft .ccft-offer:hover,.ccft .ccft-offer:focus{color:#fff;text-decoration:none}
.ccft .ccft-offer:focus-visible{outline:2px solid currentColor;outline-offset:-5px}
.ccft .ccft-gift{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.14)}
.ccft .ccft-offer>b{margin-top:10px;font-size:32px;font-weight:600;line-height:1.15;letter-spacing:-.02em;overflow-wrap:anywhere}
.ccft .ccft-offer>span:not(.ccft-gift):not(.ccft-stub){color:rgba(255,255,255,.84);overflow-wrap:anywhere}
.ccft .ccft-stub{position:relative;display:grid;justify-items:center;gap:8px;justify-self:stretch;margin:18px -16px 0;padding:16px;border-top:2px dashed rgba(255,255,255,.3)}
.ccft .ccft-stub::before,.ccft .ccft-stub::after{content:"";position:absolute;top:-10px;width:18px;height:18px;border-radius:50%;background:var(--pg,#fff)}
.ccft .ccft-stub::before{left:-9px}
.ccft .ccft-stub::after{right:-9px}
.ccft .ccft-stub em{padding:7px 18px;border-radius:10px;background:#fff;color:#1A1A1A;font-size:18px;font-style:normal;font-weight:600;line-height:1.4;letter-spacing:.03em}
.ccft .ccft-stub small{font-size:15px;font-weight:500}
.ccft .ccft-item{display:grid;grid-template-columns:60px 1fr auto;gap:14px;align-items:center}
.ccft .ccft-item+.ccft-item{margin-top:14px}
.ccft .ccft-pic{display:grid;place-items:center;width:60px;height:72px;overflow:hidden;border-radius:8px;background:var(--line);color:var(--mut)}
.ccft .ccft-pic img{display:block;width:100%;height:100%;margin:0;object-fit:cover}
.ccft .ccft-item b{display:block;font-weight:600;line-height:1.35;overflow-wrap:anywhere}
.ccft .ccft-item small{color:var(--mut);font-size:14px}
.ccft .ccft-item>span:last-child{font-variant-numeric:tabular-nums}
.ccft .ccft-row{display:flex;justify-content:space-between;gap:16px;margin-top:12px}
.ccft .ccft-row.is-first{margin-top:18px;padding-top:16px;border-top:1px solid var(--line)}
.ccft .ccft-row.is-total{font-weight:600}
.ccft .ccft-again{grid-area:again;justify-self:center}
.ccft .is-cancelled .ccft-pic img{filter:grayscale(1);opacity:.7}
.ccft .ccft-parcels{grid-area:main;display:grid;gap:26px;min-width:0}
.ccft .ccft-par{display:grid;gap:18px;min-width:0}
.ccft .ccft-par+.ccft-par{padding-top:26px;border-top:1px solid var(--line)}
.ccft .ccft-phead{display:grid;gap:2px}
.ccft .ccft-phead p{margin:0;color:var(--mut);font-size:15px;overflow-wrap:anywhere}
@container ccft (min-width:900px){
  .ccft .ccft-in{padding:56px 44px 72px}
  .ccft .ccft-h1{font-size:42px}
  .ccft .ccft-form{max-width:880px;margin:12px auto 0}
  .ccft .ccft-box{width:188px;margin-bottom:24px}
  .ccft .ccft-fields{grid-template-columns:1fr 1fr auto;align-items:end;margin-top:34px}
  .ccft .ccft-fields .ccft-btn{width:auto;min-height:52px;padding:8px 32px}
  .ccft .ccft-err{grid-column:1/-1;order:1}
  .ccft .ccft-res{grid-template-columns:minmax(0,1fr) 400px;gap:40px 56px;grid-template-areas:"head again" "main main" "cour cash" "cour sum";grid-template-rows:auto auto auto 1fr}
  .ccft .ccft-res.no-cash{grid-template-areas:"head again" "main main" "cour sum";grid-template-rows:auto auto 1fr}
  .ccft .ccft-res.no-cour{grid-template-areas:"head again" "main main" "sum cash";grid-template-rows:auto auto 1fr}
  .ccft .ccft-res.no-cash.no-cour{grid-template-areas:"head again" "main main" "sum .";grid-template-rows:auto auto 1fr}
  .ccft .ccft-res.is-many{grid-template-areas:"head again" "main cash" "main sum";grid-template-rows:auto auto 1fr}
  .ccft .ccft-res.is-many.no-cash{grid-template-areas:"head again" "main sum";grid-template-rows:auto 1fr}
  .ccft .ccft-head{gap:10px}
  .ccft .ccft-sub{font-size:17px}
  .ccft .ccft-again{align-self:start;justify-self:end;margin-top:16px}
  .ccft .ccft-res>.ccft-steps{display:flex}
  .ccft .ccft-res>.ccft-steps .ccft-step{flex:1;display:block;padding:0 20px 0 0}
  .ccft .ccft-res>.ccft-steps .ccft-step:last-child{flex:0 0 auto;min-width:172px;padding-right:0}
  .ccft .ccft-res>.ccft-steps .ccft-step::before{left:44px;right:0;top:21px;bottom:auto;width:auto;height:2px}
  .ccft .ccft-res>.ccft-steps .ccft-step.to-link::before{background:repeating-linear-gradient(90deg,var(--btn) 0 6px,transparent 6px 12px)}
  .ccft .ccft-res>.ccft-steps .ccft-dot{width:44px;height:44px;margin-bottom:14px}
  .ccft .ccft-res>.ccft-steps .ccft-when{display:grid;gap:2px;min-height:0;justify-content:start}
  .ccft .ccft-cash{align-self:start;padding:20px 22px}
  .ccft .ccft-cash b{font-size:26px}
  .ccft .ccft-cour{padding:0;border:0}
  .ccft .ccft-track{display:flex;align-items:center;justify-content:space-between;min-height:68px}
  .ccft .ccft-par .ccft-track{min-height:0}
  .ccft .ccft-cline .ccft-h2{margin-right:4px;font-size:18px}
  .ccft .ccft-cta{display:flex;gap:8px;flex:none}
  .ccft .ccft-cta .ccft-btn{min-height:44px;padding:8px 16px;font-size:15px}
  .ccft .ccft-hist{display:table;width:100%;margin:0;border:0;border-collapse:collapse;box-shadow:none;background:none}
  .ccft .ccft-hist td{padding:13px 0;border:0;border-top:1px solid var(--line);background:none;font-size:15px;text-align:left}
  .ccft .ccft-hist td:nth-child(2){color:var(--mut)}
  .ccft .ccft-hist td:last-child{color:var(--mut);text-align:right;font-variant-numeric:tabular-nums}
  .ccft .ccft-hist tr:first-child td:first-child{font-weight:600}
  .ccft .ccft-sum{align-self:start;padding:22px;border:1px solid var(--line);border-radius:min(var(--r),16px)}
}`;

/** Runs in the shopper's browser (sent as text, so plain ES5 and nothing from this file). */
/* eslint-disable no-var */
function client(IC, sample) {
  'use strict';
  var root = document.getElementById('ccf-track');
  if (!root || root.ccftReady) return;
  root.ccftReady = true;
  var form = root.querySelector('form');
  var out = root.querySelector('.ccft-out');
  var btn = form.querySelector('button');
  var err = form.querySelector('.ccft-err');
  var contact = root.getAttribute('data-contact') || '';
  var store = root.getAttribute('data-store') || '';
  // Opened from the store's own order message: the order is known. only: the page itself is turned off.
  var key = root.getAttribute('data-key') || '', only = root.hasAttribute('data-only');

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function ic(n) { return '<svg class="ccft-ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; }
  function web(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }

  /* ---- match my store: the theme's own button and light or dark text ---- */
  function rgb(c) { var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; var p = m[1].split(/[\s,/]+/).map(parseFloat); return p.length > 3 && p[3] < 0.5 ? null : p.slice(0, 3); }
  function light(p) { return p ? (p[0] * 299 + p[1] * 587 + p[2] * 114) / 1000 : 0; }
  function probe(cls) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.tabIndex = -1; b.textContent = 'x';
    b.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;transition:none';
    root.appendChild(b);
    var s = getComputedStyle(b), r = { bg: s.backgroundColor, fg: s.color, r: s.borderTopLeftRadius };
    root.removeChild(b);
    return r;
  }
  function match() {
    var ink = getComputedStyle(root).color, page = null, el = root;
    while (el && !page) { page = rgb(getComputedStyle(el).backgroundColor); el = el.parentElement; }
    root.classList.toggle('is-dark', light(rgb(ink)) > 140);
    root.style.setProperty('--ink', ink);
    if (page) root.style.setProperty('--pg', 'rgb(' + page.join(',') + ')');
    root.style.setProperty('--hf', getComputedStyle(root.querySelector('h1')).fontFamily);
    if (root.getAttribute('data-look') !== 'store') return;
    var theme = probe('button button--primary btn btn--primary'), bare = probe('');
    var bg = rgb(theme.bg), ok = bg && theme.bg !== bare.bg && Math.abs(light(bg) - light(page || [255, 255, 255])) > 24;
    root.style.setProperty('--btn', ok ? theme.bg : ink);
    root.style.setProperty('--btnt', ok ? theme.fg : 'rgb(' + (page || [255, 255, 255]).join(',') + ')');
    root.style.setProperty('--r', Math.min(26, ok ? parseFloat(theme.r) || 0 : 6) + 'px');
  }

  /* ---- the order ---- */
  var DOT = { placed: 'receipt', shipped: 'truck', ofd: 'pin', attempted: 'alert', notdelivered: 'x', delivered: 'home', pickup: 'bag', pickedup: 'check', cancelled: 'x' };
  function steps(list, linkUrl) {
    var done = list.filter(function (s) { return s.done; }).length;
    var h = list.map(function (s, i) {
      var c = s.done ? 'is-done' : 'is-next';
      if (s.key === 'attempted') c += ' is-warn';
      if (s.key === 'cancelled' || s.key === 'notdelivered') c += ' is-stop';
      if (i + 1 < done) c += ' to-done';
      if (linkUrl && i === done - 1) c += ' to-link';
      return '<li class="ccft-step ' + c + '"' + (i === done - 1 ? ' aria-current="step"' : '') + '><span class="ccft-dot">' + ic(DOT[s.key] || 'check') + '</span><span class="ccft-when"><b>' + esc(s.title) + '</b>' + (s.when ? '<small>' + esc(s.when) + '</small>' : '') + '</span></li>';
    }).join('');
    // The courier sent only a link: the line carries on to the courier's own page.
    if (linkUrl) h += '<li class="ccft-step is-linkstep"><span class="ccft-dot">' + ic('pin') + '</span>' + away(linkUrl, 'Track parcel') + '</li>';
    return '<ol class="ccft-steps">' + h + '</ol>';
  }
  function away(url, text) { return '<a class="ccft-btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(text) + ic('out') + '</a>'; }
  function courier(p, hist) {
    var help = (p.state === 'attempted' || p.state === 'notdelivered') && contact
      ? '<a class="ccft-btn is-2" href="' + esc(contact) + '">Contact ' + esc(store || 'the store') + '</a>' : '';
    var rows = p.linkOnly ? [] : p.tracks;
    var h = rows.map(function (t, i) {
      var url = web(t.url), extra = i === 0 ? help : '';
      return '<div class="ccft-track"><div class="ccft-cline"><h2 class="ccft-h2">' + esc(t.company || 'Tracking number') + '</h2>' +
        (t.number ? '<span class="ccft-num">' + esc(t.number) + '</span><button type="button" class="ccft-copy" data-copy="' + esc(t.number) + '" aria-label="Copy tracking number">' + ic('copy') + '</button>' : '') + '</div>' +
        (url || extra ? '<div class="ccft-cta">' + (url ? away(url, t.button) : '') + extra + '</div>' : '') + '</div>';
    }).join('');
    if (!rows.length && help) h += '<div class="ccft-cta">' + help + '</div>';
    if (hist && p.history.length) {
      h += '<table class="ccft-hist"><tbody>' + p.history.map(function (e) { return '<tr><td>' + esc(e.title) + '</td><td>' + esc(e.place) + '</td><td>' + esc(e.when) + '</td></tr>'; }).join('') + '</tbody></table>';
    }
    return h;
  }
  function names(list) { return list.map(function (i) { return esc(i.title) + (i.qty > 1 ? ' × ' + esc(i.qty) : ''); }).join(', '); }
  function linkOf(p) { return p.linkOnly ? web(p.tracks[0] && p.tracks[0].url) : ''; }
  function parcels(o) {
    var n = o.parcels.length;
    return '<div class="ccft-parcels">' + o.parcels.map(function (p, i) {
      var last = p.steps.filter(function (s) { return s.done; }).pop(), over = p.state === 'delivered' || p.state === 'pickedup';
      return '<section class="ccft-par"><div class="ccft-phead"><h2 class="ccft-h2">' + (n > 1 ? 'Parcel ' + (i + 1) + ' of ' + n : 'Shipped') + '</h2>' +
        (p.items.length ? '<p>' + names(p.items) + '</p>' : '') + (over ? '<p>' + esc(p.title) + (last && last.when ? ' ' + esc(last.when) : '') + '</p>' : p.estimate ? '<p>Estimated delivery ' + esc(p.estimate) + '</p>' : '') + '</div>' +
        (over ? '' : steps(p.steps, linkOf(p)) + courier(p, false)) + '</section>';
    }).join('') + (o.waiting.length ? '<section class="ccft-par"><div class="ccft-phead"><h2 class="ccft-h2">Not shipped yet</h2><p>' + names(o.waiting) + '</p></div></section>' : '') + '</div>';
  }
  /* the offer that came with this order: sealed until it opens, then a link that uses it */
  function ticket(f) {
    var url = f.open ? web(f.url) : '', tag = url ? 'a' : 'div';
    return '<' + tag + ' class="ccft-offer' + (f.open ? ' is-open' : '') + '"' + (url ? ' href="' + esc(url) + '"' : '') + '><span class="ccft-gift">' + ic(f.open ? 'gift' : 'lock') + '</span><b>' + esc(f.big) + '</b><span>' + esc(f.on) + '</span>' +
      '<span class="ccft-stub">' + (f.open ? '<em>' + esc(f.code) + '</em><small>Use it by ' + esc(f.lastDay) + '</small>' : '<small>' + esc(f.opens) + '</small>') + '</span></' + tag + '>';
  }
  function result(o) {
    var many = o.parcels.length > 1 || o.waiting.length > 0, one = !many && o.parcels[0], cour = one ? courier(one, true) : '';
    return '<div class="ccft-res is-' + esc(o.state) + (many ? ' is-many' : '') + (o.cash ? '' : ' no-cash') + (cour ? '' : ' no-cour') + '">' +
      '<div class="ccft-head"><h1 class="ccft-h1" tabindex="-1">' + esc(o.title) + '</h1><p class="ccft-sub">Order ' + esc(o.name) + (o.estimate ? ' · Estimated delivery <b>' + esc(o.estimate) + '</b>' : '') + '</p></div>' +
      (o.cash ? '<div class="ccft-cash">' + ic('cash') + '<span>' + esc(o.cash.title) + '</span>' + (o.cash.amount ? '<b>' + esc(o.cash.amount) + '</b>' : '') + '</div>' : '') +
      (many ? parcels(o) : steps(o.steps, one ? linkOf(one) : '')) +
      (cour ? '<section class="ccft-cour">' + cour + '</section>' : '') +
      '<div class="ccft-side"><section class="ccft-sum">' + o.items.map(function (i) {
        return '<div class="ccft-item"><span class="ccft-pic">' + (web(i.image) ? '<img src="' + esc(i.image) + '" alt="">' : ic('bag')) + '</span><span><b>' + esc(i.title) + '</b><small>' + esc(i.meta) + '</small></span><span>' + esc(i.price) + '</span></div>';
      }).join('') +
      (o.shipping ? '<div class="ccft-row is-first"><span>Shipping</span><span>' + esc(o.shipping) + '</span></div>' : '') +
      '<div class="ccft-row is-total' + (o.shipping ? '' : ' is-first') + '"><span>Total</span><span>' + esc(o.total) + '</span></div></section>' + (o.offer ? ticket(o.offer) : '') + '</div>' +
      (only ? '' : '<button type="button" class="ccft-link ccft-again">Track another order</button>') + '</div>';
  }
  function show(o, quiet) {
    out.innerHTML = result(o);
    form.hidden = true;
    out.hidden = false;
    if (quiet) return;
    var top = root.getBoundingClientRect().top;
    if (top < 0) window.scrollTo(0, window.pageYOffset + top - 80);
    out.querySelector('h1').focus({ preventScroll: true });
  }

  /* ---- the form ---- */
  function fail(field, message) {
    ['order', 'phone'].forEach(function (n) {
      var bad = field === n || field === 'both';
      form.elements[n].parentNode.classList.toggle('is-bad', bad);
      if (bad) form.elements[n].setAttribute('aria-invalid', 'true'); else form.elements[n].removeAttribute('aria-invalid');
    });
    err.hidden = !message;
    err.lastChild.textContent = message || '';
  }
  function busy(on) { btn.disabled = on; btn.textContent = on ? 'Checking…' : 'Track order'; }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (btn.disabled) return;
    if (sample) { fail('', ''); return show(sample); }
    var order = form.elements.order.value.trim(), phone = form.elements.phone.value.trim();
    if (!/\d/.test(order)) { fail('order', 'Enter your order number.'); return form.elements.order.focus(); }
    if (phone.replace(/\D/g, '').length < 10) { fail('phone', 'Enter your 10-digit phone number.'); return form.elements.phone.focus(); }
    fail('', '');
    busy(true);
    ask({ order: order, phone: phone }, function (d) {
      busy(false);
      if (d.found && d.order) return show(d.order);
      fail(d.error === 'order' || d.error === 'phone' ? d.error : d.found === false ? 'both' : '', d.message || LATER);
    });
  });
  var LATER = 'Could not check your order right now. Please try again in a minute.';
  function ask(body, done) {
    fetch(root.getAttribute('data-lookup'), {
      method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(done).catch(function () { done({}); });
  }
  function open() {
    form.hidden = true;
    out.hidden = false;
    out.innerHTML = '<p class="ccft-sub" role="status">Opening your order…</p>';
    ask({ key: key }, function (d) {
      if (d.found && d.order) return show(d.order, true);
      if (only) { out.innerHTML = '<p class="ccft-sub" role="status">' + esc(d.message || LATER) + '</p>'; return; }
      out.innerHTML = '';
      out.hidden = true;
      form.hidden = false;
      fail('', d.message || LATER);
    });
  }
  root.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('a,button') : null;
    if (!t) return;
    if (sample && t.tagName === 'A') e.preventDefault();
    if (t.classList.contains('ccft-again')) {
      out.innerHTML = '';
      out.hidden = true;
      form.hidden = false;
      form.reset();
      fail('', '');
      if (!sample) form.elements.order.focus();
    } else if (t.hasAttribute('data-copy')) {
      try { navigator.clipboard.writeText(t.getAttribute('data-copy')).catch(function () {}); } catch (_) { /* no clipboard */ }
      t.innerHTML = ic('check');
      setTimeout(function () { t.innerHTML = ic('copy'); }, 1400);
    }
  });
  match();
  if (!sample) {
    document.title = 'Track your order' + (store ? ' – ' + store : '');
    if (key) open();
    return;
  }
  /* ---- only in the admin's live preview: the colours on screen and one of the seller's own products ---- */
  show(sample, true);
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.type !== 'ccft') return;
    if (d.look) {
      root.setAttribute('data-look', d.look);
      ['--btn', '--btnt', '--r'].forEach(function (k) { root.style.removeProperty(k); });
      if (d.look === 'own') {
        root.style.setProperty('--btn', d.button);
        root.style.setProperty('--btnt', d.buttonText);
        root.style.setProperty('--r', Number(d.corners) + 'px');
      }
      match();
    }
    if (d.product) {
      sample.items = [{ title: d.product.title, meta: 'Qty 1', price: d.product.price, image: d.product.image }];
      sample.total = d.product.price;
      if (sample.cash) sample.cash.amount = d.product.price;
      if (!out.hidden) show(sample, true);
    }
  });
}
/* eslint-enable no-var */

const jsonInScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const script = (sample) => `<script>(${client.toString()})(${jsonInScript(ICONS)},${sample ? jsonInScript(sample) : 'null'});</script>`;

// method="post": if the script ever fails, the browser must not put the phone in the address.
const formHtml = (action) => `<form class="ccft-form" method="post" action="${action}" novalidate>${BOX}<h1 class="ccft-h1">Track your order</h1><div class="ccft-fields">
<div class="ccft-f"><label for="ccft-order">Order number</label><div class="ccft-inp"><input id="ccft-order" name="order" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="#1042"></div></div>
<div class="ccft-f"><label for="ccft-phone">Phone number</label><div class="ccft-inp"><span>+91</span><input id="ccft-phone" name="phone" type="tel" maxlength="20" autocomplete="tel" placeholder="98765 43210"></div></div>
<p class="ccft-err" role="alert" hidden>${icon('stop')}<span></span></p><button type="submit" class="ccft-btn">Track order</button></div></form><div class="ccft-out" aria-live="polite" hidden></div>`;

/** Colours come from sanitizeSettings / withDefaults: #RRGGBB and a whole number, nothing else. */
const lookAttrs = (s) => `data-look="${s.look}"${s.look === 'own' ? ` style="--btn:${s.button};--btnt:${s.buttonText};--r:${s.corners}px"` : ''}`;

/**
 * The page for the App Proxy. base = the checked proxy path ("/apps/cartncodform"). key = a checked code of
 * utils/orderLink (letters, digits, - _ .): the page opens on that order.
 */
function trackingLiquid({ base, settings, key }) {
  const action = `${base}/track/lookup`;
  return `{%- assign ccft_contact = pages['contact'] -%}
<div class="ccft" id="ccf-track" ${lookAttrs(settings)} data-lookup="${action}"${key ? ` data-key="${key}"${settings.enabled ? '' : ' data-only'}` : ''} data-store="{{ shop.name | escape }}" data-contact="{% if ccft_contact.url != blank %}{{ ccft_contact.url | escape }}{% elsif shop.email != blank %}mailto:{{ shop.email | escape }}{% endif %}">
{% raw %}<style>${CSS}</style><div class="ccft-in">${formHtml(action)}</div>{% endraw %}
</div>
{% raw %}${script(null)}{% endraw %}
`;
}

/** Shown while the seller has it turned off. */
function offLiquid() {
  return '<div style="max-width:600px;margin:0 auto;padding:64px 20px;text-align:center"><h1>This page is not available</h1><p><a href="{{ routes.root_url }}">Go to the store</a></p></div>';
}

const escHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The live preview in the admin: the same page under a simple store header, with a made-up order. No scroll bar is drawn here (it still scrolls); the store's own page keeps its own. */
function previewDocument({ storeName, themeColor, order }) {
  const theme = /^#[0-9a-f]{6}$/i.test(themeColor || '') ? themeColor : '#1A1A1A';
  const n = parseInt(theme.slice(1), 16);
  const lum = ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
  const name = escHtml(storeName || 'Your store');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Preview</title><style>
html{scrollbar-width:none}::-webkit-scrollbar{display:none}
body{display:flex;flex-direction:column;min-height:100vh;margin:0;background:#fff;color:#1A1A1A;font:16px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.button{background:${theme};color:${lum > 160 ? '#1A1A1A' : '#FFFFFF'};border:0;border-radius:6px}
.top{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;height:60px;padding:0 20px;border-bottom:1px solid #E8E8E8}
.top b{overflow:hidden;font-size:18px;font-weight:650;text-overflow:ellipsis;white-space:nowrap}.top span{display:flex;gap:16px;justify-content:flex-end}.top span:first-child{justify-content:flex-start}
.top nav{display:none}.foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 24px;margin-top:auto;padding:18px 20px;border-top:1px solid #E8E8E8;color:#6B6B6B;font-size:13px}.foot span{display:flex;gap:20px}.foot i{font-style:normal}
@media(min-width:900px){.top{height:72px;padding:0 44px}.top>span:first-child{display:none}.top b{justify-self:start;font-size:22px}.top nav{display:flex;gap:32px;font-size:15px;font-weight:500}.foot{padding:20px 44px;font-size:14px}.ccft .ccft-in{padding-top:40px!important;padding-bottom:40px!important}}
.top svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
</style></head><body><header class="top"><span>${icon('menu')}</span><b>${name}</b><nav><span>Home</span><span>Shop</span><span>New in</span><span>Contact</span></nav><span>${icon('search')}${icon('bag')}</span></header>
<div class="ccft" id="ccf-track" data-look="store" data-lookup="" data-store="${name}" data-contact="#"><style>${CSS}</style><div class="ccft-in">${formHtml('#')}</div></div><footer class="foot"><span>© ${name}</span><span><i>Shipping</i><i>Returns</i><i>Privacy</i></span></footer>${script(order)}</body></html>`;
}

module.exports = { trackingLiquid, offLiquid, previewDocument, CSS };
