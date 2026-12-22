/**
 * Phase 139: admin previews show one of the store's own products in place of the sample kurta.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { apiGet } from '../lib/api';
import { pickStoreProduct, formatMoney, loadStoreProduct, _resetStoreProductCache } from '../lib/storeProduct';
import { previewProduct, SAMPLE_PRODUCT } from '../app/admin/screens/StickyCartPreview';
import { setStoreProduct, withStoreProduct, V } from '../app/admin/components/featureVisuals';
import BackInStockPreview from '../app/admin/screens/BackInStockPreview';

jest.mock('../lib/api', () => ({ apiGet: jest.fn(), apiSend: jest.fn() }));

const IMG = 'https://cdn.shopify.com/s/files/choli.jpg';
const LIST = [
  { id: 1, title: 'No picture', imageUrl: null, price: 100 },
  { id: 2, title: 'Red bandhani choli', handle: 'choli', imageUrl: IMG, price: 1299, compareAtPrice: 1799, currency: 'INR' },
];

beforeEach(() => { _resetStoreProductCache(); setStoreProduct(null); apiGet.mockReset(); });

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
  expect(withStoreProduct(before)).toBe(before);
  setStoreProduct({ title: 'Choli <b>&</b>', image: IMG });
  const after = withStoreProduct(V.profile());
  expect(after).toContain(`src="${IMG}?width=240"`);
  expect(after).not.toContain('Linen kurta');
  expect(after).not.toContain('<b>&</b>');
  setStoreProduct({ title: 'x', image: 'javascript:alert(1)' });
  expect(withStoreProduct(V.profile())).not.toContain('javascript:');
});

test('back in stock preview shows the store product', () => {
  render(<BackInStockPreview settings={{ texts: {}, channels: { email: true } }} product={pickStoreProduct(LIST)} />);
  expect(screen.getAllByText('Red bandhani choli').length).toBeGreaterThan(0);
  expect(document.querySelector(`img.bp-thumb[src="${IMG}?width=120"]`)).not.toBeNull();
});
