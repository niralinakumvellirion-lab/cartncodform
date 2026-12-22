/**
 * Phase 138 — a free gift that our scripts add (ccf-tiers.js) or take out (ccf-gift-guard.js) shows in the theme's cart
 * count and drawer without a page load (ccf-theme-cart.js). The stand-ins follow the public theme code
 * (Shopify/horizon, Shopify/dawn).
 */
const fs = require('fs');
const path = require('path');

const EXT = path.join(__dirname, '../../extensions/cartncodform-embed');
const src = (name) => fs.readFileSync(path.join(EXT, 'assets', `${name}.js`), 'utf8');
const SCRIPTS = { theme: src('ccf-theme-cart'), guard: src('ccf-gift-guard'), panel: src('ccf-bxgy-cart'), tiers: src('ccf-tiers') };

const NEW_EVENT = 'shopify:cart:lines-update'; // Horizon 4.0 and newer
const OLD_EVENT = 'cart:update';               // Horizon 2.x and 3.x
const IMPORT_MAP = '<script type="importmap">{"imports":{"@shopify/events":"https://cdn.shopify.com/storefront/standard-events.js"}}</script>';

const TIERS = { enabled: true, tiers: [{ minQty: 2, percent: 10 }, { minQty: 3, percent: 15, gift: { variantId: '90', title: 'Wax' } }] };
const OFFER = { enabled: true, offerId: 'o', discountType: 'bxgy', targetMode: 'products', targetIds: ['3'], tiers: [{ minQty: 4, freeQty: 1 }], freeItems: { mode: 'any' } };

const kurta = (quantity) => ({ key: '12:a', variant_id: 12, product_id: 1, quantity, properties: {} });
const shirt = (quantity) => ({ key: '31:a', variant_id: 31, product_id: 3, quantity, properties: {} });
const gift = () => ({ key: '90:g', variant_id: 90, product_id: 9, quantity: 1, properties: { _ccf_gift: '1', _ccf_gift_for: '1', _ccf_gift_min: '3' } });

let lines;
let asked;      // every request, in order
let sent;       // cart events the theme could hear
let refuse;     // 'add' or 'take': the cart refuses our gift change
let hold;       // set to hold back the theme's sections and /cart.js answers
let cleanups = [];

const total = () => lines.reduce((t, l) => t + l.quantity, 0);
const names = () => sent.map((e) => e.type);
const reads = () => asked.filter((u) => u.indexOf('sections=') !== -1);
const pass = (ms) => jest.advanceTimersByTimeAsync(ms);
const listen = (name, fn) => {
  document.addEventListener(name, fn);
  cleanups.push(() => document.removeEventListener(name, fn));
};

// ── The themes ──
function horizon(version, page) {
  if (version === 4) document.head.insertAdjacentHTML('beforeend', IMPORT_MAP);
  page.innerHTML = `<cart-icon><span class="count">${total()}</span></cart-icon><cart-drawer-component auto-open><dialog></dialog></cart-drawer-component>`;
  const icon = page.querySelector('cart-icon');
  const drawer = page.querySelector('cart-drawer-component');
  const dialog = page.querySelector('dialog');
  icon.renderCartBubble = (n) => { page.querySelector('.count').textContent = String(n); };
  listen(version === 4 ? NEW_EVENT : OLD_EVENT, (e) => {
    if (drawer.hasAttribute('auto-open') && (version === 3 || e.action === 'add')) dialog.setAttribute('open', '');
    if (version === 3) icon.renderCartBubble(e.detail.data?.itemCount ?? 0);
    else e.promise.then(({ cart }) => icon.renderCartBubble(cart.totalQuantity));
  });
  return {
    count: () => page.querySelector('.count').textContent,
    open: () => dialog.setAttribute('open', ''),
    isOpen: () => dialog.hasAttribute('open'),
    autoOpen: () => drawer.hasAttribute('auto-open'),
  };
}

const bubble = () => (total() ? `<svg></svg><div class="cart-count-bubble"><span>${total()}</span></div>` : '<svg></svg>');
const row = (l) => `<tr class="cart-item" data-key="${l.key}"><td><button name="minus">-</button><input data-quantity-variant-id="${l.variant_id}" name="updates[]" value="${l.quantity}"><button name="plus">+</button></td></tr>`;
const drawerHtml = () => `<cart-drawer class="drawer${total() ? '' : ' is-empty'}"><div id="CartDrawer"><div id="CartDrawer-Overlay"></div><div class="drawer__inner" tabindex="-1">${total() ? '' : '<div class="drawer__inner-empty">Your cart is empty</div>'}<cart-drawer-items><table><tbody>${lines.map(row).join('')}</tbody></table></cart-drawer-items></div></div></cart-drawer>`;
const SECTIONS = {
  'cart-icon-bubble': bubble,
  'cart-drawer': drawerHtml,
  'cart-notification-button': () => `View cart (${total()})`,
};

function dawn(page, notice) {
  page.innerHTML = `<a id="cart-icon-bubble">${bubble()}</a>${notice ? '<cart-notification><a id="cart-notification-button">View cart (3)</a></cart-notification>' : drawerHtml()}`;
  const drawer = page.querySelector('cart-drawer');
  if (drawer) Object.assign(drawer, { renderContents: jest.fn(() => drawer.classList.add('active')) }); // always opens it
  window.trapFocus = jest.fn((container, el) => el.focus());
  return {
    drawer,
    count: () => (page.querySelector('.cart-count-bubble span') || { textContent: '0' }).textContent,
    rows: () => [...page.querySelectorAll('cart-drawer .cart-item')].map((r) => `${r.dataset.key}x${r.querySelector('input').value}`),
    button: (key, name) => page.querySelector(`[data-key="${key}"] [name="${name}"]`),
    open: () => drawer.classList.add('active'),
    isOpen: () => drawer.classList.contains('active'),
  };
}

const unknown = (page) => { page.innerHTML = '<a class="my-cart"><b class="count">3</b></a>'; return { count: () => page.querySelector('.count').textContent }; };

/** A product page with `theme` on it, `startLines` in the cart and our scripts running. */
async function start(theme, startLines, scripts = ['theme', 'guard', 'panel', 'theme', 'tiers']) {
  ['__ccfBxgyCart', '__ccfGiftGuard', 'CCFThemeCart', '__ccfQtGiftAdding', 'trapFocus'].forEach((k) => delete window[k]);
  lines = startLines;
  asked = [];
  sent = [];
  refuse = '';
  hold = null;
  document.head.innerHTML = `<script type="application/json" id="ccf-qt-config">${JSON.stringify(TIERS)}</script>`;
  document.body.innerHTML = '<div id="page"></div><form action="/cart/add"><input name="id" value="12"><input name="quantity" value="3"><button type="submit">Add</button></form>' +
    '<div id="ccf-qt-root" data-shop="demo.myshopify.com" data-handle="kurta" data-product-id="1" data-variant-id="12"></div>';
  [NEW_EVENT, OLD_EVENT, 'cart:refresh'].forEach((n) => listen(n, (e) => sent.push(e)));
  window.Shopify = { shop: 'demo.myshopify.com', currency: { active: 'INR', rate: '1.0' }, routes: { root: '/' } };
  window.fetch = global.fetch = jest.fn(async (url, init) => {
    const u = String(url);
    asked.push(u);
    const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, clone() { return this; } });
    const cart = () => ({ token: 'tok', item_count: total(), total_price: 50000 * total(), currency: 'INR', items: lines.map((l) => ({ ...l, final_line_price: 50000 * l.quantity })), discount_codes: [] });
    if (u.indexOf('/apps/cartncodform/discount-config') === 0) return answer({ quantityTiers: u.endsWith('product_id=3') ? OFFER : { enabled: false } });
    if (u.indexOf('/?sections=') === 0) {
      const body = Object.fromEntries(u.split('=')[1].split(',').map((id) => [id, `<div id="shopify-section-${id}">${SECTIONS[id]()}</div>`])); // as the cart is now
      if (hold) await hold;
      return answer(body);
    }
    if (u === '/cart.js') return answer(cart());
    if (u === '/cart/add.js') {
      const item = JSON.parse(init.body).items[0];
      if (item.id !== 90) lines = [kurta(item.quantity), ...lines];
      else if (refuse === 'add') return answer({ status: 422 }, 422);
      else lines = [{ ...gift(), properties: item.properties }, ...lines];
      return answer({ items: [{ ...lines[0] }] });
    }
    if (u === '/cart/change.js' || u === '/cart/update.js') {
      const body = JSON.parse(init.body);
      if (body.line && !lines[body.line - 1]) return answer({ status: 'bad_request' }, 400);
      if (body.updates && refuse === 'take') return answer({}, 500);
      const updates = body.updates || { [body.line ? lines[body.line - 1].key : body.id]: body.quantity };
      lines = lines.map((l) => (updates[l.key] === undefined ? l : { ...l, quantity: updates[l.key] })).filter((l) => l.quantity > 0);
      return answer(cart());
    }
    return answer({ products: [], variants: [] });
  });
  const t = theme(document.getElementById('page'));
  scripts.forEach((name) => window.eval(SCRIPTS[name])); // eslint-disable-line no-eval
  await pass(100);
  return t;
}

const post = (url, body) => window.fetch(url, { method: 'POST', body: JSON.stringify(body) });
/** The shopper adds 3: the theme's own request and its form's submit event. Our gift goes in 1.2 s later. */
async function addThree() {
  document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await post('/cart/add.js', { items: [{ id: 12, quantity: 3 }] });
}
const lower = (quantity = 2) => post('/cart/change.js', { id: '12:a', quantity });
const keys = () => lines.map((l) => l.key);

beforeEach(() => jest.useFakeTimers());
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; delete window.Shopify; jest.useRealTimers(); });

describe.each([[4, NEW_EVENT], [3, OLD_EVENT]])('Horizon %i', (version, eventName) => {
  const theme = (page) => horizon(version, page);

  test('gift added: the count has it, told once, and the drawer does not open', async () => {
    const t = await start(theme, []);
    await addThree();
    await pass(2000);
    expect(keys()).toEqual(['90:g', '12:a']);
    expect(t.count()).toBe('4');
    expect(names()).toEqual([eventName]);
    expect(t.isOpen()).toBe(false);
    expect(t.autoOpen()).toBe(true);
  });

  test('gift taken out: the count drops, and a drawer the shopper has open stays open', async () => {
    const t = await start(theme, [gift(), kurta(3)]);
    t.open();
    await lower();
    await pass(2000);
    expect(keys()).toEqual(['12:a']);
    expect(t.count()).toBe('2');
    expect(names()).toEqual([eventName]);
    expect(t.isOpen()).toBe(true);
  });

  test('a refused gift add or removal tells the theme nothing', async () => {
    const t = await start(theme, []);
    refuse = 'add';
    await addThree();
    await pass(2000);
    refuse = 'take';
    lines = [gift(), kurta(3)];
    await lower();
    await pass(2000);
    expect(keys()).toEqual(['90:g', '12:a']);
    expect(names()).toEqual([]);
    expect(t.count()).toBe('0');
  });

  test('a tap on a line number that moved: the theme gets the lines again', async () => {
    await start(theme, [gift(), kurta(3)]);
    await lower();
    await pass(2000);
    await post('/cart/change.js', { line: 2, quantity: 1 }); // the kurta was line 2 while the gift was there
    await pass(2000);
    expect(names()).toEqual([eventName, eventName]);
  });
});

test('Horizon 4 gets action "update" and the new cart', async () => {
  await start((page) => horizon(4, page), []);
  await addThree();
  await pass(2000);
  expect(sent[0].action).toBe('update');
  expect(sent[0].lines.map((l) => l.id)).toEqual(['90:g', '12:a']);
  const { cart, detail } = await sent[0].promise;
  expect(cart).toMatchObject({ id: 'gid://shopify/Cart/tok', totalQuantity: 4 });
  expect(detail.itemCount).toBe(4);
});

describe('Dawn', () => {
  test('gift added with the drawer closed: count and contents are new, it stays closed', async () => {
    const t = await start((page) => dawn(page), []);
    await addThree();
    await pass(2000);
    expect(t.count()).toBe('4');
    expect(t.rows()).toEqual(['90:gx1', '12:ax3']);
    expect(t.drawer.classList.contains('is-empty')).toBe(false);
    expect(t.isOpen()).toBe(false);
    expect(t.drawer.renderContents).not.toHaveBeenCalled();
    expect(window.trapFocus).not.toHaveBeenCalled();
    expect(reads()).toEqual(['/?sections=cart-icon-bubble,cart-drawer']);
    expect(names()).toEqual([]);
  });

  test('gift taken out of an open drawer: still open and usable, focus on the same button, same scroll place', async () => {
    const t = await start((page) => dawn(page), [gift(), kurta(3)]);
    t.open();
    const overlay = document.getElementById('CartDrawer-Overlay');
    const old = t.button('12:a', 'minus');
    old.focus();
    document.querySelector('cart-drawer-items').scrollTop = 40;
    await lower();
    await pass(2000);
    expect(t.rows()).toEqual(['12:ax2']);
    expect(t.count()).toBe('2');
    expect(t.isOpen()).toBe(true);
    expect(document.getElementById('CartDrawer-Overlay')).toBe(overlay); // the theme's click handler is on it
    expect(old.isConnected).toBe(false);
    expect(document.activeElement).toBe(t.button('12:a', 'minus'));
    expect(window.trapFocus).toHaveBeenCalledWith(document.getElementById('CartDrawer'), t.button('12:a', 'minus'));
    expect(document.querySelector('cart-drawer-items').scrollTop).toBe(40);
  });

  test('the product goes, so the gift goes: the open drawer shows the empty cart', async () => {
    const t = await start((page) => dawn(page), [gift(), kurta(3)]);
    t.open();
    await lower(0);
    await pass(2000);
    expect(lines).toEqual([]);
    expect(t.count()).toBe('0');
    expect(t.drawer.className).toBe('drawer active is-empty');
    expect(window.trapFocus.mock.calls[0][0].className).toBe('drawer__inner-empty');
  });

  test('typing in a popup over the drawer is not interrupted', async () => {
    const t = await start((page) => dawn(page), []);
    t.open();
    document.body.insertAdjacentHTML('beforeend', '<input id="phone">');
    document.getElementById('phone').focus();
    await addThree();
    await pass(2000);
    expect(t.count()).toBe('4');
    expect(document.activeElement.id).toBe('phone');
  });

  test('cart notice instead of a drawer: "View cart (N)" follows too', async () => {
    const t = await start((page) => dawn(page, true), []);
    await addThree();
    await pass(2000);
    expect(t.count()).toBe('4');
    expect(document.getElementById('cart-notification-button').textContent).toBe('View cart (4)');
  });

  test('a refused gift add changes nothing and asks nothing', async () => {
    const t = await start((page) => dawn(page), []);
    refuse = 'add';
    await addThree();
    await pass(2000);
    expect(keys()).toEqual(['12:a']);
    expect(t.rows()).toEqual([]);
    expect(reads()).toEqual([]);
  });

  test('the shopper changes the cart while our answer is on its way: the old answer is not drawn', async () => {
    const t = await start((page) => dawn(page), [gift(), kurta(3)]);
    let release;
    hold = new Promise((r) => { release = r; });
    await lower();
    await pass(1000);
    expect(reads()).toHaveLength(1);
    hold = null;
    await lower(1);
    await pass(1000);
    release();
    await pass(1000);
    expect(reads()).toHaveLength(2);
    expect(t.rows()).toEqual(['12:ax1']);
    expect(t.count()).toBe('1');
  });

  test('app embed off: the Quantity Tiers block refreshes the theme by itself', async () => {
    const t = await start((page) => dawn(page), [], ['theme', 'tiers']);
    await addThree();
    await pass(2000);
    expect(t.count()).toBe('4');
  });
});

test('unknown theme: no cart event and no extra request, for a gift added or taken out', async () => {
  const t = await start(unknown, []);
  await addThree();
  await pass(2000);
  expect(keys()).toEqual(['90:g', '12:a']);
  const before = asked.length;
  await lower();
  await pass(2000);
  expect(keys()).toEqual(['12:a']);
  expect(names()).toEqual([]);
  expect(reads()).toEqual([]);
  expect(t.count()).toBe('3');
  expect(asked.slice(before).filter((u) => u.indexOf('/apps/') === -1)).toEqual(['/cart/change.js', '/cart.js', '/cart.js', '/cart/update.js']); // guard and panel, as before
});

describe('with a "Buy more, save more" offer in the cart (ccf-bxgy-cart.js)', () => {
  const panels = () => document.querySelectorAll('[data-ccf-bxgy] aside.ccfbx').length;

  test('the panel opens for the shopper’s add, not a second time for our gift', async () => {
    const t = await start((page) => horizon(3, page), [shirt(1)]);
    await addThree();
    await pass(600);
    expect(panels()).toBe(1);
    document.querySelector('[data-ccf-bxgy] .ccfbx-x').click();
    await pass(3000);
    expect(keys()).toEqual(['90:g', '12:a', '31:a']);
    expect(panels()).toBe(0);
    expect(t.count()).toBe('5');
    expect(names()).toEqual([OLD_EVENT]);
  });

  test('a panel that is still open lists the gift, and nothing loops', async () => {
    await start((page) => horizon(4, page), [shirt(1)]);
    await addThree();
    await pass(3000);
    expect(panels()).toBe(1);
    expect(document.querySelectorAll('[data-ccf-bxgy] .ccfbx-items > *')).toHaveLength(3);
    const settled = asked.length;
    await pass(10000);
    expect(asked).toHaveLength(settled);
  });
});

test('both blocks load the theme refresh before the script that uses it', () => {
  const order = (name) => [...fs.readFileSync(path.join(EXT, 'blocks', name), 'utf8').matchAll(/\{\{ '(ccf-[\w-]+\.js)' \| asset_url \}\}/g)].map((m) => m[1]);
  expect(order('quantity-tiers.liquid')).toEqual(['ccf-theme-cart.js', 'ccf-tiers.js']);
  expect(order('push-notifications.liquid').slice(0, 3)).toEqual(['ccf-theme-cart.js', 'ccf-gift-guard.js', 'ccf-bxgy-cart.js']);
});
