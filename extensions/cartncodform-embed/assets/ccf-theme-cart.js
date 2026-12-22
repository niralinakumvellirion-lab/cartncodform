/**
 * CartnCodForm — the theme's cart after we add or take out a free gift (Phase 138).
 *
 * Our gift goes in or out behind the theme's back, so its cart count and cart drawer stayed old until a page load.
 * ccf-tiers.js (gift added) and ccf-gift-guard.js (gift taken out) call window.CCFThemeCart.refresh() after a
 * successful change. Loaded before both, by the app embed and by the Quantity Tiers block (it runs once).
 *
 *   Horizon 4.0+      hears Shopify's standard event shopify:cart:lines-update
 *   Horizon 2.x, 3.x  hears the theme's own cart:update
 *   Dawn and family   count, "View cart (N)" notice button and cart drawer are drawn from the theme's own sections
 *   other themes      nothing is sent and nothing is asked
 *
 * Nothing opens by itself. A drawer the shopper has open stays open, at the same place.
 */
(function () {
  'use strict';
  if (window.CCFThemeCart) return;

  var turn = 0;        // only the newest answer is drawn
  var writes = 0;      // cart changes on their way (the gift guard reports them)
  var wanted = false;  // a redraw is still due
  var moved = false;   // a gift came or went on this page

  /** Every Horizon version draws its count with renderCartBubble. */
  function isHorizon() {
    var icon = document.querySelector('cart-icon');
    return !!icon && typeof icon.renderCartBubble === 'function';
  }

  function tellHorizon(cart) {
    var items = cart.items || [];
    var detail = { itemCount: cart.item_count, items: items };
    var standard = [].some.call(document.querySelectorAll('script[type=importmap]'), function (m) {
      return /\/standard-events\.js/.test(m.textContent);
    });
    if (standard) {
      var cost = function (cents) { return { totalAmount: { amount: (cents / 100).toFixed(2), currencyCode: cart.currency } }; };
      var lines = items.map(function (it) { return { id: it.key, quantity: it.quantity, cost: cost(it.final_line_price) }; });
      var ev = new Event('shopify:cart:lines-update', { bubbles: true, cancelable: true });
      ev.action = 'update'; // 'add' would open the theme's cart drawer
      ev.context = 'dialog';
      ev.lines = lines;
      ev.promise = Promise.resolve({
        cart: { id: 'gid://shopify/Cart/' + cart.token, totalQuantity: cart.item_count, cost: cost(cart.total_price), lines: lines, discountCodes: cart.discount_codes || [] },
        detail: detail,
      });
      document.dispatchEvent(ev);
      return;
    }
    // Every cart:update opens a drawer set to auto-open: switch that off while the event runs.
    var drawers = document.querySelectorAll('cart-drawer-component[auto-open]');
    drawers.forEach(function (d) { d.removeAttribute('auto-open'); });
    document.dispatchEvent(new CustomEvent('cart:update', { bubbles: true, detail: { resource: cart, data: detail } }));
    drawers.forEach(function (d) { d.setAttribute('auto-open', ''); });
  }

  // ── Dawn ──
  function dawnDrawer() {
    var drawer = document.querySelector('cart-drawer');
    return drawer && typeof drawer.renderContents === 'function' && drawer.querySelector('#CartDrawer .drawer__inner') ? drawer : null;
  }

  /** The theme's sections to ask for; none when the theme is not of the Dawn family. */
  function dawnSections() {
    var ids = document.getElementById('cart-icon-bubble') ? ['cart-icon-bubble'] : [];
    if (dawnDrawer()) ids.push('cart-drawer');
    if (ids.length && document.getElementById('cart-notification-button')) ids.push('cart-notification-button');
    return ids;
  }

  function drawDawn(data) {
    var parse = function (id) { return new DOMParser().parseFromString(data[id] || '', 'text/html').body; };
    ['cart-icon-bubble', 'cart-notification-button'].forEach(function (id) {
      var el = document.getElementById(id);
      var body = data[id] ? parse(id) : null;
      var fresh = body && (body.querySelector('#' + id) || body.firstElementChild);
      if (el && fresh) el.innerHTML = fresh.innerHTML;
    });
    var drawer = dawnDrawer();
    var inner = data['cart-drawer'] ? parse('cart-drawer').querySelector('#CartDrawer .drawer__inner') : null;
    if (drawer && inner) drawDrawer(drawer, inner);
  }

  /**
   * New contents for the drawer, the way Dawn does it after a quantity change: only the inside of .drawer__inner.
   * Not renderContents(): that always opens the drawer. When the shopper has it open, the scroll place and the
   * keyboard focus are kept.
   */
  function drawDrawer(drawer, fresh) {
    var inner = drawer.querySelector('#CartDrawer .drawer__inner');
    var was = document.activeElement;
    var find = inner.contains(was) ? sameControl(inner, was) : null;
    var ours = !was || was === document.body || inner.contains(was); // never take the focus from a popup or form
    var list = inner.querySelector('cart-drawer-items');
    var listTop = list ? list.scrollTop : 0;
    var innerTop = inner.scrollTop;
    var empty = !!fresh.closest('.is-empty');

    inner.innerHTML = fresh.innerHTML;
    drawer.classList.toggle('is-empty', empty);
    if (!drawer.classList.contains('active')) return;

    if (ours && typeof window.trapFocus === 'function') {
      // Dawn keeps Tab inside the drawer by its first and last button: those are new now.
      window.trapFocus((empty && inner.querySelector('.drawer__inner-empty')) || document.getElementById('CartDrawer'), (find && find()) || inner);
    }
    list = inner.querySelector('cart-drawer-items');
    if (list) list.scrollTop = listTop;
    inner.scrollTop = innerTop;
  }

  /** Finds the pressed + or − again after the redraw. By variant: line numbers move when a gift comes or goes. */
  function sameControl(inner, el) {
    var row = el.closest('.cart-item');
    var qty = row && row.querySelector('[data-quantity-variant-id]');
    var id = qty ? String(qty.getAttribute('data-quantity-variant-id')) : '';
    var name = el.getAttribute('name');
    if (!/^\d+$/.test(id) || !name) return null;
    return function () {
      var same = inner.querySelectorAll('[data-quantity-variant-id="' + id + '"]');
      var line = same.length ? same[same.length - 1].closest('.cart-item') : null; // a gift of the same variant comes first
      return line ? line.querySelector('[name="' + name + '"]') : null;
    };
  }

  // ── When to draw ──
  function draw() {
    var mine = ++turn;
    var horizon = isHorizon();
    var ids = horizon ? [] : dawnSections();
    if (!horizon && !ids.length) { wanted = false; return; }
    var root = ((window.Shopify || {}).routes || {}).root || '/';
    window.fetch(horizon ? '/cart.js' : root + '?sections=' + ids.join(','), { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('cart'); return r.json(); })
      .then(function (data) {
        if (mine !== turn) return;
        wanted = false;
        if (!horizon) drawDawn(data);
        else if (data.item_count >= 0) tellHorizon(data);
      })
      .catch(function () { if (mine === turn) wanted = false; }); // the cart itself is right: no message
  }

  /** The cart changed and the theme does not know. */
  function refresh() {
    wanted = moved = true;
    if (!writes) draw();
  }

  /**
   * A cart change is on its way: an answer asked for before it is old, so ask again once it is done.
   * Themes change lines by number, and a gift that comes or goes moves them. A quick second tap can then ask for a
   * line that is gone; the cart answers 400 and the theme keeps the old lines, so draw them again.
   */
  function watch(request) {
    writes += 1;
    turn += 1;
    var done = function (r) {
      writes -= 1;
      if (moved && r && r.status === 400) wanted = true;
      if (wanted && !writes) draw();
    };
    request.then(done, done);
  }

  window.CCFThemeCart = { refresh: refresh, watch: watch };
})();
