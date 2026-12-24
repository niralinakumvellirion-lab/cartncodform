/* ShopiReachBoost — Sticky add to cart (Phase 95). Loaded by the app embed on product pages only. */
/* CCF-STICKY-CORE START — shared by the storefront (extensions/cartncodform-embed/assets/ccf-sticky-atc.js)
 * and the admin live preview. Keep both copies identical: __tests__/stickyCartCore.test.js checks it.
 * Plain ES5, no dependencies. */
var CCF_STICKY_CORE = (function () {
  var HEX = /^#[0-9a-fA-F]{6}$/;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Black or white text, whichever reads better on the colour.
  function readable(hex) {
    if (!HEX.test(hex || '')) return '#FFFFFF';
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    var l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return l > 0.6 ? '#111111' : '#FFFFFF';
  }

  // A shade of the colour: amt > 0 lighter, < 0 darker.
  function shade(hex, amt) {
    if (!HEX.test(hex || '')) return hex;
    var n = parseInt(hex.slice(1), 16);
    var f = function (c) {
      var v = amt > 0 ? c + (255 - c) * amt : c * (1 + amt);
      return Math.max(0, Math.min(255, Math.round(v)));
    };
    var out = (f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255);
    return '#' + ('000000' + out.toString(16)).slice(-6).toUpperCase();
  }

  /** The colours the bar uses: the store's own button colour in 'theme' mode, else the seller's. */
  function colors(s, themeColor) {
    var c = s.colorMode === 'theme' && HEX.test(themeColor || '') ? themeColor : (HEX.test(s.buttonColor || '') ? s.buttonColor : '#111111');
    var t = s.colorMode === 'theme' ? readable(c) : (HEX.test(s.buttonTextColor || '') ? s.buttonTextColor : readable(c));
    var c2 = HEX.test(s.gradientTo || '') && s.colorMode !== 'theme' ? s.gradientTo : shade(c, c === '#111111' || readable(c) === '#FFFFFF' ? 0.35 : -0.25);
    return { c: c, t: t, c2: c2, dark: shade(c, -0.35) };
  }

  var SHINE = { slow: '4.5s', normal: '3s', fast: '1.8s' };

  /** All CSS for the bar, scoped under .ccfsa. */
  function css(s, themeColor) {
    var k = colors(s, themeColor);
    var every = (Number(s.attentionEvery) || 6) + 's';
    return [
      '.ccfsa{--c:' + k.c + ';--t:' + k.t + ';--c2:' + k.c2 + ';--d:' + k.dark + ';position:fixed;left:0;right:0;z-index:2147482000;box-sizing:border-box;font-family:inherit;line-height:1.3;color:#111;transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .3s}',
      '.ccfsa *,.ccfsa *::before,.ccfsa *::after{box-sizing:border-box}',
      '.ccfsa--bottom{bottom:0;padding-bottom:env(safe-area-inset-bottom,0)}',
      '.ccfsa--top{top:0}',
      '.ccfsa--slide.ccfsa--bottom{transform:translateY(110%)}',
      '.ccfsa--slide.ccfsa--top{transform:translateY(-110%)}',
      '.ccfsa--fade{opacity:0;pointer-events:none}',
      '.ccfsa.is-on{transform:none;opacity:1;pointer-events:auto}',
      // Bar backgrounds
      '.ccfsa--light{background:#fff;box-shadow:0 -6px 24px rgba(0,0,0,.10);border-top:1px solid rgba(0,0,0,.06)}',
      '.ccfsa--top.ccfsa--light{box-shadow:0 6px 24px rgba(0,0,0,.10);border-top:0;border-bottom:1px solid rgba(0,0,0,.06)}',
      '.ccfsa--dark{background:#121212;color:#fff;box-shadow:0 -6px 24px rgba(0,0,0,.25)}',
      '.ccfsa--glass{background:rgba(255,255,255,.78);-webkit-backdrop-filter:saturate(180%) blur(14px);backdrop-filter:saturate(180%) blur(14px);box-shadow:0 -6px 24px rgba(0,0,0,.08);border-top:1px solid rgba(255,255,255,.6)}',
      '.ccfsa--tint{background:#fff;background:color-mix(in srgb,var(--c) 9%,#fff);box-shadow:0 -6px 24px rgba(0,0,0,.08)}',
      // Layout
      '.ccfsa-in{display:flex;align-items:center;gap:14px;max-width:1200px;margin:0 auto;padding:10px 20px}',
      '.ccfsa-img{width:52px;height:52px;border-radius:10px;object-fit:cover;flex-shrink:0;background:#f2f2f2}',
      '.ccfsa-info{flex:1;min-width:0}',
      '.ccfsa-title{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ccfsa-price{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px;font-size:15px;margin-top:2px}',
      '.ccfsa-price b{font-weight:800}',
      '.ccfsa-price s{opacity:.55;font-size:13px}',
      '.ccfsa-save{font-size:11px;font-weight:800;color:#fff;background:#D72C0D;border-radius:999px;padding:2px 8px;letter-spacing:.02em}',
      '.ccfsa-sub{font-size:12px;opacity:.75;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ccfsa-var{height:44px;max-width:200px;border:1px solid rgba(0,0,0,.18);border-radius:10px;padding:0 10px;font:inherit;font-size:14px;background:#fff;color:#111}',
      '.ccfsa-qty{display:flex;align-items:center;height:44px;border:1px solid rgba(0,0,0,.18);border-radius:10px;overflow:hidden;background:#fff;color:#111}',
      '.ccfsa-qty button{width:36px;height:100%;border:0;background:transparent;font-size:18px;cursor:pointer;color:inherit}',
      '.ccfsa-qty span{min-width:28px;text-align:center;font-weight:700;font-size:15px}',
      // Button
      '.ccfsa-btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;min-width:200px;padding:0 26px;border:0;font:inherit;font-size:16px;font-weight:800;letter-spacing:.01em;cursor:pointer;white-space:nowrap;-webkit-tap-highlight-color:transparent;transition:transform .15s,box-shadow .2s,filter .2s}',
      '.ccfsa-btn:hover{filter:brightness(1.07)}',
      '.ccfsa-btn:focus-visible{outline:3px solid var(--c);outline-offset:3px}',
      '.ccfsa-btn[disabled]{opacity:.5;cursor:not-allowed;filter:grayscale(.4);animation:none}',
      '.ccfsa-btn svg{width:18px;height:18px;flex-shrink:0}',
      '.ccfsa-btn span{position:relative;z-index:1}',
      '.ccfsa-s--pill{border-radius:999px}.ccfsa-s--rounded{border-radius:12px}.ccfsa-s--square{border-radius:3px}',
      '.ccfsa-b--solid{background:var(--c);color:var(--t)}',
      '.ccfsa-b--gradient{background:linear-gradient(135deg,var(--c) 0%,var(--c2) 100%);color:var(--t);background-size:160% 160%}',
      '.ccfsa-b--glow{background:var(--c);color:var(--t);box-shadow:0 8px 24px -4px var(--c),0 0 0 1px rgba(255,255,255,.08) inset}',
      '.ccfsa-b--raised{background:var(--c);color:var(--t);box-shadow:0 5px 0 var(--d),0 10px 18px -6px rgba(0,0,0,.35);transform:translateY(-2px)}',
      '.ccfsa-b--raised:active{transform:translateY(3px);box-shadow:0 1px 0 var(--d)}',
      '.ccfsa-b--outline{background:transparent;color:var(--c);box-shadow:inset 0 0 0 2px var(--c)}',
      '.ccfsa--dark .ccfsa-b--outline{color:#fff;box-shadow:inset 0 0 0 2px #fff}',
      // Shine: a light sweep across the button
      '.ccfsa-fx-shine::after{content:"";position:absolute;top:-10%;bottom:-10%;left:-60%;width:40%;background:linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.55) 50%,rgba(255,255,255,0) 100%);transform:skewX(-20deg);animation:ccfsa-shine ' + (SHINE[s.shineSpeed] || '3s') + ' ease-in-out infinite;pointer-events:none}',
      '@keyframes ccfsa-shine{0%{left:-60%}55%,100%{left:130%}}',
      // Attention moves, repeated every few seconds
      '.ccfsa-fx-pulse{animation:ccfsa-pulse 2s ease-out infinite}',
      '@keyframes ccfsa-pulse{0%{box-shadow:0 0 0 0 var(--c)}70%{box-shadow:0 0 0 14px rgba(0,0,0,0)}100%{box-shadow:0 0 0 0 rgba(0,0,0,0)}}',
      '.ccfsa-fx-shake{animation:ccfsa-shake ' + every + ' ease-in-out infinite}',
      '@keyframes ccfsa-shake{0%,86%,100%{transform:translateX(0)}88%,92%,96%{transform:translateX(-5px) rotate(-1deg)}90%,94%,98%{transform:translateX(5px) rotate(1deg)}}',
      '.ccfsa-fx-bounce{animation:ccfsa-bounce ' + every + ' ease-in-out infinite}',
      '@keyframes ccfsa-bounce{0%,84%,100%{transform:translateY(0)}88%{transform:translateY(-8px)}92%{transform:translateY(0)}95%{transform:translateY(-4px)}}',
      '.ccfsa-fx-heartbeat{animation:ccfsa-beat ' + every + ' ease-in-out infinite}',
      '@keyframes ccfsa-beat{0%,78%,100%{transform:scale(1)}82%{transform:scale(1.07)}86%{transform:scale(1)}90%{transform:scale(1.07)}94%{transform:scale(1)}}',
      // Mobile
      '.ccfsa--m .ccfsa-in{gap:10px;padding:10px 12px}',
      '.ccfsa--m .ccfsa-img{width:44px;height:44px;border-radius:8px}',
      '.ccfsa--m .ccfsa-title{font-size:13px}',
      '.ccfsa--m .ccfsa-price{font-size:14px}',
      '.ccfsa--m .ccfsa-btn{min-width:0;flex-shrink:0;padding:0 18px;font-size:15px}',
      '.ccfsa--m.ccfsa--mbutton .ccfsa-btn{flex:1;width:100%}',
      '@media (prefers-reduced-motion:reduce){.ccfsa,.ccfsa *,.ccfsa *::after{animation:none!important;transition:none!important}}',
    ].join('');
  }

  var CART_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6h15l-1.5 9h-12z"/><path d="M6 6 5 3H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg>';

  /** Class names for the button (style, shape, effects). */
  function buttonClass(s) {
    var c = 'ccfsa-btn ccfsa-b--' + (s.buttonStyle || 'solid') + ' ccfsa-s--' + (s.buttonShape || 'pill');
    if (s.shine) c += ' ccfsa-fx-shine';
    if (s.attention && s.attention !== 'none') c += ' ccfsa-fx-' + s.attention;
    return c;
  }

  /**
   * Markup of the bar.
   * p: { title, image, price, compare, available, variants: [{ id, title, available }], variantId, qty }
   *    prices are already-formatted strings; saving is { percent, amount } (amount formatted) or null.
   * o: { mobile: bool, on: bool }
   */
  function html(s, p, o) {
    o = o || {};
    var mobile = !!o.mobile;
    var onlyButton = mobile && s.mobileLayout === 'button';
    var pos = mobile ? 'bottom' : (s.desktopPosition === 'top' ? 'top' : 'bottom');
    var cls = 'ccfsa ccfsa--' + (s.barTheme || 'light') + ' ccfsa--' + pos + ' ccfsa--' + (s.appear === 'fade' ? 'fade' : 'slide') +
      (mobile ? ' ccfsa--m' : '') + (onlyButton ? ' ccfsa--mbutton' : '') + (o.on ? ' is-on' : '');
    var out = '<div class="' + cls + '" role="region" aria-label="Quick add to cart"><div class="ccfsa-in">';
    if (!onlyButton) {
      if (s.showImage && p.image) out += '<img class="ccfsa-img" src="' + esc(p.image) + '" alt="" width="52" height="52" loading="lazy">';
      out += '<div class="ccfsa-info">';
      if (s.showTitle) out += '<div class="ccfsa-title">' + esc(p.title) + '</div>';
      if (s.showPrice) {
        out += '<div class="ccfsa-price"><b>' + esc(p.price) + '</b>';
        if (s.showComparePrice && p.compare) out += '<s>' + esc(p.compare) + '</s>';
        if (s.showSavings && p.saving) {
          out += '<span class="ccfsa-save">' + esc(s.savingsFormat === 'amount' ? 'Save ' + p.saving.amount : 'Save ' + p.saving.percent + '%') + '</span>';
        }
        out += '</div>';
      }
      if (s.subtext && !mobile) out += '<div class="ccfsa-sub">' + esc(s.subtext) + '</div>';
      out += '</div>';
      if (!mobile && s.showVariant && p.variants && p.variants.length > 1) {
        out += '<select class="ccfsa-var" aria-label="Choose an option" data-ccfsa-var>';
        for (var i = 0; i < p.variants.length; i++) {
          var v = p.variants[i];
          out += '<option value="' + esc(v.id) + '"' + (String(v.id) === String(p.variantId) ? ' selected' : '') + (v.available ? '' : ' disabled') + '>' +
            esc(v.title) + (v.available ? '' : ' — sold out') + '</option>';
        }
        out += '</select>';
      }
      if (!mobile && s.showQuantity) {
        out += '<div class="ccfsa-qty"><button type="button" data-ccfsa-q="-1" aria-label="Fewer">−</button><span data-ccfsa-qn aria-live="polite">' + (p.qty || 1) + '</span><button type="button" data-ccfsa-q="1" aria-label="More">+</button></div>';
      }
    }
    var label = p.available === false ? s.soldOutText : s.buttonText;
    if (onlyButton && p.available !== false && s.showPrice) label += ' · ' + p.price;
    out += '<button type="button" class="' + buttonClass(s) + '" data-ccfsa-add' + (p.available === false ? ' disabled' : '') + '>' +
      (s.showIcon && p.available !== false ? CART_ICON : '') + '<span>' + esc(label) + '</span></button>';
    out += '</div></div>';
    return out;
  }

  /** "Save" figures from minor-unit prices: { percent, amountMinor } or null. */
  function saving(priceMinor, compareMinor) {
    if (!(compareMinor > priceMinor) || !(priceMinor >= 0)) return null;
    return { percent: Math.round(((compareMinor - priceMinor) / compareMinor) * 100), amountMinor: compareMinor - priceMinor };
  }

  return { css: css, html: html, colors: colors, readable: readable, shade: shade, saving: saving, buttonClass: buttonClass, esc: esc };
})();
/* CCF-STICKY-CORE END */

/* ── Storefront runtime (Phase 95) ───────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.__ccfSticky) return;
  window.__ccfSticky = true;

  var root = document.getElementById('ccf-sticky-root');
  if (!root) return;
  var shop = String(root.getAttribute('data-shop') || '');
  var handle = String(root.getAttribute('data-handle') || '');
  if (!shop || !handle) return;
  var designMode = !!(window.Shopify && window.Shopify.designMode);
  var mq = window.matchMedia ? window.matchMedia('(max-width: 749px)') : { matches: false };
  var CORE = CCF_STICKY_CORE;

  var cfg = null;       // seller settings
  var product = null;   // /products/<handle>.js
  var variantId = '';
  var qty = 1;
  var visible = false;
  var host = null;
  var styleEl = null;

  // ── Theme pieces ──
  function productForm() {
    var forms = document.querySelectorAll('form[action*="/cart/add"]');
    var best = null;
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (!f.querySelector('[name="id"]')) continue;
      if (f.closest('cart-drawer, #CartDrawer, .cart-drawer, .ccfsa, product-recommendations, .product-recommendations')) continue;
      if (f.closest('main, #MainContent, [id^="MainProduct"], .product')) return f;
      if (!best) best = f;
    }
    return best;
  }
  function themeSubmit(form) {
    return form ? (form.querySelector('[type="submit"][name="add"]') || form.querySelector('[type="submit"]')) : null;
  }
  function tiersButton() {
    var b = document.querySelector('.ccf-qt-cta');
    return b && b.offsetParent !== null ? b : null;
  }
  // What the shopper sees as "the" Add to cart on the page: our tiers button, else the theme's.
  function mainButton() {
    var t = tiersButton();
    if (t) return t;
    var b = themeSubmit(productForm());
    if (b && b.offsetParent !== null) return b;
    var pay = document.querySelector('.shopify-payment-button');
    return pay && pay.offsetParent !== null ? pay : null;
  }
  function rgbHex(str) {
    var m = String(str || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/i);
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return '';
    return '#' + [m[1], m[2], m[3]].map(function (n) { return ('0' + Number(n).toString(16)).slice(-2); }).join('').toUpperCase();
  }
  function themeColor() {
    var b = themeSubmit(productForm());
    if (!b) return '';
    try { return rgbHex(getComputedStyle(b).backgroundColor); } catch (e) { return ''; }
  }

  // ── Money ──
  function money(minor) {
    var cur = (window.Shopify && window.Shopify.currency && window.Shopify.currency.active) || 'INR';
    var v = (Number(minor) || 0) / 100;
    try {
      return new Intl.NumberFormat(document.documentElement.lang || undefined, {
        style: 'currency', currency: cur, minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2,
      }).format(v);
    } catch (e) { return cur + ' ' + v.toFixed(2); }
  }

  // ── Data ──
  function current() {
    var vs = (product && product.variants) || [];
    for (var i = 0; i < vs.length; i++) if (String(vs[i].id) === String(variantId)) return vs[i];
    return vs[0] || null;
  }
  function viewData() {
    var v = current() || {};
    var sv = CORE.saving(v.price, v.compare_at_price);
    var img = (v.featured_image && v.featured_image.src) || product.featured_image || '';
    if (img && img.indexOf('//') === 0) img = 'https:' + img;
    // A smaller copy from Shopify's image CDN (only for normal image links).
    if (/^https?:/.test(img)) img += (img.indexOf('?') === -1 ? '?' : '&') + 'width=160';
    return {
      title: product.title,
      image: img,
      price: money(v.price),
      compare: v.compare_at_price > v.price ? money(v.compare_at_price) : '',
      saving: sv ? { percent: sv.percent, amount: money(sv.amountMinor) } : null,
      available: v.available !== false,
      variants: (product.variants || []).map(function (x) { return { id: x.id, title: x.title, available: x.available !== false }; }),
      variantId: variantId,
      qty: qty,
    };
  }
  function settingsNow() {
    // With our quantity-tiers box on the page, its own choice decides the quantity.
    if (!tiersButton()) return cfg;
    var s = {};
    for (var k in cfg) s[k] = cfg[k];
    s.showQuantity = false;
    return s;
  }

  // ── Draw ──
  function wanted() {
    if (cfg.devices === 'mobile' && !mq.matches) return false;
    if (cfg.devices === 'desktop' && mq.matches) return false;
    return true;
  }
  function render() {
    if (!cfg || !product) return;
    if (!wanted()) { if (host) host.innerHTML = ''; padBody(false); return; }
    var s = settingsNow();
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'ccfsa-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = CORE.css(s, themeColor());
    if (!host) {
      host = document.createElement('div');
      host.id = 'ccfsa-host';
      document.body.appendChild(host);
      host.addEventListener('click', onClick);
      host.addEventListener('change', onChange);
    }
    host.innerHTML = CORE.html(s, viewData(), { mobile: mq.matches, on: false });
    show(visible, true);
  }
  function bar() { return host && host.querySelector('.ccfsa'); }
  function show(on, force) {
    if (on === visible && !force) return;
    visible = on;
    var b = bar();
    if (!b) return;
    clearOwnerBar();
    if (on) {
      b.removeAttribute('aria-hidden');
      b.removeAttribute('inert');
      // Next frame, so the slide / fade plays.
      (window.requestAnimationFrame || setTimeout)(function () { b.classList.add('is-on'); });
    } else {
      b.classList.remove('is-on');
      b.setAttribute('aria-hidden', 'true');
      b.setAttribute('inert', '');
    }
    padBody(on);
  }
  // Shopify shows its own bar at the bottom to people logged in to the store. It would cover ours, and the
  // seller would think the sticky bar is broken, so ours sits just above it. Shoppers never have it.
  function clearOwnerBar() {
    var b = bar();
    var own = document.getElementById('PBarNextFrameWrapper') || document.getElementById('preview-bar-iframe');
    if (b && b.classList.contains('ccfsa--bottom')) b.style.bottom = own && own.offsetHeight ? own.offsetHeight + 'px' : '';
  }
  // Leave room under the page on phones, so the bar never covers the footer links.
  var padded = false;
  function padBody(on) {
    var b = bar();
    var need = on && mq.matches && b ? b.offsetHeight : 0;
    if (!need && !padded) return;
    document.body.style.paddingBottom = need ? need + 'px' : '';
    padded = !!need;
  }

  // ── When to show ──
  var HEADER_STRIP = 64;
  var io = null;
  var watched = null;
  function watch() {
    if (cfg.showWhen === 'always' || designMode) { show(true); return; }
    var target = mainButton();
    if (!target || typeof IntersectionObserver !== 'function') { show(true); return; }
    if (watched === target) return;
    if (io) io.disconnect();
    watched = target;
    io = new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      // Shown once the button has scrolled up out of view, hidden while it is on screen. The top strip counts as
      // out of view: a theme's fixed header covers the button there.
      show(!e.isIntersecting && e.boundingClientRect.top < HEADER_STRIP);
    }, { threshold: 0, rootMargin: '-' + HEADER_STRIP + 'px 0px 0px 0px' });
    io.observe(target);
  }

  function refind() {
    var now = mainButton();
    if (now ? now !== watched : watched && !document.contains(watched)) { watched = null; watch(); }
  }

  // ── Shopper actions ──
  function onChange(e) {
    var t = e.target;
    if (t && t.hasAttribute('data-ccfsa-var')) {
      variantId = String(t.value);
      render();
    }
  }
  function setFormValue(form, name, value) {
    var input = form.querySelector('[name="' + name + '"]');
    if (!input) {
      input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      form.appendChild(input);
    }
    input.value = String(value);
  }
  function addDirect() {
    return fetch('/cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ items: [{ id: Number(variantId), quantity: qty }] }),
    }).then(function (r) { if (!r.ok) throw new Error('add'); return r.json(); });
  }
  function onClick(e) {
    var t = e.target.closest ? e.target.closest('[data-ccfsa-q],[data-ccfsa-add]') : null;
    if (!t) return;
    if (t.hasAttribute('data-ccfsa-q')) {
      qty = Math.max(1, Math.min(99, qty + Number(t.getAttribute('data-ccfsa-q'))));
      var n = host.querySelector('[data-ccfsa-qn]');
      if (n) n.textContent = String(qty);
      return;
    }
    if (t.disabled) return;
    if (cfg.action === 'checkout') {
      t.disabled = true;
      addDirect().then(function () { window.location.href = '/checkout'; })
        .catch(function () { t.disabled = false; window.location.href = '/cart'; });
      return;
    }
    var tb = tiersButton();
    if (tb) { tb.click(); return; }
    var form = productForm();
    var submit = themeSubmit(form);
    if (form && submit && !submit.disabled) {
      // The theme adds it, so its own cart drawer / notification and our cart offers all work as usual.
      setFormValue(form, 'id', variantId);
      setFormValue(form, 'quantity', qty);
      submit.click();
      return;
    }
    t.disabled = true;
    addDirect().then(function () { window.location.href = '/cart'; })
      .catch(function () { t.disabled = false; });
  }

  // Follow the variant the shopper picks on the page.
  function syncFromPage() {
    var form = productForm();
    var input = form && form.querySelector('[name="id"]');
    var id = input ? String(input.value) : '';
    if (id && id !== String(variantId)) { variantId = id; render(); }
  }

  // ── Start ──
  function loadConfig() {
    var key = 'ccfsa_cfg';
    try {
      var c = JSON.parse(window.sessionStorage.getItem(key) || 'null');
      if (c && Date.now() - c.at < 60000 && !designMode) return Promise.resolve(c.data);
    } catch (e) {}
    return fetch('/apps/cartncodform/sticky-cart/config?shop=' + encodeURIComponent(shop), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        try { window.sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data: d })); } catch (e) {}
        return d;
      });
  }

  function start() {
    loadConfig().then(function (d) {
      if (!d || !d.enabled || !d.settings) return null;
      cfg = d.settings;
      return fetch('/products/' + encodeURIComponent(handle) + '.js', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); });
    }).then(function (p) {
      if (!p || !cfg) return;
      product = p;
      var form = productForm();
      var input = form && form.querySelector('[name="id"]');
      variantId = String((input && input.value) || ((p.variants || []).filter(function (v) { return v.available; })[0] || p.variants[0] || {}).id || '');
      render();
      watch();
      document.addEventListener('change', function () { setTimeout(syncFromPage, 60); }, true);
      if (mq.addEventListener) mq.addEventListener('change', function () { render(); watched = null; watch(); });
      // Themes redraw the product area on a variant change, and our offer box hides the theme's button and
      // brings its own: watch the one the shopper sees now.
      var again = null;
      new MutationObserver(function () {
        if (again) return;
        again = setTimeout(function () { again = null; refind(); clearOwnerBar(); syncFromPage(); }, 150);
      }).observe(document.body, { childList: true, subtree: true });
    }).catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
