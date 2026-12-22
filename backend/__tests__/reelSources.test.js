'use strict';

// Phase 127: reel sources — link parsing, Instagram Login state, picker items, the Instagram service,
// and the admin routes (from-link, Instagram connect / media / import) plus the login callback.

jest.mock('../middleware/requireOwner', () => {
  const actual = jest.requireActual('../middleware/requireOwner');
  return { ...actual, requireAuth: (req, _res, next) => { req.shopDomain = req.get('X-Test-Token-Shop'); next(); } };
});
jest.mock('../services/reelFiles', () => ({
  createUploadTarget: jest.fn(), createVideoFile: jest.fn(), videoStatus: jest.fn(), deleteFile: jest.fn(),
  productsForReels: jest.fn(() => Promise.resolve(new Map())),
}));

process.env.SHOPIFY_API_SECRET = process.env.SHOPIFY_API_SECRET || 'test-secret';

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const Reel = require('../models/Reel');
const InstagramAccount = require('../models/InstagramAccount');
const reelFiles = require('../services/reelFiles');
const src = require('../utils/reelSources');
const { publicReel } = require('../utils/reels');

const SHOP = 'ig-shop.myshopify.com';
const OTHER = 'ig-other.myshopify.com';

describe('utils/reelSources', () => {
  test('Instagram reel links in their usual forms', () => {
    const want = { shortcode: 'C9xYz_12-ab', permalink: 'https://www.instagram.com/reel/C9xYz_12-ab/', embedUrl: 'https://www.instagram.com/reel/C9xYz_12-ab/embed/' };
    expect(src.parseInstagramReel('https://www.instagram.com/reel/C9xYz_12-ab/?igsh=abc')).toEqual(want);
    expect(src.parseInstagramReel('instagram.com/reels/C9xYz_12-ab')).toEqual(want);
    expect(src.parseInstagramReel('https://www.instagram.com/p/C9xYz_12-ab/')).toEqual(want);
    expect(src.parseInstagramReel('https://www.instagram.com/mystore/reel/C9xYz_12-ab/')).toEqual(want);
    expect(src.parseInstagramReel('https://evil.com/reel/C9xYz_12-ab/')).toBeNull();
    expect(src.parseInstagramReel('https://www.instagram.com/reel/<script>/')).toBeNull();
    expect(src.parseInstagramReel('javascript:alert(1)')).toBeNull();
  });

  test('direct video links: mp4, Dropbox, Google Drive; others refused', () => {
    expect(src.directVideoUrl('https://cdn.example.com/a/b.mp4')).toBe('https://cdn.example.com/a/b.mp4');
    expect(src.directVideoUrl('https://www.dropbox.com/s/abc/reel.mp4?dl=0')).toBe('https://www.dropbox.com/s/abc/reel.mp4?raw=1');
    expect(src.directVideoUrl('https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing'))
      .toBe('https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK');
    expect(src.directVideoUrl('http://cdn.example.com/a.mp4')).toBeNull();
    expect(src.directVideoUrl('https://youtube.com/watch?v=x')).toBeNull();
  });

  test('classifyLink explains an account link and an unknown link', () => {
    expect(src.classifyLink('https://www.instagram.com/reel/ABCDE12/').kind).toBe('instagram');
    expect(src.classifyLink('https://x.com/v.mp4')).toEqual({ kind: 'video', url: 'https://x.com/v.mp4' });
    expect(() => src.classifyLink('https://www.instagram.com/mystore/')).toThrow(/Connect Instagram/);
    expect(() => src.classifyLink('hello')).toThrow(/Paste an Instagram reel link/);
  });

  test('state: signed, carries the shop, expires, tamper-proof', () => {
    const s = src.signState(SHOP, 'k', 1000);
    expect(src.verifyState(s, 'k', 2000)).toBe(SHOP);
    expect(src.verifyState(s, 'other', 2000)).toBeNull();
    expect(src.verifyState(s, 'k', 1000 + src.STATE_TTL_MS + 1)).toBeNull();
    const [body, sig] = s.split('.');
    expect(src.verifyState(`${body}x.${sig}`, 'k', 2000)).toBeNull();
    expect(src.verifyState('', 'k')).toBeNull();
  });

  test('auth url asks only for instagram_business_basic', () => {
    const u = new URL(src.instagramAuthUrl({ appId: '123', redirectUri: 'https://api.x/cb', state: 'st' }));
    expect(u.origin + u.pathname).toBe('https://www.instagram.com/oauth/authorize');
    expect(Object.fromEntries(u.searchParams)).toEqual({ client_id: '123', redirect_uri: 'https://api.x/cb', response_type: 'code', scope: 'instagram_business_basic', state: 'st' });
  });

  test('picker keeps videos only and marks imported ones', () => {
    const imported = new Set(['2']);
    expect(src.pickerItem({ id: '1', media_type: 'IMAGE' }, imported)).toBeNull();
    expect(src.pickerItem({ id: '2', media_type: 'VIDEO', caption: 'Hi', thumbnail_url: 't', permalink: 'p', timestamp: 'x' }, imported))
      .toEqual({ id: '2', caption: 'Hi', thumbnail: 't', permalink: 'p', timestamp: 'x', imported: true });
  });

  test('storefront gets the embed address only for pasted Instagram links', () => {
    expect(publicReel({ _id: 'a', source: 'embed', embedUrl: 'https://www.instagram.com/reel/X/embed/' }, new Map()).embedUrl)
      .toBe('https://www.instagram.com/reel/X/embed/');
    expect(publicReel({ _id: 'b', source: 'upload', embedUrl: 'https://evil', videoUrl: 'v' }, new Map()).embedUrl).toBe('');
  });
});

describe('routes', () => {
  let mongod;
  let server;
  let base;
  let realFetch;

  const call = (method, path, { shop = SHOP, body } = {}) => realFetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Test-Token-Shop': shop },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})), text: r.headers.get('content-type') }));

  beforeAll(async () => {
    realFetch = global.fetch;
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([Store.init(), Reel.init(), InstagramAccount.init()]);
    const app = express();
    app.use(express.json());
    app.use('/api/reels', require('../routes/reels'));
    app.use('/api/instagram', require('../routes/instagramAuth'));
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  }, 60000);

  afterAll(async () => {
    global.fetch = realFetch;
    await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    await mongod.stop();
  }, 60000);

  // Instagram's API, faked. Calls to our own server go through.
  let igCalls;
  function fakeInstagram(handler) {
    igCalls = [];
    global.fetch = jest.fn((url, opts) => {
      const u = String(url);
      if (u.startsWith(base)) return realFetch(url, opts);
      igCalls.push(u);
      const out = handler(u, opts);
      return Promise.resolve({ ok: out.status ? out.status < 400 : true, status: out.status || 200, json: () => Promise.resolve(out.json) });
    });
  }

  beforeEach(async () => {
    await Promise.all([Store.deleteMany({}), Reel.deleteMany({}), InstagramAccount.deleteMany({})]);
    jest.clearAllMocks();
    global.fetch = realFetch;
    process.env.INSTAGRAM_APP_ID = 'igapp';
    process.env.INSTAGRAM_APP_SECRET = 'igsecret';
    for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
    const now = new Date();
    await Store.create([
      { shopDomain: SHOP, accessToken: 'shpat_x', installedAt: now, planChosenAt: now },
      { shopDomain: OTHER, accessToken: 'shpat_y', installedAt: now, planChosenAt: now },
    ]);
  });

  afterEach(() => jest.restoreAllMocks());

  test('paste an Instagram reel link: ready at once, no Shopify file, no duplicates', async () => {
    const r = await call('POST', `/api/reels/${SHOP}/from-link`, { body: { url: 'https://www.instagram.com/reel/ABCDE12/?igsh=1', productIds: ['5'] } });
    expect(r.status).toBe(201);
    expect(r.body.reel).toMatchObject({ source: 'embed', status: 'ready', embedUrl: 'https://www.instagram.com/reel/ABCDE12/embed/', productIds: ['5'], pages: ['home', 'product'] });
    expect(reelFiles.createVideoFile).not.toHaveBeenCalled();
    const again = await call('POST', `/api/reels/${SHOP}/from-link`, { body: { url: 'instagram.com/p/ABCDE12' } });
    expect(again.status).toBe(409);
  });

  test('paste a video file link: copied into Shopify Files', async () => {
    reelFiles.createVideoFile.mockResolvedValue({ fileId: 'gid://shopify/Video/3' });
    const r = await call('POST', `/api/reels/${SHOP}/from-link`, { body: { url: 'https://www.dropbox.com/s/a/r.mp4?dl=0', caption: 'Hi' } });
    expect(r.status).toBe(201);
    expect(r.body.reel).toMatchObject({ source: 'link', status: 'processing' });
    expect(reelFiles.createVideoFile).toHaveBeenCalledWith(SHOP, 'https://www.dropbox.com/s/a/r.mp4?raw=1', 'Hi');
  });

  test('bad links and the plan limit are refused', async () => {
    expect((await call('POST', `/api/reels/${SHOP}/from-link`, { body: { url: 'https://www.instagram.com/mystore' } })).body.error).toMatch(/account link/);
    for (let i = 0; i < 5; i++) await Reel.create({ shopDomain: SHOP, source: 'embed', status: 'ready', embedUrl: `e${i}` });
    const r = await call('POST', `/api/reels/${SHOP}/from-link`, { body: { url: 'https://www.instagram.com/reel/ABCDE12/' } });
    expect(r.status).toBe(409);
    expect(r.body.field).toBe('limit');
  });

  test('deleting a pasted reel does not call Shopify', async () => {
    const reel = await Reel.create({ shopDomain: SHOP, source: 'embed', status: 'ready', embedUrl: 'e' });
    expect((await call('DELETE', `/api/reels/${SHOP}/${reel._id}`)).status).toBe(200);
    expect(reelFiles.deleteFile).not.toHaveBeenCalled();
  });

  test('Instagram status and connect link; not set up without the app keys', async () => {
    let r = await call('GET', `/api/reels/${SHOP}/instagram`);
    expect(r.body).toEqual({ configured: true, connected: false, expired: false, username: '' });
    r = await call('GET', `/api/reels/${SHOP}/instagram/connect-url`);
    const u = new URL(r.body.url);
    expect(u.searchParams.get('client_id')).toBe('igapp');
    expect(src.verifyState(u.searchParams.get('state'), process.env.SHOPIFY_API_SECRET)).toBe(SHOP);
    delete process.env.INSTAGRAM_APP_ID;
    expect((await call('GET', `/api/reels/${SHOP}/instagram/connect-url`)).status).toBe(503);
    expect((await call('GET', `/api/reels/${SHOP}/instagram`)).body.configured).toBe(false);
  });

  test('callback: exchanges the code for a long-lived token and saves the account', async () => {
    fakeInstagram((u) => {
      if (u.startsWith('https://api.instagram.com/oauth/access_token')) return { json: { access_token: 'short', user_id: 99 } };
      if (u.startsWith('https://graph.instagram.com/access_token')) return { json: { access_token: 'long-tok', expires_in: 5184000 } };
      if (u.includes('/me?')) return { json: { user_id: '99', username: 'mystore' } };
      return { status: 404, json: {} };
    });
    const state = src.signState(SHOP, process.env.SHOPIFY_API_SECRET);
    const res = await realFetch(`${base}/api/instagram/callback?code=abc%23_&state=${encodeURIComponent(state)}`);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('Connected as @mystore');
    const acc = await InstagramAccount.findOne({ shopDomain: SHOP });
    expect(acc.username).toBe('mystore');
    expect(acc.accessToken).toBe('long-tok');
    expect(igCalls.some((u) => u.includes('long-tok') && u.includes('/me?'))).toBe(true);
  });

  test('callback with a bad state or a refusal saves nothing', async () => {
    let res = await realFetch(`${base}/api/instagram/callback?code=abc&state=bad`);
    expect(res.status).toBe(400);
    const state = src.signState(SHOP, process.env.SHOPIFY_API_SECRET);
    res = await realFetch(`${base}/api/instagram/callback?error=access_denied&state=${encodeURIComponent(state)}`);
    expect(res.status).toBe(400);
    expect(await InstagramAccount.countDocuments()).toBe(0);
  });

  test('media list: videos only, imported ones marked; not connected -> 409', async () => {
    expect((await call('GET', `/api/reels/${SHOP}/instagram/media`)).status).toBe(409);
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', username: 'mystore', accessToken: 'tok', expiresAt: new Date(Date.now() + 30 * 864e5) });
    await Reel.create({ shopDomain: SHOP, source: 'instagram', fileId: 'f', igMediaId: '2' });
    fakeInstagram(() => ({ json: { data: [
      { id: '1', media_type: 'IMAGE' },
      { id: '2', media_type: 'VIDEO', caption: 'Old' },
      { id: '3', media_type: 'VIDEO', caption: 'New', thumbnail_url: 't3', permalink: 'p3' },
    ], paging: { cursors: { after: 'CUR' }, next: 'x' } } }));
    const r = await call('GET', `/api/reels/${SHOP}/instagram/media`);
    expect(r.body.after).toBe('CUR');
    expect(r.body.items.map((i) => [i.id, i.imported])).toEqual([['2', true], ['3', false]]);
    expect(igCalls[0]).toContain('access_token=tok');
  });

  test('import copies picked reels into Shopify Files and skips repeats', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', username: 'mystore', accessToken: 'tok', expiresAt: new Date(Date.now() + 30 * 864e5) });
    await Reel.create({ shopDomain: SHOP, source: 'instagram', fileId: 'f', igMediaId: '2' });
    fakeInstagram((u) => (u.includes('/3?')
      ? { json: { id: '3', media_type: 'VIDEO', media_url: 'https://scontent.cdninstagram.com/v.mp4', caption: 'Festive drop\n#saree', permalink: 'p3', thumbnail_url: 't3' } }
      : { json: { id: '4', media_type: 'IMAGE', media_url: 'https://x.jpg' } }));
    reelFiles.createVideoFile.mockResolvedValue({ fileId: 'gid://shopify/Video/8' });
    const r = await call('POST', `/api/reels/${SHOP}/instagram/import`, { body: { mediaIds: ['2', '3', '4', 'x'], productIds: ['9'] } });
    expect(r.status).toBe(201);
    expect(r.body.reels).toHaveLength(1);
    expect(r.body.reels[0]).toMatchObject({ source: 'instagram', status: 'processing', caption: 'Festive drop', productIds: ['9'], posterUrl: 't3' });
    expect(r.body.failed.map((f) => f.id)).toEqual(['2', '4']);
    expect(reelFiles.createVideoFile).toHaveBeenCalledWith(SHOP, 'https://scontent.cdninstagram.com/v.mp4', 'Festive drop');
  });

  test('import respects the plan limit for the whole batch', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', accessToken: 'tok' });
    for (let i = 0; i < 4; i++) await Reel.create({ shopDomain: SHOP, source: 'embed', status: 'ready', embedUrl: `e${i}` });
    const r = await call('POST', `/api/reels/${SHOP}/instagram/import`, { body: { mediaIds: ['1', '2'] } });
    expect(r.status).toBe(409);
  });

  test('disconnect removes only this store’s account', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '1', accessToken: 'a' });
    await InstagramAccount.create({ shopDomain: OTHER, igUserId: '2', accessToken: 'b' });
    expect((await call('DELETE', `/api/reels/${SHOP}/instagram`)).status).toBe(200);
    expect(await InstagramAccount.countDocuments()).toBe(1);
    expect(await InstagramAccount.countDocuments({ shopDomain: OTHER })).toBe(1);
  });
});
