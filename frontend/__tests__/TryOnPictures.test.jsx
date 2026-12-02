/**
 * Phase 47 — Try-on pictures card: the seller's own Slim / Average / Curvy photos per product.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import TryOnPictures from '../app/admin/screens/TryOnPictures';

const SHOP = 'test.myshopify.com';
const PIC = 'data:image/webp;base64,UklGRgAAAABXRUJQ';

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockImplementation((url) => Promise.resolve(url.endsWith('/tryon')
    ? { products: [{ productId: '111', productTitle: 'Lehenga Choli', bodies: ['average'] }], maxProducts: 50 }
    : { images: [{ body: 'average', image: PIC }] }));
  apiSend.mockResolvedValue({ ok: true });
  delete window.shopify;
});

test('lists products with pictures and opens one with its three slots', async () => {
  render(<TryOnPictures shop={SHOP} />);
  fireEvent.click(await screen.findByRole('button', { name: /Lehenga Choli/ }));
  expect(await screen.findByAltText('Average model wearing Lehenga Choli')).toHaveAttribute('src', PIC);
  expect(apiGet).toHaveBeenCalledWith(`/api/size-finder/${SHOP}/tryon/111`);
  expect(screen.getByText('1 of 3 pictures')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Upload' })).toHaveLength(2); // slim + curvy empty
  expect(screen.getByRole('button', { name: 'Replace' })).toBeInTheDocument();
  expect(screen.getByText('1 of 50 products')).toBeInTheDocument();
});

test('delete removes the picture', async () => {
  render(<TryOnPictures shop={SHOP} />);
  fireEvent.click(await screen.findByRole('button', { name: /Lehenga Choli/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Average picture' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/size-finder/${SHOP}/tryon/111/average`, 'DELETE'));
  expect(await screen.findByText('Picture deleted.')).toBeInTheDocument();
  expect(screen.queryByAltText('Average model wearing Lehenga Choli')).toBeNull();
});

test('a file that is not a picture is refused before upload', async () => {
  render(<TryOnPictures shop={SHOP} />);
  fireEvent.click(await screen.findByRole('button', { name: /Lehenga Choli/ }));
  await screen.findByAltText('Average model wearing Lehenga Choli');
  const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Upload Slim picture'), { target: { files: [file] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Use a JPG, PNG or WebP picture.');
  expect(apiSend).not.toHaveBeenCalled();
});

test('Choose product uses the Shopify product picker', async () => {
  window.shopify = { resourcePicker: jest.fn().mockResolvedValue([{ id: 'gid://shopify/Product/222', title: 'Red Saree' }]) };
  render(<TryOnPictures shop={SHOP} />);
  fireEvent.click(screen.getByRole('button', { name: 'Choose product' }));
  await waitFor(() => expect(apiGet).toHaveBeenCalledWith(`/api/size-finder/${SHOP}/tryon/222`));
  expect(await screen.findByText('Red Saree')).toBeInTheDocument();
});

test('outside Shopify admin the picker explains itself', async () => {
  render(<TryOnPictures shop={SHOP} />);
  fireEvent.click(screen.getByRole('button', { name: 'Choose product' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('inside Shopify admin only');
});
