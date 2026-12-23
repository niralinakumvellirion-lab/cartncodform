/**
 * Phase 139: admin previews show one of the store's own products in place of the sample kurta.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { apiGet } from '../lib/api';
import { pickStoreProduct, formatMoney, loadStoreProduct, _resetStoreProductCache } from '../lib/storeProduct';
import { previewProduct, SAMPLE_PRODUCT } from '../app/admin/screens/StickyCartPreview';
import { setStoreProducts, withStoreProducts, V, S } from '../app/admin/components/featureVisuals';
import BackInStockPreview from '../app/admin/screens/BackInStockPreview';

jest.mock('../lib/api', () => ({ apiGet: jest.fn(), apiSend: jest.fn() }));

const IMG = 'https://cdn.shopify.com/s/files/choli.jpg';
const LIST = [
  { id: 1, title: 'No picture', imageUrl: null, price: 100 },
  { id: 2, title: 'Red bandhani choli', handle: 'choli', imageUrl: IMG, price: 1299, compareAtPrice: 1799, currency: 'INR' },
];

beforeEach(() => { _resetStoreProductCache(); setStoreProducts(null); apiGet.mockReset(); });

test('picks the first product with an https picture', () => {
  expect(pickStoreProduct(LIST)).toMatchObject({ title: 'Red bandhani choli', image: IMG, price: 1299, compareAtPrice: 1799 });
  expect(pickStoreProduct([{ title: 'x', imageUrl: 'http://a/b.jpg' }])).toBeNull();
  expect(pickStoreProduct([])).toBeNull();
  expect(pickStoreProduct(null)).toBeNull();
});

test('formats money in the store currency', () => {
  expect(formatMoney(1299, 'INR')).toBe('₹1,299');
  expect(formatMoney(12.5, 'INR')).toBe('₹12.50');
  expect(formatMoney(null)).toBe('');
});

test('loads once per shop, and keeps the sample when loading fails', async () => {
  apiGet.mockResolvedValue(LIST);
  const a = await loadStoreProduct('s.myshopify.com');
  await loadStoreProduct('s.myshopify.com');
  expect(a.title).toBe('Red bandhani choli');
  expect(apiGet).toHaveBeenCalledTimes(1);
  apiGet.mockRejectedValue(new Error('x'));
  expect(await loadStoreProduct('t.myshopify.com')).toBeNull();
});

test('sticky bar uses the real photo, price and saving', () => {
  const p = previewProduct(pickStoreProduct(LIST));
  expect(p.title).toBe('Red bandhani choli');
  expect(p.image).toBe(`${IMG}?width=160`);
  expect(p.price).toBe('₹1,299');
  expect(p.compare).toBe('₹1,799');
  expect(p.saving).toEqual({ percent: 28, amount: '₹500' });
  expect(previewProduct(null)).toBe(SAMPLE_PRODUCT);
});

test('feature pictures swap the drawn kurta for the photo, name escaped', () => {
  const before = V.profile();
  expect(withStoreProducts(before)).toBe(before);
  setStoreProducts([{ title: 'Choli <b>&</b>', image: IMG }]);
  const after = withStoreProducts(V.profile());
  expect(after).toContain(`src="${IMG}?width=240"`);
  expect(after).not.toContain('Linen kurta');
  expect(after).not.toContain('<b>&</b>');
  setStoreProducts([{ title: 'x', image: 'javascript:alert(1)' }]);
  expect(withStoreProducts(V.profile())).not.toContain('javascript:');
});

test('back in stock preview shows the store product', () => {
  render(<BackInStockPreview settings={{ texts: {}, channels: { email: true } }} product={pickStoreProduct(LIST)} />);
  expect(screen.getAllByText('Red bandhani choli').length).toBeGreaterThan(0);
  expect(document.querySelector(`img.bp-thumb[src="${IMG}?width=120"]`)).not.toBeNull();
});

test('no picture shows a drawn item or sample name once the store has products (phase 143)', () => {
  const list = ['a', 'b', 'c', 'd'].map((x) => ({ title: `Tee ${x}`, image: `https://cdn.shopify.com/${x}.jpg?v=1` }));
  setStoreProducts(list);
  const pics = [...Object.values(V), ...Object.values(S).flat()].map((f) => withStoreProducts(f()));
  pics.forEach((h) => {
    expect(h).not.toMatch(/Linen kurta(?! abhi)|Cotton kurta|Silk dupatta|Cotton dupatta|Cotton saree|Embroidered juttis/);
    expect(h).not.toMatch(/viewBox="0 0 (60 60|90 160)"/);
  });
  // Lists show different products, each photo next to its own name.
  const editor = withStoreProducts(V.priceeditor());
  ['a', 'b', 'c'].forEach((x) => { expect(editor).toContain(`/${x}.jpg?v=1&amp;width=240`); expect(editor).toContain(`Tee ${x}`); });
});
