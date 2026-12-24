/**
 * @jest-environment jsdom
 *
 * Storefront "Reels" (extensions/cartncodform-embed/assets/ccf-reels.js), phase 126.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-reels.js'), 'utf8');
const LIQUID = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/blocks/reels.liquid'), 'utf8');
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

const REELS = [
  { id: 'a1', videoUrl: 'https://cdn.shopify.com/a.mp4', posterUrl: 'https://cdn.shopify.com/a.jpg', caption: 'New <b>drop</b>',
    products: [{ id: '1', title: 'Linen kurta', handle: 'linen-kurta', image: 'https://cdn.shopify.com/k.jpg', variants: [
      { id: '11', title: 'S', available: false, price: '999.00' },
      { id: '12', title: 'M', available: true, price: '1199.00', compareAtPrice: '1499.00' },
      { id: '13', title: 'L', available: true, price: '1299.00' },
    ] }] },
  { id: 'b2', videoUrl: 'https://cdn.shopify.com/b.mp4', posterUrl: '', caption: '', products: [] },
];

let calls;

function setup({ reels = REELS, layout = 'stories', title = 'Watch & shop', page = 'home', design = 'false', addOk = true } = {}) {
  document.head.innerHTML = '';
  document.body.innerHTML = `<div class="ccf-reels-root" data-page="${page}" data-product-id="1" data-currency="INR" data-locale="en-IN" data-design-mode="${design}"></div>`;
  calls = [];
  global.fetch = jest.fn((url, opts) => {
    calls.push({ url: String(url), opts });
    if (String(url).indexOf('/apps/cartncodform/reels?') === 0) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, config: { enabled: true, layout, title }, reels }) });
    }
    if (url === '/cart/add.js') return Promise.resolve({ ok: addOk, json: () => Promise.resolve({}) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
  });
  window.HTMLMediaElement.prototype.play = jest.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = jest.fn();
  window.HTMLMediaElement.prototype.load = jest.fn();
  delete window.__ccfReels;
  // eslint-disable-next-line no-eval
  window.eval(SCRIPT);
}

const events = () => calls.filter((c) => c.url === '/apps/cartncodform/reels/event').map((c) => JSON.parse(c.opts.body));

afterEach(() => {
  const open = document.querySelector('.ccf-rp-close');
  if (open) open.click();
});

test('block: home and product pages, product id passed, script deferred', () => {
  expect(LIQUID).toMatch(/"templates": \["index", "product"/);
  expect(LIQUID).toMatch(/data-product-id="\{\{ product\.id \}\}"/);
  expect(LIQUID).toMatch(/ccf-reels\.js' \| asset_url \}\}" defer/);
});

test('asks for the page reels with the product id', async () => {
  setup({ page: 'product' });
  await flush();
  expect(calls[0].url).toBe('/apps/cartncodform/reels?page=product&productId=1');
});

test('stories: one bubble per reel, title shown, captions as text only', async () => {
  setup();
  await flush();
  expect(document.querySelector('.ccf-rl-title').textContent).toBe('Watch & shop');
  const items = document.querySelectorAll('.ccf-rl-item');
  expect(items).toHaveLength(2);
  expect(items[0].getAttribute('aria-label')).toBe('Watch: New <b>drop</b>');
  expect(document.querySelector('.ccf-rl b')).toBeNull();
  expect(items[1].getAttribute('aria-label')).toBe('Watch: Watch reel');
});

test('carousel: video cards load only when needed', async () => {
  setup({ layout: 'carousel' });
  await flush();
  const vids = document.querySelectorAll('.ccf-rl-card video');
  expect(vids).toHaveLength(2);
  expect(vids[0].getAttribute('src')).toBeNull();
  expect(vids[0].getAttribute('data-src')).toBe('https://cdn.shopify.com/a.mp4');
  expect(vids[0].preload).toBe('none');
});

test('no reels: hidden on the store, a hint in the theme editor', async () => {
  setup({ reels: [] });
  await flush();
  expect(document.querySelector('.ccf-reels-root').style.display).toBe('none');
  setup({ reels: [], design: 'true' });
  await flush();
  expect(document.querySelector('.ccf-rl-empty').textContent).toMatch(/Upload them/);
});

test('tap opens the player, counts one view, shows the product with only in-stock sizes', async () => {
  setup();
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  const player = document.querySelector('.ccf-rp');
  expect(player.getAttribute('role')).toBe('dialog');
  expect(player.querySelector('video').getAttribute('src')).toBe('https://cdn.shopify.com/a.mp4');
  expect(player.querySelector('.ccf-rp-cap').textContent).toBe('New <b>drop</b>');
  const options = [...player.querySelectorAll('select option')].map((o) => o.textContent);
  expect(options).toEqual(['M', 'L']);
  expect(player.querySelector('.ccf-rp-price').textContent).toContain('1,199');
  expect(player.querySelector('.ccf-rp-price s').textContent).toContain('1,499');
  expect(document.documentElement.style.overflow).toBe('hidden');
  await flush();
  expect(events()).toEqual([{ reelId: 'a1', type: 'view' }]);
});

test('phase 174: the bubble keeps its round size on every theme', async () => {
  setup();
  await flush();
  const look = window.getComputedStyle(document.querySelector('.ccf-rl-ring'));
  expect([look.display, look.width, look.height]).toEqual(['block', '76px', '76px']); // an inline span has no size
});

test.each(['PBarNextFrameWrapper', 'preview-bar-iframe'])('phase 174: the player stops above Shopify’s staff bar (%s)', async (id) => {
  setup();
  await flush();
  const bar = document.body.appendChild(document.createElement('div'));
  bar.id = id;
  Object.defineProperty(bar, 'offsetHeight', { value: 68 });
  document.querySelector('.ccf-rl-item').click();
  expect(document.querySelector('.ccf-rp').style.bottom).toBe('68px');
});

test('phase 174: shoppers have no staff bar, the player fills the screen', async () => {
  setup();
  await flush();
  document.querySelector('.ccf-rl-item').click();
  expect(document.querySelector('.ccf-rp').style.bottom).toBe('');
});

test('next / previous / Escape', async () => {
  setup();
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  document.querySelector('.ccf-rp-next').click();
  expect(document.querySelector('.ccf-rp video').getAttribute('src')).toBe('https://cdn.shopify.com/b.mp4');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  expect(document.querySelector('.ccf-rp video').getAttribute('src')).toBe('https://cdn.shopify.com/a.mp4');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(document.querySelector('.ccf-rp')).toBeNull();
  expect(document.documentElement.style.overflow).toBe('');
});

test('Add to cart adds the picked size and counts a cart event', async () => {
  setup();
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  const sel = document.querySelector('.ccf-rp select');
  sel.value = '13';
  sel.dispatchEvent(new Event('change'));
  document.querySelector('.ccf-rp-add').click();
  await flush();
  const add = calls.find((c) => c.url === '/cart/add.js');
  expect(JSON.parse(add.opts.body)).toEqual({ items: [{ id: 13, quantity: 1 }] });
  expect(events().map((e) => e.type)).toEqual(['view', 'cart']);
  expect(document.querySelector('.ccf-rp-toast').textContent).toMatch(/Added to cart/);
});

test('failed add shows an error and counts nothing', async () => {
  setup({ addOk: false });
  await flush();
  document.querySelectorAll('.ccf-rl-item')[0].click();
  document.querySelector('.ccf-rp-add').click();
  await flush();
  expect(document.querySelector('.ccf-rp-toast').textContent).toBe('Could not add. Try again.');
  expect(events().map((e) => e.type)).toEqual(['view']);
});

test('script stays small', () => {
  expect(Buffer.byteLength(SCRIPT)).toBeLessThan(25 * 1024);
});

describe('phase 127: pasted Instagram reels', () => {
  const IG = { id: 'c3', videoUrl: '', embedUrl: 'https://www.instagram.com/reel/ABCDE12/embed/', posterUrl: '', caption: 'From Insta',
    products: [{ id: '1', title: 'Linen kurta', handle: 'linen-kurta', image: 'https://cdn.shopify.com/k.jpg', variants: [{ id: '12', title: 'M', available: true, price: '1199.00' }] }] };

  test('plays in Instagram’s embed with the product card; video reels switch back', async () => {
    setup({ reels: [IG, REELS[1]] });
    await flush();
    const bubble = document.querySelector('.ccf-rl-item img');
    expect(bubble.src).toBe('https://cdn.shopify.com/k.jpg?width=160'); // product photo as the picture
    document.querySelector('.ccf-rl-item').click();
    const player = document.querySelector('.ccf-rp');
    expect(player.classList.contains('is-embed')).toBe(true);
    expect(document.querySelector('.ccf-rp-ig').getAttribute('src')).toBe(IG.embedUrl);
    expect(document.querySelector('.ccf-rp-prod a').textContent).toBe('Linen kurta');
    document.querySelector('.ccf-rp-next').click();
    expect(player.classList.contains('is-embed')).toBe(false);
    expect(document.querySelector('.ccf-rp-ig').getAttribute('src')).toBe('about:blank');
    expect(document.querySelector('.ccf-rp video').getAttribute('src')).toBe('https://cdn.shopify.com/b.mp4');
  });

  test('carousel: a picture card tagged Instagram, no video', async () => {
    setup({ reels: [IG], layout: 'carousel' });
    await flush();
    const card = document.querySelector('.ccf-rl-card');
    expect(card.querySelector('video')).toBeNull();
    expect(card.querySelector('.ccf-rl-ig').textContent).toBe('Instagram');
  });

  test('only real Instagram embed addresses are framed', async () => {
    setup({ reels: [{ ...IG, embedUrl: 'https://evil.example/embed/' }] });
    await flush();
    document.querySelector('.ccf-rl-item').click();
    expect(document.querySelector('.ccf-rp').classList.contains('is-embed')).toBe(false);
    expect(document.querySelector('.ccf-rp-ig').getAttribute('src')).toBeNull();
  });
});

/*
 * Phase 135: after Add to cart from a reel the theme's cart count and drawer are right without a reload.
 * The stand-ins below follow the public theme code (Shopify/horizon 2.0.3 to 4.5.1, Shopify/dawn 12 and 16):
 * the event names, the data each listener reads and what opens the drawer.
 */
describe('phase 135: the theme cart after an add', () => {
  const NEW_EVENT = 'shopify:cart:lines-update'; // Horizon 4.0 and newer
  const OLD_EVENT = 'cart:update';               // Horizon 2.x and 3.x
  const IMPORT_MAP = '<script type="importmap">{"imports":{"@shopify/events":"https://cdn.shopify.com/storefront/standard-events.js"}}</script>';
  let count;       // items in the shop's cart
  let sent;        // every cart event on the page
  let cartReply;   // replaces the /cart.js answer when set
  let cleanups = [];

  const listen = (name, fn) => {
    document.addEventListener(name, fn);
    cleanups.push(() => document.removeEventListener(name, fn));
  };
  const cartJson = (n) => ({
    token: 'tok', item_count: n, total_price: n * 119900, currency: 'INR', discount_codes: [],
    items: n ? [
      { key: '12:k', variant_id: 12, product_id: 1, quantity: n - 1 || 1, final_line_price: (n - 1 || 1) * 119900, properties: {} },
    ].concat(n > 1 ? [{ key: '99:k', variant_id: 99, product_id: 9, quantity: 1, final_line_price: 119900, properties: {} }] : []) : [],
  });
  const dawnIcon = (n) => (n ? `<i>cart</i><div class="cart-count-bubble"><span aria-hidden="true">${n}</span></div>` : '<i>empty</i>');
  const dawnDrawer = (n) => `<cart-drawer class="drawer${n ? '' : ' is-empty'}"><div id="CartDrawer"><div id="CartDrawer-Overlay"></div><div class="drawer__inner"><b class="lines">${n}</b></div></div></cart-drawer>`;
  const sections = { 'cart-icon-bubble': dawnIcon, 'cart-drawer': dawnDrawer };

  /** Opens the first reel on a page that also has `theme` on it. */
  async function open(theme, { start = 1, addOk = true } = {}) {
    setup({ addOk });
    count = start;
    cartReply = null;
    sent = [];
    [NEW_EVENT, OLD_EVENT, 'cart:refresh'].forEach((n) => listen(n, (e) => sent.push({ name: n, event: e })));
    const base = global.fetch;
    global.fetch = jest.fn((url, opts) => {
      const u = String(url);
      if (u === '/cart/add.js' && addOk) count += 1;
      const n = count;
      if (u === '/cart.js') { calls.push({ url: u }); return cartReply ? cartReply() : Promise.resolve({ ok: true, json: () => Promise.resolve(cartJson(n)) }); }
      if (u.indexOf('?sections=') !== -1) {
        calls.push({ url: u });
        const ids = u.split('?sections=')[1].split(',');
        return Promise.resolve({ ok: true, json: () => Promise.resolve(Object.fromEntries(ids.map((id) => [id, `<div id="shopify-section-${id}">${sections[id](n)}</div>`]))) });
      }
      // The panel reads a copy of the add reply, like a real Response allows.
      return base(url, opts).then((r) => Object.assign(r, { clone: () => r }));
    });
    const page = document.createElement('div');
    document.body.appendChild(page);
    const parts = theme(page, start);
    await flush();
    document.querySelector('.ccf-rl-item').click();
    return parts;
  }
  const tapAdd = async () => { document.querySelector('.ccf-rp-add').click(); await flush(12); };
  const names = () => sent.map((s) => s.name);
  const urls = () => calls.map((c) => c.url);
  const toastText = () => document.querySelector('.ccf-rp-toast').textContent;

  function horizonParts(page, start, autoOpen) {
    page.innerHTML = `<cart-icon><span class="bubble${start ? '' : ' visually-hidden'}">${start}</span></cart-icon>` +
      `<cart-drawer-component${autoOpen ? ' auto-open' : ''}><dialog></dialog><p class="lines">${start}</p></cart-drawer-component>`;
    const icon = page.querySelector('cart-icon');
    const drawer = page.querySelector('cart-drawer-component');
    const bubble = page.querySelector('.bubble');
    icon.renderCartBubble = (n) => { bubble.textContent = String(n); bubble.classList.toggle('visually-hidden', n === 0); };
    return {
      icon, drawer, bubble, lines: page.querySelector('.lines'),
      openDrawer: () => page.querySelector('dialog').setAttribute('open', ''),
      isOpen: () => page.querySelector('dialog').hasAttribute('open'),
      refetch: () => { page.querySelector('.lines').textContent = String(count); },
    };
  }
  const horizon4 = (page, start) => {
    document.head.insertAdjacentHTML('beforeend', IMPORT_MAP);
    const t = horizonParts(page, start, true);
    listen(NEW_EVENT, (e) => {
      if (t.drawer.hasAttribute('auto-open') && e.action === 'add') t.openDrawer();
      e.promise.then(({ cart, detail }) => {
        t.icon.renderCartBubble(cart?.totalQuantity ?? detail?.itemCount ?? 0);
        if (!detail?.sections) t.refetch();
      });
    });
    return t;
  };
  const horizon3 = (page, start) => {
    const t = horizonParts(page, start, true);
    listen(OLD_EVENT, (e) => {
      if (t.drawer.hasAttribute('auto-open')) t.openDrawer();
      t.icon.renderCartBubble(e.detail.data?.itemCount ?? 0);
      if (!e.detail.data.sections) t.refetch();
    });
    return t;
  };
  const dawn = (page, start) => {
    page.innerHTML = `<a id="cart-icon-bubble">${dawnIcon(start)}</a>${dawnDrawer(start)}`;
    const drawer = page.querySelector('cart-drawer');
    Object.assign(drawer, { renderContents: jest.fn(), close: jest.fn() });
    return { drawer, icon: page.querySelector('#cart-icon-bubble') };
  };

  afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

  test('Horizon 4 and newer: the count and the drawer follow, the drawer stays closed', async () => {
    const t = await open(horizon4);
    await tapAdd();
    expect(t.bubble.textContent).toBe('2');
    expect(t.lines.textContent).toBe('2');
    expect(t.isOpen()).toBe(false);
    expect(names()).toEqual(['cart:refresh', NEW_EVENT]);
    const ev = sent[1].event;
    expect(ev.action).toBe('update');
    expect(ev.context).toBe('dialog');
    expect(ev.lines.map((l) => [l.id, l.quantity])).toEqual([['12:k', 1]]); // only the line that changed
    const { cart, detail } = await ev.promise;
    expect(cart).toMatchObject({ id: 'gid://shopify/Cart/tok', totalQuantity: 2, cost: { totalAmount: { amount: '2398.00', currencyCode: 'INR' } } });
    expect(cart.lines).toHaveLength(2);
    expect(detail.items).toHaveLength(2);
    expect(document.querySelector('.ccf-rp')).not.toBeNull(); // the reel stays open
  });

  test('Horizon 2 and 3: the older event, and an auto-open drawer stays closed', async () => {
    const t = await open(horizon3);
    await tapAdd();
    expect(t.bubble.textContent).toBe('2');
    expect(t.lines.textContent).toBe('2');
    expect(t.isOpen()).toBe(false);
    expect(t.drawer.hasAttribute('auto-open')).toBe(true); // the seller's setting is back
    expect(names()).toEqual(['cart:refresh', OLD_EVENT]);
    expect(sent[1].event.detail.resource.item_count).toBe(2);
    // The stand-in does open on the theme's own event, so the check above means something.
    document.dispatchEvent(new CustomEvent(OLD_EVENT, { detail: { data: { itemCount: 2 } } }));
    expect(t.isOpen()).toBe(true);
  });

  test.each([['Horizon 4', horizon4], ['Horizon 3', horizon3]])('%s, empty cart: the hidden count shows 1', async (_n, theme) => {
    const t = await open(theme, { start: 0 });
    expect(t.bubble.classList.contains('visually-hidden')).toBe(true);
    await tapAdd();
    expect(t.bubble.textContent).toBe('1');
    expect(t.bubble.classList.contains('visually-hidden')).toBe(false);
  });

  test.each([1, 0])('Dawn with %i in the cart: new count and drawer contents, not opened, still closes', async (start) => {
    const t = await open(dawn, { start });
    await tapAdd();
    expect(t.icon.querySelector('.cart-count-bubble span').textContent).toBe(String(start + 1));
    expect(t.drawer.querySelector('.lines').textContent).toBe(String(start + 1));
    expect(t.drawer.classList.contains('is-empty')).toBe(false);
    expect(t.drawer.renderContents).not.toHaveBeenCalled(); // it always opens the drawer
    expect(names()).toEqual(['cart:refresh']);
    t.drawer.querySelector('#CartDrawer-Overlay').click();
    expect(t.drawer.close).toHaveBeenCalledTimes(1);
  });

  test('Dawn without a drawer asks for the icon only, in the shopper’s language', async () => {
    window.Shopify = { routes: { root: '/hi/' } };
    const icon = await open((page) => { page.innerHTML = `<a id="cart-icon-bubble">${dawnIcon(1)}</a>`; return page.firstChild; });
    await tapAdd();
    expect(urls().filter((u) => u.indexOf('sections') !== -1)).toEqual(['/hi/?sections=cart-icon-bubble']);
    expect(icon.querySelector('span').textContent).toBe('2');
    delete window.Shopify;
  });

  test('unknown theme: only today’s cart:refresh, its own look-alike elements are left alone', async () => {
    const html = '<cart-icon>1</cart-icon><cart-drawer><p>mine</p></cart-drawer>';
    const page = await open((p) => { p.innerHTML = html; return p; });
    await tapAdd();
    expect(names()).toEqual(['cart:refresh']);
    expect(urls().filter((u) => u === '/cart.js' || u.indexOf('sections') !== -1)).toEqual([]);
    expect(page.innerHTML).toBe(html);
    expect(toastText()).toMatch(/Added to cart/);
  });

  test.each([['Horizon 4', horizon4], ['Horizon 3', horizon3], ['Dawn', dawn]])('%s, failed add: nothing changes', async (_n, theme) => {
    const t = await open(theme, { addOk: false });
    const before = t.icon.innerHTML;
    await tapAdd();
    expect(t.icon.innerHTML).toBe(before);
    expect(names()).toEqual([]);
    expect(urls().filter((u) => u === '/cart.js' || u.indexOf('sections') !== -1)).toEqual([]);
    expect(toastText()).toBe('Could not add. Try again.');
  });

  test('a bad answer for the cart leaves the count alone and shows no error', async () => {
    const t = await open(horizon4);
    cartReply = () => Promise.resolve({ ok: false, status: 429, json: () => Promise.resolve({ status: 429 }) });
    await tapAdd();
    expect(t.bubble.textContent).toBe('1');
    expect(toastText()).toMatch(/Added to cart/);
  });

  test('two quick adds: a late answer to the first one is ignored', async () => {
    const t = await open(horizon4);
    let late;
    cartReply = () => new Promise((resolve) => { late = () => resolve({ ok: true, json: () => Promise.resolve(cartJson(2)) }); });
    await tapAdd();
    cartReply = null;
    await tapAdd();
    expect(t.bubble.textContent).toBe('3');
    late();
    await flush();
    expect(t.bubble.textContent).toBe('3');
  });

  // Last: the panel's script keeps its page listeners.
  test('the "Buy more, save more" panel still opens over the reel, once', async () => {
    const PANEL = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-bxgy-cart.js'), 'utf8');
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {}); // jsdom reports a page load here
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.Shopify = { shop: 't.myshopify.com' };
    const t = await open((page, start) => {
      const parts = horizon4(page, start);
      const base = global.fetch;
      global.fetch = jest.fn((url, opts) => (String(url).indexOf('/apps/cartncodform/discount-config') === 0
        ? Promise.resolve({ ok: true, json: () => Promise.resolve({ quantityTiers: { enabled: true, offerId: 'o', discountType: 'free', tiers: [{ minQty: 5, freeQty: 1 }] } }) })
        : base(url, opts)));
      // eslint-disable-next-line no-eval
      window.eval(PANEL);
      return parts;
    });
    const panels = () => document.querySelectorAll('[data-ccf-bxgy] aside.ccfbx').length;
    await flush();
    expect(panels()).toBe(0);
    await tapAdd();
    await wait(300);
    expect(panels()).toBe(1);
    expect(t.bubble.textContent).toBe('2');
    expect(names().filter((n) => n === NEW_EVENT)).toHaveLength(1);
    document.querySelector('[data-ccf-bxgy] .ccfbx-x').click();
    await wait(300);
    expect(panels()).toBe(0); // does not come back by itself
    expect(document.querySelector('.ccf-rp')).not.toBeNull();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    delete window.Shopify;
  });
});
