'use strict';

// Phase 126: shoppable reels — pure helpers, admin routes (real Mongo + real requireStoreOwner) and the
// App Proxy route. Shopify is mocked (services/reelFiles).

jest.mock('../middleware/requireOwner', () => {
  const actual = jest.requireActual('../middleware/requireOwner');
  return { ...actual, requireAuth: (req, _res, next) => { req.shopDomain = req.get('X-Test-Token-Shop'); next(); } };
});
jest.mock('../services/reelFiles', () => ({
  createUploadTarget: jest.fn(),
  createVideoFile: jest.fn(),
  videoStatus: jest.fn(),
  deleteFile: jest.fn(),
  productsForReels: jest.fn(),
}));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: jest.fn(() => true),
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const Reel = require('../models/Reel');
const ReelConfig = require('../models/ReelConfig');
const reelFiles = require('../services/reelFiles');
const shopify = require('../utils/shopify');
const reels = require('../utils/reels');

const SHOP = 'reel-shop.myshopify.com';
const OTHER = 'other-shop.myshopify.com';
let mongod;
let server;
let base;

function call(method, path, { shop = SHOP, body } = {}) {
  return fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Test-Token-Shop': shop },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store.init(), Reel.init(), ReelConfig.init()]);
  const app = express();
  app.use(express.json());
  app.use(express.text({ type: 'text/plain' }));
  app.use('/api/reels', require('../routes/reels'));
  app.use('/apps/cartncodform/reels', require('../routes/reelsProxy'));
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  await Promise.all([Store.deleteMany({}), Reel.deleteMany({}), ReelConfig.deleteMany({})]);
  jest.clearAllMocks();
  shopify.verifyProxySignature.mockReturnValue(true);
  require('../routes/reelsProxy')._eventLimiter.reset();
  for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
  const now = new Date();
  await Store.create([
    { shopDomain: SHOP, accessToken: 'shpat_x', installedAt: now, planChosenAt: now },
    { shopDomain: OTHER, accessToken: 'shpat_y', installedAt: now, planChosenAt: now },
  ]);
});

afterEach(() => jest.restoreAllMocks());

function makeReel(shop, extra = {}) {
  return Reel.create({ shopDomain: shop, fileId: 'gid://shopify/Video/1', status: 'ready', videoUrl: 'https://cdn.shopify.com/v.mp4', ...extra });
}

describe('utils/reels', () => {
  test('plan limits: free 5, starter 25, growth 100, pro unlimited', () => {
    expect(reels.reelLimit({ plan: 'free' })).toBe(5);
    expect(reels.reelLimit({ plan: 'pro', planTier: 'starter' })).toBe(25);
    expect(reels.reelLimit({ plan: 'pro', planTier: 'growth' })).toBe(100);
    expect(reels.reelLimit({ plan: 'pro', planTier: 'pro' })).toBeNull();
    expect(reels.canAddReel({ plan: 'free' }, 4)).toBe(true);
    expect(reels.canAddReel({ plan: 'free' }, 5)).toBe(false);
    expect(reels.canAddReel({ plan: 'pro', planTier: 'pro' }, 9999)).toBe(true);
  });

  test('checkUpload accepts a video and refuses big, long or non-video files', () => {
    expect(reels.checkUpload({ filename: 'my reel!.mp4', mimeType: 'video/mp4', fileSize: 1000, durationSec: 20 }))
      .toEqual({ filename: 'my reel_.mp4', mimeType: 'video/mp4', fileSize: 1000 });
    expect(() => reels.checkUpload({ mimeType: 'image/png', fileSize: 10 })).toThrow(/MP4/);
    expect(() => reels.checkUpload({ mimeType: 'video/mp4', fileSize: 101 * 1024 * 1024 })).toThrow(/100 MB/);
    expect(() => reels.checkUpload({ mimeType: 'video/mp4', fileSize: 10, durationSec: 75 })).toThrow(/60 seconds/);
    expect(() => reels.checkUpload({ mimeType: 'video/mp4', fileSize: 0 })).toThrow(/empty/);
  });

  test('sanitizeReelPatch cleans products and pages', () => {
    expect(reels.sanitizeReelPatch({ productIds: ['gid://shopify/Product/12', 12, 'x', '34'], pages: ['product', 'cart'] }))
      .toEqual({ productIds: ['12', '34'], pages: ['product'] });
    expect(() => reels.sanitizeReelPatch({ productIds: [1, 2, 3, 4] })).toThrow(/up to 3/);
    expect(() => reels.sanitizeReelPatch({ pages: [] })).toThrow(/at least one/);
    expect(reels.sanitizeReelPatch({ enabled: 'yes' })).toEqual({ enabled: false });
  });

  test('config defaults and validation', () => {
    expect(reels.configWithDefaults(null)).toEqual({ enabled: true, layout: 'stories', title: 'Watch & shop' });
    expect(() => reels.sanitizeConfig({ layout: 'grid' })).toThrow();
    expect(reels.sanitizeConfig({ layout: 'carousel', title: '  New\n arrivals ' })).toEqual({ layout: 'carousel', title: 'New arrivals' });
  });

  test('reorderIds keeps only owned ids and appends the rest', () => {
    expect(reels.reorderIds(['c', 'zz', 'a', 'c'], ['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
  });

  test('counterFor maps event types and ignores others', () => {
    expect(reels.counterFor('view')).toBe('views');
    expect(reels.counterFor('tap')).toBe('productTaps');
    expect(reels.counterFor('cart')).toBe('addToCarts');
    expect(reels.counterFor('__proto__')).toBeNull();
    expect(reels.counterFor('views')).toBeNull();
  });
});

describe('admin routes', () => {
  test('token for another store is refused', async () => {
    const r = await call('GET', `/api/reels/${SHOP}`, { shop: OTHER });
    expect(r.status).toBe(403);
  });

  test('lists only this store’s reels, with settings and limit', async () => {
    await makeReel(SHOP, { position: 1, caption: 'b' });
    await makeReel(SHOP, { position: 0, caption: 'a' });
    await makeReel(OTHER);
    await Reel.updateOne({ shopDomain: SHOP, caption: 'a' }, { $set: { productIds: ['1', '2'] } });
    reelFiles.productsForReels.mockResolvedValue(new Map([['1', { id: '1', title: 'Kurta', image: 'https://k.jpg', variants: [] }]]));
    const r = await call('GET', `/api/reels/${SHOP}`);
    expect(r.status).toBe(200);
    expect(r.body.reels.map((x) => x.caption)).toEqual(['a', 'b']);
    expect(r.body.reels[0].products).toEqual([{ id: '1', title: 'Kurta', image: 'https://k.jpg' }]);
    expect(r.body.config.layout).toBe('stories');
    expect(r.body.limit).toBe(5);
  });

  test('a processing reel is checked with Shopify on list', async () => {
    await makeReel(SHOP, { status: 'processing', videoUrl: '' });
    reelFiles.productsForReels.mockResolvedValue(new Map());
    reelFiles.videoStatus.mockResolvedValue({ status: 'ready', videoUrl: 'https://cdn/x.mp4', posterUrl: 'https://cdn/x.jpg', durationSec: 12 });
    const r = await call('GET', `/api/reels/${SHOP}`);
    expect(r.body.reels[0]).toMatchObject({ status: 'ready', videoUrl: 'https://cdn/x.mp4', durationSec: 12 });
  });

  test('upload target: checked, then asked from Shopify', async () => {
    reelFiles.createUploadTarget.mockResolvedValue({ url: 'https://up', resourceUrl: 'https://res', parameters: [] });
    const ok = await call('POST', `/api/reels/${SHOP}/upload-target`, { body: { filename: 'a.mp4', mimeType: 'video/mp4', fileSize: 500 } });
    expect(ok.status).toBe(200);
    expect(ok.body.target.url).toBe('https://up');
    expect(reelFiles.createUploadTarget).toHaveBeenCalledWith(SHOP, { filename: 'a.mp4', mimeType: 'video/mp4', fileSize: 500 });
    const bad = await call('POST', `/api/reels/${SHOP}/upload-target`, { body: { filename: 'a.png', mimeType: 'image/png', fileSize: 500 } });
    expect(bad.status).toBe(400);
  });

  test('free plan: the 6th reel is refused', async () => {
    for (let i = 0; i < 5; i++) await makeReel(SHOP, { position: i });
    const r = await call('POST', `/api/reels/${SHOP}/upload-target`, { body: { mimeType: 'video/mp4', fileSize: 500 } });
    expect(r.status).toBe(409);
    expect(r.body.field).toBe('limit');
    expect(reelFiles.createUploadTarget).not.toHaveBeenCalled();
    const save = await call('POST', `/api/reels/${SHOP}`, { body: { resourceUrl: 'https://res' } });
    expect(save.status).toBe(409);
  });

  test('missing write_files scope asks for permission', async () => {
    const err = new Error('Approve the new permission'); err.needsPermission = true;
    reelFiles.createUploadTarget.mockRejectedValue(err);
    const r = await call('POST', `/api/reels/${SHOP}/upload-target`, { body: { mimeType: 'video/mp4', fileSize: 500 } });
    expect(r.status).toBe(200);
    expect(r.body.needsPermission).toBe(true);
  });

  test('save creates a processing reel at the end', async () => {
    await makeReel(SHOP, { position: 3 });
    reelFiles.createVideoFile.mockResolvedValue({ fileId: 'gid://shopify/Video/9' });
    const r = await call('POST', `/api/reels/${SHOP}`, {
      body: { resourceUrl: 'https://res/1', productIds: ['gid://shopify/Product/5'], pages: ['product'], caption: 'New drop', durationSec: 14.6 },
    });
    expect(r.status).toBe(201);
    expect(r.body.reel).toMatchObject({ status: 'processing', productIds: ['5'], pages: ['product'], position: 4, durationSec: 15 });
    expect(reelFiles.createVideoFile).toHaveBeenCalledWith(SHOP, 'https://res/1', 'New drop');
    const bad = await call('POST', `/api/reels/${SHOP}`, { body: { resourceUrl: 'javascript:alert(1)' } });
    expect(bad.status).toBe(400);
  });

  test('patch and delete only touch this store’s reel', async () => {
    const theirs = await makeReel(OTHER);
    const p = await call('PATCH', `/api/reels/${SHOP}/${theirs._id}`, { body: { enabled: false } });
    expect(p.status).toBe(404);
    const d = await call('DELETE', `/api/reels/${SHOP}/${theirs._id}`);
    expect(d.status).toBe(404);
    expect(await Reel.countDocuments({ shopDomain: OTHER })).toBe(1);

    const mine = await makeReel(SHOP);
    const p2 = await call('PATCH', `/api/reels/${SHOP}/${mine._id}`, { body: { enabled: false, productIds: [7] } });
    expect(p2.body.reel).toMatchObject({ enabled: false, productIds: ['7'] });
    expect((await call('PATCH', `/api/reels/${SHOP}/not-an-id`, { body: {} })).status).toBe(404);
  });

  test('delete removes the Shopify file and the reel, even if Shopify fails', async () => {
    const mine = await makeReel(SHOP);
    reelFiles.deleteFile.mockRejectedValue(new Error('gone'));
    const d = await call('DELETE', `/api/reels/${SHOP}/${mine._id}`);
    expect(d.status).toBe(200);
    expect(reelFiles.deleteFile).toHaveBeenCalledWith(SHOP, 'gid://shopify/Video/1');
    expect(await Reel.countDocuments({ shopDomain: SHOP })).toBe(0);
  });

  test('reorder saves positions for owned reels only', async () => {
    const a = await makeReel(SHOP, { position: 0 });
    const b = await makeReel(SHOP, { position: 1 });
    const theirs = await makeReel(OTHER, { position: 0 });
    const r = await call('POST', `/api/reels/${SHOP}/reorder`, { body: { ids: [String(b._id), String(theirs._id), String(a._id)] } });
    expect(r.body.ids).toEqual([String(b._id), String(a._id)]);
    expect((await Reel.findById(b._id)).position).toBe(0);
    expect((await Reel.findById(a._id)).position).toBe(1);
    expect((await Reel.findById(theirs._id)).position).toBe(0);
  });

  test('config saves and validates', async () => {
    const r = await call('PUT', `/api/reels/${SHOP}/config`, { body: { layout: 'carousel', title: 'Shop the look' } });
    expect(r.body.config).toEqual({ enabled: true, layout: 'carousel', title: 'Shop the look' });
    const bad = await call('PUT', `/api/reels/${SHOP}/config`, { body: { layout: 'grid' } });
    expect(bad.status).toBe(400);
  });
});

describe('App Proxy routes', () => {
  const q = (extra = '') => `/apps/cartncodform/reels?shop=${SHOP}&signature=x${extra}`;

  test('bad signature is refused', async () => {
    shopify.verifyProxySignature.mockReturnValue(false);
    const r = await fetch(`${base}${q()}`);
    expect(r.status).toBe(403);
  });

  test('returns ready, switched-on reels for the page, with products', async () => {
    await makeReel(SHOP, { position: 0, caption: 'home only', pages: ['home'], productIds: ['1'] });
    await makeReel(SHOP, { position: 1, caption: 'off', enabled: false });
    await makeReel(SHOP, { position: 2, caption: 'processing', status: 'processing' });
    await makeReel(SHOP, { position: 3, caption: 'both', productIds: ['2', '3'] });
    await makeReel(OTHER, { caption: 'other store' });
    reelFiles.productsForReels.mockResolvedValue(new Map([['1', { id: '1', title: 'Kurta' }], ['2', { id: '2', title: 'Saree' }]]));
    const r = await (await fetch(`${base}${q('&page=home')}`)).json();
    expect(r.reels.map((x) => x.caption)).toEqual(['home only', 'both']);
    expect(r.reels[1].products).toEqual([{ id: '2', title: 'Saree' }]); // product 3 not active: dropped
    const p = await (await fetch(`${base}${q('&page=product&productId=2')}`)).json();
    expect(p.reels.map((x) => x.caption)).toEqual(['both']);
  });

  test('on a product page, reels with that product come first', async () => {
    await makeReel(SHOP, { position: 0, caption: 'first', productIds: ['1'] });
    await makeReel(SHOP, { position: 1, caption: 'mine', productIds: ['9'] });
    reelFiles.productsForReels.mockResolvedValue(new Map([['1', { id: '1' }], ['9', { id: '9' }]]));
    const p = await (await fetch(`${base}${q('&page=product&productId=9')}`)).json();
    expect(p.reels.map((x) => x.caption)).toEqual(['mine', 'first']);
  });

  test('switched off in settings: no reels', async () => {
    await makeReel(SHOP);
    await ReelConfig.create({ shopDomain: SHOP, enabled: false });
    const r = await (await fetch(`${base}${q()}`)).json();
    expect(r.reels).toEqual([]);
    expect(reelFiles.productsForReels).not.toHaveBeenCalled();
  });

  test('events bump only the right counter of this store’s reel', async () => {
    const mine = await makeReel(SHOP);
    const theirs = await makeReel(OTHER);
    const send = (body, type = 'application/json') => fetch(`${base}/apps/cartncodform/reels/event?shop=${SHOP}&signature=x`, {
      method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body),
    });
    expect((await send({ reelId: String(mine._id), type: 'view' })).status).toBe(200);
    expect((await send({ reelId: String(mine._id), type: 'cart' }, 'text/plain')).status).toBe(200);
    expect((await send({ reelId: String(mine._id), type: 'likes' })).status).toBe(400);
    await send({ reelId: String(theirs._id), type: 'view' });
    const m = await Reel.findById(mine._id).lean();
    expect(m).toMatchObject({ views: 1, addToCarts: 1, productTaps: 0 });
    expect((await Reel.findById(theirs._id).lean()).views).toBe(0);
  });
});
