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

if (typeof module !== 'undefined' && module.exports) module.exports = CCF_STICKY_CORE;
