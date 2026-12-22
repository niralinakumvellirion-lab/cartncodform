/**
 * Phase 137 — when the "Buy more, save more" panel (ccf-bxgy-cart.js) changes the cart, Horizon's cart count
 * and drawer follow without a page load. The stand-ins follow the public theme code (Shopify/horizon, Shopify/dawn).
 */
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-bxgy-cart.js'), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const NEW_EVENT = 'shopify:cart:lines-update'; // Horizon 4.0 and newer
const OLD_EVENT = 'cart:update';               // Horizon 2.x and 3.x
const IMPORT_MAP = '<script type="importmap">{"imports":{"@shopify/events":"https://cdn.shopify.com/storefront/standard-events.js"}}</script>';

const line = (key, id, pid, quantity, free) => ({
  key, variant_id: id, product_id: pid, quantity, price: 50000, original_line_price: 50000 * quantity,
  final_line_price: free ? 0 : 50000 * quantity, product_title: `P${pid}`, properties: free ? { _ccf_free: '1' } : {},
});
// Buy 2, get 1 of any product free.
const OFFER = { enabled: true, offerId: 'o', discountType: 'bxgy', targetMode: 'products', targetIds: ['1'], tiers: [{ minQty: 2, freeQty: 1 }], freeItems: { mode: 'any' } };

let lines;
let sent;
let badCart;
let cleanups = [];

const total = () => lines.reduce((t, l) => t + l.quantity, 0);
const listen = (name, fn) => {
  document.addEventListener(name, fn);
  cleanups.push(() => document.removeEventListener(name, fn));
};

function horizon(version, page) {
  if (version === 4) document.head.insertAdjacentHTML('beforeend', IMPORT_MAP);
  page.innerHTML = `<cart-icon><span class="bubble">${total()}</span></cart-icon><cart-drawer-component auto-open><dialog></dialog></cart-drawer-component>`;
  const icon = page.querySelector('cart-icon');
  const drawer = page.querySelector('cart-drawer-component');
  const dialog = page.querySelector('dialog');
  const bubble = page.querySelector('.bubble');
  icon.renderCartBubble = (n) => { bubble.textContent = String(n); bubble.classList.toggle('visually-hidden', n === 0); };
  if (version === 4) {
    listen(NEW_EVENT, (e) => {
      if (drawer.hasAttribute('auto-open') && e.action === 'add') dialog.setAttribute('open', '');
      e.promise.then(({ cart, detail }) => icon.renderCartBubble(cart?.totalQuantity ?? detail?.itemCount ?? 0));
    });
  } else {
    listen(OLD_EVENT, (e) => {
      if (drawer.hasAttribute('auto-open')) dialog.setAttribute('open', '');
      icon.renderCartBubble(e.detail.data?.itemCount ?? 0);
    });
  }
  return { bubble, drawer, isOpen: () => dialog.hasAttribute('open') };
}

/** A page with `theme` on it and the panel's script running. */
async function start(theme, startLines) {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="page"></div>';
  window.sessionStorage.clear();
  delete window.__ccfBxgyCart;
  lines = startLines;
  badCart = false;
  sent = [];
  [NEW_EVENT, OLD_EVENT, 'cart:refresh'].forEach((n) => listen(n, (e) => sent.push({ name: n, event: e })));
  window.Shopify = { shop: 'demo.myshopify.com', currency: { active: 'INR', rate: '1.0' } };
  window.fetch = global.fetch = jest.fn((url, init) => {
    const u = String(url);
    const ok = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body), clone() { return this; } });
    const cart = () => ({ token: 'tok', item_count: total(), total_price: 50000 * total(), currency: 'INR', items: lines.map((l) => ({ ...l })), discount_codes: [] });
    if (u.indexOf('/apps/cartncodform/discount-config') === 0) return ok({ quantityTiers: u.endsWith('product_id=1') ? OFFER : { enabled: false } });
    if (u === '/cart.js') return ok(badCart ? { ...cart(), item_count: undefined } : cart());
    if (u === '/cart/add.js') { lines[0].quantity += 1; return ok({ items: [{ ...lines[0] }] }); }
    if (u === '/cart/change.js' || u === '/cart/update.js') {
      const body = JSON.parse(init.body);
      const updates = body.updates || { [body.id]: body.quantity };
      lines = lines.map((l) => (updates[l.key] === undefined ? l : { ...l, quantity: Number(updates[l.key]) })).filter((l) => l.quantity > 0);
      return ok(cart());
    }
    if (u.indexOf('/?sections=') === 0) return ok({ 'cart-drawer': '', 'cart-icon-bubble': '' });
    return ok({ products: [] });
  });
  const t = theme(document.getElementById('page'));
  // eslint-disable-next-line no-eval
  window.eval(SRC);
  await wait(50);
  return t;
}

const names = () => sent.map((s) => s.name);
const panels = () => document.querySelectorAll('[data-ccf-bxgy] aside.ccfbx').length;
const post = (url, body) => window.fetch(url, { method: 'POST', body: JSON.stringify(body) });
const addOne = async () => { await post('/cart/add.js', { items: [{ id: 11, quantity: 1 }] }); await wait(250); };
const tap = async (label) => { document.querySelector(`[data-ccf-bxgy] [aria-label="${label}"]`).click(); await wait(50); };
const closePanel = async () => { document.querySelector('[data-ccf-bxgy] .ccfbx-x').click(); await wait(250); };

afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; delete window.Shopify; });

describe.each([[4, NEW_EVENT], [3, OLD_EVENT]])('Horizon %i', (version, eventName) => {
  const theme = (page) => horizon(version, page);

  test('a change in the panel shows in the theme once the panel is closed', async () => {
    const t = await start(theme, [line('k1', 11, 1, 1)]);
    await addOne();
    expect(panels()).toBe(1);
    await tap('More');
    expect(lines[0].quantity).toBe(3);
    await closePanel();
    expect(t.bubble.textContent).toBe('3');
    expect(names()).toEqual(['cart:refresh', eventName]);
    expect(t.isOpen()).toBe(false);
    expect(t.drawer.hasAttribute('auto-open')).toBe(true);
    expect(panels()).toBe(0); // the panel does not come back
  });

  test('taking the last item out hides the count', async () => {
    const t = await start(theme, [line('k1', 11, 1, 1)]);
    await addOne();
    await tap('Less');
    await tap('Less');
    await closePanel();
    expect(t.bubble.textContent).toBe('0');
    expect(t.bubble.classList.contains('visually-hidden')).toBe(true);
  });

  test('a free unit taken out while the panel is closed shows too, once', async () => {
    const t = await start(theme, [line('k1', 11, 1, 2), line('f1', 21, 2, 1, true)]);
    expect(names()).toEqual([]);
    await post('/cart/change.js', { id: 'k1', quantity: 1 }); // the shopper, in the theme's own drawer
    await wait(300);
    expect(lines.map((l) => l.key)).toEqual(['k1']);
    expect(t.bubble.textContent).toBe('1');
    expect(names()).toEqual(['cart:refresh', eventName]);
    expect(t.isOpen()).toBe(false);
    expect(panels()).toBe(0);
  });

  test('closing without a change sends nothing; a bad cart answer leaves the count alone', async () => {
    const t = await start(theme, [line('k1', 11, 1, 1)]);
    await addOne();
    await closePanel();
    expect(names()).toEqual([]);
    await addOne();
    await tap('More');
    badCart = true;
    await closePanel();
    expect(names()).toEqual(['cart:refresh']);
    expect(t.bubble.textContent).toBe('1');
  });
});

// Horizon's base.css: img { width: 100%; height: auto; }. It beats the width attribute.
test('the cart photo stays small in a theme that makes every image full width', async () => {
  await start((page) => {
    document.head.insertAdjacentHTML('beforeend', '<style>img { width: 100%; height: auto; }</style>');
    page.innerHTML = '<img id="own" src="/a.png" width="56" height="56">';
  }, [{ ...line('k1', 11, 1, 1), image: '/p.png' }]);
  await addOne();
  expect(window.getComputedStyle(document.getElementById('own')).width).toBe('100%'); // the theme's rule is on
  const photo = window.getComputedStyle(document.querySelector('[data-ccf-bxgy] .ccfbx-item img'));
  expect([photo.width, photo.height]).toEqual(['56px', '56px']);
  expect(photo.flexShrink).toBe('0');
});

// Phase 141: the panel was built again on every change, so it slid in each time, blinked and jumped to the top.
describe('the panel stays where it is while the cart changes', () => {
  const plain = (page) => { page.innerHTML = '<p></p>'; };
  const get = (sel) => document.querySelector(`[data-ccf-bxgy] ${sel}`);

  test('same panel, photo, scroll position and focus after + and −, with the new numbers', async () => {
    await start(plain, [{ ...line('k1', 11, 1, 1), image: '/p.png' }, { ...line('k2', 31, 3, 1), image: '/q.png' }]);
    const built = new Set();
    const seen = new MutationObserver(() => { if (get('aside.ccfbx')) built.add(get('aside.ccfbx')); });
    seen.observe(document.body, { childList: true, subtree: true });
    await addOne();
    const photo = get('.ccfbx-item img');
    get('.ccfbx-body').scrollTop = 40;
    get('[aria-label="More"]').focus();
    await tap('More');
    expect(get('.ccfbx-qty span').textContent).toBe('3');
    expect(get('.ccfbx-tot').textContent).toMatch(/2,000/);
    expect(document.activeElement).toBe(get('[aria-label="More"]'));
    await tap('Less');
    await tap('Less');
    await tap('Less'); // the first line is gone: the second one takes its place
    seen.disconnect();
    expect(document.querySelectorAll('[data-ccf-bxgy] .ccfbx-item')).toHaveLength(1);
    expect(get('.ccfbx-item b').textContent).toBe('P3');
    expect(get('.ccfbx-item img').getAttribute('src')).toBe('/q.png');
    expect(get('.ccfbx-item img')).toBe(photo);
    expect(get('.ccfbx-body').scrollTop).toBe(40);
    expect(built.size).toBe(1);
  });

  test('while the cart is changing the panel is not see-through, and a press cannot reach the backdrop', async () => {
    await start(plain, [line('k1', 11, 1, 1)]);
    await addOne();
    get('[aria-label="More"]').click();
    const style = (sel) => window.getComputedStyle(get(sel));
    expect(get('aside.ccfbx').classList.contains('ccfbx-busy')).toBe(true);
    expect([style('aside.ccfbx').opacity, style('.ccfbx-body').opacity]).toEqual([expect.not.stringMatching(/^0?\.\d/), expect.stringMatching(/^0?\.6$/)]);
    expect(style('aside.ccfbx').pointerEvents).not.toBe('none');
    expect([style('.ccfbx-head').pointerEvents, style('.ccfbx-body').pointerEvents, style('.ccfbx-foot').pointerEvents]).toEqual(['none', 'none', 'none']);
    get('aside.ccfbx').click();
    await wait(50);
    expect(panels()).toBe(1);
    expect(get('aside.ccfbx').classList.contains('ccfbx-busy')).toBe(false);
  });

  test('closed and opened again: one fresh panel with the cart as it is now', async () => {
    await start(plain, [line('k1', 11, 1, 1)]);
    await addOne();
    const first = get('aside.ccfbx');
    await closePanel();
    expect(panels()).toBe(0);
    await addOne();
    expect(panels()).toBe(1);
    expect(get('aside.ccfbx')).not.toBe(first);
    expect(get('.ccfbx-qty span').textContent).toBe('3');
  });
});

test('Horizon 4 gets the new cart in Shopify’s documented shape', async () => {
  await start((page) => horizon(4, page), [line('k1', 11, 1, 1)]);
  await addOne();
  await tap('More');
  await closePanel();
  const ev = sent.find((s) => s.name === NEW_EVENT).event;
  expect(ev.action).toBe('update');
  expect(ev.context).toBe('dialog');
  expect(ev.lines[0]).toMatchObject({ id: 'k1', quantity: 3 });
  const { cart, detail } = await ev.promise;
  expect(cart).toMatchObject({ id: 'gid://shopify/Cart/tok', totalQuantity: 3, cost: { totalAmount: { amount: '1500.00', currencyCode: 'INR' } }, discountCodes: [] });
  expect(detail.items).toHaveLength(1);
});

test('unknown theme: cart:refresh on close, as before, and nothing for a change with the panel closed', async () => {
  await start((page) => { page.innerHTML = '<cart-icon>1</cart-icon>'; }, [line('k1', 11, 1, 2), line('f1', 21, 2, 1, true)]);
  await post('/cart/change.js', { id: 'k1', quantity: 1 });
  await wait(300);
  expect(lines).toHaveLength(1);
  expect(names()).toEqual([]);
  await addOne();
  await tap('More');
  await closePanel();
  expect(names()).toEqual(['cart:refresh']);
});

test('Dawn: the theme’s own redraw, as before, and no Horizon event', async () => {
  const drawer = await start((page) => {
    page.innerHTML = '<a id="cart-icon-bubble">3</a><cart-drawer><div class="drawer__inner"><div class="drawer__header"></div><cart-drawer-items></cart-drawer-items></div></cart-drawer>';
    return Object.assign(page.querySelector('cart-drawer'), { renderContents: jest.fn(), getSectionsToRender: () => [{ id: 'cart-drawer' }, { id: 'cart-icon-bubble' }] });
  }, [line('k1', 11, 1, 2), line('f1', 21, 2, 1, true)]);
  await post('/cart/change.js', { id: 'k1', quantity: 1 });
  await wait(300);
  expect(drawer.renderContents).toHaveBeenCalledTimes(1);
  expect(names()).toEqual([]);
});
