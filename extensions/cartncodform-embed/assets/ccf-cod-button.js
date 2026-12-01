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

  function init(root) {
    if (root.getAttribute('data-ccf-ready')) return;
    root.setAttribute('data-ccf-ready', '1');
    var variants = readVariants(root);
    var refresh = function (id) { update(root, variants, id || currentVariantId()); };
    refresh();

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

  function initAll() {
    var roots = document.querySelectorAll('[data-ccf-cod]');
    for (var i = 0; i < roots.length; i++) init(roots[i]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
  // Theme editor re-renders sections without a page load.
  document.addEventListener('shopify:section:load', initAll);
})();
