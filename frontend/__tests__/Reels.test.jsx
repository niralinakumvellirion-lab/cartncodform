/**
 * Phase 126 — Shoppable reels admin: list, upload (staged upload to Shopify), edit, delete, settings.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { AppProvider } from '@shopify/polaris';
import en from '@shopify/polaris/locales/en.json';
import { apiGet, apiSend } from '../../../lib/api';
import ReelsScreen, { fileProblem } from '../app/admin/screens/Reels';

const SHOP = 's.myshopify.com';
const REEL = {
  id: 'r1', status: 'ready', videoUrl: 'https://cdn/v.mp4', posterUrl: 'https://cdn/p.jpg', caption: 'New drop',
  productIds: ['1'], products: [{ id: '1', title: 'Linen kurta', image: '' }], pages: ['home'], enabled: true,
  views: 12, productTaps: 3, addToCarts: 1,
};
const LIST = { reels: [REEL], config: { enabled: true, layout: 'stories', title: 'Watch & shop' }, limit: 5, maxProducts: 3 };

const show = () => render(<AppProvider i18n={en}><ReelsScreen shop={SHOP} /></AppProvider>);

let xhrs;
class FakeXHR {
  constructor() { this.upload = {}; xhrs.push(this); }
  open(method, url) { this.method = method; this.url = url; }
  send(form) { this.form = form; }
}

// jsdom never loads video metadata: skip the length check (readDuration gives null without object URLs).
beforeAll(() => { global.URL.createObjectURL = undefined; });

beforeEach(() => {
  jest.clearAllMocks();
  xhrs = [];
  global.XMLHttpRequest = FakeXHR;
  apiGet.mockResolvedValue(LIST);
  window.shopify = { resourcePicker: jest.fn().mockResolvedValue([{ id: 'gid://shopify/Product/7', title: 'Silk saree', images: [] }]) };
});

test('fileProblem refuses non-videos, big and long files', () => {
  expect(fileProblem({ type: 'image/png', size: 1 }, null)).toMatch(/MP4/);
  expect(fileProblem({ type: 'video/mp4', size: 101 * 1024 * 1024 }, null)).toMatch(/100 MB/);
  expect(fileProblem({ type: 'video/mp4', size: 1000 }, 61)).toMatch(/60 seconds/);
  expect(fileProblem({ type: 'video/mp4', size: 1000 }, 30)).toBe('');
});

test('lists reels with products, stats and status', async () => {
  show();
  expect(await screen.findByText('Linen kurta')).toBeInTheDocument();
  expect(screen.getByText('12 views · 3 product taps · 1 added to cart')).toBeInTheDocument();
  expect(screen.getByText('Showing')).toBeInTheDocument();
  expect(screen.getByText('1 of 5 reels')).toBeInTheDocument();
  expect(apiGet).toHaveBeenCalledWith(`/api/reels/${SHOP}`);
});

test('upload: target from backend, file to Shopify, then the reel is saved', async () => {
  apiSend.mockImplementation((path) => {
    if (path.endsWith('/upload-target')) return Promise.resolve({ target: { url: 'https://upload', resourceUrl: 'https://res/1', parameters: [{ name: 'key', value: 'abc' }] } });
    return Promise.resolve({ reel: { ...REEL, id: 'r2', status: 'processing', caption: '', productIds: ['7'], pages: ['home', 'product'] } });
  });
  show();
  await screen.findByText('Linen kurta');
  fireEvent.click(screen.getAllByRole('button', { name: 'Upload reel' })[0]);
  const file = new File(['x'], 'reel.mp4', { type: 'video/mp4' });
  fireEvent.change(screen.getByTestId('reel-file'), { target: { files: [file] } });

  await waitFor(() => expect(xhrs).toHaveLength(1));
  expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/upload-target`, 'POST', expect.objectContaining({ filename: 'reel.mp4', mimeType: 'video/mp4', fileSize: 1 }));
  expect(xhrs[0].url).toBe('https://upload');
  expect(xhrs[0].form.get('key')).toBe('abc');
  expect(xhrs[0].form.get('file')).toBeTruthy();
  xhrs[0].status = 204;
  xhrs[0].onload();

  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByText('Uploaded');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add products' }));
  await within(dialog).findByText('Silk saree');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save reel' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}`, 'POST', expect.objectContaining({
    resourceUrl: 'https://res/1', productIds: ['7'], pages: ['home', 'product'],
  })));
  expect(await screen.findByText(/Reel added/)).toBeInTheDocument();
});

test('missing permission shows the approve banner', async () => {
  apiSend.mockResolvedValue({ needsPermission: true, error: 'x' });
  show();
  await screen.findByText('Linen kurta');
  fireEvent.click(screen.getAllByRole('button', { name: 'Upload reel' })[0]);
  fireEvent.change(screen.getByTestId('reel-file'), { target: { files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] } });
  expect(await screen.findByText('Approve permission to save videos')).toBeInTheDocument();
  expect(xhrs).toHaveLength(0);
});

test('hide, pages and delete call the API', async () => {
  apiSend.mockImplementation((path, method, body) => Promise.resolve(method === 'DELETE' ? { ok: true } : { reel: { ...REEL, ...body } }));
  show();
  await screen.findByText('Linen kurta');
  fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/r1`, 'PATCH', { enabled: false }));
  fireEvent.click(screen.getByLabelText('Product pages'));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/r1`, 'PATCH', { pages: ['home', 'product'] }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/r1`, 'DELETE'));
  expect(await screen.findByText('Reel deleted.')).toBeInTheDocument();
});

test('the last page cannot be unticked', async () => {
  show();
  await screen.findByText('Linen kurta');
  fireEvent.click(screen.getByLabelText('Home page'));
  expect(await screen.findByText('A reel needs at least one page. Hide it instead.')).toBeInTheDocument();
  expect(apiSend).not.toHaveBeenCalled();
});

test('settings save the layout', async () => {
  apiSend.mockResolvedValue({ config: { enabled: true, layout: 'carousel', title: 'Watch & shop' } });
  show();
  await screen.findByText('Linen kurta');
  fireEvent.click(screen.getByLabelText('Carousel'));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/config`, 'PUT', { enabled: true, layout: 'carousel', title: 'Watch & shop' }));
});

test('at the plan limit, upload is off', async () => {
  apiGet.mockResolvedValue({ ...LIST, limit: 1 });
  show();
  expect(await screen.findByText('Your plan allows 1 reels')).toBeInTheDocument();
});
