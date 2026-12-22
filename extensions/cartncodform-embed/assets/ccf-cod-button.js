/* ccf-cod-button.js — COD order button block (blocks/cod-button.liquid).
   Keeps the button's link to the Cash on Delivery form in step with the product page: the option
   (variant) the shopper picked, its price, and the quantity. The merchant never edits theme code
   (App Review 5.1.2). No globals; every button on the page is handled. */
(function () {
  'use strict';

  var COD_PATH = '/apps/cartncodform/cod-form';

  function readVariants(root) {
    var el = root.querySelector('[data-ccf-cod-variants]');
    if (!el) return [];
    try {
      var list = JSON.parse(el.textContent);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  // Price in minor units (paise / cents) -> "999.00" (the COD form takes the price in normal units).
  function priceText(minor) {
    var n = Number(minor);
    return isFinite(n) ? (n / 100).toFixed(2) : '';
  }

  function codUrl(root, variant, qty) {
    var params = [
      'productName=' + encodeURIComponent(root.getAttribute('data-product-title') || ''),
      'price=' + encodeURIComponent(priceText(variant.price)),
      'productId=' + encodeURIComponent(root.getAttribute('data-product-id') || ''),
      'variantId=' + encodeURIComponent(String(variant.id)),
      'quantity=' + encodeURIComponent(String(qty)),
    ];
    // Phase 77: "Size: S" so the form shows which option the shopper is ordering.
    if (variant.label) params.push('variantLabel=' + encodeURIComponent(String(variant.label)));
    return COD_PATH + '?' + params.join('&');
  }

  function findVariant(variants, id) {
    for (var i = 0; i < variants.length; i++) {
      if (String(variants[i].id) === String(id)) return variants[i];
    }
    return null;
  }

  // The option currently chosen on the page: the product form's id field, else ?variant= in the URL.
  function currentVariantId() {
    var input = document.querySelector('form[action*="/cart/add"] [name="id"]');
    if (input && input.value) return input.value;
    try {
      return new URLSearchParams(window.location.search).get('variant') || '';
    } catch (e) {
      return '';
    }
  }

  function currentQty() {
    var input = document.querySelector('form[action*="/cart/add"] input[name="quantity"]');
    var q = input ? parseInt(input.value, 10) : 1;
    return isFinite(q) && q >= 1 ? q : 1;
  }

  function update(root, variants, variantId) {
    var link = root.querySelector('[data-ccf-cod-link]');
    if (!link || !variants.length) return;
    var variant = findVariant(variants, variantId) || findVariant(variants, link.getAttribute('data-variant-id')) || variants[0];
    link.setAttribute('data-variant-id', String(variant.id));
    if (variant.available === false) {
      link.setAttribute('aria-disabled', 'true');
      link.removeAttribute('href');
      link.textContent = root.getAttribute('data-sold-out-label') || 'Sold out';
      return;
    }
    link.removeAttribute('aria-disabled');
    link.setAttribute('href', codUrl(root, variant, currentQty()));
    link.textContent = root.getAttribute('data-label') || 'Order with Cash on Delivery';
  }

  // ── Phase 50: the form opens in a popup over the product page (the product stays visible behind). ──
  var POPUP_CSS = [
    '.ccf-codm{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px 16px;background:rgba(17,17,17,.4);opacity:0;transition:opacity .18s ease}',
    '.ccf-codm.is-open{opacity:1}',
    '.ccf-codm__box{position:relative;width:100%;max-width:480px;max-height:calc(100vh - 48px);display:flex;flex-direction:column;background:#fff;border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.3);overflow:hidden;transform:translateY(12px);transition:transform .2s ease}',
    '.ccf-codm.is-open .ccf-codm__box{transform:none}',
    '.ccf-codm__frame{display:block;width:100%;height:560px;max-height:calc(100vh - 48px);border:0;background:#fff}',
    '.ccf-codm__close{position:absolute;top:10px;right:10px;z-index:2;width:36px;height:36px;border-radius:50%;border:0;background:#f4f4f5;color:#18181b;font:400 22px/1 system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center}',
    '.ccf-codm__close:hover{background:#e4e4e7}',
    '.ccf-codm__close:focus-visible{outline:2px solid #4f46e5;outline-offset:2px}',
    '.ccf-codm__load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#fff;color:#71717a;font:500 14px system-ui,sans-serif}',
    '.ccf-codm__load[hidden]{display:none}',
    '@media (max-width:600px){.ccf-codm{align-items:flex-end;padding:0}.ccf-codm__box{max-width:none;max-height:92vh;border-radius:18px 18px 0 0;transform:translateY(40px)}.ccf-codm__frame{max-height:92vh}}',
    '@media (prefers-reduced-motion:reduce){.ccf-codm,.ccf-codm__box{transition:none}}',
    'html.ccf-codm-lock,html.ccf-codm-lock body{overflow:hidden}'
  ].join('\n');

  function addPopupCss() {
    if (document.getElementById('ccf-codm-css')) return;
    var st = document.createElement('style');
    st.id = 'ccf-codm-css';
    st.textContent = POPUP_CSS;
    document.head.appendChild(st);
  }

  function embedUrl(href) {
    return href + (href.indexOf('?') === -1 ? '?' : '&') + 'embed=1';
  }

  var popup = null;
  function closePopup() {
    if (!popup) return;
    var p = popup;
    popup = null;
    document.removeEventListener('keydown', p.onKey, true);
    if (p.ro) p.ro.disconnect();
    document.documentElement.classList.remove('ccf-codm-lock');
    p.el.classList.remove('is-open');
    setTimeout(function () { if (p.el.parentNode) p.el.parentNode.removeChild(p.el); }, 200);
    if (p.opener && p.opener.focus) p.opener.focus();
  }

  function openPopup(link) {
    var href = link.getAttribute('href');
    if (!href) return false;
    addPopupCss();
    if (popup) closePopup();

    var el = document.createElement('div');
    el.className = 'ccf-codm';
    el.setAttribute('data-ccf-cod-popup', '');
    var box = document.createElement('div');
    box.className = 'ccf-codm__box';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Cash on Delivery order');
    box.tabIndex = -1;
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'ccf-codm__close';
    close.setAttribute('aria-label', 'Close');
    close.innerHTML = '&times;';
    var load = document.createElement('div');
    load.className = 'ccf-codm__load';
    load.textContent = 'Loading…';
    var frame = document.createElement('iframe');
    frame.className = 'ccf-codm__frame';
    frame.title = 'Cash on Delivery order form';
    frame.src = embedUrl(href);
    box.appendChild(close);
    box.appendChild(load);
    box.appendChild(frame);
    el.appendChild(box);
    document.body.appendChild(el);
    document.documentElement.classList.add('ccf-codm-lock');

    var p = { el: el, opener: link, ro: null };
    p.onKey = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closePopup(); return; }
      if (e.key === 'Tab' && document.activeElement === close && e.shiftKey) { e.preventDefault(); frame.focus(); }
    };
    popup = p;
    close.addEventListener('click', closePopup);
    el.addEventListener('mousedown', function (e) { if (e.target === el) closePopup(); });
    document.addEventListener('keydown', p.onKey, true);

    // The form is on the store's own address, so its height can be read: the popup fits the form.
    frame.addEventListener('load', function () {
      load.hidden = true;
      var doc = null;
      try { doc = frame.contentDocument; } catch (e) { doc = null; }
      if (!doc || !doc.documentElement) return;
      // The form's own height (body), so the popup also shrinks, e.g. after "Order placed".
      var fit = function () {
        var b = doc.body;
        var h = b ? Math.ceil(b.getBoundingClientRect().height) : 0;
        if (h > 0) frame.style.height = h + 'px';
      };
      fit();
      if (typeof ResizeObserver !== 'undefined') {
        if (p.ro) p.ro.disconnect();
        p.ro = new ResizeObserver(fit);
        p.ro.observe(doc.body || doc.documentElement);
      }
      // Esc inside the form closes the popup too.
      doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePopup(); });
    });

    requestAnimationFrame(function () { el.classList.add('is-open'); });
    // Phase 109h: the store popup (ccf-push.js) does not open on its own over the form, or later on this page.
    try { document.dispatchEvent(new CustomEvent('ccf:cod-open')); } catch (e) {}
    close.focus();
    return true;
  }

  function init(root) {
    if (root.getAttribute('data-ccf-ready')) return;
    root.setAttribute('data-ccf-ready', '1');
    var variants = readVariants(root);
    var refresh = function (id) { update(root, variants, id || currentVariantId()); };
    refresh();

    // Click → popup. Ctrl / ⌘ / Shift / middle click still opens the form as its own page.
    root.addEventListener('click', function (e) {
      var link = e.target && e.target.closest ? e.target.closest('[data-ccf-cod-link]') : null;
      if (!link || link.getAttribute('aria-disabled') === 'true') return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      refresh(); // the latest option and quantity
      if (openPopup(link)) e.preventDefault();
    });

    document.addEventListener('change', function (e) {
      var name = e.target && e.target.name;
      if (name === 'id' || name === 'quantity' || (name && name.indexOf('options') === 0)) {
        // Themes update the id field right after the option inputs change.
        setTimeout(function () { refresh(); }, 0);
      }
    });
    document.addEventListener('input', function (e) {
      if (e.target && e.target.name === 'quantity') refresh();
    });
    ['variant:change', 'variantChange'].forEach(function (type) {
      document.addEventListener(type, function (e) {
        var v = e.detail && e.detail.variant;
        refresh(v && v.id ? String(v.id) : '');
      });
    });
    // Quantity buttons (+ / -) change the field without a change event in some themes.
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('quantity-input, .quantity, [name="plus"], [name="minus"]')) {
        setTimeout(function () { refresh(); }, 0);
      }
    });
  }

  // ── Phase 138: any link to the COD form on the page opens the popup too: a theme's own hand-made button
  // (e.g. <cod-order-button>), a Canvas link, a menu link. This script also loads from the app embed, so it runs
  // without our block. Only links to this store's own address (the popup reads the form's height).
  function isCodFormLink(a) {
    if (!a || !a.getAttribute) return false;
    var href = a.getAttribute('href');
    if (!href || href.indexOf(COD_PATH) === -1) return false;
    var t = (a.getAttribute('target') || '').toLowerCase();
    if (t && t !== '_self') return false;
    try {
      var u = new URL(href, window.location.href);
      return u.origin === window.location.origin && u.pathname === COD_PATH;
    } catch (e) {
      return false;
    }
  }

  function onAnyCodLink(e) {
    if (e.defaultPrevented) return; // our block's own button (or another copy of this script) already opened it
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!isCodFormLink(a) || a.getAttribute('aria-disabled') === 'true') return;
    if (openPopup(a)) e.preventDefault();
  }
  document.addEventListener('click', onAnyCodLink);

  // Phase 112c: tell the app the button is on the store, so the admin shows "Live on your store" right after
  // the seller adds it. Always in the theme editor; on the storefront at most once a day per browser.
  var DAY_MS = 24 * 60 * 60 * 1000;
  function pingSeen() {
    var inEditor = !!(window.Shopify && window.Shopify.designMode);
    try {
      if (!inEditor) {
        var last = Number(window.localStorage.getItem('ccf_cod_seen') || 0);
        if (Date.now() - last < DAY_MS) return;
        window.localStorage.setItem('ccf_cod_seen', String(Date.now()));
      }
    } catch (e) { /* storage blocked: still ping */ }
    try {
      fetch('/apps/cartncodform/cod-seen', { credentials: 'same-origin', keepalive: true }).catch(function () {});
    } catch (e) { /* old browser */ }
  }

  function initAll() {
    var roots = document.querySelectorAll('[data-ccf-cod]');
    for (var i = 0; i < roots.length; i++) init(roots[i]);
    if (roots.length) pingSeen();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
  // Theme editor re-renders sections without a page load.
  document.addEventListener('shopify:section:load', initAll);
  // Test hooks.
  window.__ccfCodButton = { openPopup: openPopup, closePopup: closePopup, embedUrl: embedUrl, isCodFormLink: isCodFormLink };
})();
