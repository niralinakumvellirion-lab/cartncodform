'use strict';

// Phase 127: reel sources — link parsing, the login state, picker items, the Instagram service,
// and the admin routes (from-link, Instagram connect / media / import) plus the login callback.
// Phase 132: Connect Instagram uses Meta's Unified Login (facebook.com dialog, graph.facebook.com).

jest.mock('../middleware/requireOwner', () => {
  const actual = jest.requireActual('../middleware/requireOwner');
  return { ...actual, requireAuth: (req, _res, next) => { req.shopDomain = req.get('X-Test-Token-Shop'); next(); } };
});
jest.mock('../services/reelFiles', () => ({
  createUploadTarget: jest.fn(), createVideoFile: jest.fn(), importVideo: jest.fn(), videoStatus: jest.fn(), deleteFile: jest.fn(),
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
const { safeText } = require('../services/instagram');
const { copyError } = require('../utils/safeDownload');
const { redactUrl } = require('../utils/redactUrl');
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

  test('a state cannot be moved to another shop', () => {
    const mine = src.signState(SHOP, 'k', 1000);
    const theirs = src.signState(OTHER, 'k', 1000);
    expect(src.verifyState(`${theirs.split('.')[0]}.${mine.split('.')[1]}`, 'k', 2000)).toBeNull();
    const forged = Buffer.from(JSON.stringify({ s: OTHER, e: 9e15, n: 'x' })).toString('base64url');
    expect(src.verifyState(`${forged}.${mine.split('.')[1]}`, 'k', 2000)).toBeNull();
    expect(src.verifyState(forged, 'k', 2000)).toBeNull();
    expect(src.verifyState(mine, '', 2000)).toBeNull();
  });

  test('login url: Unified Login with the configuration, no permission list', () => {
    const u = new URL(src.instagramAuthUrl({ appId: '123', configId: '77', redirectUri: 'https://api.x/cb', state: 'st' }));
    expect(u.origin + u.pathname).toBe('https://www.facebook.com/dialog/oauth');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: '123', config_id: '77', redirect_uri: 'https://api.x/cb', response_type: 'code',
      override_default_response_type: 'true', display: 'popup', prompt: 'login', state: 'st',
    });
  });

  test('shared accounts: only rows with a real id', () => {
    expect(src.sharedAccounts([{ id: '99', username: 'a' }, { id: 5 }, { id: 'x/../y', username: 'b' }, null, {}]))
      .toEqual([{ id: '99', username: 'a' }, { id: '5', username: '' }]);
    expect(src.sharedAccounts(undefined)).toEqual([]);
  });

  test('log text hides links, tokens and long numbers', () => {
    const out = safeText('Bad token FAKE_FAKE_FAKE_FAKE_FAKE_FAKE for 17841405822304914 at https://api.x/cb?code=SECRET\nTry again');
    expect(out).toBe('Bad token [hidden] for [number] at [link] Try again');
    expect(safeText(undefined)).toBe('');
    expect(safeText('a b '.repeat(200)).length).toBeLessThanOrEqual(200);
  });

  test('the request log hides the callback code and state', () => {
    expect(redactUrl('/api/instagram/callback?code=AQDsecret&state=abc.def'))
      .toBe('/api/instagram/callback?code=[redacted]&state=[redacted]');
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
      igCalls.push({ url: u, auth: (opts && opts.headers && opts.headers.Authorization) || '' });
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
    process.env.INSTAGRAM_CONFIG_ID = '4242';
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
    expect(reelFiles.importVideo).not.toHaveBeenCalled();
    const again = await call('POST', `/api/reels/${SHOP}/from-link`, { body: { url: 'instagram.com/p/ABCDE12' } });
    expect(again.status).toBe(409);
  });

  test('paste a video file link: copied into Shopify Files', async () => {
    reelFiles.importVideo.mockResolvedValue({ fileId: 'gid://shopify/Video/3' });
    const r = await call('POST', `/api/reels/${SHOP}/from-link`, { body: { url: 'https://www.dropbox.com/s/a/r.mp4?dl=0', caption: 'Hi' } });
    expect(r.status).toBe(201);
    expect(r.body.reel).toMatchObject({ source: 'link', status: 'processing' });
    expect(reelFiles.importVideo).toHaveBeenCalledWith(SHOP, 'https://www.dropbox.com/s/a/r.mp4?raw=1', 'Hi');
    expect(reelFiles.createVideoFile).not.toHaveBeenCalled();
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

  test('Instagram status and connect link', async () => {
    let r = await call('GET', `/api/reels/${SHOP}/instagram`);
    expect(r.body).toEqual({ configured: true, connected: false, expired: false, username: '', accounts: [] });
    r = await call('GET', `/api/reels/${SHOP}/instagram/connect-url`);
    const u = new URL(r.body.url);
    expect(u.host).toBe('www.facebook.com');
    expect(u.searchParams.get('client_id')).toBe('igapp');
    expect(u.searchParams.get('config_id')).toBe('4242');
    expect(u.searchParams.get('redirect_uri')).toMatch(/\/api\/instagram\/callback$/);
    expect(src.verifyState(u.searchParams.get('state'), process.env.SHOPIFY_API_SECRET)).toBe(SHOP);
  });

  test.each(['INSTAGRAM_APP_ID', 'INSTAGRAM_APP_SECRET', 'INSTAGRAM_CONFIG_ID'])('not set up without %s', async (key) => {
    delete process.env[key];
    expect((await call('GET', `/api/reels/${SHOP}/instagram/connect-url`)).status).toBe(503);
    expect((await call('GET', `/api/reels/${SHOP}/instagram`)).body.configured).toBe(false);
    fakeInstagram(() => { throw new Error('must not be called'); });
    const res = await callback({ code: 'abc', state: goodState() });
    expect(res.status).toBe(400);
    expect(res.html).toContain('not set up');
    expect(igCalls).toEqual([]);
    expect(await InstagramAccount.countDocuments()).toBe(0);
  });

  const goodState = (shop = SHOP) => src.signState(shop, process.env.SHOPIFY_API_SECRET);
  async function callback(params) {
    const res = await realFetch(`${base}/api/instagram/callback?${new URLSearchParams(params)}`);
    return { status: res.status, html: await res.text() };
  }
  /** Meta's login side: the code exchange, then the shared accounts. */
  function fakeLogin(accounts, token = { access_token: 'sys-tok' }) {
    fakeInstagram((u) => {
      const url = new URL(u);
      if (url.pathname === '/v27.0/oauth/access_token') return { json: token };
      if (url.pathname === '/v27.0/me/assigned_instagram_accounts') return { json: { data: accounts } };
      return { status: 404, json: {} };
    });
  }

  test('callback: exchanges the code, looks up the shared account and saves it encrypted', async () => {
    const hadKey = process.env.APP_CREDENTIALS_KEY;
    process.env.APP_CREDENTIALS_KEY = 'a'.repeat(64);
    try {
      fakeLogin([{ id: '99', username: 'mystore' }]);
      const res = await callback({ code: 'abc', state: goodState() });
      expect(res.status).toBe(200);
      expect(res.html).toContain('Connected as @mystore');

      const exchange = new URL(igCalls[0].url);
      expect(exchange.origin).toBe('https://graph.facebook.com');
      expect(Object.fromEntries(exchange.searchParams)).toEqual({
        client_id: 'igapp', client_secret: 'igsecret', code: 'abc', redirect_uri: expect.stringMatching(/\/api\/instagram\/callback$/),
      });
      const lookup = new URL(igCalls[1].url);
      expect(lookup.searchParams.get('fields')).toBe('id,username');
      expect(igCalls[1].auth).toBe('Bearer sys-tok');
      expect(igCalls[1].url).not.toContain('sys-tok');
      expect(igCalls).toHaveLength(2);

      const acc = await InstagramAccount.findOne({ shopDomain: SHOP });
      expect(acc).toMatchObject({ igUserId: '99', username: 'mystore', accessToken: 'sys-tok', expiresAt: null });
      const raw = await InstagramAccount.collection.findOne({ shopDomain: SHOP });
      expect(raw.accessToken).toMatch(/^enc1:/);
      expect(JSON.stringify(raw)).not.toContain('sys-tok');
      expect((await call('GET', `/api/reels/${SHOP}/instagram`)).body)
        .toEqual({ configured: true, connected: true, expired: false, username: 'mystore', accounts: [{ id: '99', username: 'mystore' }] });
    } finally {
      if (hadKey === undefined) delete process.env.APP_CREDENTIALS_KEY; else process.env.APP_CREDENTIALS_KEY = hadKey;
    }
  });

  test('callback: a token with an end date is saved with it; connecting again replaces the account', async () => {
    fakeLogin([{ id: '99', username: 'old' }], { access_token: 't1', expires_in: 5184000 });
    await callback({ code: 'abc', state: goodState() });
    const left = (await InstagramAccount.findOne({ shopDomain: SHOP })).expiresAt.getTime() - Date.now();
    expect(left).toBeGreaterThan(59 * 864e5);
    fakeLogin([{ id: '100', username: 'new' }], { access_token: 't2' });
    await callback({ code: 'def', state: goodState() });
    expect(await InstagramAccount.countDocuments()).toBe(1);
    expect(await InstagramAccount.findOne({ shopDomain: SHOP })).toMatchObject({ igUserId: '100', username: 'new', accessToken: 't2', expiresAt: null });
  });

  test('callback saves to the shop in the state, whatever else the address says', async () => {
    fakeLogin([{ id: '99', username: 'mystore' }]);
    await callback({ code: 'abc', state: goodState(), shop: OTHER, shopDomain: OTHER });
    expect((await InstagramAccount.find().lean()).map((a) => a.shopDomain)).toEqual([SHOP]);
  });

  test('callback with a bad, missing or old state never calls Meta and saves nothing', async () => {
    fakeLogin([{ id: '99', username: 'mystore' }]);
    const old = src.signState(SHOP, process.env.SHOPIFY_API_SECRET, Date.now() - src.STATE_TTL_MS - 1000);
    const swapped = `${goodState(OTHER).split('.')[0]}.${goodState().split('.')[1]}`;
    for (const state of ['bad', '', old, swapped, src.signState(SHOP, 'another-secret')]) {
      const res = await callback({ code: 'abc', state });
      expect(res.status).toBe(400);
      expect(res.html).toContain('expired');
    }
    expect((await callback({ code: 'abc' })).status).toBe(400);
    expect(igCalls).toEqual([]);
    expect(await InstagramAccount.countDocuments()).toBe(0);
  });

  test('callback after Cancel, with or without a state, or with no code', async () => {
    fakeLogin([{ id: '99', username: 'mystore' }]);
    for (const q of [{ error: 'access_denied', state: goodState() }, { error: 'access_denied', error_reason: 'user_denied' }, { state: goodState() }]) {
      const res = await callback(q);
      expect(res.status).toBe(400);
      expect(res.html).toContain('was not connected');
    }
    expect(igCalls).toEqual([]);
    expect(await InstagramAccount.countDocuments()).toBe(0);
  });

  test('callback with no account shared says so and keeps an earlier connection', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '1', username: 'before', accessToken: 'tok' });
    fakeLogin([]);
    const res = await callback({ code: 'abc', state: goodState() });
    expect(res.status).toBe(400);
    expect(res.html).toContain('No Instagram account was shared');
    expect(await InstagramAccount.findOne({ shopDomain: SHOP })).toMatchObject({ username: 'before', accessToken: 'tok' });
  });

  test('a failed exchange logs Meta’s code, never the code, secret, token or address', async () => {
    fakeInstagram(() => ({ status: 400, json: { error: { code: 100, error_subcode: 36008, message: 'Bad code AQDsecretcodesecretcodesecretcode for https://api.x/api/instagram/callback' } } }));
    const res = await callback({ code: 'AQDsecretcodesecretcodesecretcode', state: goodState() });
    expect(res.status).toBe(400);
    expect(res.html).toContain('Could not connect Instagram');
    const logged = JSON.stringify([console.log, console.warn, console.error].flatMap((f) => f.mock.calls));
    expect(logged).toContain('100/36008');
    expect(logged).not.toMatch(/AQDsecret|igsecret|callback/);
  });

  test('several shared accounts: all saved, the first is listed, another can be asked for', async () => {
    fakeLogin([{ id: '99', username: 'mystore' }, { id: '100', username: 'mystore.kids' }]);
    expect((await callback({ code: 'abc', state: goodState() })).html).toContain('@mystore, @mystore.kids');
    expect((await call('GET', `/api/reels/${SHOP}/instagram`)).body.accounts)
      .toEqual([{ id: '99', username: 'mystore' }, { id: '100', username: 'mystore.kids' }]);
    fakeInstagram(() => ({ json: { data: [] } }));
    await call('GET', `/api/reels/${SHOP}/instagram/media`);
    await call('GET', `/api/reels/${SHOP}/instagram/media?account=100`);
    expect(igCalls.map((c) => new URL(c.url).pathname)).toEqual(['/v27.0/99/media', '/v27.0/100/media']);
    const bad = await call('GET', `/api/reels/${SHOP}/instagram/media?account=555`);
    expect(bad.status).toBe(400);
    expect(igCalls).toHaveLength(2);
  });

  test('media list: videos only, imported ones marked; not connected -> 409', async () => {
    expect((await call('GET', `/api/reels/${SHOP}/instagram/media`)).status).toBe(409);
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', username: 'mystore', accessToken: 'tok' });
    await Reel.create({ shopDomain: SHOP, source: 'instagram', fileId: 'f', igMediaId: '2' });
    fakeInstagram(() => ({ json: { data: [
      { id: '1', media_type: 'IMAGE' },
      { id: '2', media_type: 'VIDEO', caption: 'Old' },
      { id: '3', media_type: 'VIDEO', caption: 'New', thumbnail_url: 't3', permalink: 'p3' },
    ], paging: { cursors: { after: 'CUR' }, next: 'https://graph.facebook.com/x?access_token=tok' } } }));
    const r = await call('GET', `/api/reels/${SHOP}/instagram/media`);
    expect(r.body.after).toBe('CUR');
    expect(JSON.stringify(r.body)).not.toContain('tok');
    expect(r.body.items.map((i) => [i.id, i.imported])).toEqual([['2', true], ['3', false]]);
    const u = new URL(igCalls[0].url);
    expect(u.origin + u.pathname).toBe('https://graph.facebook.com/v27.0/99/media');
    expect(u.searchParams.get('fields').split(',')).toEqual(expect.arrayContaining(['media_type', 'media_url', 'thumbnail_url', 'permalink']));
    expect(igCalls[0].auth).toBe('Bearer tok');
    expect(igCalls[0].url).not.toContain('tok');
  });

  test('paging: the cursor is passed on, the last page has none, a bad cursor is dropped', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', accessToken: 'tok' });
    // A cursor without `next` is the last page (Meta: stop when `next` is gone, even if a page was empty).
    fakeInstagram((u) => (u.includes('after=CUR')
      ? { json: { data: [], paging: { cursors: { after: 'END' } } } }
      : { json: { data: [], paging: { cursors: { after: 'CUR' }, next: 'x' } } }));
    expect((await call('GET', `/api/reels/${SHOP}/instagram/media`)).body).toEqual({ items: [], after: 'CUR' });
    expect((await call('GET', `/api/reels/${SHOP}/instagram/media?after=CUR`)).body).toEqual({ items: [], after: null });
    await call('GET', `/api/reels/${SHOP}/instagram/media?after=${encodeURIComponent('x&fields=id')}`);
    expect(new URL(igCalls[2].url).searchParams.has('after')).toBe(false);
  });

  test.each([
    ['revoked token', { code: 190, error_subcode: 458 }, /expired\. Connect it again/],
    ['permission taken away', { code: 10 }, /did not let us read this account\. Connect it again/],
  ])('%s: the account is forgotten and the seller is asked to connect again', async (_name, error, text) => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', accessToken: 'tok' });
    await InstagramAccount.create({ shopDomain: OTHER, igUserId: '2', accessToken: 'b' });
    fakeInstagram(() => ({ status: 400, json: { error } }));
    const r = await call('GET', `/api/reels/${SHOP}/instagram/media`);
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(text);
    expect((await InstagramAccount.find().lean()).map((a) => a.shopDomain)).toEqual([OTHER]);
  });

  test('a passing Meta error keeps the connection', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', accessToken: 'tok' });
    fakeInstagram(() => ({ status: 500, json: { error: { code: 2, message: 'Service temporarily unavailable' } } }));
    expect((await call('GET', `/api/reels/${SHOP}/instagram/media`)).status).toBe(500);
    expect(await InstagramAccount.countDocuments()).toBe(1);
  });

  test('a token past its end date shows as expired and is not used', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', username: 'mystore', accessToken: 'tok', expiresAt: new Date(Date.now() - 1000) });
    fakeInstagram(() => ({ json: { data: [] } }));
    expect((await call('GET', `/api/reels/${SHOP}/instagram`)).body).toMatchObject({ connected: false, expired: true, accounts: [] });
    expect((await call('GET', `/api/reels/${SHOP}/instagram/media`)).status).toBe(409);
    expect(igCalls).toEqual([]);
  });

  test('import with a revoked token asks to connect again', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', accessToken: 'tok' });
    fakeInstagram(() => ({ status: 400, json: { error: { code: 190 } } }));
    const r = await call('POST', `/api/reels/${SHOP}/instagram/import`, { body: { mediaId: '3' } });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/Connect it again/);
    expect(igCalls).toHaveLength(1);
    expect(await InstagramAccount.countDocuments()).toBe(0);
  });

  describe('import one reel', () => {
    const VIDEO = { id: '3', media_type: 'VIDEO', media_url: 'https://scontent.cdninstagram.com/v.mp4?sig=secret', caption: 'Festive drop\n#saree', permalink: 'https://www.instagram.com/reel/ABCDE12/', thumbnail_url: 't3' };
    const add = (body) => call('POST', `/api/reels/${SHOP}/instagram/import`, { body });
    let warn;
    beforeEach(async () => {
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', username: 'mystore', accessToken: 'tok' });
    });
    afterEach(() => warn.mockRestore());

    test('copies it into Shopify Files with Instagram’s caption', async () => {
      fakeInstagram(() => ({ json: VIDEO }));
      reelFiles.importVideo.mockResolvedValue({ fileId: 'gid://shopify/Video/8' });
      const r = await add({ mediaId: '3', productIds: ['9'] });
      expect(r.status).toBe(201);
      expect(r.body.reel).toMatchObject({ source: 'instagram', status: 'processing', caption: 'Festive drop', productIds: ['9'], posterUrl: 't3' });
      expect(reelFiles.importVideo).toHaveBeenCalledWith(SHOP, VIDEO.media_url, 'Festive drop');
      expect(reelFiles.createVideoFile).not.toHaveBeenCalled();
      expect((await add({ mediaId: '3' })).body.error).toBe('This reel is already in your list.');
      expect(await Reel.countDocuments()).toBe(1);
    });

    test('no video file (Instagram music): says so, then adds it by its link', async () => {
      const { media_url: _gone, ...noUrl } = VIDEO;
      fakeInstagram(() => ({ json: noUrl }));
      const r = await add({ mediaId: '3' });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ noFile: true, error: 'Instagram gave no video file, often due to its music.' });
      expect(await Reel.countDocuments()).toBe(0);
      const l = await add({ mediaId: '3', asLink: true, productIds: ['9'] });
      expect(l.status).toBe(201);
      expect(l.body.reel).toMatchObject({ source: 'embed', status: 'ready', embedUrl: 'https://www.instagram.com/reel/ABCDE12/embed/', caption: 'Festive drop', productIds: ['9'] });
      expect((await add({ mediaId: '3', asLink: true })).status).toBe(409);
      expect(reelFiles.importVideo).not.toHaveBeenCalled();
    });

    test('by link: a reel already pasted as a link is not added twice', async () => {
      await Reel.create({ shopDomain: SHOP, source: 'embed', status: 'ready', embedUrl: 'https://www.instagram.com/reel/ABCDE12/embed/' });
      fakeInstagram(() => ({ json: { ...VIDEO, media_url: undefined } }));
      expect((await add({ mediaId: '3', asLink: true })).status).toBe(409);
    });

    test.each([
      ['tooBig', 'The video is over 100 MB. Use a shorter or smaller video.'],
      ['timeout', 'The video took too long to copy. Try again, or use a smaller video.'],
      ['link', 'Could not copy this reel. Please try again.'], // never "check that it is public"
    ])('the real reason is shown, and the link is never logged: %s', async (reason, text) => {
      fakeInstagram(() => ({ json: VIDEO }));
      reelFiles.importVideo.mockRejectedValue(copyError(reason, 'HTTP 403'));
      const r = await add({ mediaId: '3' });
      expect(r.status).toBe(400);
      expect(r.body.error).toBe(text);
      expect(JSON.stringify(warn.mock.calls)).toContain(reason);
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/cdninstagram|secret/);
      expect(await Reel.countDocuments()).toBe(0);
    });

    test('a photo, a bad id and a full plan are refused', async () => {
      fakeInstagram(() => ({ json: { id: '4', media_type: 'IMAGE', media_url: 'https://x.jpg', permalink: 'p' } }));
      expect((await add({ mediaId: '4' })).body.error).toBe('This post is not a video.');
      expect((await add({ mediaId: 'x' })).status).toBe(400);
      expect((await add({ mediaIds: ['4'] })).status).toBe(400);
      for (let i = 0; i < 5; i++) await Reel.create({ shopDomain: SHOP, source: 'embed', status: 'ready', embedUrl: `e${i}` });
      const r = await add({ mediaId: '4' });
      expect(r.status).toBe(409);
      expect(r.body.field).toBe('limit');
      expect(reelFiles.importVideo).not.toHaveBeenCalled();
    });
  });

  test('disconnect removes only this store’s account', async () => {
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '1', accessToken: 'a' });
    await InstagramAccount.create({ shopDomain: OTHER, igUserId: '2', accessToken: 'b' });
    expect((await call('DELETE', `/api/reels/${SHOP}/instagram`)).status).toBe(200);
    expect(await InstagramAccount.countDocuments()).toBe(1);
    expect(await InstagramAccount.countDocuments({ shopDomain: OTHER })).toBe(1);
  });
});
