/**
 * CartnCodForm — free gift check (Phase 85). Loaded by the app embed on every page.
 *
 * The tier widget adds a tier's free gift as its own cart line with hidden properties:
 *   _ccf_gift=1, _ccf_gift_for=<product id>, _ccf_gift_min=<quantity that unlocks the gift>
 * When the shopper later lowers that product's quantity below _ccf_gift_min, the checkout no longer makes
 * the gift free, so it would be charged. This script takes such a gift line out of the cart.
 *
 * It runs after the theme changes the cart (fetch or XHR to /cart/add|change|update|clear) and once when
 * the cart page opens. Gift lines without _ccf_gift_for (added before Phase 85) are left alone.
 */
(function () {
  'use strict';
  if (window.__ccfGiftGuard) return;
  window.__ccfGiftGuard = true;
  if (typeof window.fetch !== 'function') return;

  var CART_WRITE_RE = /\/cart\/(add|change|update|clear)(\.js)?(\?|#|$)/;
  var origFetch = window.fetch.bind(window);
  var running = false;
  var again = false;

  function onCartPage() {
    return /\/cart\/?$/.test(window.location.pathname || '');
  }

  /** Gift lines whose product is now below the quantity that unlocked the gift. */
  function giftsToRemove(cart) {
    var items = (cart && cart.items) || [];
    var qty = {};
    items.forEach(function (it) {
      var pr = it.properties || {};
      if (pr._ccf_gift) return;   // a gift never counts toward a tier
      var pid = String(it.product_id);
      qty[pid] = (qty[pid] || 0) + (Number(it.quantity) || 0);
    });
    return items.filter(function (it) {
      var pr = it.properties || {};
      if (!pr._ccf_gift || !pr._ccf_gift_for) return false;
      var min = parseInt(pr._ccf_gift_min, 10);
      if (!(min > 0)) return false;
      return (qty[String(pr._ccf_gift_for)] || 0) < min;
    });
  }

  function check() {
    if (running) { again = true; return; }
    running = true;
    origFetch('/cart.js', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (cart) {
        var drop = giftsToRemove(cart);
        if (!drop.length) return false;
        var updates = {};
        drop.forEach(function (it) { updates[it.key] = 0; });
        return origFetch('/cart/update.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ updates: updates }),
        }).then(function (r) { return !!(r && r.ok); });
      })
      .catch(function () { return false; })
      .then(function (removed) {
        running = false;
        if (removed) {
          try { document.dispatchEvent(new CustomEvent('ccf:gift-removed')); } catch (e) {}
          // The cart page shows the old lines until it is drawn again.
          if (onCartPage()) { window.location.reload(); return; }
          if (window.CCFThemeCart) window.CCFThemeCart.refresh(); // Phase 138: cart count and drawer
        }
        if (again) { again = false; check(); }
      });
  }

  function later() { setTimeout(check, 300); }

  window.fetch = function (input) {
    var p = origFetch.apply(window, arguments);
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (CART_WRITE_RE.test(url)) {
        p.then(later, function () {});
        if (window.CCFThemeCart) window.CCFThemeCart.watch(p);
      }
    } catch (e) {}
    return p;
  };

  if (window.XMLHttpRequest && XMLHttpRequest.prototype) {
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      try {
        if (CART_WRITE_RE.test(String(url || ''))) this.addEventListener('load', later);
      } catch (e) {}
      return origOpen.apply(this, arguments);
    };
  }

  if (onCartPage()) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check);
    else check();
  }

  // For tests.
  window.__ccfGiftGuardTest = { giftsToRemove: giftsToRemove, check: check };
})();
