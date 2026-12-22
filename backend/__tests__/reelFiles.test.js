'use strict';

// Phase 126: services/reelFiles — Shopify Files calls. fetch and the token lookup are mocked.

jest.mock('../models/Store', () => ({
  findOne: jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve({ shopDomain: 's.myshopify.com', accessToken: 'tok' }) }) })),
  updateOne: jest.fn(() => Promise.resolve()),
}));
jest.mock('../utils/shopify', () => ({
  API_VERSION: '2025-01',
  refreshAccessTokenIfNeeded: jest.fn(() => Promise.resolve('tok')),
}));

const Store = require('../models/Store');
const rf = require('../services/reelFiles');

const SHOP = 's.myshopify.com';
function reply(json, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(json) });
}

beforeEach(() => {
  global.fetch = jest.fn();
  rf._productCache.clear();
  jest.clearAllMocks();
});

test('createUploadTarget asks for a VIDEO staged upload', async () => {
  fetch.mockReturnValue(reply({ data: { stagedUploadsCreate: { stagedTargets: [{ url: 'https://up', resourceUrl: 'https://res', parameters: [{ name: 'k', value: 'v' }] }], userErrors: [] } } }));
  const t = await rf.createUploadTarget(SHOP, { filename: 'a.mp4', mimeType: 'video/mp4', fileSize: 10 });
  expect(t).toEqual({ url: 'https://up', resourceUrl: 'https://res', parameters: [{ name: 'k', value: 'v' }] });
  const sent = JSON.parse(fetch.mock.calls[0][1].body);
  expect(sent.variables.input[0]).toMatchObject({ resource: 'VIDEO', fileSize: '10', httpMethod: 'POST' });
  expect(fetch.mock.calls[0][1].headers['X-Shopify-Access-Token']).toBe('tok');
});

test('access denied becomes a permission error and flags the store', async () => {
  fetch.mockReturnValue(reply({ errors: [{ message: 'Access denied for stagedUploadsCreate field. Required access: `write_files`' }], data: { stagedUploadsCreate: null } }));
  await expect(rf.createUploadTarget(SHOP, { filename: 'a.mp4', mimeType: 'video/mp4', fileSize: 10 }))
    .rejects.toMatchObject({ needsPermission: true });
  expect(Store.updateOne).toHaveBeenCalledWith({ shopDomain: SHOP }, { $set: { needsReauth: true } });
});

test('userErrors from fileCreate are passed on', async () => {
  fetch.mockReturnValue(reply({ data: { fileCreate: { files: [], userErrors: [{ message: 'Video too long' }] } } }));
  await expect(rf.createVideoFile(SHOP, 'https://res')).rejects.toThrow('Video too long');
});

test('videoStatus: processing, ready (best mp4 + poster) and failed', async () => {
  fetch.mockReturnValueOnce(reply({ data: { node: { fileStatus: 'PROCESSING', sources: [] } } }));
  expect(await rf.videoStatus(SHOP, 'gid')).toEqual({ status: 'processing' });

  fetch.mockReturnValueOnce(reply({ data: { node: {
    fileStatus: 'READY', duration: 14600, preview: { image: { url: 'https://p.jpg' } },
    sources: [
      { url: 'https://1080.mp4', mimeType: 'video/mp4', height: 1920 },
      { url: 'https://720.mp4', mimeType: 'video/mp4', height: 1280 },
      { url: 'https://m3u8', mimeType: 'application/x-mpegURL', height: 1280 },
      { url: 'https://480.mp4', mimeType: 'video/mp4', height: 854 },
    ],
  } } }));
  expect(await rf.videoStatus(SHOP, 'gid')).toEqual({ status: 'ready', videoUrl: 'https://720.mp4', posterUrl: 'https://p.jpg', durationSec: 15 });

  fetch.mockReturnValueOnce(reply({ data: { node: { fileStatus: 'FAILED' } } }));
  expect(await rf.videoStatus(SHOP, 'gid')).toEqual({ status: 'failed' });
});

test('productsForReels keeps active products only and caches', async () => {
  fetch.mockReturnValue(reply({ data: { nodes: [
    { id: 'gid://shopify/Product/1', title: 'Kurta', handle: 'kurta', status: 'ACTIVE', featuredImage: { url: 'https://k.jpg' },
      variants: { nodes: [{ id: 'gid://shopify/ProductVariant/11', title: 'S', availableForSale: true, price: '999.00', compareAtPrice: '1299.00' }] } },
    { id: 'gid://shopify/Product/2', title: 'Draft', handle: 'd', status: 'DRAFT', variants: { nodes: [] } },
    null,
  ] } }));
  const m = await rf.productsForReels(SHOP, ['1', '2', '3']);
  expect([...m.keys()]).toEqual(['1']);
  expect(m.get('1')).toEqual({ id: '1', title: 'Kurta', handle: 'kurta', image: 'https://k.jpg',
    variants: [{ id: '11', title: 'S', available: true, price: '999.00', compareAtPrice: '1299.00' }] });
  await rf.productsForReels(SHOP, ['3', '2', '1']);
  expect(fetch).toHaveBeenCalledTimes(1);
});
