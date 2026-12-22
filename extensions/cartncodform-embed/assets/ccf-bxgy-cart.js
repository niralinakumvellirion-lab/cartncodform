/**
 * CartnCodForm — "Buy X, pick Y free" cart panel (Phase 87). Loaded by the app embed on every page.
 *
 * Inside the theme's own cart (Dawn-style cart drawer and the /cart page, Phase 87b): a progress bar of
 * circles at the top, and below the items the free products to pick and the offer steps. Themes without a
 * cart drawer get the same as a panel of our own after Add to cart.
 *
 * The panel (fallback) has:
 *   - a progress bar of circles (Buy 2 → get 1 free, Buy 3 → get 2 free, ...)
 *   - the cart items (free items show 0)
 *   - the free products to pick from (any product, or the products the seller chose)
 *   - "View more products" (all of them), the offer steps, and Checkout.
 * A picked item is added with the line property _ccf_free=1; the checkout function makes it free.
 * One free product only (and one variant): it is added for the shopper. Extra free lines are taken out.
 */
(function () {
  'use strict';
  if (window.__ccfBxgyCart) return;
  window.__ccfBxgyCart = true;
  if (typeof window.fetch !== 'function') return;

  var ADD_RE = /\/cart\/add(\.js)?(\?|#|$)/;
  var CHANGE_RE = /\/cart\/(change|update|clear)(\.js)?(\?|#|$)/;
  var origFetch = window.fetch.bind(window);
  var shop = (window.Shopify && window.Shopify.shop) || '';
  var offerCache = {};       // product id → offer promise
  var picked = {};           // product id → chosen variant id (size buttons)
  var state = { offer: null, cart: null, pool: [], more: [], morePage: 0, moreDone: false, showMore: false, busy: false, changed: false };
  var root = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function money(cents) {
    var cur = (state.cart && state.cart.currency) || (window.Shopify && window.Shopify.currency && window.Shopify.currency.active) || 'INR';
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
    } catch (e) { return (cents / 100).toFixed(2); }
  }

  function getJSON(url) {
    return origFetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function postJSON(url, body) {
    return origFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    }).then(function (r) { return r.json(); });
  }

  /** The upsell offer of one product ('bxgy', or 'free' = same product free: progress bar only), or null. */
  function offerFor(productId) {
    var id = String(productId || '');
    if (!id || !shop) return Promise.resolve(null);
    if (!offerCache[id]) {
      offerCache[id] = getJSON('/apps/cartncodform/discount-config?shop=' + encodeURIComponent(shop) + '&product_id=' + encodeURIComponent(id))
        .then(function (cfg) {
          var qt = cfg && cfg.quantityTiers;
          return qt && qt.enabled && (qt.discountType === 'bxgy' || qt.discountType === 'free' || qt.discountType === 'bundle') && qt.tiers && qt.tiers.length ? qt : null;
        })
        .catch(function () { return null; });
    }
    return offerCache[id];
  }

  function isFreeLine(it) { return !!(it.properties && it.properties._ccf_free); }
  function isGiftLine(it) { return !!(it.properties && it.properties._ccf_gift); }

  // Phase 92d: Shopify keeps a free unit on its own line (it splits a line a discount only partly covers),
  // so a product bought and picked free shows twice. We keep the free line right under its paid twin,
  // labelled FREE, and a product already picked free cannot be added again as a paid one from our list.
  /** Phase 92e: does buying this product count toward the cart's offer? (Same rule as the checkout.) */
  function countsTowardOffer(pid) {
    var o = state.offer;
    if (!o || !o.targetMode) return true;
    var id = String(pid);
    if (o.targetMode === 'products') return (o.targetIds || []).indexOf(id) !== -1;
    return (o.excludeIds || []).indexOf(id) === -1;
  }

  function freeInCart(pid) {
    return ((state.cart && state.cart.items) || []).some(function (it) { return isFreeLine(it) && String(it.product_id) === String(pid); });
  }

  /** Cart lines in display order: each free line right after the paid line of the same product. */
  function displayOrder(items) {
    var out = [];
    var free = items.filter(isFreeLine);
    items.forEach(function (it) {
      if (isFreeLine(it)) return;
      out.push(it);
      for (var i = 0; i < free.length; i++) {
        if (free[i] && String(free[i].product_id) === String(it.product_id)) { out.push(free[i]); free[i] = null; }
      }
    });
    free.forEach(function (f) { if (f) out.push(f); });
    return out;
  }

  /** Same order and a FREE tag in the theme's own cart rows (Dawn: drawer and /cart page). */
  function arrangeThemeRows() {
    var items = (state.cart && state.cart.items) || [];
    if (!items.length || !items.some(isFreeLine)) return;
    [['#CartDrawer-Item-', 'cart-drawer'], ['#CartItem-', 'body']].forEach(function (pair) {
      var rows = [];
      for (var i = 0; i < items.length; i++) {
        var row = document.querySelector(pair[0] + (i + 1));
        if (!row) return;
        // Only when the theme drew the same cart we read (same variant in the same place).
        var a = row.querySelector('a[href*="variant="]');
        var m = a && /variant=(\d+)/.exec(a.getAttribute('href'));
        if (m && m[1] !== String(items[i].variant_id)) return;
        rows.push(row);
      }
      var parent = rows[0].parentNode;
      if (rows.some(function (x) { return x.parentNode !== parent; })) return;
      displayOrder(items).forEach(function (it) {
        var row = rows[items.indexOf(it)];
        if (parent.lastElementChild !== row) parent.appendChild(row);
        if (isFreeLine(it) && !row.querySelector('.ccfbx-freetag')) {
          var name = row.querySelector('.cart-item__name') || row.querySelector('a[href*="/products/"]');
          if (name) {
            var tag = document.createElement('span');
            tag.className = 'ccfbx-freetag';
            tag.textContent = 'FREE';
            name.insertAdjacentElement('afterend', tag);
          }
        }
      });
    });
  }

  /** Paid units in the offer (all its products together) and the picked free units. */
  function counts(cart, offer) {
    var paidIds = {};
    (cart.items || []).forEach(function (it) { if (!isFreeLine(it) && !isGiftLine(it)) paidIds[it.product_id] = 1; });
    return Promise.all(Object.keys(paidIds).map(function (pid) {
      return offerFor(pid).then(function (o) { return o && o.offerId === offer.offerId ? pid : null; });
    })).then(function (ids) {
      var inOffer = {};
      ids.forEach(function (pid) { if (pid) inOffer[pid] = 1; });
      var paid = 0, picked = 0;
      (cart.items || []).forEach(function (it) {
        if (isGiftLine(it)) return;
        if (isFreeLine(it)) picked += it.quantity;
        else if (inOffer[it.product_id]) paid += it.quantity;
      });
      return { paid: paid, picked: picked };
    });
  }

  // ── Phase 92: confetti when the cart reaches a new step ───────────────────────
  // Remembered per offer for the visit (sessionStorage), so a page reload or the cart page does not
  // fire it again; only going UP a step does. Removing items lowers the mark, so adding back fires again.
  function reachedCount(tiers, paid) {
    var n = 0;
    tiers.forEach(function (t) { if (t.minQty <= paid) n++; });
    return n;
  }

  function celebrateIfUnlocked(offer, paid) {
    var key = 'ccfbx_reached_' + (offer.offerId || 'x');
    var now = reachedCount(offer.tiers, paid);
    var before = null;
    try { before = window.sessionStorage.getItem(key); } catch (e) {}
    try { window.sessionStorage.setItem(key, String(now)); } catch (e) {}
    // First look at this cart in the visit: only remember, no confetti for a cart that was already full.
    if (before === null) { firePending(); return; }
    if (now > Number(before)) {
      try { window.sessionStorage.setItem('ccfbx_confetti_at', String(Date.now())); } catch (e) {}
    }
    firePending();
  }

  // Phase 92c: confetti plays only inside the cart (drawer, /cart page, or our panel), never over the page.
  // Waits up to ~2.5s for the cart to open; if this page has no cart showing (theme goes to /cart next),
  // the burst stays pending for 20s and plays on the cart page.
  function cartArea() {
    var sel = ['[data-ccf-bxgy] aside.ccfbx', 'cart-drawer .drawer__inner', '#CartDrawer', '.cart-drawer', 'cart-notification', 'cart-items:not(cart-drawer-items)', '#main-cart-items'];
    for (var i = 0; i < sel.length; i++) {
      var el = document.querySelector(sel[i]);
      if (!el) continue;
      var r = el.getBoundingClientRect();
      var vis = r.width > 120 && r.height > 120 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
      if (vis && getComputedStyle(el).visibility !== 'hidden') return el;
    }
    return null;
  }

  var firing = false;
  function firePending() {
    if (firing) return;
    var at = 0;
    try { at = Number(window.sessionStorage.getItem('ccfbx_confetti_at')) || 0; } catch (e) {}
    if (!at || Date.now() - at > 20000) return;
    firing = true;
    var tries = 0;
    (function look() {
      var el = cartArea();
      if (el) {
        firing = false;
        try { window.sessionStorage.removeItem('ccfbx_confetti_at'); } catch (e) {}
        // Phase 99: the savings banner's party popper plays it instead, when it is showing.
        if (popperFor(el)) return;
        confetti(el);
      } else if (++tries < 17) setTimeout(look, 150);
      else firing = false;
    })();
  }

  var lastConfetti = 0;
  function confetti(area) {
    if (Date.now() - lastConfetti < 1500) return;
    lastConfetti = Date.now();
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      var box = area.getBoundingClientRect();
      var top = Math.max(0, box.top), left = Math.max(0, box.left);
      var W = Math.min(window.innerWidth, box.right) - left, H = Math.min(window.innerHeight, box.bottom) - top;
      cv.style.cssText = 'position:fixed;top:' + top + 'px;left:' + left + 'px;width:' + W + 'px;height:' + H + 'px;pointer-events:none;z-index:2147483647';
      document.body.appendChild(cv);
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var n = W < 500 ? 90 : 140;
      cv.width = W * dpr; cv.height = H * dpr;
      var ctx = cv.getContext('2d');
      ctx.scale(dpr, dpr);
      var main = getComputedStyle(document.documentElement).getPropertyValue('--ccfbx-c').trim() || '#1A1A1A';
      var colors = [main, '#FFC83D', '#FF5A5F', '#3DA5FF', '#7BD88F', '#FFFFFF'];
      var parts = [];
      for (var i = 0; i < n; i++) {
        var fromLeft = i % 2 === 0;
        parts.push({
          x: fromLeft ? W * 0.08 : W * 0.92, y: H * 0.8,
          vx: (fromLeft ? 1 : -1) * (1.5 + Math.random() * W / 80), vy: -(8 + Math.random() * H / 80),
          r: 4 + Math.random() * 5, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3,
          c: colors[i % colors.length], round: Math.random() < 0.3,
        });
      }
      var start = null, LIFE = 2600;
      function frame(ts) {
        if (start === null) start = ts;
        var t = ts - start;
        ctx.clearRect(0, 0, W, H);
        ctx.globalAlpha = t > LIFE - 600 ? Math.max(0, (LIFE - t) / 600) : 1;
        parts.forEach(function (p) {
          p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
          if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r / 2, 0, Math.PI * 2); ctx.fill(); }
          else ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
          ctx.restore();
        });
        if (t < LIFE) window.requestAnimationFrame(frame); else cv.remove();
      }
      window.requestAnimationFrame(frame);
    } catch (e) {}
  }

  function reachedTier(tiers, paid) {
    var best = null;
    tiers.forEach(function (t) { if (t.minQty <= paid) best = t; });
    return best;
  }
  function nextTier(tiers, paid) {
    for (var i = 0; i < tiers.length; i++) if (tiers[i].minQty > paid) return tiers[i];
    return null;
  }

  function inPool(offer, productId) {
    var fi = offer.freeItems;
    if (!fi || fi.mode !== 'products') return true;
    return fi.products.some(function (p) { return String(p.id) === String(productId); });
  }

  // ── Free products ──────────────────────────────────────────────────────────

  function fromProductJs(p) {
    var variants = (p.variants || []).filter(function (v) { return v.available !== false; }).map(function (v) {
      return { id: v.id, title: v.title, price: Number(v.price) || 0 };
    });
    return {
      id: String(p.id), title: p.title, handle: p.handle,
      image: p.featured_image ? String(p.featured_image).replace(/^\/\//, 'https://') : '',
      variants: variants,
    };
  }
  function fromProductsJson(p) {
    var variants = (p.variants || []).filter(function (v) { return v.available !== false; }).map(function (v) {
      return { id: v.id, title: v.title, price: Math.round(parseFloat(v.price) * 100) || 0 };
    });
    return {
      id: String(p.id), title: p.title, handle: p.handle,
      image: p.images && p.images[0] ? p.images[0].src : '',
      variants: variants,
    };
  }

  function isSameFree(offer) { return !!offer && offer.discountType === 'free'; }
  // Phase 96: "Buy N for a set price" — the cart lists the offer's products to add; nothing is free.
  function isBundle(offer) { return !!offer && offer.discountType === 'bundle'; }
  /** Set price of a bundle tier in the cart's currency, minor units. */
  function bundleCents(t) {
    var rate = Number(window.Shopify && window.Shopify.currency && window.Shopify.currency.rate) || 1;
    return Math.round((Number(t.price) || 0) * rate * 100);
  }

  function loadPool(offer) {
    // 'free' offers: the offer's own products (picked ones, or any product for "all products").
    if ((isSameFree(offer) || isBundle(offer)) && offer.targetMode === 'products') {
      var want = {};
      (offer.targetIds || []).forEach(function (id) { want[String(id)] = 1; });
      var found = [];
      var page = 1;
      var next = function () {
        return getJSON('/products.json?limit=250&page=' + page).then(function (d) {
          var list = d.products || [];
          list.forEach(function (p) { if (want[String(p.id)]) found.push(fromProductsJson(p)); });
          if (list.length === 250 && page < 4 && found.length < Object.keys(want).length) { page += 1; return next(); }
          return null;
        });
      };
      return next().catch(function () {}).then(function () {
        state.moreDone = true;
        return found.filter(function (p) { return p.variants.length; });
      });
    }
    var fi = offer.freeItems || { mode: 'any' };
    if (fi.mode === 'products') {
      return Promise.all(fi.products.filter(function (p) { return p.handle; }).map(function (p) {
        return getJSON('/products/' + encodeURIComponent(p.handle) + '.js').then(fromProductJs).catch(function () { return null; });
      })).then(function (list) {
        state.moreDone = true;
        return list.filter(function (p) { return p && p.variants.length; });
      });
    }
    state.morePage = 1;
    return getJSON('/products.json?limit=12&page=1').then(function (d) {
      var list = (d.products || []).map(fromProductsJson).filter(function (p) { return p.variants.length; });
      if ((d.products || []).length < 12) state.moreDone = true;
      return list;
    }).catch(function () { state.moreDone = true; return []; });
  }

  function loadMore() {
    if (state.moreDone || state.busy) return Promise.resolve();
    state.morePage += 1;
    return getJSON('/products.json?limit=24&page=' + state.morePage).then(function (d) {
      var list = (d.products || []).map(fromProductsJson).filter(function (p) { return p.variants.length; });
      state.more = state.more.concat(list);
      if ((d.products || []).length < 24) state.moreDone = true;
    }).catch(function () { state.moreDone = true; });
  }

  // ── Cart changes ───────────────────────────────────────────────────────────

  /** Adds one item: free (_ccf_free) or, with paid, at its normal price. */
  function addFree(variantId, paid) {
    state.busy = true;
    render();
    var item = { id: Number(variantId), quantity: 1 };
    if (!paid) item.properties = { _ccf_free: '1' };
    return postJSON('/cart/add.js', { items: [item] })
      .then(function () { state.changed = true; })
      .catch(function () {})
      .then(function () { state.busy = false; return refresh(); });
  }

  function changeLine(key, qty) {
    state.busy = true;
    render();
    return postJSON('/cart/change.js', { id: key, quantity: qty })
      .then(function () { state.changed = true; })
      .catch(function () {})
      .then(function () { state.busy = false; return refresh(); });
  }

  /** Takes out free units over the allowance (newest lines first). Resolves true when it changed the cart. */
  function trim(cart, allowed, picked) {
    var extra = picked - allowed;
    if (extra <= 0) return Promise.resolve(false);
    var updates = {};
    (cart.items || []).slice().reverse().forEach(function (it) {
      if (extra <= 0 || !isFreeLine(it)) return;
      var take = Math.min(extra, it.quantity);
      updates[it.key] = it.quantity - take;
      extra -= take;
    });
    return postJSON('/cart/update.js', { updates: updates }).then(function () { state.changed = true; return true; }).catch(function () { return false; });
  }

  /** Reads the cart, trims extra free lines, adds the only free product when there is just one. */
  function refresh() {
    return getJSON('/cart.js').then(function (cart) {
      state.cart = cart;
      var offer = state.offer;
      if (!offer) return null;
      return counts(cart, offer).then(function (c) {
        var tier = reachedTier(offer.tiers, c.paid);
        var allowed = tier ? Number(tier.freeQty) || 0 : 0;
        celebrateIfUnlocked(offer, c.paid);
        state.paid = c.paid;
        state.picked = c.picked;
        state.allowed = allowed;
        return trim(cart, allowed, c.picked).then(function (changed) {
          if (changed) return refresh();
          var only = state.pool.length === 1 && state.pool[0].variants.length === 1 &&
            offer.freeItems && offer.freeItems.mode === 'products' ? state.pool[0] : null;
          if (only && allowed > c.picked && !state.busy) {
            state.busy = true;
            return postJSON('/cart/add.js', { items: [{ id: only.variants[0].id, quantity: allowed - c.picked, properties: { _ccf_free: '1' } }] })
              .then(function () { state.changed = true; })
              .catch(function () {})
              .then(function () { state.busy = false; return refresh(); });
          }
          render();
          celebrateSaving(offer);
          if (state.changed && inlineHosts().length) { state.changed = false; refreshTheme(); }
          else if (state.changed && !state.open && isHorizon()) { state.changed = false; tellTheme(); }
          return null;
        });
      });
    }).catch(function () {});
  }

  // ── Panel ──────────────────────────────────────────────────────────────────

  var CSS =
    '.ccfbx-back{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:2147483600}' +
    '.ccfbx{position:fixed;top:0;right:0;height:100%;width:420px;max-width:100%;background:#fff;z-index:2147483601;display:flex;flex-direction:column;font-family:inherit;color:#111;box-shadow:-8px 0 30px rgba(0,0,0,.2);animation:ccfbxIn .25s ease}' +
    '@keyframes ccfbxIn{from{transform:translateX(100%)}to{transform:none}}' +
    '.ccfbx *{box-sizing:border-box}' +
    '.ccfbx-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid #eee;font-weight:700;font-size:17px}' +
    '.ccfbx-x{background:none;border:0;font-size:22px;cursor:pointer;line-height:1;color:#111}' +
    '.ccfbx-body{flex:1;overflow:auto;padding:14px 16px}' +
    '.ccfbx-prog{padding:14px 2px 6px}' +
    '.ccfbx-steps{display:flex;justify-content:space-between;position:relative}' +
    '.ccfbx-line{position:absolute;top:21px;left:24px;right:24px;height:3px;background:#E5E7EB;border-radius:3px}' +
    // Dawn hides empty divs (div:empty{display:none}): keep the bar's fill visible.
    '.ccfbx-fill{display:block!important;height:100%;background:var(--ccfbx-c,#1A1A1A);border-radius:3px;transition:width .4s ease}' +
    '.ccfbx-step{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;width:64px;text-align:center}' +
    '.ccfbx-dot{width:46px;height:46px;border-radius:50%;border:2px solid #D1D5DB;background:#fff;color:#6B7280;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;line-height:1.1;padding:0 4px;transition:all .3s}' +
    '.ccfbx-dot.it{font-size:10px;letter-spacing:-.01em}' +
    '.ccfbx-step.next .ccfbx-dot{border-color:var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-c,#1A1A1A)}' +
    '.ccfbx-step.on .ccfbx-dot{border-color:var(--ccfbx-c,#1A1A1A);background:var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-t,#fff)}' +
    '.ccfbx-lab{font-size:11px;margin-top:6px;color:#6B7280;font-weight:600;white-space:nowrap}' +
    '.ccfbx-step.on .ccfbx-lab{color:var(--ccfbx-c,#1A1A1A)}' +
    // Phase 89b templates. Empty divs get display:block (Dawn hides div:empty).
    '.ccfbx-pbar{padding:10px 2px 6px}' +
    '.ccfbx-pmsg{font-size:14px;font-weight:600;margin-bottom:8px;color:#111}' +
    '.ccfbx-ptrack{display:block!important;height:8px;border-radius:999px;background:#E5E7EB;overflow:hidden}' +
    '.ccfbx-pfill{display:block!important;height:100%;background:var(--ccfbx-c,#1A1A1A);border-radius:999px;transition:width .4s ease}' +
    '.ccfbx-box{margin:8px 0 10px;padding:16px 18px 40px;border-radius:14px;border:1px solid color-mix(in srgb,var(--ccfbx-c,#1A1A1A) 25%,#fff);background:color-mix(in srgb,var(--ccfbx-c,#1A1A1A) 7%,#fff)}' +
    '.ccfbx-bhead{display:flex;justify-content:space-between;align-items:center;gap:8px}' +
    '.ccfbx-btitle{font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ccfbx-c,#1A1A1A)}' +
    '.ccfbx-bcount{font-size:13px;color:#6B7280;white-space:nowrap}' +
    '.ccfbx-bmsg{font-size:15px;font-weight:600;color:#111;margin:6px 0 16px}' +
    '.ccfbx-btrack{display:block!important;position:relative;height:6px;border-radius:999px;background:#E5E7EB;margin:0 16px 0 0}' +
    '.ccfbx-bfill{display:block!important;height:100%;border-radius:999px;background:var(--ccfbx-c,#1A1A1A);transition:width .4s ease}' +
    '.ccfbx-bmark{position:absolute;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center}' +
    '.ccfbx-bdot{width:30px;height:30px;border-radius:50%;background:#fff;border:2px solid #E5E7EB;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:#111;box-shadow:0 1px 2px rgba(0,0,0,.08)}' +
    '.ccfbx-bmark.on .ccfbx-bdot{background:var(--ccfbx-c,#1A1A1A);border-color:var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-t,#fff)}' +
    '.ccfbx-blab{position:absolute;top:34px;font-size:11px;font-weight:700;letter-spacing:.04em;color:#6B7280;white-space:nowrap}' +
    '.ccfbx-bmark.on .ccfbx-blab{color:var(--ccfbx-c,#1A1A1A)}' +
    '.ccfbx-items{margin-top:14px}' +
    '.ccfbx-item{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #f1f1f1}' +
    '.ccfbx-item img,.ccfbx-card img{object-fit:cover;border-radius:8px;background:#f5f5f5}' +
    // Horizon makes every img full width, over the width attribute: the size has to be set here.
    '.ccfbx-item img{width:56px;height:56px;flex:none}' +
    '.ccfbx-t{flex:1;min-width:0;font-size:13px}' +
    '.ccfbx-t b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.ccfbx-v{color:#6B7280;font-size:12px}' +
    '.ccfbx-p{font-size:13px;font-weight:700;text-align:right;white-space:nowrap}' +
    '.ccfbx-s{text-decoration:line-through;color:#9CA3AF;font-weight:400;font-size:12px;display:block}' +
    '.ccfbx-free{background:var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-t,#fff);border-radius:4px;padding:1px 6px;font-size:10px;font-weight:700;margin-left:4px}' +
    '.ccfbx-qty{display:inline-flex;align-items:center;border:1px solid #ddd;border-radius:6px;margin-top:4px}' +
    '.ccfbx-qty button{background:none;border:0;width:24px;height:24px;cursor:pointer;font-size:14px}' +
    '.ccfbx-qty span{min-width:20px;text-align:center;font-size:12px}' +
    '.ccfbx-rm{background:none;border:0;color:#6B7280;font-size:12px;text-decoration:underline;cursor:pointer;padding:0;margin-left:8px}' +
    '.ccfbx-banner{margin:14px 0 8px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--ccfbx-c,#1A1A1A) 10%,#fff);color:var(--ccfbx-c,#1A1A1A);font-size:13px;font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:8px}' +
    '.ccfbx-banner.locked{background:#FEF3C7;color:#92400E}' +
    '.ccfbx-more{background:none;border:0;color:#111;font-weight:700;cursor:pointer;font-size:13px;white-space:nowrap;text-decoration:underline}' +
    '.ccfbx-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:stretch}' +
    '.ccfbx-grid .ccfbx-card{height:100%}' +
    '.ccfbx-card .ccfbx-link b{min-height:2.6em;line-height:1.3}' +
    '.ccfbx-pr{min-height:1.4em;display:block}' +
    '.ccfbx-opt{display:block!important;min-height:30px}' +
    '.ccfbx-sizes{display:flex;flex-wrap:wrap;gap:4px}' +
    '.ccfbx-size{min-width:30px;padding:4px 7px;border:1px solid #D1D5DB;border-radius:6px;background:#fff;color:#111;font-size:11px;font-weight:600;line-height:1.2;cursor:pointer}' +
    '.ccfbx-size:hover{border-color:#111}' +
    '.ccfbx-size.on{background:#111;border-color:#111;color:#fff}' +
    '.ccfbx-card .ccfbx-add{margin-top:auto;width:100%}' +
    '.ccfbx-sub{font-size:13px;font-weight:700;margin:16px 0 8px}' +
    '.ccfbx-tiers{display:grid;gap:8px}' +
    '.ccfbx-tier{position:relative;border:1.5px solid #D1D5DB;border-radius:10px;padding:12px 6px 8px;text-align:center;display:flex;flex-direction:column;gap:2px;font-size:12px;background:#fff}' +
    '.ccfbx-tier b{font-size:14px}' +
    '.ccfbx-tier span{color:var(--ccfbx-c,#1A1A1A);font-weight:600}' +
    '.ccfbx-tier i{font-style:normal;font-size:11px;color:var(--ccfbx-c,#1A1A1A)}' +
    '.ccfbx-tier.on{border-color:var(--ccfbx-c,#1A1A1A);background:color-mix(in srgb,var(--ccfbx-c,#1A1A1A) 10%,#fff)}' +
    '.ccfbx-badge{position:absolute;top:-9px;left:50%;transform:translateX(-50%);background:var(--ccfbx-c,#4F46E5);color:var(--ccfbx-t,#fff)!important;border-radius:999px;padding:1px 8px;font-size:10px!important;white-space:nowrap}' +
    '.ccfbx-card{border:1px solid #eee;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;font-size:12px}' +
    '.ccfbx-card img{width:100%;aspect-ratio:1/1}' +
    '.ccfbx-card b{font-size:12px;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
    '.ccfbx-add{background:var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-t,#fff);border:0;border-radius:6px;padding:8px;font-weight:700;cursor:pointer;font-size:12px}' +
    '.ccfbx-add.buy{background:#111}' +
    '.ccfbx-link{display:flex;flex-direction:column;gap:6px;color:inherit;text-decoration:none}' +
    '.ccfbx-add[disabled]{background:#D1D5DB;color:#6B7280;cursor:default}' +
    '.ccfbx-nc{display:block;margin:2px 0 6px;font-size:11px;line-height:1.35;color:#6B7280}' +
    '.ccfbx-freetag{display:inline-block;margin:4px 0 2px 6px;padding:2px 8px;border-radius:999px;background:var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-t,#fff);font-size:11px;font-weight:800;letter-spacing:.04em;line-height:1.5;vertical-align:middle}' +
    '.ccfbx-chips{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0 4px}' +
    '.ccfbx-chip{border:1px dashed var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-c,#1A1A1A);border-radius:999px;padding:4px 10px;font-size:12px;font-weight:600}' +
    '.ccfbx-chip.on{background:var(--ccfbx-c,#1A1A1A);color:var(--ccfbx-t,#fff);border-style:solid}' +
    '.ccfbx-foot{border-top:1px solid #eee;padding:12px 16px}' +
    '.ccfbx-tot{display:flex;justify-content:space-between;font-size:15px;font-weight:700;margin-bottom:10px}' +
    '.ccfbx-go{display:block;width:100%;text-align:center;background:#111;color:#fff;border:0;border-radius:8px;padding:13px;font-size:15px;font-weight:700;cursor:pointer;text-decoration:none}' +
    '.ccfbx-view{display:block;text-align:center;margin-top:8px;font-size:13px;color:#374151}' +
    // Only what is inside fades: a see-through panel shows the page behind it. A press lands on the panel, not on the
    // backdrop, which would close it.
    '.ccfbx-body{transition:opacity .15s}.ccfbx-busy .ccfbx-body{opacity:.6}.ccfbx-busy>*{pointer-events:none}' +
    // Phase 99: savings banner.
    '.ccfbx-save{display:flex!important;align-items:center;gap:6px;margin:8px 0 0;padding:6px 10px;border-radius:4px;background:var(--sb-bg,#16A34A);color:var(--sb-t,#fff);font-size:14px;font-weight:600;line-height:1.3;animation:ccfbxSaveIn .3s ease}' +
    '.ccfbx-save b{font-weight:700}' +
    '.ccfbx-pop{flex:0 0 auto;width:22px;height:22px;display:inline-block!important;transform-origin:20% 90%}' +
    '.ccfbx-pop svg{width:22px;height:22px}' +
    '.ccfbx-pop svg{display:block}' +
    '.ccfbx-pop.fire{animation:ccfbxPop .6s cubic-bezier(.3,1.6,.5,1)}' +
    '@keyframes ccfbxPop{0%{transform:scale(1) rotate(0)}30%{transform:scale(1.35) rotate(-18deg)}60%{transform:scale(.95) rotate(8deg)}100%{transform:scale(1) rotate(0)}}' +
    '@keyframes ccfbxSaveIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}' +
    '@media (prefers-reduced-motion:reduce){.ccfbx-save,.ccfbx-pop.fire{animation:none}}';

  CSS +=
    '.ccfbx-inl{font-family:inherit;color:#111}' +
    '.ccfbx-inl.top{padding:0 0 10px}' +
    '.ccfbx-inl.bottom{padding:6px 0 14px}' +
    '.ccfbx-inl.page{max-width:var(--page-width,120rem);margin:0 auto;padding-left:1.5rem;padding-right:1.5rem}' +
    '@media (min-width:750px){.ccfbx-inl.page{padding-left:5rem;padding-right:5rem}.ccfbx-inl.page .ccfbx-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}' +
    '.ccfbx-inl.page.top{padding-top:16px}' +
    '.drawer__inner > .ccfbx-inl.top{padding:0 1.5rem 4px;border-bottom:1px solid rgba(0,0,0,.08)}' +
    'cart-drawer-items > .ccfbx-inl.bottom{padding:6px 0 14px}' +
    '.ccfbx-inl .ccfbx-busy-in{opacity:.6;pointer-events:none}';

  var styled = false;
  function ensureStyle() {
    if (styled) return;
    styled = true;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.ccfbx-inl')) onClick(e);
    });
  }

  /**
   * Where the theme shows its cart: [{ top: [parent, before], bottom: [parent, before] }].
   * Dawn and most Shopify 2.0 themes: <cart-drawer> (#CartDrawer .drawer__inner, <cart-drawer-items>) and
   * <cart-items> on the /cart page.
   */
  function inlineHosts() {
    var out = [];
    var inner = document.querySelector('cart-drawer .drawer__inner');
    var dItems = document.querySelector('cart-drawer cart-drawer-items');
    if (inner && dItems) {
      var head = inner.querySelector('.drawer__header');
      out.push({ top: [inner, head ? head.nextSibling : inner.firstChild], bottom: [dItems, null], extra: '' });
    }
    var pItems = document.querySelector('cart-items:not(cart-drawer-items)') || document.querySelector('#main-cart-items');
    if (pItems && pItems.parentNode) {
      out.push({ top: [pItems.parentNode, pItems], bottom: [pItems.parentNode, pItems.nextSibling], extra: ' page' });
    }
    return out;
  }

  function place(where, cls, html, extra) {
    var parent = where[0];
    var el = null;
    for (var i = 0; i < parent.children.length; i++) {
      if (parent.children[i].classList.contains('ccfbx-inl') && parent.children[i].classList.contains(cls)) el = parent.children[i];
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'ccfbx-inl ' + cls + (extra || '');
      parent.insertBefore(el, where[1] && where[1].parentNode === parent ? where[1] : null);
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /** Puts the progress bar and the free-product picker into the theme's cart. Returns false when there is none. */
  function renderInline() {
    var hosts = inlineHosts();
    if (!hosts.length || !state.offer) return false;
    ensureStyle();
    var busy = state.busy ? ' ccfbx-busy-in' : '';
    var top = '<div class="' + busy + '">' + progressHtml(state.offer) + savingsHtml(state.offer) + '</div>';
    var bottom = '<div class="' + busy + '">' + pickerHtml() + '</div>';
    hosts.forEach(function (h) {
      place(h.top, 'top', top, h.extra);
      place(h.bottom, 'bottom', bottom, h.extra);
    });
    return true;
  }

  /** The theme redraws its cart after a change: put our blocks back (once per redraw). */
  var observing = false;
  var redrawTimer = null;
  function watchTheme() {
    if (observing || typeof MutationObserver !== 'function') return;
    observing = true;
    new MutationObserver(function () {
      if (!state.offer || redrawTimer) return;
      redrawTimer = setTimeout(function () {
        redrawTimer = null;
        var hosts = inlineHosts();
        var missing = hosts.some(function (h) {
          return !h.top[0].querySelector(':scope > .ccfbx-inl.top') || !h.bottom[0].querySelector(':scope > .ccfbx-inl.bottom');
        });
        if (missing) renderInline();
        arrangeThemeRows();
      }, 80);
    }).observe(document.body, { childList: true, subtree: true });
  }

  // ── Phase 137: Horizon ──
  /** Horizon's own cart icon: every version draws its count with renderCartBubble. */
  function isHorizon() {
    var icon = document.querySelector('cart-icon');
    return !!icon && typeof icon.renderCartBubble === 'function';
  }

  /**
   * The event Horizon redraws its cart count and cart drawer on (the same as in ccf-reels.js):
   * Shopify's standard event in 4.0 and newer, the theme's own 'cart:update' in 2.x and 3.x.
   * Neither may open the theme's cart drawer.
   */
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

  var tellTurn = 0; // only the newest answer is used

  /** The cart changed: themes that listen for cart:refresh hear it, and Horizon gets its own event. */
  function tellTheme() {
    document.documentElement.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));
    if (!isHorizon()) return;
    var turn = ++tellTurn;
    getJSON('/cart.js').then(function (cart) {
      if (turn === tellTurn && cart.item_count >= 0) tellHorizon(cart);
    }).catch(function () {});
  }

  /** After this script changed the cart, let the theme redraw its cart and the cart count. */
  function refreshTheme() {
    var onCartPage = /\/cart\/?$/.test(window.location.pathname || '');
    if (onCartPage) { window.location.reload(); return; }
    var drawer = document.querySelector('cart-drawer');
    if (drawer && typeof drawer.renderContents === 'function' && typeof drawer.getSectionsToRender === 'function') {
      // Dawn: the same redraw the theme does after Add to cart (drawer + cart count).
      var ids = drawer.getSectionsToRender().map(function (x) { return x.id; });
      origFetch('/?sections=' + encodeURIComponent(ids.join(','))).then(function (r) { return r.json(); }).then(function (sections) {
        try { drawer.renderContents({ id: null, sections: sections }); } catch (e) {}
      }).catch(function () {});
      return;
    }
    tellTheme();
  }

  function open() {
    if (!root) {
      ensureStyle();
      root = document.createElement('div');
      root.setAttribute('data-ccf-bxgy', '');
      document.body.appendChild(root);
      root.addEventListener('click', onClick);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && root.innerHTML) close(); });
    }
    state.open = true;
    render();
  }

  function close() {
    state.open = false;
    if (root) root.innerHTML = '';
    if (state.changed && /\/cart\/?$/.test(window.location.pathname || '')) window.location.reload();
    else if (state.changed) tellTheme();
    state.changed = false;
  }

  /**
   * Clean step bar: circles joined by a line, no box and no sentence.
   *   (Buy 1) No discount — (Buy 2) Get 1 free — (Buy 3) Get 2 free ...
   * Reached circles are green; the line fills up to the shopper's count.
   */
  // ── Phase 89b: the seller picks the template — 'circles' (default), 'boxed' or 'bar' ──
  function progressMessage(offer, paid) {
    var next = null;
    for (var i = 0; i < offer.tiers.length; i++) { if (paid < offer.tiers[i].minQty) { next = offer.tiers[i]; break; } }
    var top = offer.tiers[offer.tiers.length - 1];
    if (isBundle(offer)) {
      return next
        ? 'Add ' + (next.minQty - paid) + ' more to get ' + next.minQty + ' for ' + money(bundleCents(next))
        : 'Unlocked: ' + top.minQty + ' for ' + money(bundleCents(top));
    }
    // 'free': the count includes the free units (3 items = pay 2, get 1).
    if (isSameFree(offer)) {
      return next
        ? 'Add ' + (next.minQty - paid) + ' more to get ' + next.freeQty + ' Free'
        : 'Unlocked: ' + top.freeQty + ' Free';
    }
    return next
      ? 'Add ' + (next.minQty - paid) + ' more to unlock Buy ' + next.minQty + ', Get ' + next.freeQty + ' Free'
      : 'Unlocked: Buy ' + top.minQty + ', Get ' + top.freeQty + ' Free';
  }

  function progressMsgHtml(offer, style) {
    var paid = state.paid || 0;
    var max = offer.tiers[offer.tiers.length - 1].minQty || 1;
    var pct = Math.min(100, (paid / max) * 100);
    var msg = progressMessage(offer, paid);
    if (style === 'bar') {
      return '<div class="ccfbx-pbar" role="img" aria-label="' + esc(msg) + '"><div class="ccfbx-pmsg">' + esc(msg) + '</div>' +
        '<div class="ccfbx-ptrack"><div class="ccfbx-pfill" style="width:' + pct + '%"></div></div></div>';
    }
    var marks = offer.tiers.map(function (t) {
      return '<div class="ccfbx-bmark' + (paid >= t.minQty ? ' on' : '') + '" style="left:' + ((t.minQty / max) * 100) + '%">' +
        '<span class="ccfbx-bdot">' + t.minQty + '</span><span class="ccfbx-blab">' + (isBundle(offer) ? esc(money(bundleCents(t))) : t.freeQty + ' FREE') + '</span></div>';
    }).join('');
    return '<div class="ccfbx-box" role="img" aria-label="' + esc(msg) + '">' +
      '<div class="ccfbx-bhead"><span class="ccfbx-btitle">' + esc(offer.heading || (isBundle(offer) ? 'Mix & match' : 'Buy more, get free')) + '</span>' +
      '<span class="ccfbx-bcount">' + Math.min(paid, max) + ' / ' + max + '</span></div>' +
      '<div class="ccfbx-bmsg">' + esc(msg) + '</div>' +
      '<div class="ccfbx-btrack"><div class="ccfbx-bfill" style="width:' + pct + '%"></div>' + marks + '</div></div>';
  }

  // ── Phase 99: "You saved ₹N" banner under the progress bar, with a party popper ─────────────
  /** Money the shopper saves in this cart (minor units): the offer's discounts on the lines. */
  function cartSaved(cart) {
    if (!cart) return 0;
    var lines = 0;
    (cart.items || []).forEach(function (it) {
      var full = it.original_line_price != null ? it.original_line_price : it.price * it.quantity;
      var now = it.final_line_price != null ? it.final_line_price : full;
      if (full > now) lines += full - now;
    });
    return Math.max(lines, Number(cart.total_discount) || 0);
  }
  function bannerOf(offer) {
    var b = (offer && offer.savingsBanner) || {};
    var hex = /^#[0-9A-F]{6}$/i;
    return {
      enabled: b.enabled !== false,
      text: String(b.text || 'You saved {amount}').slice(0, 60),
      style: b.style === 'gradient' || b.style === 'pill' ? b.style : 'solid',
      bg: hex.test(b.bgColor || '') ? b.bgColor : '#16A34A',
      fg: hex.test(b.textColor || '') ? b.textColor : '#FFFFFF',
      popper: b.popper !== false,
    };
  }
  // A party popper: a striped cone (triangle) with sparks, drawn in SVG.
  var POPPER_SVG = '<svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">' +
    '<path d="M6 36 L16 12 L28 24 Z" fill="#FFC83D" stroke="#B7791F" stroke-width="1.2" stroke-linejoin="round"/>' +
    '<path d="M9.5 28 L13 19.5 M12.5 31 L18 17.5 M16.5 32.5 L22.5 20" stroke="#FF5A5F" stroke-width="2" stroke-linecap="round"/>' +
    '<circle cx="31" cy="8" r="2.2" fill="#3DA5FF"/><circle cx="24" cy="5" r="1.8" fill="#FF5A5F"/><circle cx="35" cy="16" r="1.8" fill="#7BD88F"/>' +
    '<path d="M21 11 l2-5 M27 14 l5-3 M26 19 l6 0" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>';
  function savingsHtml(offer) {
    var b = bannerOf(offer);
    var saved = cartSaved(state.cart);
    if (!b.enabled || !(saved > 0)) return '';
    var text = esc(b.text).replace(/\{amount\}/g, '<b>' + esc(money(saved)) + '</b>');
    // Phase 99b: one plain rectangle, the popper right after the text (the seller's sketch).
    return '<div class="ccfbx-save" role="status" data-saved="' + saved + '" style="--sb-bg:' + b.bg + ';--sb-t:' + b.fg + '">' +
      '<span class="ccfbx-save-t">' + text + '</span>' +
      (b.popper ? '<span class="ccfbx-pop">' + POPPER_SVG + '</span>' : '') + '</div>';
  }
  /** The visible savings banner inside `area`, if its popper is on. */
  function popperFor(area) {
    var list = (area || document).querySelectorAll('.ccfbx-save');
    for (var i = 0; i < list.length; i++) {
      var pop = list[i].querySelector('.ccfbx-pop');
      if (pop && pop.getBoundingClientRect().width > 0) { firePopper(pop, area); return true; }
    }
    return false;
  }
  // The popper bounces, shoots confetti out of its mouth, then the cart gets the usual confetti.
  function firePopper(pop, area) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    pop.classList.remove('fire');
    void pop.offsetWidth;
    pop.classList.add('fire');
    try {
      var r = pop.getBoundingClientRect();
      var ox = r.left + r.width * 0.55, oy = r.top + r.height * 0.4;
      var cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      var W = window.innerWidth, H = window.innerHeight;
      cv.style.cssText = 'position:fixed;inset:0;width:' + W + 'px;height:' + H + 'px;pointer-events:none;z-index:2147483647';
      document.body.appendChild(cv);
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = W * dpr; cv.height = H * dpr;
      var ctx = cv.getContext('2d');
      ctx.scale(dpr, dpr);
      var colors = ['#FFC83D', '#FF5A5F', '#3DA5FF', '#7BD88F', '#FFFFFF', '#B57BFF'];
      var parts = [];
      for (var i = 0; i < 60; i++) {
        // Up and to the left, in a cone, like out of a real popper.
        var ang = (-150 + Math.random() * 80) * Math.PI / 180;
        var sp = 5 + Math.random() * 7;
        parts.push({ x: ox, y: oy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: 3 + Math.random() * 4,
          a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4, c: colors[i % colors.length], round: Math.random() < 0.35 });
      }
      var start = null, LIFE = 1600;
      (function frame(ts) {
        if (start === null) start = ts;
        var t = ts - start;
        ctx.clearRect(0, 0, W, H);
        ctx.globalAlpha = t > LIFE - 400 ? Math.max(0, (LIFE - t) / 400) : 1;
        parts.forEach(function (p) {
          p.vy += 0.25; p.vx *= 0.98; p.x += p.vx; p.y += p.vy; p.a += p.va;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
          if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r / 2, 0, Math.PI * 2); ctx.fill(); }
          else ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
          ctx.restore();
        });
        if (t < LIFE) window.requestAnimationFrame(frame); else cv.remove();
      })(performance.now());
    } catch (e) {}
    var host = area || cartArea();
    if (host) setTimeout(function () { confetti(host); }, 450);
  }
  /** After a redraw: the popper fires when the saving went up (remembered per offer for the visit). */
  function celebrateSaving(offer) {
    if (!offer) return;
    var b = bannerOf(offer);
    var saved = cartSaved(state.cart);
    var key = 'ccfbx_saved_' + (offer.offerId || 'x');
    var before = 0;
    try { before = Number(window.sessionStorage.getItem(key)) || 0; window.sessionStorage.setItem(key, String(saved)); } catch (e) {}
    if (!b.enabled || !b.popper || !(saved > before)) return;
    try { window.sessionStorage.removeItem('ccfbx_confetti_at'); } catch (e) {}
    var tries = 0;
    (function look() {
      if (popperFor(cartArea())) return;
      if (++tries < 15) setTimeout(look, 150);
    })();
  }

  function progressHtml(offer) {
    if (offer.progressStyle === 'boxed' || offer.progressStyle === 'bar') {
      setColor(offer);
      return progressMsgHtml(offer, offer.progressStyle);
    }
    var paid = state.paid || 0;
    var same = isSameFree(offer);
    // Phase 93d: the circle says what the shopper buys ("Buy 2"), the label under it the reward
    // ("Get 1 free"). Same-product offers count the free items too, so those are taken off first.
    var buyOf = function (t) { return same ? t.minQty - t.freeQty : t.minQty; };
    var bought = paid;
    if (same) {
      var earned = 0;
      offer.tiers.forEach(function (t) { if (paid >= t.minQty) earned = t.freeQty; });
      bought = paid - earned;
    }
    var steps = buyOf(offer.tiers[0]) > 1 ? [{ q: 1, label: 'No discount' }] : [];
    offer.tiers.forEach(function (t) {
      steps.push({ q: buyOf(t), label: isBundle(offer) ? money(bundleCents(t)) : 'Get ' + t.freeQty + ' free' });
    });
    var at = -1;
    steps.forEach(function (st, i) { if (bought >= st.q) at = i; });
    var fill = 0;
    if (steps.length > 1 && at >= 0) {
      var part = 0;
      if (at < steps.length - 1) part = (bought - steps[at].q) / (steps[at + 1].q - steps[at].q);
      fill = Math.min(100, ((at + Math.max(0, Math.min(1, part))) / (steps.length - 1)) * 100);
    }
    var dotText = function (q) { return 'Buy ' + q; };
    var dots = steps.map(function (st, i) {
      var cls = i <= at ? ' on' : i === at + 1 ? ' next' : '';
      return '<div class="ccfbx-step' + cls + '"><div class="ccfbx-dot">' + dotText(st.q) + '</div>' +
        '<div class="ccfbx-lab">' + esc(st.label) + '</div></div>';
    }).join('');
    setColor(offer);
    return '<div class="ccfbx-prog" role="img" aria-label="' + esc('Bought ' + bought + '. ' + steps.map(function (st) { return dotText(st.q) + ': ' + st.label; }).join(', ')) + '">' +
      '<div class="ccfbx-steps"><div class="ccfbx-line"><div class="ccfbx-fill" style="width:' + fill + '%"></div></div>' + dots + '</div></div>';
  }

  // ── Phase 89: colours follow the shop's theme ('theme', default) or the seller's pick ('custom') ──
  function rgbHex(str) {
    var m = String(str || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?/i);
    if (!m) return null;
    if (m[4] !== undefined) {
      var a = m[4].indexOf('%') !== -1 ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      if (!(a >= 0.5)) return null;
    }
    return '#' + [m[1], m[2], m[3]].map(function (n) {
      var h = Math.max(0, Math.min(255, parseInt(n, 10))).toString(16);
      return h.length === 1 ? '0' + h : h;
    }).join('').toUpperCase();
  }
  function lum(hex) {
    function ch(i) { var c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
  }
  function usable(hex) { return !!hex && /^#[0-9A-F]{6}$/i.test(hex) && lum(hex) < 0.85; }
  var themeHexCache;
  function themeHex() {
    if (themeHexCache !== undefined) return themeHexCache;
    themeHexCache = null;
    try {
      var v = getComputedStyle(document.body).getPropertyValue('--color-button').trim();
      if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(v) && usable(rgbHex('rgb(' + v + ')'))) return (themeHexCache = rgbHex('rgb(' + v + ')'));
      var els = document.querySelectorAll('[name="checkout"], .cart__checkout-button, form[action*="/cart/add"] [type="submit"], .shopify-payment-button__button--unbranded');
      for (var i = 0; i < els.length; i++) {
        var c = rgbHex(getComputedStyle(els[i]).backgroundColor);
        if (usable(c)) return (themeHexCache = c);
      }
    } catch (e) {}
    return themeHexCache;
  }
  function setColor(offer) {
    var custom = /^#[0-9A-Fa-f]{6}$/.test(String(offer.progressColor || '')) ? offer.progressColor : '#1A1A1A';
    var col = offer.colorMode === 'custom' ? custom : (themeHex() || custom);
    var root = document.documentElement.style;
    root.setProperty('--ccfbx-c', col);
    root.setProperty('--ccfbx-t', 1.05 / (lum(col) + 0.05) >= 3 ? '#fff' : '#171A22');
  }

  function itemsHtml(cart) {
    if (!cart || !cart.items || !cart.items.length) return '<p class="ccfbx-v" style="text-align:center;margin:18px 0">Your cart is empty.</p>';
    return '<div class="ccfbx-items">' + displayOrder(cart.items).map(function (it) {
      var free = isFreeLine(it);
      var img = it.image ? '<img src="' + esc(it.image) + '" alt="" width="56" height="56">' : '';
      var variant = it.variant_title && it.variant_title !== 'Default Title' ? '<span class="ccfbx-v">' + esc(it.variant_title) + '</span>' : '';
      var full = it.original_line_price != null ? it.original_line_price : it.price * it.quantity;
      var now = it.final_line_price != null ? it.final_line_price : full;
      var price = now < full
        ? '<span class="ccfbx-s">' + money(full) + '</span>' + money(now)
        : money(now);
      var qty = free
        ? '<span class="ccfbx-v">Qty ' + it.quantity + '</span><button type="button" class="ccfbx-rm" data-rm="' + esc(it.key) + '">Remove</button>'
        : '<span class="ccfbx-qty"><button type="button" data-qty="' + esc(it.key) + '" data-n="' + (it.quantity - 1) + '" aria-label="Less">−</button><span>' + it.quantity +
          '</span><button type="button" data-qty="' + esc(it.key) + '" data-n="' + (it.quantity + 1) + '" aria-label="More">+</button></span>';
      return '<div class="ccfbx-item">' + img + '<div class="ccfbx-t"><b>' + esc(it.product_title) + (free ? '<span class="ccfbx-free">FREE</span>' : '') + '</b>' +
        variant + '<div>' + qty + '</div></div><div class="ccfbx-p">' + price + '</div></div>';
    }).join('') + '</div>';
  }

  function cardHtml(p, unlocked, next) {
    var v = p.variants.filter(function (x) { return String(x.id) === String(picked[p.id]); })[0] || p.variants[0];
    var link = p.handle ? '/products/' + encodeURIComponent(p.handle) : '';
    var img = p.image ? '<img src="' + esc(p.image) + '" alt="" loading="lazy">' : '';
    var head = link ? '<a class="ccfbx-link" href="' + esc(link) + '">' + img + '<b>' + esc(p.title) + '</b></a>' : img + '<b>' + esc(p.title) + '</b>';
    // Every size as a button in a row that wraps: all sizes visible, no dropdown.
    var sel = p.variants.length > 1
      ? '<div class="ccfbx-sizes" role="radiogroup" aria-label="Choose size">' + p.variants.map(function (x) {
        var on = String(x.id) === String(v.id);
        return '<button type="button" class="ccfbx-size' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-size="' +
          esc(p.id) + '" data-v="' + esc(x.id) + '">' + esc(x.title) + '</button>';
      }).join('') + '</div>'
      : '';
    var price = unlocked
      ? '<span class="ccfbx-pr"><span class="ccfbx-s" style="display:inline">' + money(v.price) + '</span> <b style="display:inline;color:var(--ccfbx-c,#1A1A1A)">' + money(0) + '</b></span>'
      : '<span class="ccfbx-pr">' + money(v.price) + '</span>';
    // Locked: the shopper can still buy it at its price (it counts toward the offer when the offer covers it).
    return '<div class="ccfbx-card">' + head + price + '<div class="ccfbx-opt">' + sel + '</div>' +
      (unlocked
        ? '<button type="button" class="ccfbx-add" data-add="' + esc(p.id) + '">Get it free</button>'
        : freeInCart(p.id)
          ? '<button type="button" class="ccfbx-add" disabled>Already free in your cart</button>'
          : (countsTowardOffer(p.id) ? '' : '<span class="ccfbx-nc">Doesn&#39;t count toward this offer</span>') +
            '<button type="button" class="ccfbx-add buy" data-buy="' + esc(p.id) + '">Add to cart</button>') + '</div>';
  }

  /** Free products to pick (banner, cards, View more) and the offer steps. */
  function pickerHtml() {
    var offer = state.offer;
    var bundle = isBundle(offer);
    var same = isSameFree(offer) || bundle;
    var left = Math.max(0, (state.allowed || 0) - (state.picked || 0));
    // 'free' offers have nothing to pick: every card is a normal Add to cart.
    var unlocked = !same && left > 0;
    var pool = state.pool.filter(function (p) { return inPool(offer, p.id); });
    var html = '';
    if (pool.length) {
      var next = nextTier(offer.tiers, state.paid || 0);
      var bannerText = unlocked
        ? 'Pick ' + left + ' free item' + (left > 1 ? 's' : '') + ' below'
        : bundle
          ? (next ? 'Add ' + (next.minQty - (state.paid || 0)) + ' more to get ' + next.minQty + ' for ' + money(bundleCents(next)) : 'Best price unlocked · add more for another set')
        : next ? (same ? 'Add ' : 'Buy ') + (next.minQty - (state.paid || 0)) + ' more to get ' + next.freeQty + ' free' : (same ? 'Best offer unlocked' : 'You picked your free items');
      var showMoreBtn = !state.showMore && (pool.length > 2 || !state.moreDone);
      html += '<div class="ccfbx-banner' + (unlocked ? '' : ' locked') + '"><span>' + esc(bannerText) + '</span>' +
        (showMoreBtn ? '<button type="button" class="ccfbx-more" data-more>View more product ›</button>' : '') + '</div>';
      var list = state.showMore ? pool.concat(state.more.filter(function (p) { return inPool(offer, p.id); })) : pool.slice(0, 2);
      html += '<div class="ccfbx-grid' + (state.showMore ? ' all' : '') + '">' + list.map(function (p) { return cardHtml(p, unlocked, next); }).join('') + '</div>';
      if (state.showMore && !state.moreDone) html += '<button type="button" class="ccfbx-more" data-load style="display:block;margin:10px auto">Load more</button>';
    }

    // Discount steps as cards, like on the product page: buy more to get more.
    html += '<p class="ccfbx-sub">' + (bundle ? 'Mix &amp; match any of these' : 'Buy more, get more free') + '</p><div class="ccfbx-tiers" style="grid-template-columns:repeat(' +
      Math.min(4, offer.tiers.length) + ',1fr)">' + offer.tiers.map(function (t) {
      var on = (state.paid || 0) >= t.minQty;
      return '<div class="ccfbx-tier' + (on ? ' on' : '') + '">' + (t.badge ? '<span class="ccfbx-badge">' + esc(t.badge) + '</span>' : '') +
        (bundle
          ? '<b>Buy ' + t.minQty + '</b><span>for ' + esc(money(bundleCents(t))) + '</span>'
          : '<b>Buy ' + (same ? t.minQty - t.freeQty : t.minQty) + '</b>' + '<span>Get ' + t.freeQty + ' free</span>') + (on ? '<i>✓ Unlocked</i>' : '') + '</div>';
    }).join('') + '</div>';
    return html;
  }

  /**
   * Phase 141: makes `el` look like `want`, touching only what differs. The panel used to be built again on every
   * change, so it slid in each time, its photos blinked and it jumped back to the top.
   */
  function patch(el, want) {
    [].slice.call(el.attributes).forEach(function (a) { if (!want.hasAttribute(a.name)) el.removeAttribute(a.name); });
    [].slice.call(want.attributes).forEach(function (a) { if (el.getAttribute(a.name) !== a.value) el.setAttribute(a.name, a.value); });
    var old = [].slice.call(el.childNodes);
    var next = [].slice.call(want.childNodes);
    next.forEach(function (n, i) {
      var o = old[i];
      if (!o) el.appendChild(n);
      else if (o.nodeName !== n.nodeName) el.replaceChild(n, o);
      else if (n.nodeType === 1) patch(o, n);
      else if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue;
    });
    old.slice(next.length).forEach(function (o) { el.removeChild(o); });
  }

  function render() {
    if (renderInline()) { arrangeThemeRows(); return; }
    if (!root || !state.open) return;
    var offer = state.offer;
    var cart = state.cart;
    var html = '<div class="ccfbx-back" data-close></div><aside class="ccfbx' + (state.busy ? ' ccfbx-busy' : '') + '" role="dialog" aria-modal="true" aria-label="Your cart">' +
      '<div class="ccfbx-head"><span>' + esc(offer.heading || 'Your cart') + '</span><button type="button" class="ccfbx-x" data-close aria-label="Close">×</button></div>' +
      '<div class="ccfbx-body">' + progressHtml(offer) + savingsHtml(offer) + itemsHtml(cart) + pickerHtml();

    html += '</div><div class="ccfbx-foot"><div class="ccfbx-tot"><span>Total</span><span>' + money((cart && cart.total_price) || 0) + '</span></div>' +
      '<a class="ccfbx-go" href="/checkout">Checkout</a><a class="ccfbx-view" href="/cart">View cart</a></div></aside>';
    var want = document.createElement('template');
    want.innerHTML = '<div data-ccf-bxgy>' + html + '</div>';
    patch(root, want.content.firstChild);
  }

  function onClick(e) {
    var t = e.target.closest ? e.target.closest('[data-close],[data-add],[data-buy],[data-size],[data-more],[data-load],[data-rm],[data-qty]') : null;
    if (!t || state.busy) return;
    if (t.hasAttribute('data-size')) { picked[t.getAttribute('data-size')] = t.getAttribute('data-v'); render(); return; }
    if (t.hasAttribute('data-close')) { close(); return; }
    if (t.hasAttribute('data-more')) {
      state.showMore = true;
      if (!state.more.length && !state.moreDone) loadMore().then(render); else render();
      return;
    }
    if (t.hasAttribute('data-load')) { loadMore().then(render); return; }
    if (t.hasAttribute('data-rm')) { changeLine(t.getAttribute('data-rm'), 0); return; }
    if (t.hasAttribute('data-qty')) { changeLine(t.getAttribute('data-qty'), Math.max(0, Number(t.getAttribute('data-n')) || 0)); return; }
    if (t.hasAttribute('data-add') || t.hasAttribute('data-buy')) {
      var paid = t.hasAttribute('data-buy');
      var pid = t.getAttribute(paid ? 'data-buy' : 'data-add');
      var p = state.pool.concat(state.more).filter(function (x) { return x.id === pid; })[0];
      if (!p) return;
      var chosen = p.variants.filter(function (x) { return String(x.id) === String(picked[pid]); })[0] || p.variants[0];
      addFree(chosen.id, paid);
    }
  }

  /** Opens the panel when the cart holds a product with a 'bxgy' offer. productId: the one just added. */
  function start(productId, fromAdd) {
    return getJSON('/cart.js').then(function (cart) {
      var ids = [];
      if (productId) ids.push(String(productId));
      (cart.items || []).forEach(function (it) {
        if (!isFreeLine(it) && !isGiftLine(it) && ids.indexOf(String(it.product_id)) === -1) ids.push(String(it.product_id));
      });
      var i = 0;
      function tryNext() {
        if (i >= ids.length) return null;
        return offerFor(ids[i++]).then(function (o) { return o || tryNext(); });
      }
      return Promise.resolve(tryNext()).then(function (offer) {
        if (!offer) return;
        var same = state.offer && state.offer.offerId === offer.offerId;
        state.offer = offer;
        state.cart = cart;
        var poolReady = same && state.pool.length ? Promise.resolve(state.pool) : loadPool(offer);
        return poolReady.then(function (pool) {
          if (!same) { state.more = []; state.showMore = false; }
          state.pool = pool;
          watchTheme();
          if (!inlineHosts().length && (fromAdd || /\/cart\/?$/.test(window.location.pathname || ''))) open();
          return refresh();
        });
      });
    }).catch(function () {});
  }

  function afterAdd(res) {
    var pid = null;
    try {
      if (res && res.product_id) pid = res.product_id;
      else if (res && res.items && res.items[0]) pid = res.items[0].product_id;
    } catch (e) {}
    // Free items added by this panel do not reopen it.
    if (res && res.properties && res.properties._ccf_free) return;
    // Phase 138: a tier's free gift goes in 1.2 s after the shopper's own add. It shows in the list; it never opens the panel.
    var added = res ? res.items || [res] : [];
    if (added.length && added.every(isGiftLine)) { if (state.offer) refresh(); return; }
    setTimeout(function () { start(pid, true); }, 150);
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var p = origFetch(input, init);
    if (ADD_RE.test(url)) {
      p.then(function (r) {
        if (!r || !r.ok) return;
        r.clone().json().then(afterAdd).catch(function () { afterAdd(null); });
      }).catch(function () {});
    } else if (CHANGE_RE.test(url)) {
      // The shopper changed the cart in the theme (+ / − / remove): update the bar and free items.
      p.then(function () { setTimeout(function () { if (state.offer) refresh(); else start(null); }, 100); }).catch(function () {});
    }
    return p;
  };

  var origOpen = XMLHttpRequest.prototype.open;
  var origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ccfBxAdd = ADD_RE.test(String(url || ''));
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (this.__ccfBxAdd) {
      this.addEventListener('load', function () {
        if (this.status >= 200 && this.status < 300) {
          var res = null;
          try { res = JSON.parse(this.responseText); } catch (e) {}
          afterAdd(res);
        }
      });
    }
    return origSend.apply(this, arguments);
  };

  // ── "Buy it now" on a Buy X get Y product: add to cart and open the cart instead of going to checkout,
  // so the shopper sees the progress bar and the free items. Other products keep Buy it now as it is.
  var pageOffer = null;
  var BUY_NOW = '.shopify-payment-button__button, shopify-buy-it-now-button, [data-shopify="payment-button"], ' +
    '.shopify-payment-button button, .shopify-payment-button [role="button"]';

  function pageProductId() {
    var m = window.ShopifyAnalytics && window.ShopifyAnalytics.meta && window.ShopifyAnalytics.meta.product;
    if (m && m.id) return String(m.id);
    var f = document.querySelector('form[action*="/cart/add"] input[name="product-id"]');
    return f ? String(f.value) : '';
  }

  function openThemeCart() {
    var drawer = document.querySelector('cart-drawer');
    if (drawer && typeof drawer.renderContents === 'function' && typeof drawer.getSectionsToRender === 'function') {
      var ids = drawer.getSectionsToRender().map(function (x) { return x.id; });
      return origFetch('/?sections=' + encodeURIComponent(ids.join(','))).then(function (r) { return r.json(); }).then(function (sections) {
        drawer.renderContents({ id: null, sections: sections });
      }).catch(function () { window.location.href = '/cart'; });
    }
    if (!document.querySelector('cart-drawer, cart-notification')) window.location.href = '/cart';
    return Promise.resolve();
  }

  function onBuyNow(e) {
    if (!pageOffer) return;
    var path = e.composedPath ? e.composedPath() : [e.target];
    var btn = null;
    for (var i = 0; i < path.length; i++) {
      var el = path[i];
      if (el && el.matches && el.matches(BUY_NOW)) { btn = el; break; }
    }
    if (!btn) return;
    var form = btn.closest && btn.closest('form[action*="/cart/add"]');
    if (!form) {
      var wrap = btn.closest && btn.closest('product-info, .product, [id^="MainProduct"], main');
      form = (wrap && wrap.querySelector('form[action*="/cart/add"]:not([id*="installment"])')) ||
        document.querySelector('form[action*="/cart/add"]:not([id*="installment"])');
    }
    if (!form) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var data = new FormData(form);
    if (!data.get('quantity')) data.set('quantity', '1');
    // window.fetch (not origFetch): the add then refreshes the offer like any Add to cart.
    window.fetch('/cart/add.js', { method: 'POST', headers: { Accept: 'application/json' }, body: data })
      .then(function (r) { if (r.ok) return openThemeCart(); window.location.href = '/cart'; })
      .catch(function () { window.location.href = '/cart'; });
  }

  (function watchBuyNow() {
    var pid = pageProductId();
    if (!pid) return;
    offerFor(pid).then(function (o) {
      if (!o) return;
      pageOffer = o;
      ['click', 'pointerdown'].forEach(function (type) {
        document.addEventListener(type, function (e) {
          if (type === 'pointerdown') {
            // Some buy-now buttons act on press: stop it there too, the click does the work.
            var p = e.composedPath ? e.composedPath() : [e.target];
            for (var i = 0; i < p.length; i++) if (p[i] && p[i].matches && p[i].matches(BUY_NOW)) { e.stopImmediatePropagation(); return; }
            return;
          }
          onBuyNow(e);
        }, true);
      });
    });
  })();

  // Every page: when the cart already holds an offer product, the theme's cart shows the bar and the
  // free products (the /cart page opens the panel when the theme has no cart of its own).
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(null); });
  else start(null);

  window.CCFBxgyCart = { open: function () { return start(null); } };
})();
