/**
 * Phase 88 — Price editor: all products or picked ones, one price, confirm, and the API gets it.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppProvider } from '@shopify/polaris';
import en from '@shopify/polaris/locales/en.json';
import { apiSend } from '../../../lib/api';
import PriceEditor, { pickedProducts } from '../app/admin/screens/PriceEditor';


const PICK = [
  { id: 'gid://shopify/Product/1', title: 'Shoe', variants: [{ price: '59.99' }, { price: '64.99' }] },
  { id: 'gid://shopify/Product/2', title: 'Kada', variants: [{ price: '39.99' }] },
];

const show = () => render(<AppProvider i18n={en}><PriceEditor shopDomain="s.myshopify.com" /></AppProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  window.shopify = { resourcePicker: jest.fn().mockResolvedValue(PICK) };
});

test('pickedProducts keeps id, title, variant count and price range', () => {
  expect(pickedProducts(PICK)[0]).toMatchObject({ id: '1', title: 'Shoe', variants: 2, prices: [59.99, 64.99] });
});

test('one price is applied to the picked products after confirming', async () => {
  apiSend.mockResolvedValue({ updatedProducts: 2, updatedVariants: 3, results: [{ productId: '1' }, { productId: '2' }] });
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Pick products' }));
  await screen.findByRole('button', { name: 'Remove Shoe' });
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '499' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply price' }));
  expect(screen.getByText('Change the price of 2 products (3 variants)?')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Yes, change prices' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith('/api/price-editor/s.myshopify.com', 'POST', { productIds: ['1', '2'], price: 499 }));
  expect(await screen.findByText('Price updated on 2 products (3 variants)')).toBeInTheDocument();
});

test('All products sends allProducts without picking', async () => {
  apiSend.mockResolvedValue({ updatedProducts: 9, updatedVariants: 20, results: [] });
  show();
  fireEvent.click(screen.getByLabelText('All products'));
  expect(screen.queryByRole('button', { name: 'Pick products' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '299' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply price' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, change prices' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith('/api/price-editor/s.myshopify.com', 'POST', { allProducts: true, price: 299 }));
});

test('compare-at lower than the price blocks Apply', async () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Pick products' }));
  await screen.findByRole('button', { name: 'Remove Shoe' });
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '499' } });
  fireEvent.change(screen.getByLabelText('Compare-at price (optional)'), { target: { value: '100' } });
  expect(screen.getByRole('button', { name: 'Apply price' })).toBeDisabled();
  expect(screen.getByText('Must be more than the price, or 0 to remove it')).toBeInTheDocument();
});

test('a missing permission shows one Approve permission button, not one line per product', async () => {
  apiSend.mockResolvedValue({ needsPermission: true, updatedProducts: 0, updatedVariants: 0, results: [] });
  show();
  fireEvent.click(screen.getByLabelText('All products'));
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '299' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply price' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, change prices' }));
  expect(await screen.findByRole('button', { name: 'Approve permission' })).toBeInTheDocument();
  expect(screen.queryByText(/No prices were changed/)).not.toBeInTheDocument();
});

test('Approve permission refreshes the token inside the app, without leaving it', async () => {
  apiSend.mockResolvedValueOnce({ needsPermission: true, updatedProducts: 0, updatedVariants: 0, results: [] });
  show();
  fireEvent.click(screen.getByLabelText('All products'));
  fireEvent.change(screen.getByLabelText('Price'), { target: { value: '299' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply price' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, change prices' }));
  apiSend.mockResolvedValueOnce({ success: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Approve permission' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith('/api/auth/s.myshopify.com/reconnect', 'POST', {}));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve permission' })).not.toBeInTheDocument());
});
