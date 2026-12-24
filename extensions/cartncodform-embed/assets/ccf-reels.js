/* ccf-reels.js — Shoppable reels (phase 126), ShopiReachBoost AI.
   Reads ready reels from GET /apps/cartncodform/reels?page=home|product&productId=… and shows them as
   Stories (round bubbles) or a Carousel (tall cards that play muted when on screen). A tap opens a
   full-screen player: swipe or arrow keys for the next reel, the tagged products with a size picker and
   Add to cart (/cart/add.js). Counters: POST /apps/cartncodform/reels/event { reelId, type: view|tap|cart }.
   No libraries; videos load only when needed. All text goes in with textContent. */
(function () {
  'use strict';

  var PROXY = '/apps/cartncodform/reels';
  var seen = {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Pasted Instagram reel links (phase 127) play in Instagram's own embedded player.
  var EMBED_RE = /^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]{5,40}\/embed\/$/;
  function embedOf(reel) {
    return reel && typeof reel.embedUrl === 'string' && EMBED_RE.test(reel.embedUrl) ? reel.embedUrl : '';
  }
  /** A picture for the bubble/card: the reel's poster, or the first product's photo. */
  function thumbOf(reel) {
    if (reel.posterUrl) return reel.posterUrl;
    var p = reel.products && reel.products[0];
    return (p && p.image) || '';
  }

  function money(amount, currency, locale) {
    var n = Number(amount);
    if (!isFinite(n)) return '';
    try {
      return new Intl.NumberFormat(locale || undefined, { style: 'currency', currency: currency || 'INR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
    } catch (e) {
      return (currency || '') + ' ' + n.toFixed(2);
    }
  }

  function sendEvent(reelId, type) {
    if (type === 'view') {
      if (seen[reelId]) return;
      seen[reelId] = true;
    }
    try {
      fetch(PROXY + '/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reelId: reelId, type: type }),
        keepalive: true,
      }).catch(function () {});
    } catch (e) { /* ignore */ }
  }

  function injectStyles() {
    if (document.getElementById('ccf-reels-styles')) return;
    var s = document.createElement('style');
    s.id = 'ccf-reels-styles';
    s.textContent = [
      '.ccf-rl,.ccf-rl *,.ccf-rp,.ccf-rp *{box-sizing:border-box}',
      '.ccf-rl{font-family:inherit;color:inherit}',
      '.ccf-rl-title{font-size:1.15em;font-weight:600;margin:0 0 12px}',
      '.ccf-rl-row{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 2px 8px;-webkit-overflow-scrolling:touch;scrollbar-width:none}',
      '.ccf-rl-row::-webkit-scrollbar{display:none}',
      '.ccf-rl-item{flex:0 0 auto;scroll-snap-align:start;background:none;border:0;padding:0;cursor:pointer;color:inherit;font:inherit;text-align:center}',
      '.ccf-rl-ring{display:block;margin:0 auto;width:76px;height:76px;border-radius:50%;padding:3px;background:linear-gradient(135deg,#F59E0B,#DB2777 55%,#7C3AED)}',
      '.ccf-rl-ring img,.ccf-rl-ring span{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover;border:3px solid #fff;background:#E5E7EB}',
      '.ccf-rl-name{display:block;max-width:80px;margin-top:6px;font-size:12px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ccf-rl-card{position:relative;width:170px;aspect-ratio:9/16;border-radius:14px;overflow:hidden;background:#111}',
      '.ccf-rl-card video,.ccf-rl-card img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
      '.ccf-rl-card .ccf-rl-cap{position:absolute;left:0;right:0;bottom:0;padding:24px 10px 10px;color:#fff;font-size:13px;text-align:left;background:linear-gradient(transparent,rgba(0,0,0,.65))}',
      '.ccf-rl-empty{padding:16px;border:1px dashed #9CA3AF;border-radius:10px;font-size:14px;color:#6B7280;text-align:center}',
      '.ccf-rp{position:fixed;inset:0;z-index:2147483000;background:#000;display:flex;align-items:center;justify-content:center;touch-action:none}',
      '.ccf-rp-stage{position:relative;height:100%;width:100%;max-width:min(100vw,calc(100vh * 9 / 16));background:#000}',
      '.ccf-rp-stage video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
      '.ccf-rp-ig{position:absolute;left:0;right:0;top:0;bottom:var(--ccf-foot,0px);width:100%;height:calc(100% - var(--ccf-foot,0px));border:0;background:#fff;display:none}',
      '.ccf-rp.is-embed .ccf-rp-ig{display:block}',
      '.ccf-rp.is-embed video,.ccf-rp.is-embed .ccf-rp-mute,.ccf-rp.is-embed .ccf-rp-bar{display:none}',
      '.ccf-rp.is-embed .ccf-rp-foot{background:#111;padding-top:12px}',
      '.ccf-rp.is-embed .ccf-rp-close{top:auto;bottom:calc(var(--ccf-foot,0px) + 10px)}',
      '.ccf-rl-ig{position:absolute;top:8px;right:8px;z-index:1;background:rgba(0,0,0,.55);color:#fff;font-size:11px;padding:2px 7px;border-radius:999px}',
      '.ccf-rl-ph{position:absolute;inset:0;background:linear-gradient(135deg,#F59E0B,#DB2777 55%,#7C3AED)}',
      '.ccf-rp-btn{position:absolute;z-index:3;width:40px;height:40px;border-radius:50%;border:0;background:rgba(0,0,0,.45);color:#fff;font-size:20px;line-height:40px;text-align:center;cursor:pointer;padding:0}',
      '.ccf-rp-close{top:14px;right:14px}',
      '.ccf-rp-mute{top:14px;left:14px;font-size:15px}',
      '.ccf-rp-nav{right:14px}',
      '.ccf-rp-prev{top:calc(50% - 46px)}',
      '.ccf-rp-next{top:calc(50% + 6px)}',
      '.ccf-rp-bar{position:absolute;top:6px;left:10px;right:10px;height:3px;border-radius:2px;background:rgba(255,255,255,.3);z-index:3;overflow:hidden}',
      '.ccf-rp-bar i{display:block;height:100%;width:0;background:#fff}',
      '.ccf-rp-foot{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:40px 12px 14px;background:linear-gradient(transparent,rgba(0,0,0,.7))}',
      '.ccf-rp-cap{color:#fff;font-size:14px;margin:0 0 10px}',
      '.ccf-rp-prods{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}',
      '.ccf-rp-prod{flex:0 0 auto;width:min(290px,86%);display:flex;gap:10px;align-items:center;background:#fff;color:#111;border-radius:12px;padding:8px}',
      '.ccf-rp-prod img{width:54px;height:54px;border-radius:8px;object-fit:cover;background:#F3F4F6;flex:0 0 auto}',
      '.ccf-rp-info{flex:1;min-width:0}',
      '.ccf-rp-info a{display:block;color:#111;font-size:13px;font-weight:600;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ccf-rp-price{font-size:13px;margin-top:2px}',
      '.ccf-rp-price s{color:#6B7280;margin-left:6px;font-size:12px}',
      '.ccf-rp-info select{margin-top:4px;max-width:100%;font-size:12px;padding:3px 4px;border:1px solid #D1D5DB;border-radius:6px;background:#fff;color:#111}',
      '.ccf-rp-add{flex:0 0 auto;border:0;border-radius:8px;background:#111;color:#fff;font-size:13px;font-weight:600;padding:10px 12px;cursor:pointer}',
      '.ccf-rp-add[disabled]{opacity:.5;cursor:default}',
      '.ccf-rp-toast{position:absolute;left:50%;top:64px;transform:translateX(-50%);z-index:4;background:#fff;color:#111;border-radius:999px;padding:8px 14px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.25);white-space:nowrap}',
      '.ccf-rp-toast a{color:#111;font-weight:600;margin-left:8px}',
      '@media (min-width:750px){.ccf-rl-card{width:200px}}',
    ].join('');
    document.head.appendChild(s);
  }

  function lockScroll(on) {
    var d = document.documentElement;
    if (on) {
      d.setAttribute('data-ccf-rp-overflow', d.style.overflow || '');
      d.style.overflow = 'hidden';
    } else if (d.hasAttribute('data-ccf-rp-overflow')) {
      d.style.overflow = d.getAttribute('data-ccf-rp-overflow');
      d.removeAttribute('data-ccf-rp-overflow');
    }
  }

  /* The theme's cart after an add (phase 135) */
  var cartTurn = 0; // after two quick adds, draw only the newest answer

  /** Horizon 4+ hears Shopify's standard event, 2.x and 3.x the theme's own 'cart:update'. */
  function tellHorizon(cart, variantId) {
    var items = cart.items || [];
    var detail = { itemCount: cart.item_count, items: items };
    if ([].some.call(document.querySelectorAll('script[type=importmap]'), function (m) { return /\/standard-events\.js/.test(m.textContent); })) {
      var cost = function (cents) { return { totalAmount: { amount: (cents / 100).toFixed(2), currencyCode: cart.currency } }; };
      var lines = items.map(function (it) { return { id: it.key, quantity: it.quantity, cost: cost(it.final_line_price) }; });
      var added = lines.filter(function (l, i) { return items[i].variant_id === variantId; });
      var ev = new Event('shopify:cart:lines-update', { bubbles: true, cancelable: true });
      ev.action = 'update'; // 'add' would open the cart drawer over the reel
      ev.context = 'dialog';
      ev.lines = added.length ? added : lines;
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

  /** Dawn and its relatives: new count and drawer contents, without opening the drawer. */
  function redrawDawn(turn) {
    var bubble = document.getElementById('cart-icon-bubble');
    var drawer = document.querySelector('cart-drawer');
    var box = drawer && drawer.renderContents && drawer.querySelector('#CartDrawer');
    var ids = (bubble ? ['cart-icon-bubble'] : []).concat(box ? ['cart-drawer'] : []);
    if (!ids.length) return;
    var root = ((window.Shopify || {}).routes || {}).root || '/';
    fetch(root + '?sections=' + ids.join(',')).then(function (r) { return r.json(); }).then(function (data) {
      if (turn !== cartTurn) return;
      var parse = function (id) { return new DOMParser().parseFromString(data[id] || '', 'text/html').body; };
      var doc = parse('cart-icon-bubble');
      var count = doc.querySelector('#cart-icon-bubble') || doc.firstElementChild;
      if (bubble && count) bubble.innerHTML = count.innerHTML;
      var fresh = box && parse('cart-drawer').querySelector('#CartDrawer');
      if (!fresh) return;
      box.innerHTML = fresh.innerHTML;
      drawer.classList.toggle('is-empty', !!fresh.closest('.is-empty'));
      var shade = box.querySelector('#CartDrawer-Overlay');
      if (shade) shade.addEventListener('click', function () { drawer.close(); });
    }).catch(function () {});
  }

  function refreshCart(variantId) {
    var turn = ++cartTurn;
    try {
      document.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));
      document.dispatchEvent(new CustomEvent('ccf:cart-added', { bubbles: true }));
      var icon = document.querySelector('cart-icon');
      if (!icon || !icon.renderCartBubble) { redrawDawn(turn); return; } // not Horizon
      fetch('/cart.js').then(function (r) { return r.json(); }).then(function (cart) {
        if (turn === cartTurn && cart.item_count >= 0) tellHorizon(cart, variantId);
      }).catch(function () {});
    } catch (e) { /* the item is in the cart: no error */ }
  }

  /* Full-screen player */
  function openPlayer(reels, start, opts) {
    injectStyles();
    var index = start;
    var muted = true;
    var root = el('div', 'ccf-rp');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Reels');
    var stage = el('div', 'ccf-rp-stage');
    var bar = el('div', 'ccf-rp-bar');
    var barFill = el('i');
    bar.appendChild(barFill);
    var video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.loop = true;
    video.muted = true;
    video.preload = 'auto';
    var close = el('button', 'ccf-rp-btn ccf-rp-close', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    var mute = el('button', 'ccf-rp-btn ccf-rp-mute', '🔇');
    mute.type = 'button';
    mute.setAttribute('aria-label', 'Sound on');
    var prev = el('button', 'ccf-rp-btn ccf-rp-nav ccf-rp-prev', '↑');
    prev.type = 'button';
    prev.setAttribute('aria-label', 'Previous reel');
    var next = el('button', 'ccf-rp-btn ccf-rp-nav ccf-rp-next', '↓');
    next.type = 'button';
    next.setAttribute('aria-label', 'Next reel');
    var foot = el('div', 'ccf-rp-foot');
    var ig = document.createElement('iframe');
    ig.className = 'ccf-rp-ig';
    ig.title = 'Instagram reel';
    ig.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
    ig.setAttribute('scrolling', 'no');
    ig.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    stage.appendChild(video);
    stage.appendChild(ig);
    stage.appendChild(bar);
    stage.appendChild(close);
    stage.appendChild(mute);
    stage.appendChild(prev);
    stage.appendChild(next);
    stage.appendChild(foot);
    root.appendChild(stage);
    // Shopify's bar for the store's own staff would cover Add to cart: stop above it.
    var own = document.getElementById('PBarNextFrameWrapper') || document.getElementById('preview-bar-iframe');
    if (own && own.offsetHeight) root.style.bottom = own.offsetHeight + 'px';
    document.body.appendChild(root);
    lockScroll(true);
    var lastFocus = document.activeElement;

    function toast(text, withLink) {
      var old = stage.querySelector('.ccf-rp-toast');
      if (old) old.remove();
      var t = el('div', 'ccf-rp-toast', text);
      if (withLink) {
        var a = el('a', null, 'View cart');
        a.href = '/cart';
        t.appendChild(a);
      }
      stage.appendChild(t);
      setTimeout(function () { if (t.parentNode) t.remove(); }, 3500);
    }

    function productCard(reel, p) {
      var card = el('div', 'ccf-rp-prod');
      if (p.image) {
        var img = document.createElement('img');
        img.src = p.image + (p.image.indexOf('?') === -1 ? '?width=120' : '&width=120');
        img.alt = '';
        img.loading = 'lazy';
        card.appendChild(img);
      }
      var info = el('div', 'ccf-rp-info');
      var link = el('a', null, p.title);
      link.href = '/products/' + encodeURIComponent(p.handle || '');
      link.addEventListener('click', function () { sendEvent(reel.id, 'tap'); });
      info.appendChild(link);
      var price = el('div', 'ccf-rp-price');
      info.appendChild(price);
      var variants = (p.variants || []);
      var available = variants.filter(function (v) { return v.available; });
      var current = available[0] || variants[0] || null;
      function showPrice() {
        price.textContent = current ? money(current.price, opts.currency, opts.locale) : '';
        if (current && current.compareAtPrice && Number(current.compareAtPrice) > Number(current.price)) {
          price.appendChild(el('s', null, money(current.compareAtPrice, opts.currency, opts.locale)));
        }
      }
      showPrice();
      if (available.length > 1 || (available.length === 1 && available[0].title !== 'Default Title' && variants.length > 1)) {
        var sel = document.createElement('select');
        sel.setAttribute('aria-label', 'Choose an option for ' + p.title);
        available.forEach(function (v) {
          var o = document.createElement('option');
          o.value = v.id;
          o.textContent = v.title;
          sel.appendChild(o);
        });
        sel.addEventListener('change', function () {
          current = available.filter(function (v) { return String(v.id) === sel.value; })[0] || current;
          showPrice();
        });
        info.appendChild(sel);
      }
      card.appendChild(info);
      var add = el('button', 'ccf-rp-add', available.length ? 'Add to cart' : 'Sold out');
      add.type = 'button';
      if (!available.length) add.disabled = true;
      add.addEventListener('click', function () {
        if (!current || add.disabled) return;
        var id = Number(current.id);
        add.disabled = true;
        add.textContent = 'Adding…';
        fetch('/cart/add.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ items: [{ id: id, quantity: 1 }] }),
        }).then(function (r) {
          if (!r.ok) throw new Error('add');
          sendEvent(reel.id, 'cart');
          toast('Added to cart', true);
          refreshCart(id);
        }).catch(function () {
          toast('Could not add. Try again.', false);
        }).then(function () {
          add.disabled = false;
          add.textContent = 'Add to cart';
        });
      });
      card.appendChild(add);
      return card;
    }

    function show(i) {
      index = (i + reels.length) % reels.length;
      var reel = reels[index];
      var embed = embedOf(reel);
      video.pause();
      root.classList.toggle('is-embed', !!embed);
      if (embed) {
        video.removeAttribute('src');
        video.removeAttribute('poster');
        if (ig.getAttribute('src') !== embed) ig.setAttribute('src', embed);
      } else {
        if (ig.getAttribute('src')) ig.setAttribute('src', 'about:blank');
        video.poster = reel.posterUrl || '';
        video.src = reel.videoUrl;
        video.muted = muted;
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      }
      sendEvent(reel.id, 'view');
      while (foot.firstChild) foot.removeChild(foot.firstChild);
      if (reel.caption) foot.appendChild(el('p', 'ccf-rp-cap', reel.caption));
      if (reel.products && reel.products.length) {
        var row = el('div', 'ccf-rp-prods');
        reel.products.forEach(function (p) { row.appendChild(productCard(reel, p)); });
        foot.appendChild(row);
      }
      prev.style.display = next.style.display = reels.length > 1 ? '' : 'none';
      barFill.style.width = '0';
      // Instagram's player sits above the product cards instead of under them.
      root.style.setProperty('--ccf-foot', embed ? (foot.offsetHeight || 0) + 'px' : '0px');
    }

    function closePlayer() {
      video.pause();
      video.removeAttribute('src');
      try { video.load(); } catch (e) { /* jsdom */ }
      ig.removeAttribute('src');
      document.removeEventListener('keydown', onKey);
      root.remove();
      lockScroll(false);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    function onKey(e) {
      if (e.key === 'Escape') closePlayer();
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') show(index + 1);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') show(index - 1);
    }

    video.addEventListener('timeupdate', function () {
      if (video.duration) barFill.style.width = Math.min(100, (video.currentTime / video.duration) * 100) + '%';
    });
    video.addEventListener('click', function () {
      if (video.paused) { var p = video.play(); if (p && p.catch) p.catch(function () {}); } else video.pause();
    });
    close.addEventListener('click', closePlayer);
    prev.addEventListener('click', function () { show(index - 1); });
    next.addEventListener('click', function () { show(index + 1); });
    mute.addEventListener('click', function () {
      muted = !muted;
      video.muted = muted;
      mute.textContent = muted ? '🔇' : '🔊';
      mute.setAttribute('aria-label', muted ? 'Sound on' : 'Sound off');
    });
    document.addEventListener('keydown', onKey);
    var startY = null;
    stage.addEventListener('touchstart', function (e) {
      if (e.target.closest && e.target.closest('.ccf-rp-foot')) { startY = null; return; }
      startY = e.touches[0].clientY;
    }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      if (startY == null) return;
      var dy = e.changedTouches[0].clientY - startY;
      startY = null;
      if (dy < -50) show(index + 1);
      else if (dy > 50) show(index - 1);
    });
    var wheelAt = 0;
    stage.addEventListener('wheel', function (e) {
      var now = Date.now();
      if (now - wheelAt < 600 || Math.abs(e.deltaY) < 30) return;
      wheelAt = now;
      show(index + (e.deltaY > 0 ? 1 : -1));
    }, { passive: true });

    show(start);
    close.focus();
    return { close: closePlayer, show: show };
  }

  /* Row on the page */
  function renderRow(root, data, opts) {
    var reels = data.reels;
    var wrap = el('div', 'ccf-rl');
    if (data.config && data.config.title) wrap.appendChild(el('h2', 'ccf-rl-title', data.config.title));
    var row = el('div', 'ccf-rl-row');
    var carousel = data.config && data.config.layout === 'carousel';
    var cardVideos = [];
    reels.forEach(function (reel, i) {
      var b = el('button', 'ccf-rl-item');
      b.type = 'button';
      var label = reel.caption || (reel.products[0] && reel.products[0].title) || 'Watch reel';
      b.setAttribute('aria-label', 'Watch: ' + label);
      var thumb = thumbOf(reel);
      if (carousel && embedOf(reel)) {
        // No video file to preview: a picture (or colours) with an Instagram tag.
        var igCard = el('div', 'ccf-rl-card');
        if (thumb) {
          var pic = document.createElement('img');
          pic.src = thumb + (thumb.indexOf('?') === -1 ? '?width=400' : '&width=400');
          pic.alt = '';
          pic.loading = 'lazy';
          igCard.appendChild(pic);
        } else {
          igCard.appendChild(el('span', 'ccf-rl-ph'));
        }
        igCard.appendChild(el('span', 'ccf-rl-ig', 'Instagram'));
        igCard.appendChild(el('div', 'ccf-rl-cap', label));
        b.appendChild(igCard);
      } else if (carousel) {
        var card = el('div', 'ccf-rl-card');
        var v = document.createElement('video');
        v.muted = true;
        v.loop = true;
        v.setAttribute('playsinline', '');
        v.setAttribute('muted', '');
        v.preload = 'none';
        if (reel.posterUrl) v.poster = reel.posterUrl;
        v.setAttribute('data-src', reel.videoUrl);
        card.appendChild(v);
        if (reel.caption || reel.products[0]) card.appendChild(el('div', 'ccf-rl-cap', label));
        b.appendChild(card);
        cardVideos.push(v);
      } else {
        var ring = el('span', 'ccf-rl-ring');
        if (thumb) {
          var img = document.createElement('img');
          img.src = thumb + (thumb.indexOf('?') === -1 ? '?width=160' : '&width=160');
          img.alt = '';
          img.loading = 'lazy';
          ring.appendChild(img);
        } else {
          ring.appendChild(el('span'));
        }
        b.appendChild(ring);
        b.appendChild(el('span', 'ccf-rl-name', label));
      }
      b.addEventListener('click', function () { openPlayer(reels, i, opts); });
      row.appendChild(b);
    });
    wrap.appendChild(row);
    root.appendChild(wrap);

    // Carousel cards play muted only while on screen.
    if (cardVideos.length && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var v = en.target;
          if (en.isIntersecting) {
            if (!v.src && v.getAttribute('data-src')) v.src = v.getAttribute('data-src');
            var p = v.play();
            if (p && p.catch) p.catch(function () {});
          } else {
            v.pause();
          }
        });
      }, { threshold: 0.6 });
      cardVideos.forEach(function (v) { io.observe(v); });
    }
  }

  function init(root) {
    if (root.getAttribute('data-ccf-ready')) return;
    root.setAttribute('data-ccf-ready', '1');
    var opts = {
      currency: root.getAttribute('data-currency') || 'INR',
      locale: root.getAttribute('data-locale') || undefined,
    };
    var design = root.getAttribute('data-design-mode') === 'true';
    var page = root.getAttribute('data-page') === 'product' ? 'product' : 'home';
    var url = PROXY + '?page=' + page;
    var pid = root.getAttribute('data-product-id');
    if (pid) url += '&productId=' + encodeURIComponent(pid);
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.ok || !data.reels || !data.reels.length) {
          if (design) {
            injectStyles();
            root.appendChild(el('div', 'ccf-rl-empty', 'Your reels show here. Upload them in the ShopiReachBoost app under Reels.'));
          } else {
            root.style.display = 'none';
          }
          return;
        }
        injectStyles();
        renderRow(root, data, opts);
      })
      .catch(function () { if (!design) root.style.display = 'none'; });
  }

  function start() {
    var roots = document.querySelectorAll('.ccf-reels-root');
    for (var i = 0; i < roots.length; i++) init(roots[i]);
  }

  window.__ccfReels = { openPlayer: openPlayer, money: money };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  document.addEventListener('shopify:section:load', start);
})();
