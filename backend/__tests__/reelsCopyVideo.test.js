'use strict';

// Phase 134: videos from an outside link are copied into Shopify Files through a staged upload.
// Only the network is faked here (DNS, the outside host, Shopify), so the real routes and services run together.
// The fake Shopify refuses a video address it did not hand out, as the live one did ("Invalid video url").

jest.mock('../middleware/requireOwner', () => {
  const actual = jest.requireActual('../middleware/requireOwner');
  return { ...actual, requireAuth: (req, _res, next) => { req.shopDomain = req.get('X-Test-Token-Shop'); next(); } };
});
jest.mock('../utils/shopify', () => ({ API_VERSION: '2025-01', refreshAccessTokenIfNeeded: jest.fn(() => Promise.resolve('tok')) }));

process.env.SHOPIFY_API_SECRET = process.env.SHOPIFY_API_SECRET || 'test-secret';

const dns = require('dns');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const Reel = require('../models/Reel');
const InstagramAccount = require('../models/InstagramAccount');
const reelFiles = require('../services/reelFiles');
const { downloadVideo, isPublicAddress, checkedUrl } = require('../utils/safeDownload');

const SHOP = 'copy-shop.myshopify.com';
const realFetch = global.fetch;
const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const close = (server) => new Promise((r) => { server.closeAllConnections(); server.close(r); });

/** Bytes that start like a real MP4. */
function mp4(size = 5000) {
  const b = Buffer.alloc(size, 7);
  b.writeUInt32BE(24, 0);
  b.write('ftypisom', 4, 'latin1');
  return b;
}

// ── The outside world: names, and one local server that answers for every host ──
const NAMES = {
  'inside.test': ['10.0.0.5'],
  'cloud-metadata.test': ['169.254.169.254'],
  'half.test': ['93.184.216.34', '127.0.0.1'], // one good, one bad
  'six.test': ['fd00::1'],
};
let outside;
let outsidePort;
let answers; // 'host/path' -> (req, res)
let visited;

beforeAll(async () => {
  outside = http.createServer((req, res) => {
    const key = req.headers.host.split(':')[0] + req.url;
    visited.push(key);
    const h = answers[key] || ((_q, r) => { r.writeHead(404); r.end(); });
    h(req, res);
  });
  outsidePort = await listen(outside);
});
afterAll(() => close(outside));

beforeEach(() => {
  answers = {};
  visited = [];
  jest.spyOn(dns, 'lookup').mockImplementation((host, _o, cb) => cb(null,
    (NAMES[host] || ['93.184.216.34']).map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))));
  // TLS is left out. The connection still asks OUR lookup first and only then reaches the local server.
  jest.spyOn(https, 'request').mockImplementation((url, opts, cb) => http.request({
    ...opts,
    host: url.hostname,
    port: outsidePort,
    path: url.pathname + url.search,
    lookup: (host, o, done) => opts.lookup(host, o, (err) => {
      if (err) return done(err);
      return o.all ? done(null, [{ address: '127.0.0.1', family: 4 }]) : done(null, '127.0.0.1', 4);
    }),
  }, cb));
});
afterEach(() => { jest.restoreAllMocks(); global.fetch = realFetch; });

const send = (body, headers = { 'content-type': 'video/mp4' }) => (_req, res) => { res.writeHead(200, headers); res.end(body); };
const goTo = (location) => (_req, res) => { res.writeHead(302, { location }); res.end(); };

describe('utils/safeDownload', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-dl-test-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const get = (link, opts = {}) => downloadVideo(link, path.join(dir, 'v'), { maxBytes: 100000, signal: AbortSignal.timeout(5000), ...opts });

  test.each([
    '0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '198.18.0.1',
    '224.0.0.1', '255.255.255.255', '::', '::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::a00:1', 'fc00::1', 'fd00::1', 'fe80::1',
    'fe80::1%en0', 'ff02::1', '2001:db8::1', '2001::1', '2002:7f00:1::', '', 'localhost', undefined,
  ])('not a public address: %s', (ip) => expect(isPublicAddress(ip)).toBe(false));

  test.each(['8.8.8.8', '172.15.0.1', '172.32.0.1', '100.63.0.1', '157.240.1.1', '2a03:2880:f12f::1', '2606:4700::1111'])(
    'a public address: %s', (ip) => expect(isPublicAddress(ip)).toBe(true));

  test.each([
    'http://a.test/v.mp4', 'ftp://a.test/v.mp4', 'file:///etc/passwd', 'https://a.test:8443/v.mp4', 'https://me:pw@a.test/v.mp4',
    'https://127.0.0.1/v.mp4', 'https://2130706433/v.mp4', 'https://0x7f.1/v.mp4', 'https://[::1]/v.mp4', 'https://[::ffff:10.0.0.1]/v.mp4', 'nope',
  ])('link refused before any connection: %s', async (link) => {
    expect(() => checkedUrl(link)).toThrow();
    await expect(get(link)).rejects.toMatchObject({ copyReason: 'link' });
    expect(https.request).not.toHaveBeenCalled();
  });

  test.each(['inside.test', 'cloud-metadata.test', 'half.test', 'six.test'])('a name that points inside is never reached: %s', async (host) => {
    answers[`${host}/v.mp4`] = send(mp4());
    await expect(get(`https://${host}/v.mp4`)).rejects.toMatchObject({ copyReason: 'link', detail: 'blocked address' });
    expect(visited).toEqual([]);
  });

  test('the real https client refuses this computer by name', async () => {
    jest.restoreAllMocks();
    await expect(get('https://localhost/v.mp4')).rejects.toMatchObject({ copyReason: 'link', detail: 'blocked address' });
  });

  test.each(['https://inside.test/v.mp4', 'http://b.test/v.mp4', 'https://127.0.0.1/v.mp4', 'https://b.test:22/v.mp4'])(
    'every redirect is checked again: %s', async (target) => {
      answers['a.test/v.mp4'] = goTo(target);
      await expect(get('https://a.test/v.mp4')).rejects.toMatchObject({ copyReason: 'link' });
      expect(visited).toEqual(['a.test/v.mp4']);
    });

  test('up to 5 redirects', async () => {
    for (let i = 0; i < 9; i++) answers[`a.test/${i}`] = goTo(`/${i + 1}`);
    answers['a.test/5'] = send(mp4());
    expect(await get('https://a.test/0')).toEqual({ size: 5000, mimeType: 'video/mp4' });
    answers['a.test/5'] = goTo('/6');
    await expect(get('https://a.test/0')).rejects.toMatchObject({ copyReason: 'link', detail: 'too many redirects' });
  });

  test('saves the exact bytes; "octet-stream" is fine when the file is a video', async () => {
    const body = mp4(70000);
    answers['a.test/v'] = send(body, { 'content-type': 'application/octet-stream' });
    expect(await get('https://a.test/v')).toEqual({ size: 70000, mimeType: 'video/mp4' });
    expect(fs.readFileSync(path.join(dir, 'v')).equals(body)).toBe(true);
    const mov = mp4(); mov.write('qt  ', 8, 'latin1');
    answers['a.test/m'] = send(mov, { 'content-type': 'video/quicktime' });
    expect((await get('https://a.test/m')).mimeType).toBe('video/quicktime');
    answers['a.test/w'] = send(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(50)]), { 'content-type': 'video/webm' });
    expect((await get('https://a.test/w')).mimeType).toBe('video/webm');
  });

  test.each([
    ['a web page', '<html>sign in</html>', 'text/html'],
    ['a web page that claims to be a video', '<html>sign in please</html>', 'video/mp4'],
    ['a photo as octet-stream', '\x89PNG\r\n\x1a\n0000000000', 'application/octet-stream'],
    ['a video sent as a photo', mp4(), 'image/jpeg'],
    ['an empty file', '', 'video/mp4'],
  ])('not a video: %s', async (_n, body, type) => {
    answers['a.test/v'] = send(body, { 'content-type': type });
    await expect(get('https://a.test/v')).rejects.toMatchObject({ copyReason: 'link', detail: 'not a video' });
  });

  test('too big: refused by its stated size, and while downloading when no size is given', async () => {
    let sent = 0;
    answers['a.test/said'] = (_q, res) => { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': 100001 }); res.write(mp4(10)); };
    await expect(get('https://a.test/said')).rejects.toMatchObject({ copyReason: 'tooBig' });
    answers['a.test/unsaid'] = (_q, res) => {
      res.writeHead(200, { 'content-type': 'video/mp4' });
      res.write(mp4());
      const t = setInterval(() => { sent += 20000; res.write(Buffer.alloc(20000)); }, 2);
      res.on('close', () => clearInterval(t));
    };
    await expect(get('https://a.test/unsaid')).rejects.toMatchObject({ copyReason: 'tooBig' });
    expect(fs.statSync(path.join(dir, 'v')).size).toBeLessThanOrEqual(100000);
    expect(sent).toBeGreaterThan(0);
  });

  test('slow, stuck and cut downloads end with a reason', async () => {
    answers['a.test/stuck'] = (_q, res) => { res.writeHead(200, { 'content-type': 'video/mp4' }); res.write(mp4()); };
    await expect(get('https://a.test/stuck', { signal: AbortSignal.timeout(150) })).rejects.toMatchObject({ copyReason: 'timeout', detail: 'total' });
    await expect(get('https://a.test/stuck', { idleMs: 100 })).rejects.toMatchObject({ copyReason: 'timeout', detail: 'idle' });
    answers['a.test/silent'] = () => {};
    await expect(get('https://a.test/silent', { idleMs: 100 })).rejects.toMatchObject({ copyReason: 'timeout', detail: 'idle' });
    answers['a.test/cut'] = (_q, res) => { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': 9000 }); res.write(mp4()); setTimeout(() => res.destroy(), 20); };
    await expect(get('https://a.test/cut')).rejects.toMatchObject({ copyReason: 'unreachable' });
    await expect(get('https://a.test/missing')).rejects.toMatchObject({ copyReason: 'link', detail: 'HTTP 404' });
  });
});

describe('routes with the real copy step', () => {
  let mongod;
  let server;
  let base;
  let shopify; // the staged upload server
  let shopifyPort;
  let staged; // resourceUrl -> { size, uploaded }
  let uploads;
  let created; // originalSource values sent to fileCreate
  let uploadStatus;
  let ig;
  let logs;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    const app = express();
    app.use(express.json());
    app.use('/api/reels', require('../routes/reels'));
    server = http.createServer(app);
    base = `http://127.0.0.1:${await listen(server)}`;
    shopify = http.createServer((req, res) => {
      const parts = [];
      req.on('data', (c) => parts.push(c));
      req.on('end', () => {
        uploads.push({ headers: req.headers, body: Buffer.concat(parts) });
        if (uploadStatus < 300) staged.get(`https://staged.test/${req.url.slice(1)}`).uploaded = true;
        res.writeHead(uploadStatus);
        res.end();
      });
    });
    shopifyPort = await listen(shopify);
  }, 60000);
  afterAll(async () => {
    await close(server);
    await close(shopify);
    await mongoose.disconnect();
    await mongod.stop();
  }, 60000);

  beforeEach(async () => {
    await Promise.all([Store.deleteMany({}), Reel.deleteMany({}), InstagramAccount.deleteMany({})]);
    const now = new Date();
    await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', installedAt: now, planChosenAt: now });
    await InstagramAccount.create({ shopDomain: SHOP, igUserId: '99', accessToken: 'tok' });
    staged = new Map(); uploads = []; created = []; uploadStatus = 204; ig = {}; logs = [];
    for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation((...a) => { logs.push(a.map(String).join(' ')); });
    global.fetch = jest.fn((url, opts) => {
      const u = String(url);
      if (u.startsWith(base) || u.startsWith(`http://127.0.0.1:${shopifyPort}/`)) return realFetch(url, opts);
      if (u.startsWith('https://graph.facebook.com/')) return Promise.resolve(Response.json(ig));
      if (u.startsWith(`https://${SHOP}/`)) return Promise.resolve(Response.json({ data: fakeShopify(JSON.parse(opts.body)) }));
      throw new Error('unexpected call'); // an outside link must never go through plain fetch
    });
  });

  function fakeShopify({ query, variables }) {
    if (query.includes('stagedUploadsCreate')) {
      const [i] = variables.input;
      const n = staged.size + 1;
      const resourceUrl = `https://staged.test/${n}`;
      staged.set(resourceUrl, { size: Number(i.fileSize), uploaded: false });
      return { stagedUploadsCreate: { userErrors: [], stagedTargets: [{
        url: `http://127.0.0.1:${shopifyPort}/${n}`, resourceUrl, parameters: [{ name: 'key', value: 'k1' }, { name: 'policy', value: 'p1' }],
      }] } };
    }
    const src = variables.files[0].originalSource;
    created.push(src);
    const ok = staged.has(src) && staged.get(src).uploaded;
    return { fileCreate: ok ? { files: [{ id: 'gid://shopify/Video/5' }], userErrors: [] } : { files: [], userErrors: [{ message: 'Invalid video url' }] } };
  }

  const tempLeft = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('ccf-reel-') && fs.statSync(path.join(os.tmpdir(), f)).birthtimeMs >= started);
  let started;
  beforeEach(() => { started = Date.now() - 1; });

  const post = (p, body) => realFetch(`${base}/api/reels/${SHOP}${p}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Test-Token-Shop': SHOP }, body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));

  const WAYS = [
    ['a pasted link', 'https://files.test/v.mp4', () => post('/from-link', { url: 'https://files.test/v.mp4' })],
    ['an Instagram reel', 'https://cdn.test/v.mp4', () => {
      ig = { id: '3', media_type: 'VIDEO', media_url: 'https://cdn.test/v.mp4?sig=signed-secret', permalink: 'https://www.instagram.com/reel/ABCDE12/' };
      return post('/instagram/import', { mediaId: '3' });
    }],
  ];
  const answerBoth = (h) => { answers['files.test/v.mp4'] = h; answers['cdn.test/v.mp4?sig=signed-secret'] = h; };

  test('the fake Shopify refuses an outside video link, like the live one', async () => {
    await expect(reelFiles.createVideoFile(SHOP, 'https://cdn.test/v.mp4')).rejects.toThrow('Invalid video url');
  });

  test.each(WAYS)('%s: fileCreate only ever gets the staged address', async (_n, _link, add) => {
    const body = mp4(150000);
    answerBoth(send(body));
    const r = await add();
    expect(r.status).toBe(201);
    expect(r.body.reel.status).toBe('processing');
    expect(created).toEqual(['https://staged.test/1']);
    expect(staged.get('https://staged.test/1').size).toBe(150000);

    // Multipart: Shopify's fields first, the file last and whole, with a length instead of chunks.
    const [up] = uploads;
    const text = up.body.toString('latin1');
    expect(up.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
    expect(Number(up.headers['content-length'])).toBe(up.body.length);
    expect([...text.matchAll(/name="(\w+)"/g)].map((m) => m[1])).toEqual(['key', 'policy', 'file']);
    expect(text).toContain('filename="reel.mp4"');
    expect(up.body.includes(body)).toBe(true);
    expect((await Reel.findOne({ shopDomain: SHOP }).lean()).fileId).toBe('gid://shopify/Video/5');
    expect(tempLeft()).toEqual([]);
  });

  test.each(WAYS)('%s: a failed copy adds nothing, leaves no temp file and logs no link', async (_n, _link, add) => {
    const cases = [
      [() => answerBoth((_q, res) => { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': 101 * 1024 * 1024 }); res.write(mp4()); }), /over 100 MB/],
      [() => answerBoth(send('<html></html>', { 'content-type': 'text/html' })), /does not open a video file|Could not copy this reel/],
      [() => { answerBoth(send(mp4())); uploadStatus = 403; }, /Shopify did not take the video/],
    ];
    for (const [setUp, text] of cases) {
      setUp();
      const r = await add();
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(text);
    }
    expect(created).toEqual([]);
    expect(await Reel.countDocuments()).toBe(0);
    expect(tempLeft()).toEqual([]);
    expect(logs.filter((l) => l.includes('video copy failed'))).toHaveLength(3);
    expect(logs.join('\n')).not.toMatch(/files\.test|cdn\.test|signed-secret|staged\.test/);
  });

  test('a pasted link to our own network is refused', async () => {
    const r = await post('/from-link', { url: 'https://cloud-metadata.test/v.mp4' });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('That link does not open a video file. Check that it is public.');
    expect(visited).toEqual([]);
  });

  test('three copies at once, the fourth is asked to wait, and the places are given back', async () => {
    const held = [];
    answers['files.test/v.mp4'] = (_q, res) => { held.push(res); };
    const add = () => reelFiles.importVideo(SHOP, 'https://files.test/v.mp4', '');
    const three = [add(), add(), add()];
    await expect(add()).rejects.toMatchObject({ copyReason: 'busy' });
    while (held.length < 3) await new Promise((r) => setTimeout(r, 5));
    held.forEach((res) => send(mp4())(null, res));
    expect(await Promise.all(three)).toHaveLength(3);
    answers['files.test/v.mp4'] = send(mp4());
    await expect(add()).resolves.toEqual({ fileId: 'gid://shopify/Video/5' });
    expect(tempLeft()).toEqual([]);
  });
});
