'use strict';

/**
 * Phase 46 — AI try-on pictures through the app proxy: list a product's approved pictures, serve one picture,
 * this shop only. Real in-memory MongoDB; the proxy signature is replaced.
 */
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const TryOnImage = require('../models/TryOnImage');

const SHOP = 'cartncod-form.myshopify.com';
const OTHER = 'other-shop.myshopify.com';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await TryOnImage.init();
  const app = express();
  app.use('/apps/cartncodform/size-finder', require('../routes/sizeFinderProxy'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await TryOnImage.deleteMany({});
});
afterEach(() => jest.restoreAllMocks());

const pic = (over = {}) => ({ shopDomain: SHOP, productId: '111', body: 'average', mime: 'image/webp', data: Buffer.from('WEBPDATA'), bytes: 8, ...over });
const get = (path, shop = SHOP, signature = 'valid') => fetch(`${base}/apps/cartncodform/size-finder${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams({ shop, signature })}`);

describe('list', () => {
  test("a product's approved pictures, one per body, with picture links", async () => {
    await TryOnImage.create([pic(), pic({ body: 'slim' }), pic({ body: 'curvy', status: 'draft' }), pic({ productId: '222' }), pic({ shopDomain: OTHER })]);
    const r = await get('/tryon?product=111');
    const d = await r.json();
    expect(d.ok).toBe(true);
    expect(d.images.map((x) => x.body).sort()).toEqual(['average', 'slim']);
    expect(d.images[0].url).toMatch(/^\/apps\/cartncodform\/size-finder\/tryon\/img\/[a-f0-9]{24}\?v=\d+$/);
  });
  test('none → empty list; bad product id → 400; bad signature → 403', async () => {
    expect((await (await get('/tryon?product=999')).json()).images).toEqual([]);
    expect((await get('/tryon?product=abc')).status).toBe(400);
    expect((await get('/tryon?product=111', SHOP, 'forged')).status).toBe(403);
  });
});

describe('picture', () => {
  test('served with its type and a day of cache', async () => {
    const doc = await TryOnImage.create(pic());
    const r = await get(`/tryon/img/${doc._id}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/webp');
    expect(r.headers.get('cache-control')).toBe('public, max-age=86400');
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe('WEBPDATA');
  });
  test("another shop's picture, a draft, or a bad id → 404", async () => {
    const theirs = await TryOnImage.create(pic({ shopDomain: OTHER }));
    const draft = await TryOnImage.create(pic({ body: 'slim', status: 'draft' }));
    expect((await get(`/tryon/img/${theirs._id}`)).status).toBe(404);
    expect((await get(`/tryon/img/${draft._id}`)).status).toBe(404);
    expect((await get('/tryon/img/not-an-id')).status).toBe(404);
  });
});
