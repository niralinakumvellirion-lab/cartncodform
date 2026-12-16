/**
 * COD order button theme block (App Review 5.1.2: merchants must not edit theme code to add the COD
 * button). blocks/cod-button.liquid renders a link to the COD form; assets/ccf-cod-button.js keeps it in
 * step with the chosen option (variant), its price and the quantity. jsdom.
 */
import fs from 'fs';
import path from 'path';

const EXT = path.join(__dirname, '../../extensions/cartncodform-embed');
const SCRIPT = path.join(EXT, 'assets/ccf-cod-button.js');
const read = (p) => fs.readFileSync(path.join(EXT, p), 'utf8').replace(/\r\n/g, '\n');

const VARIANTS = [
  { id: 111, price: 99900, available: true },
  { id: 222, price: 124950, available: true },
  { id: 333, price: 99900, available: false },
];

function mount({ selected = '111', qty = '1' } = {}) {
  document.body.innerHTML = `
    <form action="/cart/add">
      <select name="id">${VARIANTS.map((v) => `<option value="${v.id}"${String(v.id) === selected ? ' selected' : ''}>${v.id}</option>`).join('')}</select>
      <input name="quantity" value="${qty}">
    </form>
    <div data-ccf-cod data-product-id="9001" data-product-title="Cotton Kurta &amp; Dupatta" data-label="Order with COD" data-sold-out-label="Sold out">
      <a data-ccf-cod-link href="/apps/cartncodform/cod-form?productName=x&price=999.0&productId=9001&variantId=111&quantity=1">Order with COD</a>
      <script type="application/json" data-ccf-cod-variants>${JSON.stringify(VARIANTS)}</script>
    </div>`;
  jest.isolateModules(() => { require(SCRIPT); });
  return document.querySelector('[data-ccf-cod-link]');
}

const params = (link) => Object.fromEntries(new URL(link.getAttribute('href'), 'https://s.test').searchParams);
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('COD order button script', () => {
  it('links to the COD form with product, chosen option, its price and quantity', () => {
    const link = mount();
    expect(link.getAttribute('href').startsWith('/apps/cartncodform/cod-form?')).toBe(true);
    expect(params(link)).toEqual({ productName: 'Cotton Kurta & Dupatta', price: '999.00', productId: '9001', variantId: '111', quantity: '1' });
    expect(link.textContent).toBe('Order with COD');
  });

  it('follows a change of option (variant id and its own price)', async () => {
    const link = mount();
    const sel = document.querySelector('[name="id"]');
    sel.value = '222';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(params(link)).toMatchObject({ variantId: '222', price: '1249.50' });
  });

  it('follows the quantity field', () => {
    const link = mount();
    const q = document.querySelector('[name="quantity"]');
    q.value = '3';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    expect(params(link).quantity).toBe('3');
  });

  it('theme variant events are followed too', () => {
    const link = mount();
    document.dispatchEvent(new CustomEvent('variant:change', { detail: { variant: { id: 222 } } }));
    expect(params(link).variantId).toBe('222');
  });

  it('a sold-out option disables the button (no link) and says so; back to an available one restores it', async () => {
    const link = mount({ selected: '333' });
    expect(link.getAttribute('aria-disabled')).toBe('true');
    expect(link.hasAttribute('href')).toBe(false);
    expect(link.textContent).toBe('Sold out');
    const sel = document.querySelector('[name="id"]');
    sel.value = '111';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(link.hasAttribute('aria-disabled')).toBe(false);
    expect(params(link).variantId).toBe('111');
  });
});

describe('COD order button block', () => {
  const block = read('blocks/cod-button.liquid');

  it('is a product-page app block with its own settings (no theme code to edit)', () => {
    expect(block).toMatch(/"name": "COD order button"/);
    expect(block).toMatch(/"templates": \["product"\]/);
    expect(block).toMatch(/"id": "label"/);
    expect(block).toContain("{{ 'ccf-cod-button.js' | asset_url }}");
  });

  it('server-renders a working link with the selected variant, so it works before the script runs', () => {
    expect(block).toContain('href="/apps/cartncodform/cod-form?productName={{ product.title | url_param_escape }}&price={{ cod_price }}&productId={{ product.id }}&variantId={{ current.id }}&quantity=1"');
    expect(block).toContain('assign current = product.selected_or_first_available_variant');
    // Phase 77: each variant also carries its option label ("Size: S") for the COD form.
    expect(block).toMatch(/\{"id":\{\{ v\.id \| json \}\},"price":\{\{ v\.price \| json \}\},"available":\{\{ v\.available \| json \}\},"label":\{\{ ccf_lbl \| strip \| json \}\}\}/);
  });

  it('shows the real button in the theme editor too (no design-mode placeholder)', () => {
    expect(block).not.toMatch(/request\.design_mode/);
    expect(block).not.toMatch(/configure in/i);
  });
});

describe('Phase 112c: the button tells the app it is on the store', () => {
  beforeEach(() => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: true }));
    window.localStorage.clear();
    delete window.Shopify;
  });

  it('storefront: pings /apps/cartncodform/cod-seen once a day per browser', () => {
    mount();
    expect(global.fetch).toHaveBeenCalledWith('/apps/cartncodform/cod-seen', expect.objectContaining({ credentials: 'same-origin' }));
    global.fetch.mockClear();
    mount();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('theme editor: pings every time (seller just added the block)', () => {
    window.Shopify = { designMode: true };
    mount();
    mount();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('no button on the page: no ping', () => {
    document.body.innerHTML = '<p>no block</p>';
    jest.isolateModules(() => { require(SCRIPT); });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
