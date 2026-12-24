/* ccf-game.js — "Play & win", CartnCodForm (phase 55b).
   A strip on the product page ("Play & win extra 10% off") opens a popup with a 30-second catch game:
   move the basket, catch the falling items (+10), stars (+30), dodge bombs (-20). The score picks a prize
   from the seller's levels; after an email with consent the shopper gets a one-time code to use when
   paying online. Rounds are started, finished and claimed on the server (App Proxy
   /apps/cartncodform/game/...), which checks the timing and caps the score. Classes .ccf-pw-*. */
(function () {
  'use strict';

  var PROXY = '/apps/cartncodform/game';
  // The free ngrok tunnel used for the Dev app answers a warning page unless this header is sent; the app ignores it.
  var TUNNEL_HDR = { 'ngrok-skip-browser-warning': '1' };
  var W = 360;
  var H = 480;
  var BASKET_W = 74;
  var BASKET_Y = 430;
  var EMAIL_RE = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,24}$/;
  var ITEMS = { tee: '👕', saree: '🥻', kurti: '👗', shoe: '👟', bag: '👜', jewel: '💍', gift: '🎁' };
  var NAMES = { tee: 'tee', saree: 'saree', kurti: 'kurti', shoe: 'shoe', bag: 'bag', jewel: 'jewel', gift: 'gift' };

  var root = document.getElementById('ccf-pw-root');
  if (!root || root.getAttribute('data-ccf-pw') === '1') return;
  root.setAttribute('data-ccf-pw', '1');

  var shop = root.getAttribute('data-shop') || '';
  var shopName = root.getAttribute('data-shop-name') || 'this store';
  var design = root.getAttribute('data-design-mode') === 'true';
  // Admin preview (phase 83 preview): the real game, played locally — no server, no real code, no storage.
  var demo = root.getAttribute('data-demo') === '1';
  var demoStart = 0;
  var demoLayout = ['product', 'small', 'none'];
  // The product on this page: its photo is what falls in the game (the seller's item emoji is only the
  // fallback while it loads or when the product has no photo).
  var photoUrl = root.getAttribute('data-product-image') || '';
  if (photoUrl.indexOf('//') === 0) photoUrl = 'https:' + photoUrl;
  var photo = null;
  function loadPhoto() {
    if (!photoUrl || photo || typeof Image === 'undefined') return;
    var im = new Image();
    im.onload = function () { photo = im; if (ui.canvas && !game.running) { if (isFly()) flyDraw(); else if (isTruck()) truckDraw(); else if (isPop()) popDraw(); else draw(); } };
    im.src = photoUrl;
  }
  /** Product photo (or the item emoji) for the strip and the rules. */
  function iconNode() {
    if (!photoUrl) return document.createTextNode(itemIcon());
    var img = el('img', 'ccf-pw-photo');
    img.src = photoUrl;
    img.alt = '';
    img.width = 40;
    img.height = 40;
    return img;
  }
  var cfg = null;
  var ui = {};
  var round = null;
  var lastFocus = null;

  // ── helpers ──
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function q() { return '?shop=' + encodeURIComponent(shop); }
  function post(path, body) {
    if (demo) return demoReply(path, body);
    return fetch(PROXY + path + q(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'ngrok-skip-browser-warning': TUNNEL_HDR['ngrok-skip-browser-warning'] },
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j || j.ok === false) throw new Error((j && j.error) || 'Something went wrong. Please try again.');
        return j;
      });
    });
  }
  function sessionId() {
    if (demo) return 'pw-demo-preview';
    var key = 'ccf_analytics_session_' + shop;
    try {
      var v = localStorage.getItem(key);
      if (v && /^[A-Za-z0-9-]{8,64}$/.test(v)) return v;
      v = 'pw-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(key, v);
      return v;
    } catch (e) {
      return 'pw-' + Date.now().toString(36) + '-tmp';
    }
  }
  function hexToRgb(hex) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return [245, 197, 24];
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function inkOn(hex) {
    var c = hexToRgb(hex);
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) > 150 ? '#111' : '#fff';
  }
  /** "Play & win extra off" -> "Play & win extra 10% off"; a title with its own % stays; else "… · up to 10% off". */
  function stripTitle(title, top) {
    var t = String(title || 'Play & win extra off').trim();
    if (/%/.test(t)) return t;
    if (/\boff$/i.test(t)) return t.replace(/\s*off$/i, ' ' + top + '% off');
    return t + ' · up to ' + top + '% off';
  }
  function isWheel() { return !!(cfg && cfg.game === 'wheel'); } // phase 83a
  function isScratch() { return !!(cfg && cfg.game === 'scratch'); } // phase 83b
  function isGift() { return !!(cfg && cfg.game === 'gift'); } // phase 83c
  function isLantern() { return !!(cfg && cfg.game === 'lantern'); } // phase 115: Lantern pop
  function isLuck() { return isWheel() || isScratch() || isGift() || isLantern(); }
  function isCards() { return !!(cfg && cfg.game === 'cards'); } // phase 83d: Find the product
  function isTap() { return !!(cfg && cfg.game === 'tap'); } // phase 83f: Tap the product
  function isPop() { return !!(cfg && cfg.game === 'pop'); } // phase 114: Pop & pick
  function isTruck() { return !!(cfg && cfg.game === 'truck'); } // phase 113: Deliver the order
  function isFly() { return !!(cfg && cfg.game === 'fly'); } // phase 99: Fly the bag
  function noBoard() { return (isLuck() && !isLantern()) || isCards() || isTap(); } // games without the catch board
  function itemIcon() { return ITEMS[cfg && cfg.item] || ITEMS.tee; }
  function itemName() { return NAMES[cfg && cfg.item] || 'tee'; }

  // ── styles ──
  function css(accent) {
    var rgb = hexToRgb(accent).join(',');
    var ink = inkOn(accent);
    return '' +
      '.ccf-pw-strip{display:flex;align-items:center;gap:12px;margin:12px 0;padding:12px 14px;border:1px solid rgba(' + rgb + ',.65);border-radius:12px;background:rgba(' + rgb + ',.14);font-family:inherit;color:inherit}' +
      '.ccf-pw-ico{flex:0 0 auto;width:40px;height:40px;border-radius:10px;background:rgba(' + rgb + ',.35);display:flex;align-items:center;justify-content:center;font-size:22px;line-height:1}' +
      '.ccf-pw-ico{overflow:hidden}' +
      '.ccf-pw-photo{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 15%}' +
      '.ccf-pw-rules li span .ccf-pw-photo{width:22px;height:22px;border-radius:5px;border:1px solid #111}' +
      '.ccf-pw-txt{flex:1 1 auto;min-width:0}' +
      '.ccf-pw-t1{font-weight:700;font-size:15px;line-height:1.3}' +
      '.ccf-pw-t2{font-size:12.5px;opacity:.75;margin-top:2px}' +
      '.ccf-pw-play{flex:0 0 auto;border:0;border-radius:8px;background:#111;color:#fff;font:inherit;font-weight:700;font-size:13px;letter-spacing:.04em;padding:10px 16px;cursor:pointer;min-height:40px}' +
      '.ccf-pw-play:focus-visible,.ccf-pw-btn:focus-visible,.ccf-pw-x:focus-visible{outline:2px solid ' + accent + ';outline-offset:2px}' +
      '.ccf-pw-note{font-size:12px;opacity:.7;margin:6px 0 0}' +
      '.ccf-pw-back{position:fixed;inset:0;z-index:2147483000;background:rgba(17,17,17,.55);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.ccf-pw-box{position:relative;width:100%;max-width:400px;max-height:calc(100vh - 32px);overflow-x:hidden;overflow-y:auto;border-radius:18px;background:#2347D6;background-image:radial-gradient(rgba(255,255,255,.12) 1.5px,transparent 1.5px);background-size:16px 16px;color:#111;font-family:inherit;box-shadow:0 20px 60px rgba(0,0,0,.35)}' +
      '.ccf-pw-x{position:absolute;top:10px;right:10px;z-index:2;width:34px;height:34px;border-radius:50%;border:0;background:rgba(255,255,255,.9);font-size:18px;line-height:1;cursor:pointer;color:#111}' +
      '.ccf-pw-hud{display:flex;gap:8px;padding:14px 54px 0 14px}' +
      '.ccf-pw-hud div{flex:1;background:#111;color:#fff;border-radius:8px;padding:6px 8px;text-align:center}' +
      '.ccf-pw-hud small{display:block;font-size:10px;letter-spacing:.08em;opacity:.7}' +
      '.ccf-pw-hud b{font-size:18px}' +
      '.ccf-pw-stage{position:relative;padding:10px 14px 12px}' +
      '.ccf-pw-spacer{display:block;margin:0 auto;max-width:100%;height:min(480px,calc(100vh - 136px));aspect-ratio:3/4}' +
      '.ccf-pw-wheel{display:flex;justify-content:center;margin:4px 0 2px}.ccf-pw-wheel svg{width:min(230px,62vw);height:auto;display:block}' +
      '.ccf-pw-scard{position:relative;width:min(260px,70vw);aspect-ratio:26/15;margin:6px auto 4px;border:3px solid #111;border-radius:14px;overflow:hidden;box-shadow:4px 4px 0 #111;background:#fff}' +
      '.ccf-pw-sprize{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.ccf-pw-sprize small{font-size:12px}.ccf-pw-sprize b{font-size:30px;font-weight:900;text-transform:uppercase}' +
      '.ccf-pw-foil{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:pointer}' +
      '.ccf-pw-lvls{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 12px}' +
      '.ccf-pw-lvl{border:2px solid #111;border-radius:10px;background:#fff;padding:8px 4px;font:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px;box-shadow:3px 3px 0 #111;color:#111}' +
      '.ccf-pw-lvl b{font-size:14px;font-weight:800}.ccf-pw-lvl .ccf-pw-pct{font-size:18px;font-weight:900}.ccf-pw-lvl small{font-size:11px;color:#444}' +
      '.ccf-pw-lvl[aria-checked=true]{background:' + accent + ';transform:translate(-1px,-1px);box-shadow:4px 4px 0 #111}.ccf-pw-lvl:focus-visible{outline:3px solid #005BD3;outline-offset:2px}' +
      '.ccf-pw-cplay{position:absolute;left:14px;right:14px;top:50%;transform:translateY(-50%)}' +
      '.ccf-pw-cmsg{color:#fff;text-align:center;font-weight:800;font-size:16px;margin:0 0 6px;min-height:22px}' +
      '.ccf-pw-table{position:relative;height:200px}' +
      '.ccf-pw-cc{position:absolute;top:8px;width:30%;max-width:112px;aspect-ratio:7/10;border:none;background:none;padding:0;transition:left .3s ease,transform .18s ease-in;cursor:default;font-family:inherit;color:#111}' +
      '.ccf-pw-cf,.ccf-pw-cb{position:absolute;inset:0;border:3px solid #111;border-radius:12px;box-shadow:4px 4px 0 #111;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:4px;padding:6px;overflow:hidden}' +
      '.ccf-pw-cf{background:#FFFBEA}.ccf-pw-cb{display:none;background:' + accent + ';background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.08) 0 6px,transparent 6px 12px)}' +
      '.ccf-pw-cc.is-down .ccf-pw-cf{display:none}.ccf-pw-cc.is-down .ccf-pw-cb{display:flex}.ccf-pw-cb b{font-size:34px;font-weight:900}.ccf-pw-cb small{font-size:10px;font-weight:800;letter-spacing:.08em}' +
      '.ccf-pw-cc.is-pick{cursor:pointer}.ccf-pw-cc.is-pick:hover{transform:translateY(-6px)}.ccf-pw-cc:focus-visible{outline:3px solid #005BD3;outline-offset:3px}.ccf-pw-cc.is-dim{opacity:.45}' +
      '.ccf-pw-cph{width:100%;flex:1;border-radius:7px;background:#fff center/cover no-repeat;border:2px solid #111;display:flex;align-items:center;justify-content:center;font-size:34px}' +
      '.ccf-pw-clab{font-weight:900;font-size:15px;text-transform:uppercase;line-height:1.1}.ccf-pw-clab.is-big{background:' + accent + ';border:2px solid #111;border-radius:6px;padding:2px 4px;font-size:13px;width:100%}' +
      '.ccf-pw-cemo{font-size:30px;line-height:1}' +
      '@media (prefers-reduced-motion:reduce){.ccf-pw-cc{transition-duration:.01s}}' +
      '.ccf-pw-tap{position:absolute;left:14px;right:14px;top:50%;transform:translateY(-50%)}' +
      '.ccf-pw-holes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}' +
      '.ccf-pw-hole{position:relative;aspect-ratio:1;border-radius:50%;background:rgba(0,0,0,.25);border:3px solid rgba(0,0,0,.35);overflow:hidden}' +
      '.ccf-pw-pop{position:absolute;inset:8%;border:3px solid #111;border-radius:14px;background:#fff center/cover no-repeat;box-shadow:3px 3px 0 #111;display:flex;align-items:center;justify-content:center;font-size:32px;cursor:pointer;transform:translateY(110%);transition:transform .14s ease-out;padding:0;font-family:inherit;color:#111}' +
      '.ccf-pw-pop.is-up{transform:translateY(0)}.ccf-pw-pop.is-hit{transform:scale(.8);opacity:.3;transition:transform .12s,opacity .12s}.ccf-pw-pop.is-star{background:' + accent + '}.ccf-pw-pop.is-bomb{background:#FFE4E4}' +
      '.ccf-pw-pts{position:absolute;left:50%;top:30%;transform:translateX(-50%);font-weight:900;font-size:18px;color:#fff;text-shadow:0 2px 0 #111;pointer-events:none;animation:ccfpwup .6s ease-out forwards}' +
      '@keyframes ccfpwup{to{top:-10%;opacity:0}}@media (prefers-reduced-motion:reduce){.ccf-pw-pop{transition-duration:.01s}}' +
      '.ccf-pw-boxes{display:flex;gap:10px;justify-content:center;margin:12px 0 4px}' +
      '.ccf-pw-gbox{width:30%;max-width:96px;aspect-ratio:1;border:3px solid #111;border-radius:12px;font-size:40px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:3px 3px 0 #111;padding:0;color:#111;font-family:inherit}' +
      '.ccf-pw-gbox:disabled{cursor:default}.ccf-pw-gbox:focus-visible{outline:3px solid #005BD3;outline-offset:2px}.ccf-pw-gbox.is-dim{opacity:.45}' +
      '.ccf-pw-gbox.is-pick{animation:ccfpwwig .45s ease-in-out infinite}.ccf-pw-gbox.is-open{font-size:17px;font-weight:900;text-align:center}' +
      '@keyframes ccfpwwig{0%,100%{transform:rotate(0)}25%{transform:rotate(-8deg)}75%{transform:rotate(8deg)}}' +
      '@media (prefers-reduced-motion:reduce){.ccf-pw-gbox.is-pick{animation:none}}' +
      '.ccf-pw-canvas.is-pop{cursor:crosshair}.ccf-pw-canvas.is-lantern{cursor:pointer}' +
      '.ccf-pw-canvas.is-truck{cursor:pointer;height:min(400px,calc(100vh - 210px))}.ccf-pw-pad{display:flex;gap:10px;margin-top:10px}.ccf-pw-padbtn{flex:1;height:54px;border:2px solid #111;border-radius:12px;background:#fff;color:#111;font:inherit;font-size:24px;font-weight:900;box-shadow:3px 3px 0 #111;cursor:pointer;touch-action:manipulation}.ccf-pw-padbtn:active{transform:translate(2px,2px);box-shadow:1px 1px 0 #111}' +
      '.ccf-pw-canvas.is-fly{cursor:pointer}.ccf-pw-applied{font-size:13px;font-weight:700;color:#0C5132;margin:0 0 8px}' +
      '.ccf-pw-canvas{display:block;margin:0 auto;width:auto;max-width:100%;height:min(480px,calc(100vh - 136px));aspect-ratio:3/4;border-radius:12px;touch-action:none;cursor:none}' +
      '.ccf-pw-card{position:absolute;left:28px;right:28px;top:50%;transform:translateY(-50%);background:#FFFBEA;border:2px solid #111;border-radius:14px;padding:18px;box-shadow:5px 5px 0 #111;text-align:left}' +
      '.ccf-pw-card h3{margin:0 0 10px;font-size:22px;font-weight:800;letter-spacing:.01em;text-transform:uppercase;color:#111}' +
      '.ccf-pw-card h3 span{background:' + accent + ';color:' + ink + ';padding:0 6px;border-radius:4px}' +
      '.ccf-pw-card p{margin:0 0 8px;font-size:14px;line-height:1.4;color:#111}' +
      '.ccf-pw-rules{list-style:none;margin:0 0 12px;padding:0}' +
      '.ccf-pw-rules li{display:flex;gap:8px;align-items:center;font-size:13.5px;margin:6px 0;color:#111}' +
      '.ccf-pw-rules li span{width:22px;text-align:center}' +
      '.ccf-pw-prizes{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}' +
      '.ccf-pw-prizes span{font-size:12px;border:1px solid #111;border-radius:999px;padding:3px 8px;background:#fff;color:#111}' +
      '.ccf-pw-btn{display:block;width:100%;border:2px solid #111;border-radius:10px;background:#111;color:#fff;font:inherit;font-weight:800;font-size:15px;letter-spacing:.05em;padding:12px;cursor:pointer;margin-top:8px;text-transform:uppercase}' +
      '.ccf-pw-btn.alt{background:#fff;color:#111}' +
      '.ccf-pw-btn[disabled]{opacity:.6;cursor:default}' +
      '.ccf-pw-win{background:' + accent + ';color:' + ink + ';border-radius:10px;padding:10px 12px;margin:0 0 12px}' +
      '.ccf-pw-win b{display:block;font-size:24px;font-weight:900;text-transform:uppercase}' +
      '.ccf-pw-win small{font-size:12.5px}' +
      '.ccf-pw-field{display:block;width:100%;box-sizing:border-box;border:1.5px solid #111;border-radius:8px;padding:11px 12px;font:inherit;font-size:15px;background:#fff;color:#111}' +
      '.ccf-pw-consent{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;line-height:1.35;margin:10px 0 0;color:#111;cursor:pointer}' +
      '.ccf-pw-consent input{margin:2px 0 0;width:16px;height:16px;flex:0 0 auto}' +
      '.ccf-pw-err{color:#B42318;font-size:13px;margin:8px 0 0;min-height:1em}' +
      '.ccf-pw-code{display:flex;gap:8px;align-items:center;margin:0 0 10px}' +
      '.ccf-pw-code code{flex:1;border:2px dashed #111;border-radius:8px;padding:10px;font-size:18px;font-weight:800;letter-spacing:.06em;text-align:center;background:#fff;color:#111;font-family:inherit}' +
      '.ccf-pw-code button{border:2px solid #111;border-radius:8px;background:#fff;color:#111;font:inherit;font-weight:700;padding:10px 12px;cursor:pointer}' +
      '.ccf-pw-big{font-size:46px;font-weight:900;text-align:center;margin:6px 0;color:#111}' +
      '.ccf-pw-count{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:84px;font-weight:900;color:#fff;text-shadow:0 4px 0 #111;pointer-events:none}' +
      '.ccf-pw-sr{position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}' +
      '@media (max-width:480px){.ccf-pw-back{align-items:flex-end;padding:0}.ccf-pw-box{max-width:none;border-radius:18px 18px 0 0;max-height:100vh}.ccf-pw-card{left:16px;right:16px;padding:14px}.ccf-pw-card h3{font-size:19px}}';
  }

  // ── strip ──
  function renderStrip() {
    var style = document.getElementById('ccf-pw-css');
    if (!style) {
      style = el('style');
      style.id = 'ccf-pw-css';
      document.head.appendChild(style);
    }
    style.textContent = css(cfg.accentColor || '#F5C518');
    root.innerHTML = '';
    var strip = el('div', 'ccf-pw-strip');
    var ico = el('div', 'ccf-pw-ico');
    ico.appendChild(iconNode());
    ico.setAttribute('aria-hidden', 'true');
    var txt = el('div', 'ccf-pw-txt');
    txt.appendChild(el('div', 'ccf-pw-t1', stripTitle(cfg.title, cfg.topPercent)));
    txt.appendChild(el('div', 'ccf-pw-t2', isCards() ? 'Find the product · when you pay online' : isFly() ? 'Fly the bag · when you pay online' : isTruck() ? 'Deliver your order · when you pay online' : isPop() ? 'Pop & pick · when you pay online' : isLuck() ? (isScratch() ? 'Scratch' : isGift() ? 'Pick a box' : isLantern() ? 'Pop a lantern' : 'Spin') + ' to win · when you pay online' : cfg.duration + '-second game · when you pay online'));
    var btn = el('button', 'ccf-pw-play', cfg.buttonText || 'Play');
    btn.type = 'button';
    btn.addEventListener('click', open);
    strip.appendChild(ico);
    strip.appendChild(txt);
    strip.appendChild(btn);
    root.appendChild(strip);
    if (design && !cfg.enabled) root.appendChild(el('p', 'ccf-pw-note', 'Preview only — turn on Play & win in the ShopiReachBoost AI app to show it to shoppers.'));
  }

  // ── popup ──
  function open() {
    if (ui.back) return;
    lastFocus = document.activeElement;
    ui.back = el('div', 'ccf-pw-back');
    ui.box = el('div', 'ccf-pw-box');
    ui.box.setAttribute('role', 'dialog');
    ui.box.setAttribute('aria-modal', 'true');
    ui.box.setAttribute('aria-label', 'Play & win');
    var x = el('button', 'ccf-pw-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', close);
    ui.hud = el('div', 'ccf-pw-hud');
    ui.score = el('b', '', '0');
    ui.time = el('b', '', String(cfg.duration));
    if (isFly() || isTruck()) ui.time.textContent = '0%'; // phase 99: GAPS / DISCOUNT
    if (isTruck()) ui.score.textContent = '0%'; // phase 113: DELIVERED / DISCOUNT / STARS
    if (isPop()) { ui.score.textContent = '0/' + POP_N; ui.time.textContent = '0%'; } // phase 114: PRODUCTS / DISCOUNT / SHOTS
    var s1 = el('div'); s1.appendChild(el('small', '', isFly() ? 'GAPS' : isTruck() ? 'DELIVERED' : isPop() ? 'PRODUCTS' : 'SCORE')); s1.appendChild(ui.score);
    var s2 = el('div'); s2.appendChild(el('small', '', isFly() || isTruck() || isPop() ? 'DISCOUNT' : 'TIME')); s2.appendChild(ui.time);
    ui.hud.appendChild(s1);
    ui.hud.appendChild(s2);
    if (isPop()) {
      ui.shots = el('b', '', String(POP_SHOTS));
      var s4 = el('div'); s4.appendChild(el('small', '', 'SHOTS')); s4.appendChild(ui.shots);
      ui.hud.appendChild(s4);
    }
    if (isTruck()) {
      ui.stars = el('b', '', '0');
      var s3 = el('div'); s3.appendChild(el('small', '', 'STARS')); s3.appendChild(ui.stars);
      ui.hud.appendChild(s3);
    }
    ui.stage = el('div', 'ccf-pw-stage');
    if (noBoard()) {
      // Phase 83a/b/d/f: these games live in the card; an empty board of the same size keeps the popup the same.
      if (!isTap()) ui.hud.style.display = 'none'; // tap keeps SCORE / TIME
      ui.stage.appendChild(el('div', 'ccf-pw-spacer'));
    } else {
      ui.canvas = el('canvas', 'ccf-pw-canvas');
      ui.canvas.width = W;
      ui.canvas.height = H;
      ui.canvas.setAttribute('aria-label', isFly() ? 'Game area. Tap, click or press Space to fly the bag up.' : 'Game area. Move the basket with the mouse, your finger or the arrow keys.');
      if (isFly()) ui.canvas.className += ' is-fly';
      if (isLantern()) {
        ui.hud.style.display = 'none';
        ui.canvas.className += ' is-lantern';
        ui.canvas.setAttribute('aria-label', 'Night sky with five lanterns. Tap a lantern, or press 1 to 5, to pop it and see your prize.');
      }
      if (isPop()) {
        ui.canvas.className += ' is-pop';
        ui.canvas.setAttribute('aria-label', 'Game area. Aim with the mouse, your finger or the arrow keys; let go or press Space to shoot; press S to swap.');
      }
      if (isTruck()) {
        ui.canvas.className += ' is-truck';
        ui.canvas.setAttribute('aria-label', 'Game area. Move the mouse or your finger, or use the arrow keys or the buttons below, to steer the truck.');
      }
      ui.canvas.tabIndex = 0;
      ui.stage.appendChild(ui.canvas);
      if (isTruck()) truckPad();
    }
    ui.live = el('div', 'ccf-pw-sr');
    ui.live.setAttribute('aria-live', 'polite');
    ui.box.appendChild(x);
    ui.box.appendChild(ui.hud);
    ui.box.appendChild(ui.stage);
    ui.box.appendChild(ui.live);
    ui.back.appendChild(ui.box);
    ui.back.addEventListener('click', function (e) { if (e.target === ui.back) close(); });
    document.body.appendChild(ui.back);
    ui.prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey, true);
    if (isFly()) {
      flyBind();
      flyReset();
      flyDraw();
    } else if (isLantern()) {
      lanBind();
      lanReset();
      lanDraw();
    } else if (isPop()) {
      popBind();
      popReset();
      popDraw();
    } else if (isTruck()) {
      truckBind();
      truckReset();
      truckDraw();
    } else if (!noBoard()) {
      bindPointer();
      game.reset();
      draw();
    }
    showIntro();
    x.focus();
  }

  function close() {
    stopLoop();
    flyStop();
    truckStop();
    popStop();
    lanStop();
    clearInterval(ui.countTimer);
    clearTimeout(ui.spinTimer);
    document.removeEventListener('keydown', onKey, true);
    if (ui.back && ui.back.parentNode) ui.back.parentNode.removeChild(ui.back);
    document.documentElement.style.overflow = ui.prevOverflow || '';
    ui = {};
    round = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
  }

  function card() {
    if (ui.card && ui.card.parentNode) ui.card.parentNode.removeChild(ui.card);
    ui.card = el('div', 'ccf-pw-card');
    ui.stage.appendChild(ui.card);
    return ui.card;
  }
  function hideCard() {
    if (ui.card && ui.card.parentNode) ui.card.parentNode.removeChild(ui.card);
    ui.card = null;
  }
  function heading(c, a, b) {
    var h = el('h3');
    h.appendChild(document.createTextNode(a + ' '));
    h.appendChild(el('span', '', b));
    c.appendChild(h);
  }
  function button(c, label, onClick, alt) {
    var b = el('button', 'ccf-pw-btn' + (alt ? ' alt' : ''), label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    c.appendChild(b);
    return b;
  }
  function prizeChips(c) {
    var wrap = el('div', 'ccf-pw-prizes');
    if (isFly()) {
      flyLevels().forEach(function (l) { wrap.appendChild(el('span', '', l.gaps + ' gaps → ' + l.percent + '%')); });
      c.appendChild(wrap);
      return;
    }
    if (isLantern()) {
      (cfg.prizes || []).forEach(function (p) { wrap.appendChild(el('span', '', p.percent + '% off')); });
      c.appendChild(wrap);
      return;
    }
    if (isPop()) {
      popLevels().forEach(function (l) { wrap.appendChild(el('span', '', l.n + ' products → ' + l.p + '%')); });
      c.appendChild(wrap);
      return;
    }
    if (isTruck()) {
      truckStops().forEach(function (st) { wrap.appendChild(el('span', '', st.name + ' → ' + st.p + '%')); });
      c.appendChild(wrap);
      return;
    }
    (cfg.prizes || []).forEach(function (p) { wrap.appendChild(el('span', '', p.minScore + ' pts → ' + p.percent + '% off')); });
    c.appendChild(wrap);
  }

  function showIntro(errorText) {
    if (isWheel()) { showWheel(errorText); return; }
    if (isScratch()) { showScratch(errorText); return; }
    if (isGift()) { showGift(errorText); return; }
    if (isLantern()) { showLantern(errorText); return; }
    if (isCards()) { showCards(errorText); return; }
    if (isTap()) { showTap(errorText); return; }
    if (isFly()) { showFly(errorText); return; }
    if (isTruck()) { showTruck(errorText); return; }
    if (isPop()) { showPop(errorText); return; }
    var c = card();
    heading(c, 'Catch the', itemName());
    var ul = el('ul', 'ccf-pw-rules');
    [[null, 'Catch it: +10'], ['⭐', 'Star: +30'], ['💣', 'Bomb: −20'], ['⏱', cfg.duration + ' seconds']].forEach(function (r) {
      var li = el('li');
      var mark = el('span', '');
      mark.appendChild(r[0] == null ? iconNode() : document.createTextNode(r[0]));
      li.appendChild(mark);
      li.appendChild(document.createTextNode(r[1]));
      ul.appendChild(li);
    });
    c.appendChild(ul);
    prizeChips(c);
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Play', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        countdown();
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }

  function countdown(after) {
    hideCard();
    var n = 3;
    var box = el('div', 'ccf-pw-count', String(n));
    ui.stage.appendChild(box);
    ui.countTimer = setInterval(function () {
      n -= 1;
      if (n <= 0) {
        clearInterval(ui.countTimer);
        if (box.parentNode) box.parentNode.removeChild(box);
        (after || start)();
      } else {
        box.textContent = String(n);
      }
    }, 800);
  }

  // ── Spin the wheel (phase 83a) ── a luck game: the server picks the prize; the wheel lands on it.
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    return n;
  }
  /** 6 slices, low → high prize, the smallest on more slices (same as the admin preview, PlayWinPreview.wheelSlices). */
  function wheelSlices(prizes) {
    var p = (prizes || []).map(function (x) { return Number(x.percent); }).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
    if (!p.length) return [];
    if (p.length === 1) return [p[0], p[0], p[0], p[0], p[0], p[0]];
    if (p.length === 2) return [p[0], p[1], p[0], p[0], p[1], p[0]];
    return [p[0], p[1], p[0], p[2], p[0], p[1]];
  }
  function wheelSvg() {
    var size = 240;
    var c = size / 2;
    var r = c - 6;
    var slices = wheelSlices(cfg.prizes);
    var n = slices.length || 6;
    var accent = cfg.accentColor || '#F5C518';
    var svg = svgEl('svg', { viewBox: '0 0 ' + size + ' ' + size, role: 'img', 'aria-label': 'Prize wheel: ' + slices.filter(function (v, i, a) { return a.indexOf(v) === i; }).join('%, ') + '% off' });
    svg.appendChild(svgEl('circle', { cx: c, cy: c, r: c - 2, fill: '#111' }));
    var rotor = svgEl('g', {});
    slices.forEach(function (pct, i) {
      var a0 = (i / n) * 2 * Math.PI - Math.PI / 2;
      var a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
      var pt = function (a) { return (c + r * Math.cos(a)).toFixed(2) + ',' + (c + r * Math.sin(a)).toFixed(2); };
      rotor.appendChild(svgEl('path', { d: 'M' + c + ',' + c + ' L' + pt(a0) + ' A' + r + ',' + r + ' 0 0 1 ' + pt(a1) + ' Z', fill: i % 2 ? '#FFFBEA' : accent, stroke: '#111', 'stroke-width': 2 }));
      var mid = (a0 + a1) / 2;
      var t = svgEl('text', { x: (c + r * 0.64 * Math.cos(mid)).toFixed(1), y: (c + r * 0.64 * Math.sin(mid) + 6).toFixed(1), 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 800, fill: i % 2 ? '#111' : inkOn(accent) });
      t.textContent = pct + '%';
      rotor.appendChild(t);
    });
    svg.appendChild(rotor);
    // Hub: the photo of the product the shopper is viewing (else the item icon).
    var hubR = 30;
    svg.appendChild(svgEl('circle', { cx: c, cy: c, r: hubR + 3, fill: '#fff', stroke: '#111', 'stroke-width': 3 }));
    if (photoUrl) {
      var clip = svgEl('clipPath', { id: 'ccf-pw-hubclip' });
      clip.appendChild(svgEl('circle', { cx: c, cy: c, r: hubR }));
      svg.appendChild(clip);
      var img = svgEl('image', { x: c - hubR, y: c - hubR, width: hubR * 2, height: hubR * 2, href: photoUrl, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#ccf-pw-hubclip)' });
      svg.appendChild(img);
    } else {
      var e = svgEl('text', { x: c, y: c + 10, 'text-anchor': 'middle', 'font-size': 28 });
      e.textContent = itemIcon();
      svg.appendChild(e);
    }
    svg.appendChild(svgEl('path', { d: 'M' + (c - 11) + ',1 L' + (c + 11) + ',1 L' + c + ',26 Z', fill: '#E11D48', stroke: '#111', 'stroke-width': 2 }));
    return { svg: svg, rotor: rotor, slices: slices, c: c };
  }
  function showWheel(errorText) {
    var c = card();
    heading(c, 'Spin the', 'wheel');
    c.appendChild(el('p', '', 'Every spin wins.'));
    var holder = el('div', 'ccf-pw-wheel');
    var w = wheelSvg();
    holder.appendChild(w.svg);
    c.appendChild(holder);
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Spin', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        spinWheel(w);
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  /** Spin until the server answers (after the minimum time), then ease onto a slice with the server's prize. */
  function spinWheel(w) {
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var angle = 0;
    var speed = reduce ? 200 : 720; // degrees per second
    var last = null;
    var result = null;
    var landing = null;
    if (ui.live) ui.live.textContent = 'Spinning…';
    ui.spinTimer = setTimeout(function () {
      if (!round) return;
      post('/finish', { sessionId: sessionId(), roundId: round.id, score: 0 }).then(function (j) { result = j; }).catch(function (e) { result = { error: e.message }; });
    }, 2700);
    function step(now) {
      if (!ui.back) return;
      if (last == null) last = now;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!landing) {
        angle += speed * dt;
        if (result) {
          if (result.error) { showWheel(result.error); return; }
          var n = w.slices.length || 6;
          var hits = [];
          w.slices.forEach(function (p, i) { if (p === result.percent) hits.push(i); });
          var i = hits.length ? hits[Math.floor(Math.random() * hits.length)] : 0;
          var target = 360 - (i + 0.5) * (360 / n); // slice centre under the pointer at the top
          var delta = (((target - (angle % 360)) % 360) + 360) % 360 + (reduce ? 0 : 720);
          landing = { from: angle, to: angle + delta, start: now, dur: reduce ? 500 : 1800 };
        }
      } else {
        var p = Math.min(1, (now - landing.start) / landing.dur);
        angle = landing.from + (landing.to - landing.from) * (1 - Math.pow(1 - p, 3));
        if (p >= 1) {
          w.rotor.setAttribute('transform', 'rotate(' + angle.toFixed(2) + ' ' + w.c + ' ' + w.c + ')');
          round.score = 0;
          round.percent = result.percent;
          if (ui.live) ui.live.textContent = 'The wheel stopped on ' + result.percent + '% off.';
          ui.spinTimer = setTimeout(function () { if (ui.back) { if (result.percent > 0) showWin(); else showLose(); } }, 600);
          return;
        }
      }
      w.rotor.setAttribute('transform', 'rotate(' + angle.toFixed(2) + ' ' + w.c + ' ' + w.c + ')');
      raf = schedule(step);
    }
    raf = schedule(step);
  }

  // ── Scratch card (phase 83b) ── a luck game: the server picks the prize before it can be seen.
  function showScratch(errorText) {
    var c = card();
    heading(c, 'Scratch', 'to win');
    c.appendChild(el('p', '', 'Every card wins.'));
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Get my card', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        playScratch();
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function playScratch() {
    var c = card();
    heading(c, 'Scratch', 'to win');
    var box = el('div', 'ccf-pw-scard');
    var prize = el('div', 'ccf-pw-sprize');
    prize.style.background = cfg.accentColor || '#F5C518';
    prize.style.color = inkOn(cfg.accentColor || '#F5C518');
    var small = el('small', '', 'You won');
    var big = el('b', '', '…');
    prize.appendChild(small);
    prize.appendChild(big);
    box.appendChild(prize);
    var foil = el('canvas', 'ccf-pw-foil');
    foil.width = 260;
    foil.height = 150;
    foil.setAttribute('aria-hidden', 'true');
    box.appendChild(foil);
    c.appendChild(box);
    var hint = el('p', '', 'Scratch it!');
    hint.style.textAlign = 'center';
    c.appendChild(hint);
    var result = null;
    var revealed = false;
    var wantReveal = false;
    var reveal = button(c, 'Reveal', function () { wantReveal = true; finishReveal(); }, true);
    if (ui.live) ui.live.textContent = 'Your scratch card is ready. Scratch it or press Reveal.';
    // The prize comes from the server once the minimum time has passed (the card can't be read before that).
    ui.spinTimer = setTimeout(function () {
      if (!round) return;
      post('/finish', { sessionId: sessionId(), roundId: round.id, score: 0 }).then(function (j) {
        result = j;
        big.textContent = j.percent + '% off';
        if (wantReveal) finishReveal();
      }).catch(function (e) { result = { error: e.message }; if (wantReveal || revealed) showScratch(e.message); });
    }, 2700);
    var ctx = safeCtx(foil);
    if (ctx) {
      var g = ctx.createLinearGradient(0, 0, 260, 150);
      g.addColorStop(0, '#C9CED6'); g.addColorStop(0.4, '#EEF0F3'); g.addColorStop(0.6, '#B8BEC8'); g.addColorStop(1, '#E3E6EA');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 260, 150);
      ctx.fillStyle = '#5B6472';
      ctx.font = '900 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCRATCH HERE', 130, 82);
      ctx.globalCompositeOperation = 'destination-out';
      var down = false;
      var moves = 0;
      var at = function (e) {
        var r = foil.getBoundingClientRect();
        var p = e.touches ? e.touches[0] : e;
        return { x: (p.clientX - r.left) * (260 / (r.width || 260)), y: (p.clientY - r.top) * (150 / (r.height || 150)) };
      };
      var rub = function (e) {
        if (!down || revealed) return;
        if (e.cancelable) e.preventDefault();
        var p = at(e);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 20, 0, Math.PI * 2);
        ctx.fill();
        moves += 1;
        if (moves % 8 === 0 && cleared(ctx) > 0.5) { wantReveal = true; finishReveal(); }
      };
      foil.addEventListener('pointerdown', function (e) { down = true; rub(e); });
      foil.addEventListener('pointermove', rub);
      window.addEventListener('pointerup', function () { down = false; });
      foil.addEventListener('touchstart', function (e) { down = true; rub(e); }, { passive: false });
      foil.addEventListener('touchmove', rub, { passive: false });
    }
    function finishReveal() {
      if (revealed || !result || result.error) return; // waits for the server's prize
      revealed = true;
      if (foil.parentNode) foil.parentNode.removeChild(foil);
      hint.textContent = '';
      if (reveal.parentNode) reveal.parentNode.removeChild(reveal);
      round.score = 0;
      round.percent = result.percent;
      if (ui.live) ui.live.textContent = 'You won ' + result.percent + '% off.';
      ui.spinTimer = setTimeout(function () { if (ui.back) { if (result.percent > 0) showWin(); else showLose(); } }, 900);
    }
  }
  // ── Pick a gift box (phase 83c) ── a luck game: the server picks what is inside the chosen box.
  function showGift(errorText) {
    var c = card();
    heading(c, 'Pick a', 'gift box');
    c.appendChild(el('p', '', 'Every box wins.'));
    var accent = cfg.accentColor || '#F5C518';
    var row = el('div', 'ccf-pw-boxes');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Gift boxes');
    var err = el('p', 'ccf-pw-err', errorText || '');
    var boxes = [];
    [0, 1, 2].forEach(function (i) {
      var b = el('button', 'ccf-pw-gbox', '🎁');
      b.type = 'button';
      b.setAttribute('aria-label', 'Gift box ' + (i + 1));
      b.style.background = 'linear-gradient(90deg,transparent 44%,' + accent + ' 44%,' + accent + ' 56%,transparent 56%),#fff';
      b.addEventListener('click', function () { pickGift(boxes, i, err); });
      boxes.push(b);
      row.appendChild(b);
    });
    c.appendChild(row);
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function pickGift(boxes, i, err) {
    var accent = cfg.accentColor || '#F5C518';
    var pick = boxes[i];
    boxes.forEach(function (b, j) { b.disabled = true; if (j !== i) b.classList.add('is-dim'); });
    pick.classList.add('is-pick');
    err.textContent = '';
    post('/start', { sessionId: sessionId() }).then(function (j) {
      round = { id: j.roundId, playsLeft: j.playsLeft };
      if (ui.live) ui.live.textContent = 'Opening your box…';
      ui.spinTimer = setTimeout(function () {
        if (!round) return;
        post('/finish', { sessionId: sessionId(), roundId: round.id, score: 0 }).then(function (r) {
          pick.classList.remove('is-pick');
          pick.classList.add('is-open');
          pick.textContent = r.percent + '% off';
          pick.style.background = accent;
          pick.style.color = inkOn(accent);
          round.score = 0;
          round.percent = r.percent;
          if (ui.live) ui.live.textContent = 'Your box had ' + r.percent + '% off.';
          ui.spinTimer = setTimeout(function () { if (ui.back) { if (r.percent > 0) showWin(); else showLose(); } }, 1100);
        }).catch(function (e) { showGift(e.message); });
      }, 2700);
    }).catch(function (e) {
      boxes.forEach(function (b) { b.disabled = false; b.classList.remove('is-dim'); b.classList.remove('is-pick'); });
      err.textContent = e.message;
    });
  }

  // ── Find the product (phase 83d) ── cards: the server plans the shuffle and checks the pick.
  var cardLevel = 'normal';
  var CARD_NAMES = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
  function levelInfo(k) { return (cfg.levels && cfg.levels[k]) || { percent: 0, swaps: 0 }; }
  function showCards(errorText) {
    var c = card();
    heading(c, 'Find the', 'product');
    c.appendChild(el('p', '', 'Harder level, bigger discount.'));
    var lv = el('div', 'ccf-pw-lvls');
    lv.setAttribute('role', 'radiogroup');
    lv.setAttribute('aria-label', 'Choose a level');
    ['easy', 'normal', 'hard'].forEach(function (k) {
      var L = levelInfo(k);
      var b = el('button', 'ccf-pw-lvl');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(k === cardLevel));
      b.appendChild(el('b', '', CARD_NAMES[k]));
      b.appendChild(el('span', 'ccf-pw-pct', L.percent + '% off'));
      b.appendChild(el('small', '', L.swaps + ' shuffles' + (k === 'hard' ? ', fast' : k === 'easy' ? ', slow' : '')));
      b.addEventListener('click', function () { cardLevel = k; showCards(); });
      lv.appendChild(b);
    });
    c.appendChild(lv);
    c.appendChild(el('p', '', '🏷️ Small card ' + (cfg.cardSmall || 0) + '% · 🙈 empty card'));
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Play ' + CARD_NAMES[cardLevel], function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId(), level: cardLevel }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft, level: j.level || cardLevel };
        dealCards(j);
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function cardFace(id) {
    var f = el('div', 'ccf-pw-cf');
    if (id === 'product') {
      var ph = el('div', 'ccf-pw-cph');
      if (photoUrl) ph.style.backgroundImage = 'url(' + JSON.stringify(photoUrl) + ')';
      else ph.textContent = itemIcon();
      f.appendChild(ph);
      f.appendChild(el('div', 'ccf-pw-clab is-big', 'Extra ' + levelInfo(round && round.level || cardLevel).percent + '% off'));
    } else if (id === 'small') {
      f.appendChild(el('div', 'ccf-pw-cemo', '🏷️'));
      f.appendChild(el('div', 'ccf-pw-clab', (cfg.cardSmall || 0) + '% off'));
      f.appendChild(el('div', '', 'small treat'));
    } else {
      f.appendChild(el('div', 'ccf-pw-cemo', '🙈'));
      f.appendChild(el('div', 'ccf-pw-clab', 'Nothing'));
      f.appendChild(el('div', '', 'try again'));
    }
    return f;
  }
  /** 2D flip (squeeze, swap the side, open) — works in every browser. */
  function turnCard(e, down) {
    e.style.transform = 'scaleX(0)';
    setTimeout(function () { e.classList.toggle('is-down', down); e.style.transform = ''; }, 180);
  }
  function dealCards(j) {
    hideCard();
    var wrap = el('div', 'ccf-pw-cplay');
    ui.card = wrap;
    ui.stage.appendChild(wrap);
    var msg = el('p', 'ccf-pw-cmsg', 'Remember it…');
    msg.setAttribute('aria-live', 'polite');
    var table = el('div', 'ccf-pw-table');
    wrap.appendChild(msg);
    wrap.appendChild(table);
    var ids = ['product', 'small', 'none'];
    var els = [];
    var pos = [0, 1, 2];
    var left = function (s) { var w = table.clientWidth || 340; var cw = Math.min(112, w * 0.3); var gap = (w - 3 * cw) / 4; return gap + s * (cw + gap); };
    var place = function () { els.forEach(function (e, i) { e.style.left = left(pos[i]) + 'px'; }); };
    var picking = false;
    ids.forEach(function (id, i) {
      var b = el('button', 'ccf-pw-cc');
      b.type = 'button';
      b.setAttribute('aria-label', 'Card');
      b.appendChild(cardFace(id));
      var back = el('div', 'ccf-pw-cb');
      back.appendChild(el('b', '', '?'));
      back.appendChild(el('small', '', 'PICK ME'));
      b.appendChild(back);
      b.addEventListener('click', function () { choose(i); });
      table.appendChild(b);
      els.push(b);
    });
    place();
    var swaps = Array.isArray(j.swaps) ? j.swaps : [];
    var ms = Number(j.ms) || 400;
    ui.spinTimer = setTimeout(function () {
      msg.textContent = 'Watch it!';
      els.forEach(function (e) { turnCard(e, true); });
      var n = 0;
      var step = function () {
        if (!ui.back) return;
        if (n >= swaps.length) {
          picking = true;
          msg.textContent = 'Pick a card!';
          els.forEach(function (e, i) { e.classList.add('is-pick'); e.setAttribute('aria-label', 'Card ' + (pos[i] + 1)); });
          return;
        }
        var a = swaps[n][0];
        var c2 = swaps[n][1];
        var ia = pos.indexOf(a);
        var ib = pos.indexOf(c2);
        pos[ia] = c2;
        pos[ib] = a;
        place();
        n += 1;
        ui.spinTimer = setTimeout(step, ms);
      };
      ui.spinTimer = setTimeout(step, 700);
    }, Number(j.showMs) || 1800);
    function choose(i) {
      if (!picking) return;
      picking = false;
      els.forEach(function (e, k) { e.classList.remove('is-pick'); if (k !== i) e.classList.add('is-dim'); });
      msg.textContent = 'Let’s see…';
      post('/finish', { sessionId: sessionId(), roundId: round.id, score: 0, pick: pos[i] }).then(function (r) {
        round.score = 0;
        round.percent = r.percent;
        round.card = r.card;
        // Show the cards as the server has them (it planned the shuffle).
        var layout = Array.isArray(r.layout) ? r.layout : null;
        els.forEach(function (e, k) {
          var id = layout ? layout[pos[k]] : ids[k];
          var face = e.querySelector('.ccf-pw-cf');
          if (face) e.replaceChild(cardFace(id), face);
        });
        turnCard(els[i], false);
        msg.textContent = r.card === 'product' ? 'You found it!' : r.card === 'small' ? 'A small treat!' : 'Not this one…';
        ui.spinTimer = setTimeout(function () {
          els.forEach(function (e, k) { if (k !== i) turnCard(e, false); });
          ui.spinTimer = setTimeout(function () { if (ui.back) { if (r.percent > 0) showWin(); else showLose(); } }, 1400);
        }, 700);
      }).catch(function (e) { showCards(e.message); });
    }
    window.addEventListener('resize', place);
  }

  // ── Tap the product (phase 83f) ── a skill game: the browser reports the score, the server checks the time.
  function showTap(errorText) {
    var c = card();
    heading(c, 'Tap the', 'product');
    var ul = el('ul', 'ccf-pw-rules');
    [[null, 'Tap it: +10'], ['⭐', 'Star: +30'], ['💣', 'Bomb: −20'], ['⏱', cfg.duration + ' seconds']].forEach(function (r) {
      var li = el('li');
      var mark = el('span', '');
      mark.appendChild(r[0] == null ? iconNode() : document.createTextNode(r[0]));
      li.appendChild(mark);
      li.appendChild(document.createTextNode(r[1]));
      ul.appendChild(li);
    });
    c.appendChild(ul);
    prizeChips(c);
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Play', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        runTap(Number(j.duration) || cfg.duration || 20);
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function runTap(seconds) {
    hideCard();
    var wrap = el('div', 'ccf-pw-tap');
    ui.card = wrap;
    ui.stage.appendChild(wrap);
    var grid = el('div', 'ccf-pw-holes');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Tap the product as it pops up');
    wrap.appendChild(grid);
    var holes = [];
    for (var i = 0; i < 9; i++) {
      var h = el('div', 'ccf-pw-hole');
      grid.appendChild(h);
      holes.push({ el: h, busy: false });
    }
    var score = 0;
    var left = seconds;
    var running = true;
    var started = Date.now();
    if (ui.score) ui.score.textContent = '0';
    if (ui.time) ui.time.textContent = String(left);
    if (ui.live) ui.live.textContent = 'Go! Tap the product.';
    ui.countTimer = setInterval(function () {
      left -= 1;
      if (ui.time) ui.time.textContent = String(Math.max(0, left));
      if (left <= 0) {
        running = false;
        clearInterval(ui.countTimer);
        clearTimeout(ui.spinTimer);
        end(score);
      }
    }, 1000);
    var spawn = function () {
      if (!running || !ui.back) return;
      var t = (Date.now() - started) / 1000;
      var gap = Math.max(380, 820 - t * 22); // faster over time
      var stay = Math.max(650, 1150 - t * 25); // shorter over time
      var free = holes.filter(function (x) { return !x.busy; });
      if (free.length) {
        var hole = free[Math.floor(Math.random() * free.length)];
        var r = Math.random();
        popUp(hole, r < 0.12 ? 'star' : r < 0.32 ? 'bomb' : 'product', stay);
      }
      ui.spinTimer = setTimeout(spawn, gap);
    };
    function popUp(hole, kind, stay) {
      hole.busy = true;
      var b = el('button', 'ccf-pw-pop is-' + kind);
      b.type = 'button';
      b.setAttribute('aria-label', kind === 'product' ? 'Product' : kind === 'star' ? 'Star' : 'Bomb');
      if (kind === 'product') {
        if (photoUrl) b.style.backgroundImage = 'url(' + JSON.stringify(photoUrl) + ')';
        else b.textContent = itemIcon();
      } else {
        b.textContent = kind === 'star' ? '⭐' : '💣';
      }
      hole.el.appendChild(b);
      setTimeout(function () { b.classList.add('is-up'); }, 16);
      var done = false;
      var gone = function () { if (b.parentNode) b.parentNode.removeChild(b); hole.busy = false; };
      b.addEventListener('click', function () {
        if (done || !running) return;
        done = true;
        var pts = kind === 'star' ? 30 : kind === 'bomb' ? -20 : 10;
        score = Math.max(0, score + pts);
        if (ui.score) ui.score.textContent = String(score);
        var f = el('div', 'ccf-pw-pts', (pts > 0 ? '+' : '') + pts);
        hole.el.appendChild(f);
        setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 650);
        b.classList.add('is-hit');
        setTimeout(gone, 150);
      });
      setTimeout(function () { if (done) return; done = true; b.classList.remove('is-up'); setTimeout(gone, 160); }, stay);
    }
    spawn();
  }

  /** Share of the foil scratched away (0..1), sampled on a grid. */
  function cleared(ctx) {
    try {
      var d = ctx.getImageData(0, 0, 260, 150).data;
      var seen = 0;
      var clear = 0;
      for (var i = 3; i < d.length; i += 4 * 37) { seen += 1; if (d[i] < 40) clear += 1; }
      return seen ? clear / seen : 0;
    } catch (e) { return 0; }
  }

  // ── game ──
  var game = {
    reset: function () {
      this.items = [];
      this.score = 0;
      this.x = W / 2;
      this.left = cfg ? cfg.duration * 1000 : 30000;
      this.spawnIn = 0;
      this.elapsed = 0;
      this.running = false;
      this.flash = [];
    },
    spawn: function () {
      var r = Math.random();
      var kind = r < 0.1 ? 'star' : r < 0.32 ? 'bomb' : 'item';
      var speed = 150 + Math.min(1, this.elapsed / 30000) * 130 + Math.random() * 40;
      // Keep big product photos fully inside the play area.
      var pad = kind === 'item' && photo ? 40 : 24;
      this.items.push({ kind: kind, x: pad + Math.random() * (W - pad * 2), y: -40, v: speed });
    },
    step: function (dt) {
      if (!this.running) return;
      this.elapsed += dt;
      this.left = Math.max(0, this.left - dt);
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawn();
        this.spawnIn = 620 - Math.min(1, this.elapsed / 30000) * 240;
      }
      var keep = [];
      for (var i = 0; i < this.items.length; i++) {
        var it = this.items[i];
        it.y += (it.v * dt) / 1000;
        if (it.y >= BASKET_Y - 14 && it.y <= BASKET_Y + 18 && Math.abs(it.x - this.x) <= BASKET_W / 2 + 6) {
          var pts = it.kind === 'star' ? 30 : it.kind === 'bomb' ? -20 : 10;
          this.score = Math.max(0, this.score + pts);
          this.flash.push({ x: it.x, y: BASKET_Y - 30, t: 600, text: (pts > 0 ? '+' : '') + pts });
          continue;
        }
        if (it.y < H + 30) keep.push(it);
      }
      this.items = keep;
      this.flash = this.flash.filter(function (f) { f.t -= dt; f.y -= dt * 0.04; return f.t > 0; });
      if (ui.score) ui.score.textContent = String(this.score);
      if (ui.time) ui.time.textContent = String(Math.ceil(this.left / 1000));
      if (this.left <= 0) end(this.score);
    },
  };

  var raf = null;
  var lastT = 0;
  function frame(t) {
    if (!game.running) return;
    var dt = lastT ? Math.min(50, t - lastT) : 16;
    lastT = t;
    game.step(dt);
    draw();
    if (game.running) raf = schedule(frame);
  }
  function schedule(fn) {
    return window.requestAnimationFrame ? window.requestAnimationFrame(fn) : setTimeout(function () { fn(Date.now()); }, 16);
  }
  function stopLoop() {
    game.running = false;
    if (raf != null) {
      if (window.cancelAnimationFrame) window.cancelAnimationFrame(raf); else clearTimeout(raf);
    }
    raf = null;
    lastT = 0;
  }
  function start() {
    game.reset();
    game.running = true;
    if (ui.canvas && ui.canvas.focus) { try { ui.canvas.focus(); } catch (e) {} }
    raf = schedule(frame);
  }

  function draw() {
    var ctx = ui.canvas && ui.canvas.getContext ? safeCtx(ui.canvas) : null;
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Solid fill: colour emoji take the fill's transparency in some browsers.
    ctx.fillStyle = '#000';
    ctx.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    for (var i = 0; i < game.items.length; i++) {
      var it = game.items[i];
      if (it.kind === 'item' && photo) drawPhoto(ctx, it.x, it.y, 66);
      else ctx.fillText(it.kind === 'star' ? '⭐' : it.kind === 'bomb' ? '💣' : itemIcon(), it.x, it.y);
    }
    // basket
    var accent = (cfg && cfg.accentColor) || '#F5C518';
    var bx = game.x - BASKET_W / 2;
    ctx.fillStyle = accent;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, BASKET_Y);
    ctx.lineTo(bx + BASKET_W, BASKET_Y);
    ctx.lineTo(bx + BASKET_W - 10, BASKET_Y + 40);
    ctx.lineTo(bx + 10, BASKET_Y + 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(game.x, BASKET_Y, 22, Math.PI, 0);
    ctx.stroke();
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = inkOn(accent);
    var label = String(shopName).trim().split(/\s+/)[0].slice(0, 7).toUpperCase();
    ctx.fillText(label, game.x, BASKET_Y + 21);
    ctx.font = 'bold 18px system-ui, sans-serif';
    for (var j = 0; j < game.flash.length; j++) {
      var f = game.flash[j];
      ctx.fillStyle = f.text.charAt(0) === '-' ? '#FFB4AB' : '#FFFFFF';
      ctx.fillText(f.text, f.x, f.y);
    }
  }
  /** The product photo as a rounded tile with a white frame, centred on (x, y). */
  function drawPhoto(ctx, x, y, size) {
    var h = size / 2;
    var r = 10;
    function path(l, t, w, ht) {
      ctx.beginPath();
      ctx.moveTo(l + r, t);
      ctx.lineTo(l + w - r, t);
      ctx.arcTo(l + w, t, l + w, t + r, r);
      ctx.lineTo(l + w, t + ht - r);
      ctx.arcTo(l + w, t + ht, l + w - r, t + ht, r);
      ctx.lineTo(l + r, t + ht);
      ctx.arcTo(l, t + ht, l, t + ht - r, r);
      ctx.lineTo(l, t + r);
      ctx.arcTo(l, t, l + r, t, r);
      ctx.closePath();
    }
    ctx.save();
    path(x - h - 3, y - h - 3, size + 6, size + 6);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#111';
    ctx.stroke();
    path(x - h, y - h, size, size);
    ctx.clip();
    // Square crop from the top centre (clothing photos are usually tall; faces/necklines sit at the top).
    var iw = photo.naturalWidth || photo.width;
    var ih = photo.naturalHeight || photo.height;
    var s = Math.min(iw, ih);
    ctx.drawImage(photo, (iw - s) / 2, Math.max(0, (ih - s) * 0.15), s, s, x - h, y - h, size, size);
    ctx.restore();
  }
  function safeCtx(c) {
    try { return c.getContext('2d'); } catch (e) { return null; }
  }

  // ── controls ──
  function bindPointer() {
    function move(clientX) {
      var r = ui.canvas.getBoundingClientRect();
      if (!r.width) return;
      var x = ((clientX - r.left) / r.width) * W;
      game.x = Math.max(BASKET_W / 2, Math.min(W - BASKET_W / 2, x));
      if (!game.running) draw();
    }
    ui.canvas.addEventListener('pointermove', function (e) { move(e.clientX); });
    ui.canvas.addEventListener('pointerdown', function (e) { move(e.clientX); });
    ui.canvas.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches[0]) { move(e.touches[0].clientX); e.preventDefault(); }
    }, { passive: false });
  }
  function onKey(e) {
    if (!ui.back) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if ((fly.st === 'wait' || fly.st === 'play') && (e.key === ' ' || e.key === 'ArrowUp')) { e.preventDefault(); flyFlap(); return; }
    if ((lan.st === 'rise' || lan.st === 'pick') && /^[1-5]$/.test(e.key)) { e.preventDefault(); lanChoose(Number(e.key) - 1); return; }
    if (pop.st === 'play') {
      if (e.key === 'ArrowLeft') { e.preventDefault(); pop.aim = Math.max(0.17, pop.aim - 0.08); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); pop.aim = Math.min(Math.PI - 0.17, pop.aim + 0.08); return; }
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') { e.preventDefault(); pop.ang = pop.aim; popShoot(); return; }
      if (e.key === 's' || e.key === 'S') { e.preventDefault(); popSwap(); return; }
    }
    if (truck.st === 'play' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); truckSteer(e.key === 'ArrowLeft' ? -1 : 1); return; }
    if (game.running && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      game.x = Math.max(BASKET_W / 2, Math.min(W - BASKET_W / 2, game.x + (e.key === 'ArrowLeft' ? -28 : 28)));
    }
    if (e.key === 'Tab' && ui.box) {
      var f = ui.box.querySelectorAll('button:not([disabled]),input,[tabindex="0"]');
      if (!f.length) return;
      var first = f[0];
      var last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  // ── end of round ──
  function end(score) {
    clearInterval(ui.countTimer);
    stopLoop();
    if (isFly()) flyDraw(); else if (isTruck()) truckDraw(); else if (isPop()) popDraw(); else draw();
    var c = card();
    c.appendChild(el('p', '', 'Checking your score…'));
    if (!round) { showIntro('Something went wrong. Please try again.'); return; }
    post('/finish', { sessionId: sessionId(), roundId: round.id, score: score }).then(function (j) {
      round.score = j.score;
      round.percent = j.percent;
      if (ui.live) ui.live.textContent = 'You scored ' + j.score + ' points.';
      if (j.percent > 0) showWin(); else showLose();
    }).catch(function (e) {
      showIntro(e.message);
    });
  }

  function nextLevel(percent) {
    var next = null;
    if (isFly()) {
      flyLevels().forEach(function (l) { if (l.percent > percent && (!next || l.gaps < next.gaps)) next = l; });
      return next;
    }
    if (isPop()) {
      popLevels().forEach(function (l) { if (l.p > percent && !next) next = { percent: l.p }; });
      return next;
    }
    if (isTruck()) {
      truckStops().forEach(function (st) { if (st.p > percent && !next) next = { percent: st.p }; });
      return next;
    }
    (cfg.prizes || []).forEach(function (p) { if (p.percent > percent && (!next || p.minScore < next.minScore)) next = p; });
    return next;
  }

  function showLose() {
    if (isCards()) {
      var cc = card();
      heading(cc, 'So', 'close');
      cc.appendChild(el('p', '', 'The product was elsewhere.'));
      if (round.playsLeft > 0) button(cc, 'Play again (' + round.playsLeft + ' left)', function () { showIntro(); });
      else cc.appendChild(el('p', '', 'No plays left today. Come back tomorrow!'));
      button(cc, 'Continue shopping', close, true);
      return;
    }
    var c = card();
    c.appendChild(el('p', '', isFly() ? 'Gaps passed' : isTruck() ? 'Crash! You delivered' : isPop() ? 'Products picked' : 'You scored'));
    c.appendChild(el('div', 'ccf-pw-big', String(round.score) + (isTruck() ? '%' : '')));
    var first = isFly() ? flyLevels()[0] : (cfg.prizes || [])[0];
    if (isTruck() || isPop()) first = null;
    c.appendChild(el('p', '', isPop() ? 'Pick ' + popLevels()[0].n + ' products for ' + popLevels()[0].p + '% off.' : isTruck() ? 'Reach the first stop for ' + truckStops()[0].p + '% off.' : !first ? 'Nice try!' : isFly() ? 'So close! Pass ' + first.gaps + ' gaps for ' + first.percent + '% off.' : 'So close! Score ' + first.minScore + ' for ' + first.percent + '% off.'));
    if (round.playsLeft > 0) button(c, 'Play again (' + round.playsLeft + ' left)', function () { showIntro(); });
    else c.appendChild(el('p', '', 'No plays left today. Come back tomorrow!'));
    button(c, 'Continue shopping', close, true);
  }

  function showWin() {
    var c = card();
    c.appendChild(el('p', '', isWheel() ? 'The wheel stopped on ' + round.percent + '% off!' : isScratch() ? 'You scratched ' + round.percent + '% off!' : isGift() ? 'Your box had ' + round.percent + '% off!' : isLantern() ? 'Your lantern had ' + round.percent + '% off!' : isCards() ? (round.card === 'product' ? 'You found the product card!' : 'You found a small treat!') : isFly() ? 'You passed ' + round.score + ' gaps!' : isPop() ? (round.score >= POP_N ? 'You picked all ' + POP_N + ' products!' : 'You picked ' + round.score + ' products!') : isTruck() ? (round.score >= 100 ? 'Delivered to the warehouse!' : round.score >= 50 ? 'Crash, but you made it half way!' : 'Crash, but you reached the first stop!') : 'You scored ' + round.score + '!'));
    var win = el('div', 'ccf-pw-win');
    win.appendChild(el('small', '', 'You won'));
    win.appendChild(el('b', '', 'Extra ' + round.percent + '% off'));
    win.appendChild(el('small', '', 'when you pay online'));
    c.appendChild(win);
    var label = el('label', '', 'Your email');
    label.style.cssText = 'display:block;font-size:13px;margin:0 0 6px;color:#111';
    var input = el('input', 'ccf-pw-field');
    input.type = 'email';
    input.autocomplete = 'email';
    input.placeholder = 'you@example.com';
    input.id = 'ccf-pw-email';
    label.htmlFor = 'ccf-pw-email';
    var consent = el('label', 'ccf-pw-consent');
    var tick = el('input');
    tick.type = 'checkbox';
    consent.appendChild(tick);
    consent.appendChild(el('span', '', 'Email me this code and offers from ' + shopName + '. Unsubscribe anytime.'));
    var err = el('p', 'ccf-pw-err', '');
    err.setAttribute('role', 'alert');
    c.appendChild(label);
    c.appendChild(input);
    c.appendChild(consent);
    var b = button(c, 'Apply my discount', function () {
      var email = String(input.value || '').trim();
      if (!EMAIL_RE.test(email)) { err.textContent = 'Please enter a valid email.'; input.focus(); return; }
      if (!tick.checked) { err.textContent = 'Please tick the box to apply your discount.'; return; }
      b.disabled = true;
      err.textContent = '';
      post('/claim', { sessionId: sessionId(), roundId: round.id, email: email, consent: true }).then(function (j) {
        showCode(j);
      }).catch(function (e2) {
        b.disabled = false;
        err.textContent = e2.message;
      });
    });
    c.appendChild(err);
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 0);
  }

  function showCode(j) {
    var c = card();
    var win = el('div', 'ccf-pw-win');
    win.appendChild(el('small', '', 'Reward unlocked'));
    win.appendChild(el('b', '', 'Extra ' + j.percent + '% off'));
    win.appendChild(el('small', '', 'when you pay online'));
    c.appendChild(win);
    // Phase 99: the discount goes into the cart by itself, so no code is shown. The code appears only if that fails.
    var row = el('div', 'ccf-pw-code');
    row.style.display = 'none';
    var code = el('code', '', j.code);
    var copy = el('button', '', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', function () {
      var done = function () { copy.textContent = 'Copied'; };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(j.code).then(done, done);
        else done();
      } catch (e) { done(); }
    });
    row.appendChild(code);
    row.appendChild(copy);
    c.appendChild(row);
    var days = cfg.codeDays || 7;
    c.appendChild(el('p', '', 'Pay online at checkout · valid ' + days + ' day' + (days === 1 ? '' : 's') + '.'));
    // If adding fails, the button applies it the old way (Shopify's /discount/CODE link) and the code is shown.
    var applied = el('p', 'ccf-pw-applied', demo ? '✓ Added to your cart (preview)' : 'Adding it to your cart…');
    applied.setAttribute('role', 'status');
    c.insertBefore(applied, row);
    var isIn = false;
    var applyBtn = button(c, 'Apply to my cart', function () {
      if (demo) return; // preview: nowhere to apply it
      if (isIn) { window.location.href = cartUrl(); return; }
      var back = window.location.pathname + window.location.search;
      window.location.href = '/discount/' + encodeURIComponent(j.code) + '?redirect=' + encodeURIComponent(back);
    });
    if (!demo) {
      autoApply(j.code).then(function () { return refusedByCart(j.code); }).then(function (refused) {
        applied.textContent = refused
          ? 'Your cart already has another offer, and only one can be used. Keep this code for your next order:'
          : '✓ Added to your cart';
        if (refused) row.style.display = '';
        applyBtn.textContent = 'Go to cart';
        isIn = true;
      }, function () {
        applied.textContent = 'Tap “Apply to my cart”, or use this code at checkout:';
        row.style.display = '';
      });
    } else {
      applyBtn.textContent = 'Go to cart';
    }
    var next = isCards() ? null : nextLevel(j.percent);
    if (next && round && round.playsLeft > 0) button(c, 'Play again for ' + next.percent + '% off', function () { showIntro(); }, true);
    else button(c, 'Continue shopping', close, true);
  }

  /** Phase 99: Shopify's /discount/CODE page saves the code on the shopper's cart (same site, a cookie). */
  function rootUrl() {
    var r = window.Shopify && window.Shopify.routes && window.Shopify.routes.root;
    return typeof r === 'string' && r.charAt(0) === '/' ? r : '/';
  }
  function cartUrl() { return rootUrl() + 'cart'; }
  function autoApply(code) {
    try {
      return fetch(rootUrl() + 'discount/' + encodeURIComponent(code) + '?redirect=' + encodeURIComponent(cartUrl()), { credentials: 'same-origin', redirect: 'follow' })
        .then(function (r) { if (!r || !r.ok) throw new Error('not applied'); return true; });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  /** True when the cart has products and Shopify says the code can't be used next to the offer already on them. */
  function refusedByCart(code) {
    return fetch(rootUrl() + 'cart.js', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (c) {
        return !!(c && c.item_count) && (c.discount_codes || []).some(function (d) {
          return String(d.code).toUpperCase() === String(code).toUpperCase() && d.applicable === false;
        });
      })
      .catch(function () { return false; });
  }

  // ── Lantern pop (phase 115) ── a luck game: five lanterns rise into a night sky; the shopper taps one and the
  // server picks the prize (from the seller's prizes) when the round finishes. The other lanterns then show other
  // prize amounts, just for the look.
  var lan = { st: 'off', raf: null };
  var LAN_X = [50, 118, 180, 242, 310];
  var LAN_COLS = ['#F76B15', '#E5484D', '#F5A524', '#D6409F', '#F76B15'];
  var lanDpr = 1;
  function showLantern(errorText) {
    lanReset();
    lanDraw();
    var c = card();
    heading(c, 'Lantern', 'pop');
    c.appendChild(el('p', '', 'Five lanterns float up. Tap one to see your prize. Every lantern wins!'));
    prizeChips(c);
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Play', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        if (ui.card) { ui.card.remove(); ui.card = null; }
        lanGo();
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function lanReset() {
    lanStop();
    lan.st = 'ready';
    lan.t = 0;
    lan.last = 0;
    lan.pick = -1;
    lan.openAt = 0;
    lan.sparks = [];
    lan.hint = null;
    lan.stars = [];
    for (var i = 0; i < 50; i++) lan.stars.push({ x: Math.random() * W, y: Math.random() * H * 0.8, r: Math.random() * 1.4 + 0.4, ph: Math.random() * 6 });
    lan.items = LAN_X.map(function (x, k) {
      return { x: x, bx: x, y: H + 60 + k * 35 + (k % 2) * 40, ph: Math.random() * 6, col: LAN_COLS[k], prize: 0, open: 0, peek: 0, wait: 0 };
    });
    lanDpr = Math.min(2, window.devicePixelRatio || 1);
    if (ui.canvas && ui.canvas.width !== W * lanDpr) { ui.canvas.width = W * lanDpr; ui.canvas.height = H * lanDpr; }
  }
  function lanGo() {
    lan.st = 'rise';
    lan.startAt = Date.now();
    lan.hint = { text: 'Tap a lantern!', until: 0 };
    if (ui.live) ui.live.textContent = 'Tap a lantern, or press 1 to 5.';
    if (ui.canvas && ui.canvas.focus) { try { ui.canvas.focus(); } catch (e) {} }
    lan.raf = schedule(lanFrame);
  }
  function lanStop() {
    if (lan.raf != null) {
      if (window.cancelAnimationFrame) window.cancelAnimationFrame(lan.raf); else clearTimeout(lan.raf);
    }
    lan.raf = null;
    clearTimeout(lan.timer);
    if (lan.st !== 'ready') lan.st = 'off';
  }
  function lanBind() {
    ui.canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (lan.st !== 'rise' && lan.st !== 'pick') return;
      var r = ui.canvas.getBoundingClientRect();
      if (!r.width) return;
      var px = ((e.clientX - r.left) / r.width) * W;
      var py = ((e.clientY - r.top) / r.height) * H;
      var best = -1;
      var bd = 1e9;
      lan.items.forEach(function (l, i) {
        var d = Math.hypot(px - l.x, (py - l.y) * 0.8);
        if (d < 52 && d < bd) { bd = d; best = i; }
      });
      if (best >= 0) lanChoose(best);
    });
  }
  function lanChoose(i) {
    var l = lan.items[i];
    if (!l || l.y > H - 20 || !round || (lan.st !== 'rise' && lan.st !== 'pick')) return;
    lan.st = 'wait';
    lan.pick = i;
    l.wait = 1;
    if (ui.live) ui.live.textContent = 'Opening your lantern…';
    // the server needs a moment since the round started; the lantern shakes until then
    var delay = Math.max(0, 2700 - (Date.now() - lan.startAt));
    lan.timer = setTimeout(function () {
      if (!round || !ui.back) return;
      post('/finish', { sessionId: sessionId(), roundId: round.id, score: 0 }).then(function (r) {
        if (!ui.back) return;
        round.score = 0;
        round.percent = r.percent;
        lanOpen(i, r.percent);
      }).catch(function (e) { lanStop(); showLantern(e.message); });
    }, delay);
  }
  function lanOpen(i, percent) {
    var l = lan.items[i];
    var others = (cfg.prizes || []).map(function (p) { return p.percent; });
    if (!others.length) others = [percent];
    lan.items.forEach(function (o) { o.prize = others[Math.floor(Math.random() * others.length)]; });
    l.prize = percent;
    l.wait = 0;
    l.open = 0.001;
    lan.st = 'open';
    lan.openAt = lan.now || 0;
    lan.openReal = Date.now();
    for (var k = 0; k < 40; k++) {
      var a = Math.random() * 6.28;
      var v = 60 + Math.random() * 180;
      lan.sparks.push({ x: l.x, y: l.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.9 + Math.random() * 0.5, c: ['#F5C518', '#FFE58A', '#FF9F43', '#fff'][k % 4] });
    }
    if (ui.live) ui.live.textContent = 'Your lantern had ' + percent + '% off.';
    lan.timer = setTimeout(function () {
      lan.items.forEach(function (o, j) { if (j !== i) o.peek = 1; });
      lan.timer = setTimeout(function () {
        if (!ui.back) return;
        lanStop();
        lan.st = 'done';
        lanDraw();
        if (percent > 0) showWin(); else showLose();
      }, 1000);
    }, 900);
  }
  function lanFrame(now) {
    if (!ui.back || lan.st === 'off' || lan.st === 'done' || lan.st === 'ready') return;
    var dt = lan.last ? Math.min(0.04, Math.max(0, (now - lan.last) / 1000)) : 0.016;
    lan.last = now;
    lan.now = now;
    lan.t += dt;
    if (lan.st === 'open' && !lan.openAt) lan.openAt = now;
    lan.items.forEach(function (l, i) {
      var target = 150 + (i % 2) * 70 + (i === 2 ? -30 : 0);
      if (l.y > target + 1) l.y -= Math.max(14, (l.y - target) * 1.1) * dt;
      else l.y = target + Math.sin(lan.t * 1.3 + l.ph) * 6;
      l.x = l.bx + Math.sin(lan.t * 0.9 + l.ph) * 7 + (l.wait ? Math.sin(lan.t * 40) * 3 : 0);
      if (l.open) l.open = Math.min(1, (now - lan.openAt) / 700 + 0.001);
      if (l.peek && l.peek < 1.001) l.peek = Math.min(2, l.peek + dt * 2.5);
    });
    if (lan.st === 'rise' && lan.items.every(function (l) { return l.y < H - 30; })) lan.st = 'pick';
    lan.sparks.forEach(function (p) { p.vy += 120 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    lan.sparks = lan.sparks.filter(function (p) { return p.life > 0; });
    lanDraw(now);
    lan.raf = schedule(lanFrame);
  }
  function lanOne(ctx, l, accent) {
    var glow = 0.55 + 0.25 * Math.sin(lan.t * 3 + l.ph);
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(Math.sin(lan.t * 0.9 + l.ph) * 0.05);
    if (ctx.createRadialGradient) {
      var gr = ctx.createRadialGradient(0, 0, 4, 0, 0, 70);
      gr.addColorStop(0, 'rgba(255,190,80,' + (0.45 * glow + (l.wait ? 0.3 : 0)) + ')');
      gr.addColorStop(1, 'rgba(255,190,80,0)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(0, 0, 70, 0, Math.PI * 2); ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!l.open) {
      ctx.fillStyle = l.col; ctx.strokeStyle = '#111'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-20, -34); ctx.quadraticCurveTo(-34, 0, -22, 34); ctx.lineTo(22, 34); ctx.quadraticCurveTo(34, 0, 20, -34);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,230,150,' + (0.35 + 0.25 * glow) + ')';
      ctx.beginPath(); if (ctx.ellipse) ctx.ellipse(0, 4, 13, 24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5;
      [-9, 0, 9].forEach(function (x) { ctx.beginPath(); ctx.moveTo(x * 0.9, -32); ctx.quadraticCurveTo(x * 1.5, 0, x * 0.9, 33); ctx.stroke(); });
      ctx.fillStyle = '#111'; ctx.fillRect(-14, -40, 28, 7); ctx.fillRect(-12, 33, 24, 6);
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.moveTo(0, 39); ctx.lineTo(-4, 50); ctx.lineTo(4, 50); ctx.closePath(); ctx.fill();
      if (l.peek) {
        ctx.globalAlpha = Math.min(1, l.peek - 1 > 0 ? l.peek - 1 : l.peek);
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
        flyRound(ctx, -24, -12, 48, 24, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#111'; ctx.font = '800 13px system-ui, sans-serif';
        ctx.fillText(l.prize + '%', 0, 1);
        ctx.globalAlpha = 1;
      }
    } else {
      var e = 1 - Math.pow(1 - l.open, 3);
      ctx.scale(0.6 + 0.6 * e, 0.6 + 0.6 * e);
      ctx.fillStyle = accent; ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
      flyRound(ctx, -46, -30, 92, 60, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = inkOn(accent);
      ctx.font = '900 26px system-ui, sans-serif'; ctx.fillText(l.prize + '%', 0, -5);
      ctx.font = '800 11px system-ui, sans-serif'; ctx.fillText('EXTRA OFF', 0, 16);
    }
    ctx.restore();
  }
  function lanDraw(now) {
    var ctx = ui.canvas && ui.canvas.getContext ? safeCtx(ui.canvas) : null;
    if (!ctx || !lan.items) return;
    var accent = (cfg && cfg.accentColor) || '#F5C518';
    if (ctx.setTransform) ctx.setTransform(lanDpr, 0, 0, lanDpr, 0, 0);
    if (ctx.createLinearGradient) {
      var sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#0B1240'); sky.addColorStop(1, '#3A1D5C');
      ctx.fillStyle = sky;
    } else ctx.fillStyle = '#0B1240';
    ctx.fillRect(0, 0, W, H);
    lan.stars.forEach(function (st) {
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(lan.t * 1.5 + st.ph));
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#FFF6D5'; ctx.beginPath(); ctx.arc(300, 60, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0B1240'; ctx.beginPath(); ctx.arc(290, 54, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#120A2A';
    ctx.beginPath(); ctx.moveTo(0, H);
    [[0, 420], [40, 420], [40, 400], [90, 400], [90, 430], [140, 430], [140, 395], [170, 380], [200, 395], [200, 425], [260, 425], [260, 405], [310, 405], [310, 435], [360, 435], [360, H]].forEach(function (p) { ctx.lineTo(p[0], p[1]); });
    ctx.fill();
    ctx.fillStyle = '#FFD27A';
    [[58, 410], [110, 440], [220, 440], [280, 418], [180, 405]].forEach(function (p) { ctx.fillRect(p[0], p[1], 7, 9); });
    lan.items.forEach(function (l) { if (!l.open) lanOne(ctx, l, accent); });
    lan.items.forEach(function (l) { if (l.open) lanOne(ctx, l, accent); });
    lan.sparks.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (lan.hint && (lan.st === 'rise' || lan.st === 'pick') && lan.t < 2.6) flyText(ctx, lan.hint.text, 64, 22, accent);
  }

  // ── Pop & pick (phase 114) ── a bubble board with 6 product balls. Aim and shoot a ball; 3+ of a colour pop, and
  // anything left hanging drops. A product ball that pops or drops is picked. The seller's discounts are for 2, 4 and
  // all 6 products. The game ends when all are picked, the shots run out or the balls reach the line. Balls are drawn
  // once into small canvases (sprites) so every frame stays quick.
  var pop = { st: 'off', raf: null };
  var POP_N = 6;
  var POP_SHOTS = 30;
  var POP_R = 16;
  var POP_ROW = POP_R * Math.sqrt(3);
  var POP_TOP = 8;
  var POP_COLS = 11;
  var POP_MAXROW = 12;
  var POP_GUN = { x: 180, y: 446 };
  var POP_COLORS = ['#E5484D', '#3E63DD', '#30A46C', '#F5A524'];
  var popSprites = {};
  var popDpr = 1;
  function popLevels() {
    var p = (cfg && cfg.popPrizes) || { two: 5, four: 10, six: 15 };
    return [{ n: 2, p: Number(p.two) }, { n: 4, p: Number(p.four) }, { n: 6, p: Number(p.six) }];
  }
  function popEarned(n) { var p = 0; popLevels().forEach(function (l) { if (n >= l.n) p = l.p; }); return p; }
  function popCell(r, c) { return { x: POP_R + 4 + c * 2 * POP_R + (r % 2 ? POP_R : 0), y: POP_TOP + POP_R + r * POP_ROW }; }
  function popColsIn(r) { return r % 2 ? POP_COLS - 1 : POP_COLS; }
  function popNear(r, c) {
    var o = r % 2 ? [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]] : [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]];
    return o.map(function (d) { return [r + d[0], c + d[1]]; }).filter(function (p) { return p[0] >= 0 && p[0] <= POP_MAXROW && p[1] >= 0 && p[1] < popColsIn(p[0]); });
  }
  function showPop(errorText) {
    var c = card();
    heading(c, 'Pop &', 'pick');
    c.appendChild(el('p', '', 'Pop 3 or more of a colour. Pop the balls with the product to pick it.'));
    prizeChips(c);
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Play', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        popReset();
        popDraw();
        countdown(popGo);
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function popColorsLeft() {
    var seen = {};
    pop.grid.forEach(function (row) { row.forEach(function (b) { if (b) seen[b.c] = 1; }); });
    var k = Object.keys(seen).map(Number);
    return k.length ? k : [0];
  }
  function popPick() { var k = popColorsLeft(); return k[Math.floor(Math.random() * k.length)]; }
  function popReset() {
    popStop();
    var r;
    var c;
    pop.st = 'ready';
    pop.grid = [];
    for (r = 0; r <= POP_MAXROW; r++) {
      pop.grid[r] = [];
      for (c = 0; c < popColsIn(r); c++) pop.grid[r][c] = r < 7 ? { c: Math.floor(Math.random() * POP_COLORS.length) } : null;
    }
    // small same-colour clumps so pops come easily
    for (r = 0; r < 7; r++) for (c = 1; c < popColsIn(r); c++) if (Math.random() < 0.45) pop.grid[r][c].c = pop.grid[r][c - 1].c;
    var spots = [];
    for (r = 2; r < 7; r++) for (c = 1; c < popColsIn(r) - 1; c++) spots.push([r, c]);
    for (var i = 0; i < POP_N && spots.length; i++) {
      var sp = spots.splice(Math.floor(Math.random() * spots.length), 1)[0];
      pop.grid[sp[0]][sp[1]].p = true;
      spots = spots.filter(function (t) { return Math.abs(t[0] - sp[0]) + Math.abs(t[1] - sp[1]) > 2; });
    }
    pop.ang = Math.PI / 2;
    pop.aim = Math.PI / 2;
    pop.fly = null;
    pop.got = 0;
    pop.won = 0;
    pop.shots = POP_SHOTS;
    pop.pops = [];
    pop.bits = [];
    pop.falls = [];
    pop.lands = [];
    pop.flash = null;
    pop.down = false;
    pop.reload = 1;
    pop.why = '';
    pop.endAt = 0;
    pop.ball = popPick();
    pop.next = popPick();
    // sharp on phones: a bigger canvas, drawn at 360×480
    popDpr = Math.min(2, window.devicePixelRatio || 1);
    if (ui.canvas && ui.canvas.width !== W * popDpr) { ui.canvas.width = W * popDpr; ui.canvas.height = H * popDpr; popSprites = {}; }
    if (ui.score) ui.score.textContent = '0/' + POP_N;
    if (ui.time) ui.time.textContent = '0%';
    if (ui.shots) ui.shots.textContent = String(POP_SHOTS);
  }
  function popPoint(e) {
    var r = ui.canvas.getBoundingClientRect();
    if (!r.width) return null;
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }
  function popAimAt(p, now) {
    if (!p) return;
    var dy = POP_GUN.y - p.y;
    if (dy < 8) dy = 8;
    pop.aim = Math.max(0.17, Math.min(Math.PI - 0.17, Math.atan2(dy, p.x - POP_GUN.x)));
    if (now) pop.ang = pop.aim;
  }
  function popBind() {
    ui.canvas.addEventListener('pointermove', function (e) { if (pop.st === 'play') popAimAt(popPoint(e)); });
    ui.canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (pop.st !== 'play') return;
      var p = popPoint(e);
      if (p && Math.hypot(p.x - (POP_GUN.x + 58), p.y - POP_GUN.y) < 24) { popSwap(); return; }
      popAimAt(p);
      pop.down = true;
    });
    ui.canvas.addEventListener('pointerup', function (e) {
      if (pop.st !== 'play' || !pop.down) return;
      pop.down = false;
      popAimAt(popPoint(e), true);
      popShoot();
    });
  }
  function popSwap() {
    if (pop.fly || pop.st !== 'play') return;
    var t = pop.ball;
    pop.ball = pop.next;
    pop.next = t;
    pop.reload = 0.4;
  }
  function popShoot() {
    if (pop.st !== 'play' || pop.fly || pop.shots <= 0) return;
    pop.fly = { x: POP_GUN.x, y: POP_GUN.y, vx: Math.cos(pop.ang) * 560, vy: -Math.sin(pop.ang) * 560, c: pop.ball };
    pop.shots -= 1;
    if (ui.shots) ui.shots.textContent = String(pop.shots);
    pop.ball = pop.next;
    pop.next = popPick();
    pop.reload = 0;
  }
  function popGo() {
    pop.st = 'play';
    pop.last = 0;
    if (ui.canvas && ui.canvas.focus) { try { ui.canvas.focus(); } catch (e) {} }
    if (ui.live) ui.live.textContent = 'Go! Aim and shoot.';
    pop.raf = schedule(popFrame);
  }
  function popStop() {
    if (pop.raf != null) {
      if (window.cancelAnimationFrame) window.cancelAnimationFrame(pop.raf); else clearTimeout(pop.raf);
    }
    pop.raf = null;
    if (pop.st === 'play') pop.st = 'off';
  }
  function popSnap(f) {
    var best = null;
    var bd = 1e9;
    for (var r = 0; r <= POP_MAXROW; r++) {
      for (var c = 0; c < popColsIn(r); c++) {
        if (pop.grid[r][c]) continue;
        if (r > 0 && !popNear(r, c).some(function (p) { return pop.grid[p[0]][p[1]]; })) continue;
        var q = popCell(r, c);
        var d = Math.hypot(q.x - f.x, q.y - f.y);
        if (d < bd) { bd = d; best = [r, c]; }
      }
    }
    return best;
  }
  function popLand(now) {
    var f = pop.fly;
    pop.fly = null;
    var s = popSnap(f);
    if (!s) return;
    var r = s[0];
    var c = s[1];
    pop.grid[r][c] = { c: f.c };
    var tq = popCell(r, c);
    pop.lands.push({ r: r, c: c, fx: f.x - tq.x, fy: f.y - tq.y, t: now });
    var same = [[r, c]];
    var seen = {};
    var stack = [[r, c]];
    seen[r + ',' + c] = 1;
    while (stack.length) {
      var p = stack.pop();
      popNear(p[0], p[1]).forEach(function (n) {
        var k = n[0] + ',' + n[1];
        var b = pop.grid[n[0]][n[1]];
        if (!seen[k] && b && b.c === f.c) { seen[k] = 1; same.push(n); stack.push(n); }
      });
    }
    var gotNow = 0;
    if (same.length >= 3) {
      same.forEach(function (p, i) {
        var b = pop.grid[p[0]][p[1]];
        var q = popCell(p[0], p[1]);
        if (b.p) gotNow += 1;
        pop.pops.push({ x: q.x, y: q.y, c: POP_COLORS[b.c], p: b.p, t: now + i * 35 });
        for (var z = 0; z < 5; z++) {
          var a = Math.random() * 6.28;
          var v = 80 + Math.random() * 120;
          pop.bits.push({ x: q.x, y: q.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, c: POP_COLORS[b.c], life: 0.55 });
        }
        pop.grid[p[0]][p[1]] = null;
      });
      // anything no longer hanging from the top drops
      var hold = {};
      var st = [];
      for (var j = 0; j < popColsIn(0); j++) if (pop.grid[0][j]) { hold['0,' + j] = 1; st.push([0, j]); }
      while (st.length) {
        var p2 = st.pop();
        popNear(p2[0], p2[1]).forEach(function (n) {
          var k = n[0] + ',' + n[1];
          if (!hold[k] && pop.grid[n[0]][n[1]]) { hold[k] = 1; st.push(n); }
        });
      }
      for (var rr = 0; rr <= POP_MAXROW; rr++) {
        for (var cc = 0; cc < popColsIn(rr); cc++) {
          var b2 = pop.grid[rr][cc];
          if (b2 && !hold[rr + ',' + cc]) {
            var q2 = popCell(rr, cc);
            if (b2.p) gotNow += 1;
            pop.falls.push({ x: q2.x, y: q2.y, vy: -40 - Math.random() * 80, vx: (Math.random() - 0.5) * 90, c: POP_COLORS[b2.c], p: b2.p });
            pop.grid[rr][cc] = null;
          }
        }
      }
    }
    if (gotNow) {
      pop.got += gotNow;
      if (ui.score) ui.score.textContent = pop.got + '/' + POP_N;
      var w = popEarned(pop.got);
      if (w > pop.won) {
        pop.won = w;
        pop.flash = { text: w + '% OFF!', until: now + 1300 };
        if (ui.live) ui.live.textContent = pop.got + ' products picked: ' + w + '% off unlocked.';
      } else {
        pop.flash = { text: '+' + gotNow + ' product' + (gotNow > 1 ? 's' : ''), until: now + 900 };
      }
      if (ui.time) ui.time.textContent = pop.won + '%';
    }
    if (pop.got >= POP_N) return popOver('all', now);
    if (pop.grid[POP_MAXROW].some(Boolean) || pop.grid[POP_MAXROW - 1].some(Boolean)) return popOver('low', now);
    if (pop.shots <= 0) return popOver('shots', now);
  }
  function popOver(why, now) {
    pop.st = 'over';
    pop.why = why;
    pop.fly = null;
    pop.down = false;
    // all picked: the balls left drop away, so the board is clearly finished
    if (why === 'all') {
      for (var r = 0; r <= POP_MAXROW; r++) {
        for (var c = 0; c < popColsIn(r); c++) {
          var b = pop.grid[r][c];
          if (!b) continue;
          var q = popCell(r, c);
          pop.falls.push({ x: q.x, y: q.y, vy: -60 - Math.random() * 160, vx: (Math.random() - 0.5) * 140, c: POP_COLORS[b.c], p: b.p });
          pop.grid[r][c] = null;
        }
      }
    }
    pop.flash = { text: why === 'all' ? 'ALL PICKED!' : why === 'low' ? 'GAME OVER' : 'OUT OF SHOTS', until: now + 1500 };
    pop.endAt = now + (why === 'all' ? 1500 : 1100);
  }
  function popFrame(now) {
    if (!ui.back || (pop.st !== 'play' && pop.st !== 'over')) return;
    var dt = pop.last ? Math.min(0.04, Math.max(0, (now - pop.last) / 1000)) : 0.016;
    pop.last = now;
    if (pop.st === 'play' && pop.fly) {
      var f = pop.fly;
      for (var i = 0; i < 4 && pop.fly; i++) {
        f.x += (f.vx * dt) / 4;
        f.y += (f.vy * dt) / 4;
        if (f.x < POP_R + 4) { f.x = POP_R + 4; f.vx = -f.vx; }
        if (f.x > W - POP_R - 4) { f.x = W - POP_R - 4; f.vx = -f.vx; }
        var hit = f.y <= POP_TOP + POP_R;
        for (var r = 0; r <= POP_MAXROW && !hit; r++) {
          for (var c = 0; c < popColsIn(r); c++) {
            if (!pop.grid[r][c]) continue;
            var q = popCell(r, c);
            if (Math.hypot(q.x - f.x, q.y - f.y) < POP_R * 1.75) { hit = true; break; }
          }
        }
        if (hit) { popLand(now); break; }
      }
    }
    pop.falls.forEach(function (b) { b.vy += 900 * dt; b.y += b.vy * dt; b.x += (b.vx || 0) * dt; });
    pop.falls = pop.falls.filter(function (b) { return b.y < H + 30; });
    pop.bits.forEach(function (b) { b.vy += 500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; });
    pop.bits = pop.bits.filter(function (b) { return b.life > 0; });
    pop.pops = pop.pops.filter(function (p) { return now - p.t < 260; });
    pop.lands = pop.lands.filter(function (l) { return now - l.t < 120; });
    pop.ang += (pop.aim - pop.ang) * Math.min(1, dt * 22);
    pop.reload = Math.min(1, pop.reload + dt * 5);
    popDraw(now);
    if (pop.st === 'over' && now >= pop.endAt) {
      pop.raf = null;
      end(pop.got);
      return;
    }
    pop.raf = schedule(popFrame);
  }
  function popRawBall(ctx, x, y, col, prod, rad) {
    ctx.beginPath(); ctx.arc(x, y, rad - 1, 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#111'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x - rad * 0.35, y - rad * 0.35, rad * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill();
    if (prod) {
      ctx.beginPath(); ctx.arc(x, y, rad * 0.66, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = Math.round(rad * 0.95) + 'px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
      ctx.fillText(itemIcon(), x, y + 1);
    }
  }
  function popSprite(col, prod, rad) {
    var k = col + (prod ? 'p' : '') + rad;
    if (popSprites[k]) return popSprites[k];
    var sz = Math.ceil(rad * 2 + 4);
    var cv = document.createElement('canvas');
    cv.width = sz * popDpr;
    cv.height = sz * popDpr;
    var c = safeCtx(cv);
    if (!c) return null;
    c.setTransform(popDpr, 0, 0, popDpr, 0, 0);
    popRawBall(c, sz / 2, sz / 2, col, prod, rad);
    popSprites[k] = { cv: cv, sz: sz };
    return popSprites[k];
  }
  function popBall(ctx, x, y, col, prod, rad, scale) {
    rad = rad || POP_R;
    var sp = popSprite(col, !!prod, rad);
    if (!sp) return;
    var d = sp.sz * (scale || 1);
    try { ctx.drawImage(sp.cv, x - d / 2, y - d / 2, d, d); } catch (e) { /* no canvas support */ }
  }
  function popDraw(now) {
    var ctx = ui.canvas && ui.canvas.getContext ? safeCtx(ui.canvas) : null;
    if (!ctx || !pop.grid) return;
    var t = now || 0;
    var accent = (cfg && cfg.accentColor) || '#F5C518';
    if (ctx.setTransform) ctx.setTransform(popDpr, 0, 0, popDpr, 0, 0);
    ctx.fillStyle = '#1B2A6B';
    ctx.fillRect(0, 0, W, H);
    var ly = popCell(POP_MAXROW - 1, 0).y - POP_R;
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    if (ctx.setLineDash) ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(W, ly); ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    var lk = {};
    pop.lands.forEach(function (l) { lk[l.r + ',' + l.c] = l; });
    for (var r = 0; r <= POP_MAXROW; r++) {
      for (var k = 0; k < popColsIn(r); k++) {
        var b = pop.grid[r][k];
        if (!b) continue;
        var q = popCell(r, k);
        var l = lk[r + ',' + k];
        var ox = 0;
        var oy = 0;
        var sc = 1;
        if (l) {
          var u = Math.min(1, (t - l.t) / 120);
          var e = 1 - Math.pow(1 - u, 3);
          ox = l.fx * (1 - e); oy = l.fy * (1 - e); sc = 1 + 0.12 * Math.sin(u * Math.PI);
        }
        popBall(ctx, q.x + ox, q.y + oy, POP_COLORS[b.c], b.p, POP_R, sc);
      }
    }
    pop.pops.forEach(function (p) {
      var u = (t - p.t) / 260;
      if (u < 0) { popBall(ctx, p.x, p.y, p.c, p.p); return; }
      ctx.globalAlpha = Math.max(0, 1 - u);
      popBall(ctx, p.x, p.y, p.c, p.p, POP_R, 1 + u * 0.5);
      ctx.globalAlpha = 1;
    });
    pop.bits.forEach(function (b) {
      ctx.globalAlpha = Math.max(0, b.life / 0.55);
      ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.arc(b.x, b.y, 3.2, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    pop.falls.forEach(function (b) { popBall(ctx, b.x, b.y, b.c, b.p); });
    if (pop.st === 'play' && !pop.fly) {
      var x = POP_GUN.x;
      var y = POP_GUN.y;
      var vx = Math.cos(pop.ang);
      var vy = -Math.sin(pop.ang);
      var off = (t / 40) % 14;
      x += vx * off; y += vy * off;
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (var i = 0; i < 26; i++) {
        x += vx * 14; y += vy * 14;
        if (x < POP_R + 4 || x > W - POP_R - 4) vx = -vx;
        if (y < POP_TOP) break;
        ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (pop.fly) popBall(ctx, pop.fly.x, pop.fly.y, POP_COLORS[pop.fly.c], false);
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(POP_GUN.x, POP_GUN.y + 30, 40, Math.PI, 0); ctx.fill();
    if (pop.st !== 'over') {
      var e2 = 1 - Math.pow(1 - pop.reload, 3);
      popBall(ctx, POP_GUN.x + 58 * (1 - e2), POP_GUN.y + 6 * (1 - e2), POP_COLORS[pop.ball], false, POP_R, 0.7 + 0.3 * e2);
      popBall(ctx, POP_GUN.x + 58, POP_GUN.y + 6, POP_COLORS[pop.next], false, 11);
      ctx.fillStyle = '#fff';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SWAP', POP_GUN.x + 58, POP_GUN.y + 26);
    }
    if (pop.flash && t < pop.flash.until) flyText(ctx, pop.flash.text, 330, 26, accent);
  }

  // ── Deliver the order (phase 113) ── drive the truck up the road to the warehouse; dodge cars and bikes; grab stars
  // (just for fun) and gift boxes (a shield that saves one crash). The seller's discounts sit at the first stop, half way
  // and the warehouse; a crash keeps the last stop passed. Speeds match the server's time check (truckMaxProgress).
  var truck = { st: 'off', raf: null };
  var T_LANES = [100, 180, 260];
  var T_ROAD_L = 60;
  var T_ROAD_W = 240;
  var T_TRIP = 5200;
  var T_Y = 372;
  var T_COLS = ['#E5484D', '#3E63DD', '#30A46C', '#8E4EC6', '#F76B15'];
  function truckStops() {
    var p = (cfg && cfg.truckPrizes) || { first: 5, half: 10, warehouse: 15 };
    return [{ at: 0.25, name: 'First stop', p: Number(p.first) }, { at: 0.5, name: 'Half way', p: Number(p.half) }, { at: 1, name: 'Warehouse', p: Number(p.warehouse) }];
  }
  function truckEarned(fr) { var p = 0; truckStops().forEach(function (st) { if (fr >= st.at - 1e-9) p = st.p; }); return p; }
  function showTruck(errorText) {
    var c = card();
    heading(c, 'Deliver the', 'order');
    c.appendChild(el('p', '', 'Dodge cars and bikes. Grab ⭐ and 🎁. Reach the warehouse.'));
    prizeChips(c);
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Play', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        truckReset();
        truckDraw();
        countdown(truckGo);
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function truckReset() {
    truckStop();
    truck.st = 'ready';
    truck.lane = 1;
    truck.x = T_LANES[1];
    truck.dist = 0;
    truck.speed = 130;
    truck.cars = [];
    truck.items = [];
    truck.pops = [];
    truck.spawn = 1.2;
    truck.itemIn = 0.8;
    truck.scroll = 0;
    truck.won = 0;
    truck.flash = null;
    truck.wh = null;
    truck.lastLane = -1;
    truck.stars = 0;
    truck.shield = false;
    truck.crash = false;
    if (ui.score) ui.score.textContent = '0%';
    if (ui.time) ui.time.textContent = '0%';
    if (ui.stars) ui.stars.textContent = '0';
  }
  function truckSteer(d) { truck.lane = Math.max(0, Math.min(2, truck.lane + d)); }
  function truckBind() {
    function follow(e) {
      if (truck.st !== 'play') return;
      var r = ui.canvas.getBoundingClientRect();
      if (!r.width) return;
      var x = ((e.clientX - r.left) / r.width) * W;
      var best = 0;
      for (var i = 1; i < 3; i++) if (Math.abs(T_LANES[i] - x) < Math.abs(T_LANES[best] - x)) best = i;
      truck.lane = best;
    }
    ui.canvas.addEventListener('pointermove', follow);
    ui.canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); follow(e); });
  }
  function truckPad() {
    var pad = el('div', 'ccf-pw-pad');
    [['◀', -1, 'Move left'], ['▶', 1, 'Move right']].forEach(function (p) {
      var b = el('button', 'ccf-pw-padbtn', p[0]);
      b.type = 'button';
      b.setAttribute('aria-label', p[2]);
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); if (truck.st === 'play') truckSteer(p[1]); });
      pad.appendChild(b);
    });
    ui.stage.appendChild(pad);
  }
  function truckGo() {
    truck.st = 'play';
    truck.last = 0;
    if (ui.canvas && ui.canvas.focus) { try { ui.canvas.focus(); } catch (e) {} }
    if (ui.live) ui.live.textContent = 'Go! Steer the truck to the warehouse.';
    truck.raf = schedule(truckFrame);
  }
  function truckStop() {
    if (truck.raf != null) {
      if (window.cancelAnimationFrame) window.cancelAnimationFrame(truck.raf); else clearTimeout(truck.raf);
    }
    truck.raf = null;
    if (truck.st === 'play') truck.st = 'off';
  }
  function truckFrame(now) {
    if (!ui.back || truck.st !== 'play') return;
    var dt = truck.last ? Math.min(0.05, (now - truck.last) / 1000) : 0.016;
    truck.last = now;
    var fr = truck.dist / T_TRIP;
    truck.speed = Math.min(250, 130 + fr * 120);
    if (!truck.wh) truck.dist = Math.min(T_TRIP, truck.dist + truck.speed * dt);
    truck.scroll = (truck.scroll + truck.speed * dt) % 48;
    truck.x += (T_LANES[truck.lane] - truck.x) * Math.min(1, dt * 18);
    fr = truck.dist / T_TRIP;
    if (fr < 0.94) {
      truck.spawn -= dt;
      if (truck.spawn <= 0) {
        var lane;
        do { lane = Math.floor(Math.random() * 3); } while (lane === truck.lastLane && Math.random() < 0.6);
        truck.lastLane = lane;
        var bike = Math.random() < 0.35;
        truck.cars.push({ lane: lane, x: T_LANES[lane], y: -70, bike: bike, v: bike ? 70 : 110, col: T_COLS[Math.floor(Math.random() * T_COLS.length)] });
        truck.spawn = Math.max(0.8, 1.5 - fr * 0.6) + Math.random() * 0.4;
      }
      truck.itemIn -= dt;
      if (truck.itemIn <= 0) {
        var free = [0, 1, 2].filter(function (l) { return !truck.cars.some(function (k) { return k.lane === l && k.y < 140; }); });
        if (free.length) {
          var ln = free[Math.floor(Math.random() * free.length)];
          if (Math.random() < 0.18 && !truck.shield) truck.items.push({ kind: 'gift', lane: ln, y: -30 });
          else for (var q = 0; q < 3; q++) truck.items.push({ kind: 'star', lane: ln, y: -30 - q * 42 });
        }
        truck.itemIn = 1.1 + Math.random() * 0.8;
      }
    }
    truck.cars.forEach(function (k) { k.y += (truck.speed + k.v) * dt; });
    truck.cars = truck.cars.filter(function (k) { return k.y < H + 90; });
    truck.items.forEach(function (it) { it.y += truck.speed * dt; });
    truck.items = truck.items.filter(function (it) {
      if (Math.abs(T_LANES[it.lane] - truck.x) < 30 && Math.abs(it.y - (T_Y - 10)) < 46) {
        if (it.kind === 'star') {
          truck.stars += 1;
          if (ui.stars) ui.stars.textContent = String(truck.stars);
          truck.pops.push({ x: T_LANES[it.lane], y: it.y, t: '+1', until: now + 600 });
        } else {
          truck.shield = true;
          truck.flash = { text: 'SHIELD ON!', until: now + 1100 };
        }
        return false;
      }
      return it.y < H + 40;
    });
    truck.pops = truck.pops.filter(function (p) { p.y -= 60 * dt; return now < p.until; });
    for (var i = 0; i < truck.cars.length; i++) {
      var k = truck.cars[i];
      var kw = k.bike ? 14 : 34;
      var kh = k.bike ? 40 : 62;
      if (Math.abs(k.x - truck.x) < kw / 2 + 14 && Math.abs(k.y - T_Y) < kh / 2 + 30) {
        if (truck.shield) { truck.shield = false; truck.cars.splice(i, 1); truck.flash = { text: 'SAVED!', until: now + 1000 }; break; }
        return truckOver(false);
      }
    }
    var w = truckEarned(fr);
    if (w > truck.won) {
      truck.won = w;
      var st = truckStops().filter(function (x) { return x.p === w; })[0];
      truck.flash = { text: st.name + '! ' + w + '% OFF', until: now + 1300 };
      if (ui.live) ui.live.textContent = st.name + ': ' + w + '% off unlocked.';
    }
    if (ui.score) ui.score.textContent = Math.floor(fr * 100) + '%';
    if (ui.time) ui.time.textContent = truck.won + '%';
    if (fr >= 1) {
      if (!truck.wh) truck.wh = { y: -150 };
      truck.wh.y += truck.speed * dt;
      if (truck.wh.y + 120 >= T_Y - 10) return truckOver(true);
    }
    truckDraw(now);
    truck.raf = schedule(truckFrame);
  }
  function truckOver(arrived) {
    truckStop();
    truck.st = 'over';
    if (!arrived) truck.crash = true;
    var progress = arrived ? 100 : Math.min(99, Math.floor((truck.dist / T_TRIP) * 100));
    truckDraw();
    setTimeout(function () { if (ui.back) end(progress); }, arrived ? 250 : 650);
  }
  function truckVehicle(ctx, k) {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    if (k.bike) {
      ctx.fillStyle = '#111';
      flyRound(ctx, -4, -20, 8, 40, 4);
      ctx.fill();
      ctx.fillStyle = k.col;
      ctx.beginPath(); ctx.arc(0, 2, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 2, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      flyRound(ctx, -14, -27, 34, 62, 8); ctx.fill();
      ctx.fillStyle = k.col;
      flyRound(ctx, -17, -31, 34, 62, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#BFE6FF';
      flyRound(ctx, -12, 8, 24, 12, 3); ctx.fill(); ctx.stroke();
      flyRound(ctx, -12, -20, 24, 9, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFE58A';
      ctx.fillRect(-14, 27, 8, 4); ctx.fillRect(6, 27, 8, 4);
    }
    ctx.restore();
  }
  function truckTruck(ctx, x, y, accent) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    flyRound(ctx, -20, -38, 44, 86, 8); ctx.fill();
    ctx.fillStyle = accent;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    flyRound(ctx, -22, -10, 44, 56, 6); ctx.fill(); ctx.stroke();
    // the product rides in the cargo box
    if (photo) {
      ctx.restore();
      drawPhoto(ctx, x, y + 16, 26);
      ctx.save();
      ctx.translate(x, y);
    } else {
      ctx.fillStyle = '#fff';
      flyRound(ctx, -12, 2, 24, 24, 4); ctx.fill(); ctx.stroke();
      ctx.font = '16px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000';
      ctx.fillText(itemIcon(), 0, 14);
    }
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    ctx.fillStyle = '#fff';
    flyRound(ctx, -18, -42, 36, 30, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8FD3FF';
    flyRound(ctx, -13, -38, 26, 10, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FFE58A';
    ctx.fillRect(-15, -44, 8, 4); ctx.fillRect(7, -44, 8, 4);
    ctx.restore();
  }
  function truckDraw(now) {
    var ctx = ui.canvas && ui.canvas.getContext ? safeCtx(ui.canvas) : null;
    if (!ctx || !truck.cars) return;
    var accent = (cfg && cfg.accentColor) || '#F5C518';
    var fr = truck.dist / T_TRIP;
    var t = now || 0;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#7CC46B';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#4E9A41';
    for (var i = -1; i < 11; i++) {
      var yy = i * 48 + truck.scroll;
      ctx.beginPath(); ctx.arc(24, (yy % (H + 48)) - 24, 13, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(336, ((yy + 24) % (H + 48)) - 24, 13, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#4A4F57';
    ctx.fillRect(T_ROAD_L, 0, T_ROAD_W, H);
    ctx.fillStyle = '#fff';
    ctx.fillRect(T_ROAD_L, 0, 4, H);
    ctx.fillRect(T_ROAD_L + T_ROAD_W - 4, 0, 4, H);
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (var y = -48; y < H; y += 48) { ctx.fillRect(138, y + truck.scroll, 4, 26); ctx.fillRect(218, y + truck.scroll, 4, 26); }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    truckStops().forEach(function (st) {
      if (st.at >= 1) return;
      var ly = T_Y - 40 + (fr - st.at) * T_TRIP;
      if (ly < -30 || ly > H + 30) return;
      for (var x = T_ROAD_L; x < T_ROAD_L + T_ROAD_W; x += 16) { ctx.fillStyle = ((x - T_ROAD_L) / 16) % 2 ? '#111' : '#fff'; ctx.fillRect(x, ly, 16, 8); }
      ctx.fillStyle = accent;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      flyRound(ctx, W / 2 - 56, ly - 28, 112, 22, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = inkOn(accent);
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.fillText(st.name + ' · ' + st.p + '%', W / 2, ly - 17);
    });
    if (truck.wh) {
      var y0 = truck.wh.y;
      ctx.fillStyle = '#C9CED6';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.fillRect(T_ROAD_L - 30, y0, T_ROAD_W + 60, 120);
      ctx.strokeRect(T_ROAD_L - 30, y0, T_ROAD_W + 60, 120);
      ctx.fillStyle = '#E5484D';
      ctx.beginPath(); ctx.moveTo(T_ROAD_L - 40, y0); ctx.lineTo(W / 2, y0 - 36); ctx.lineTo(T_ROAD_L + T_ROAD_W + 40, y0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#6B7280';
      ctx.fillRect(T_LANES[0] - 30, y0 + 50, T_LANES[2] - T_LANES[0] + 60, 70);
      ctx.strokeRect(T_LANES[0] - 30, y0 + 50, T_LANES[2] - T_LANES[0] + 60, 70);
      ctx.fillStyle = '#111';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.fillText('WAREHOUSE', W / 2, y0 + 25);
    }
    truck.items.forEach(function (it) {
      var x = T_LANES[it.lane];
      ctx.fillStyle = '#000';
      if (it.kind === 'star') {
        ctx.font = '26px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        ctx.fillText('⭐', x, it.y + Math.sin(t / 150 + it.y) * 2);
      } else {
        ctx.fillStyle = accent;
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3;
        flyRound(ctx, x - 18, it.y - 18, 36, 36, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#000';
        ctx.font = '22px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        ctx.fillText('🎁', x, it.y + 1);
      }
    });
    truck.cars.forEach(function (k) { truckVehicle(ctx, k); });
    if (truck.shield) {
      ctx.strokeStyle = 'rgba(120,200,255,.95)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(truck.x, T_Y + 2, 34, 56, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(120,200,255,.18)';
      ctx.fill();
    }
    truckTruck(ctx, truck.x, T_Y, accent);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (truck.crash) {
      ctx.fillStyle = '#000';
      ctx.font = '40px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.fillText('💥', truck.x, T_Y - 46);
    }
    truck.pops.forEach(function (p) {
      ctx.font = '900 18px system-ui, sans-serif';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#111';
      ctx.strokeText(p.t, p.x, p.y);
      ctx.fillStyle = '#FFE58A';
      ctx.fillText(p.t, p.x, p.y);
    });
    // progress line on the right with a dot per stop
    var bx = W - 14;
    var top = 18;
    var bot = H - 18;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    flyRound(ctx, bx - 5, top, 10, bot - top, 5); ctx.fill();
    if (fr > 0) { ctx.fillStyle = accent; flyRound(ctx, bx - 5, bot - (bot - top) * fr, 10, Math.max(10, (bot - top) * fr), 5); ctx.fill(); }
    truckStops().forEach(function (st) {
      var sy = bot - (bot - top) * st.at;
      ctx.fillStyle = fr >= st.at ? accent : '#fff';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx, sy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
    if (truck.st === 'play' && truck.flash && t < truck.flash.until) flyText(ctx, truck.flash.text, 120, 24, accent);
  }

  // ── Fly the bag (phase 99) ── tap to keep the bag flying through the gaps; each gap counts; more gaps, more off.
  var fly = { st: 'off', raf: null };
  var FLY_X = 95;
  var POST_W = 58;
  var FLOOR = 30;
  function flyLevels() {
    var l = (cfg && cfg.flyPrizes && cfg.flyPrizes.length ? cfg.flyPrizes : [{ gaps: 5, percent: 5 }]).slice();
    return l.sort(function (a, b) { return a.gaps - b.gaps; });
  }
  function flyTop() { var l = flyLevels(); return l[l.length - 1].gaps; }
  function flyWon(n) { var p = 0; flyLevels().forEach(function (l) { if (n >= l.gaps) p = Math.max(p, l.percent); }); return p; }
  function flyNextLevel(n) { var l = flyLevels(); for (var i = 0; i < l.length; i++) if (n < l[i].gaps) return l[i]; return null; }
  /** Starts gentle and gets a little harder with every gap (the server's time check assumes these speeds). */
  function flyTune() {
    var k = Math.min(fly.gaps || 0, 20);
    return { sp: 1.5 + k * 0.06, gap: Math.max(150, 215 - k * 3.2), dist: Math.max(200, 260 - k * 3), step: 60 + k * 5, g: 0.19 + k * 0.004, flap: -4.4 - k * 0.05 };
  }
  function showFly(errorText) {
    var c = card();
    heading(c, 'Fly the', 'bag');
    c.appendChild(el('p', '', 'Tap to fly. More gaps, more off.'));
    prizeChips(c);
    var err = el('p', 'ccf-pw-err', errorText || '');
    var b = button(c, 'Play', function () {
      b.disabled = true;
      err.textContent = '';
      post('/start', { sessionId: sessionId() }).then(function (j) {
        round = { id: j.roundId, playsLeft: j.playsLeft };
        flyReset();
        flyDraw();
        countdown(flyWait);
      }).catch(function (e) {
        b.disabled = false;
        err.textContent = e.message;
      });
    });
    c.appendChild(err);
    if (design) c.appendChild(el('p', '', 'Preview in the theme editor.'));
  }
  function flyReset() {
    flyStop();
    fly.st = 'ready';
    fly.gaps = 0;
    fly.y = H / 2 - 10;
    fly.v = 0;
    fly.bob = 0;
    fly.posts = [];
    fly.flash = null;
    var t = flyTune();
    flySpawn(W + 60, (H - FLOOR - t.gap) / 2);
    flySpawn(W + 60 + t.dist);
    if (ui.score) ui.score.textContent = '0';
    if (ui.time) ui.time.textContent = '0%';
  }
  function flySpawn(x, top) {
    var t = flyTune();
    var prev = fly.posts.length ? fly.posts[fly.posts.length - 1].top : (H - FLOOR - t.gap) / 2;
    if (top == null) top = prev + (Math.random() * 2 - 1) * t.step;
    top = Math.max(50, Math.min(H - FLOOR - t.gap - 40, top));
    fly.posts.push({ x: x, top: top, gap: t.gap, done: false });
  }
  function flyBind() {
    ui.canvas.addEventListener('pointerdown', function (e) { if (fly.st === 'wait' || fly.st === 'play') { e.preventDefault(); flyFlap(); } });
  }
  function flyWait() {
    fly.st = 'wait';
    fly.last = 0;
    if (ui.canvas && ui.canvas.focus) { try { ui.canvas.focus(); } catch (e) {} }
    if (ui.live) ui.live.textContent = 'Tap to fly.';
    fly.raf = schedule(flyFrame);
  }
  function flyFlap() {
    if (fly.st === 'wait') fly.st = 'play';
    if (fly.st === 'play') fly.v = flyTune().flap;
  }
  function flyStop() {
    if (fly.raf != null) {
      if (window.cancelAnimationFrame) window.cancelAnimationFrame(fly.raf); else clearTimeout(fly.raf);
    }
    fly.raf = null;
    if (fly.st === 'wait' || fly.st === 'play') fly.st = 'off';
  }
  function flyFrame(now) {
    if (!ui.back || (fly.st !== 'wait' && fly.st !== 'play')) return;
    var k = fly.last ? Math.min(3, (now - fly.last) / 16.67) : 1;
    fly.last = now;
    if (fly.st === 'wait') {
      fly.bob += 0.08 * k;
      fly.y = H / 2 - 10 + Math.sin(fly.bob) * 6;
      flyDraw();
      fly.raf = schedule(flyFrame);
      return;
    }
    var t = flyTune();
    fly.v = Math.min(fly.v + t.g * k, 6.5);
    fly.y += fly.v * k;
    for (var i = 0; i < fly.posts.length; i++) fly.posts[i].x -= t.sp * k;
    if (fly.posts[0].x < -80) { fly.posts.shift(); flySpawn(fly.posts[fly.posts.length - 1].x + t.dist); }
    for (var j = 0; j < fly.posts.length; j++) {
      var p = fly.posts[j];
      if (!p.done && p.x + POST_W < FLY_X - 14) {
        p.done = true;
        var before = flyWon(fly.gaps);
        fly.gaps += 1;
        var won = flyWon(fly.gaps);
        if (ui.score) ui.score.textContent = String(fly.gaps);
        if (ui.time) ui.time.textContent = won + '%';
        if (won > before) { fly.flash = { text: won + '% OFF!', until: now + 1100 }; if (ui.live) ui.live.textContent = won + '% off unlocked.'; }
      }
      if (FLY_X + 12 > p.x && FLY_X - 12 < p.x + POST_W && (fly.y - 40 < p.top || fly.y + 18 > p.top + p.gap)) return flyOver();
    }
    if (fly.y > H - FLOOR - 16) return flyOver();
    if (fly.y < 46) { fly.y = 46; fly.v = 0; }
    if (fly.gaps >= flyTop()) return flyOver();
    flyDraw(now);
    fly.raf = schedule(flyFrame);
  }
  function flyOver() {
    flyStop();
    fly.st = 'over';
    end(fly.gaps);
  }
  function flyRound(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function flyPost(ctx, x, y, h, cap, accent) {
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(x + 4, y + 4, POST_W, h);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, POST_W, h);
    ctx.strokeRect(x, y, POST_W, h);
    ctx.fillStyle = accent;
    flyRound(ctx, x - 6, cap, POST_W + 12, 16, 4);
    ctx.fill();
    ctx.stroke();
  }
  function flyText(ctx, text, y, size, fill) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + size + 'px system-ui, sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#111';
    ctx.strokeText(text, W / 2, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, W / 2, y);
  }
  function flyDraw(now) {
    var ctx = ui.canvas && ui.canvas.getContext ? safeCtx(ui.canvas) : null;
    if (!ctx || !fly.posts) return;
    var accent = (cfg && cfg.accentColor) || '#F5C518';
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#8FB3FF';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    [[60, 70], [230, 120], [150, 200]].forEach(function (q) { ctx.beginPath(); ctx.ellipse(q[0], q[1], 34, 12, 0, 0, Math.PI * 2); ctx.fill(); });
    fly.posts.forEach(function (p) {
      flyPost(ctx, p.x, -4, p.top + 4, p.top - 16, accent);
      flyPost(ctx, p.x, p.top + p.gap, H - FLOOR - (p.top + p.gap), p.top + p.gap, accent);
    });
    ctx.fillStyle = '#111';
    ctx.fillRect(0, H - FLOOR, W, FLOOR);
    // the bag on its balloon
    var tilt = fly.st === 'play' ? Math.max(-0.3, Math.min(0.35, fly.v / 14)) : 0;
    ctx.save();
    ctx.translate(FLY_X, fly.y);
    ctx.rotate(tilt);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -22); ctx.stroke();
    ctx.fillStyle = '#FF6B6B';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -34, 13, 15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.ellipse(-5, -39, 3, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = accent;
    flyRound(ctx, -16, -6, 32, 28, 5);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, -4, 7, Math.PI, 0); ctx.stroke();
    ctx.restore();
    if (fly.st === 'wait') flyText(ctx, 'TAP TO FLY', H / 2 + 70, 22, '#fff');
    if (fly.st === 'play') {
      var next = flyNextLevel(fly.gaps);
      if (next) {
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff';
        ctx.fillText('Next: ' + next.percent + '% at ' + next.gaps + ' gaps', W / 2, H - FLOOR / 2);
      }
      if (fly.flash && now && now < fly.flash.until) flyText(ctx, fly.flash.text, 140, 28, accent);
    }
  }

  // ── Admin preview: answers the server would give, made up locally (same prize rules) ──
  function demoLevel(score) {
    var pct = 0;
    (cfg.prizes || []).forEach(function (p) { if (score >= p.minScore && p.percent > pct) pct = p.percent; });
    return pct;
  }
  function demoLuck() {
    var list = (cfg.prizes || []).map(function (p) { return p.percent; }).sort(function (a, b) { return a - b; });
    if (!list.length) return 0;
    var w = list.length === 1 ? [100] : list.length === 2 ? [70, 30] : [60, 30, 10];
    var r = Math.random() * w.reduce(function (a, b) { return a + b; }, 0);
    for (var i = 0; i < list.length; i++) { r -= w[i] || 0; if (r < 0) return list[i]; }
    return list[list.length - 1];
  }
  function demoReply(path, body) {
    var hex = '';
    for (var i = 0; i < 32; i++) hex += Math.floor(Math.random() * 16).toString(16);
    if (path === '/start' && cfg.game === 'cards') {
      // Preview: plan the shuffle like the server does.
      var tbl = { easy: [5, 520], normal: [7, 400], hard: [10, 290] };
      var lvl = tbl[body && body.level] ? body.level : 'normal';
      demoLayout = ['product', 'small', 'none'];
      var sw = [];
      for (var k = 0; k < tbl[lvl][0]; k++) {
        var x = Math.floor(Math.random() * 3);
        var y = (x + 1 + Math.floor(Math.random() * 2)) % 3;
        sw.push([x, y]);
        var t = demoLayout[x]; demoLayout[x] = demoLayout[y]; demoLayout[y] = t;
      }
      return Promise.resolve({ ok: true, roundId: hex, game: 'cards', level: lvl, swaps: sw, ms: tbl[lvl][1], showMs: 1800, duration: 0, playsLeft: 9 });
    }
    if (path === '/finish' && cfg.game === 'cards') {
      var cardId = demoLayout[Number(body && body.pick)] || 'none';
      var lvl2 = (round && round.level) || 'normal';
      var pc = cardId === 'product' ? levelInfo(lvl2).percent : cardId === 'small' ? (cfg.cardSmall || 0) : 0;
      return Promise.resolve({ ok: true, score: 0, percent: pc, card: cardId, layout: demoLayout.slice() });
    }
    if (path === '/start') {
      demoStart = Date.now();
      return Promise.resolve({ ok: true, roundId: hex, game: cfg.game || 'catch', duration: cfg.duration, playsLeft: 9 });
    }
    if (path === '/finish' && cfg.game === 'pop') {
      var picked = Math.min(POP_N, Math.max(0, Math.floor(Number(body && body.score) || 0)));
      return Promise.resolve({ ok: true, score: picked, percent: popEarned(picked) });
    }
    if (path === '/finish' && cfg.game === 'truck') {
      var prog = Math.min(100, Math.max(0, Math.floor(Number(body && body.score) || 0)));
      return Promise.resolve({ ok: true, score: prog, percent: truckEarned(prog / 100) });
    }
    if (path === '/finish' && cfg.game === 'fly') {
      var gaps = Math.min(flyTop(), Math.max(0, Math.floor(Number(body && body.score) || 0)));
      return Promise.resolve({ ok: true, score: gaps, percent: flyWon(gaps) });
    }
    if (path === '/finish') {
      var luck = cfg.game === 'wheel' || cfg.game === 'scratch' || cfg.game === 'gift' || cfg.game === 'lantern';
      var score = luck ? 0 : Math.min(600, Math.max(0, Math.floor(Number(body && body.score) || 0)));
      return Promise.resolve({ ok: true, score: score, percent: luck ? demoLuck() : demoLevel(score) });
    }
    if (path === '/claim') {
      return Promise.resolve({ ok: true, code: 'DEMO-' + hex.slice(0, 8).toUpperCase(), percent: round ? round.percent : 0, reused: false, demo: true });
    }
    return Promise.reject(new Error('Not in the preview'));
  }

  // ── boot ──
  function boot() {
    if (demo) {
      try { cfg = JSON.parse(root.getAttribute('data-demo-config') || '{}'); } catch (e) { cfg = {}; }
      cfg.enabled = true;
      cfg.prizes = cfg.prizes && cfg.prizes.length ? cfg.prizes : [{ minScore: 150, percent: 5 }];
      cfg.topPercent = Math.max.apply(null, cfg.prizes.map(function (p) { return p.percent; }));
      cfg.duration = cfg.game === 'wheel' || cfg.game === 'scratch' || cfg.game === 'gift' || cfg.game === 'cards' ? 0 : cfg.game === 'tap' ? 20 : 30;
      if (cfg.game === 'cards') {
        var cl = cfg.cardLevels || { easy: 5, normal: 10, hard: 15 };
        cfg.levels = { easy: { percent: cl.easy, swaps: 5 }, normal: { percent: cl.normal, swaps: 7 }, hard: { percent: cl.hard, swaps: 10 } };
        cfg.cardSmall = cfg.cardSmall || 3;
        cfg.topPercent = cl.hard;
      }
      if (cfg.game === 'fly') {
        cfg.flyPrizes = cfg.flyPrizes && cfg.flyPrizes.length ? cfg.flyPrizes : [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }, { gaps: 15, percent: 15 }, { gaps: 20, percent: 20 }];
        cfg.topPercent = Math.max.apply(null, cfg.flyPrizes.map(function (p) { return p.percent; }));
        cfg.duration = 0;
      }
      if (cfg.game === 'pop') {
        cfg.popPrizes = cfg.popPrizes || { two: 5, four: 10, six: 15 };
        cfg.topPercent = Number(cfg.popPrizes.six);
        cfg.duration = 0;
      }
      if (cfg.game === 'truck') {
        cfg.truckPrizes = cfg.truckPrizes || { first: 5, half: 10, warehouse: 15 };
        cfg.topPercent = Number(cfg.truckPrizes.warehouse);
        cfg.duration = 0;
      }
      cfg.codeDays = cfg.codeDays || 7;
      renderStrip();
      loadPhoto();
      if (root.getAttribute('data-demo-open') === '1') open();
      return;
    }
    fetch(PROXY + '/config' + q(), { headers: { Accept: 'application/json', 'ngrok-skip-browser-warning': TUNNEL_HDR['ngrok-skip-browser-warning'] } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.enabled) {
          cfg = j;
        } else if (design) {
          cfg = { enabled: false, item: 'tee', title: 'Play & win extra off', buttonText: 'Play', accentColor: '#F5C518', prizes: [{ minScore: 150, percent: 5 }, { minScore: 250, percent: 7 }, { minScore: 350, percent: 10 }], topPercent: 10, duration: 30, codeDays: 7 };
        } else {
          return;
        }
        renderStrip();
        loadPhoto();
      })
      .catch(function () { /* the strip simply does not show */ });
  }

  window.__ccfGame = {
    open: function () { open(); },
    close: function () { close(); },
    end: function (score) { end(score); },
    game: game,
    state: function () { return { cfg: cfg, round: round, open: !!ui.back }; },
    fly: fly,
    truck: truck,
    pop: pop,
    lantern: lan,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
