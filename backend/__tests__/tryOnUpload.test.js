'use strict';

/**
 * Phase 47 — sellers upload their own try-on pictures (Slim / Average / Curvy) per product in the admin.
 * Real in-memory MongoDB; the shop comes from the (mocked) owner check, via a test header.
 */
jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (req, _res, next) => next(),
  requireStoreOwner: (req, _res, next) => { req.store = { shopDomain: req.headers['x-test-shop'] || 'a.myshopify.com' }; next(); },
}));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const TryOnImage = require('../models/TryOnImage');
const T = require('../utils/tryOnImages');

const A = 'a.myshopify.com';
const B = 'b.myshopify.com';
let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await TryOnImage.init();
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/size-finder', require('../routes/sizeFinder'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/size-finder`;
}, 60000);
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await TryOnImage.deleteMany({});
});
afterEach(() => jest.restoreAllMocks());

const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(20, 7)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20, 1)]);
const url = (mime, buf) => `data:${mime};base64,${buf.toString('base64')}`;
const call = (method, path, body, shop = A) => fetch(`${base}/${shop}${path}`, {
  method, headers: { 'Content-Type': 'application/json', 'x-test-shop': shop }, body: body ? JSON.stringify(body) : undefined,
});

describe('upload', () => {
  test('saves a picture, shown to shoppers, and lists the product with its title', async () => {
    const r = await call('PUT', '/tryon/111/average', { image: url('image/webp', WEBP), productTitle: 'Lehenga Choli' });
    expect(r.status).toBe(200);
    const doc = await TryOnImage.findOne({ shopDomain: A, productId: '111', body: 'average' }).lean();
    expect(doc.status).toBe('approved');
    expect(doc.mime).toBe('image/webp');
    await call('PUT', '/tryon/111/slim', { image: url('image/jpeg', JPEG) });
    const list = await (await call('GET', '/tryon')).json();
    expect(list.products).toEqual([{ productId: '111', productTitle: 'Lehenga Choli', bodies: expect.arrayContaining(['average', 'slim']) }]);
  });

  test('replacing keeps one picture per body', async () => {
    await call('PUT', '/tryon/111/average', { image: url('image/webp', WEBP) });
    await call('PUT', '/tryon/111/average', { image: url('image/jpeg', JPEG) });
    const rows = await TryOnImage.find({ shopDomain: A }).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0].mime).toBe('image/jpeg');
  });

  test('rejects a fake picture, a wrong type, a bad body and a bad product id', async () => {
    expect((await call('PUT', '/tryon/111/average', { image: url('image/webp', Buffer.from('not a picture at all')) })).status).toBe(400);
    expect((await call('PUT', '/tryon/111/average', { image: url('image/gif', WEBP) })).status).toBe(400);
    expect((await call('PUT', '/tryon/111/tall', { image: url('image/webp', WEBP) })).status).toBe(400);
    expect((await call('PUT', '/tryon/abc/average', { image: url('image/webp', WEBP) })).status).toBe(400);
    expect(await TryOnImage.countDocuments()).toBe(0);
  });

  test('rejects a picture over 400 KB', async () => {
    const big = Buffer.concat([WEBP, Buffer.alloc(T.MAX_BYTES, 1)]);
    const r = await call('PUT', '/tryon/111/average', { image: url('image/webp', big) });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/400 KB/);
  });

  test(`stops at ${T.MAX_PRODUCTS} products, but a known product can still be updated`, async () => {
    await TryOnImage.insertMany(Array.from({ length: T.MAX_PRODUCTS }, (_, i) => ({
      shopDomain: A, productId: String(1000 + i), body: 'average', mime: 'image/webp', data: WEBP, bytes: WEBP.length,
    })));
    expect((await call('PUT', '/tryon/999/average', { image: url('image/webp', WEBP) })).status).toBe(400);
    expect((await call('PUT', '/tryon/1000/slim', { image: url('image/webp', WEBP) })).status).toBe(200);
  });
});

describe('read and delete', () => {
  test("a product's pictures come back as pictures; another shop sees nothing", async () => {
    await call('PUT', '/tryon/111/curvy', { image: url('image/webp', WEBP) });
    const mine = await (await call('GET', '/tryon/111')).json();
    expect(mine.images).toEqual([expect.objectContaining({ body: 'curvy', image: url('image/webp', WEBP) })]);
    const theirs = await (await call('GET', '/tryon/111', null, B)).json();
    expect(theirs.images).toEqual([]);
    expect((await (await call('GET', '/tryon', null, B)).json()).products).toEqual([]);
  });

  test('delete removes only that body, and only for this shop', async () => {
    await call('PUT', '/tryon/111/curvy', { image: url('image/webp', WEBP) });
    await call('PUT', '/tryon/111/slim', { image: url('image/webp', WEBP) });
    await call('DELETE', '/tryon/111/curvy', null, B); // other shop: no effect
    expect(await TryOnImage.countDocuments()).toBe(2);
    expect((await call('DELETE', '/tryon/111/curvy')).status).toBe(200);
    expect((await TryOnImage.find({}).lean()).map((r) => r.body)).toEqual(['slim']);
  });
});

describe('parseImage', () => {
  test('types and first bytes', () => {
    expect(T.parseImage(url('image/webp', WEBP)).mime).toBe('image/webp');
    expect(T.parseImage(url('image/jpeg', JPEG)).mime).toBe('image/jpeg');
    expect(T.parseImage(url('image/png', JPEG)).error).toBeTruthy();
    expect(T.parseImage(null).error).toBeTruthy();
    expect(T.cleanTitle('<b>Choli</b>\n')).toBe('bCholi/b');
  });
});
