/**
 * @jest-environment jsdom
 *
 * Phase 170 — the storefront signs up with the app's own key, and the worker shows new and old messages.
 */
'use strict';

jest.mock('../models/PushKeys', () => ({}));

const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
const SCRIPT = read('extensions/cartncodform-embed/assets/ccf-push.js');
const SW = read('backend/public/cartncodform-sw.js');
const ORIGIN = 'http://localhost';
const KEY = Buffer.alloc(65, 4).toString('base64url');
const buf = (n, v) => new Uint8Array(n).fill(v).buffer;
const flush = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve(); };

function subscription(keyBytes) {
  return { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', options: { applicationServerKey: keyBytes },
    getKey: (n) => (n === 'auth' ? buf(16, 2) : buf(65, 1)), unsubscribe: jest.fn(() => Promise.resolve(true)) };
}
let posts;
function load(existing) {
  localStorage.clear(); sessionStorage.clear();
  document.body.innerHTML = '<div id="ccf-embed-root" data-shop="t.myshopify.com"></div>';
  window.Shopify = { shop: 't.myshopify.com' };
  window.Notification = { permission: 'default', requestPermission: jest.fn(() => Promise.resolve('granted')) };
  window.PushManager = function () {};
  delete window.CCFPush;
  const pushManager = { getSubscription: jest.fn(() => Promise.resolve(existing || null)),
    subscribe: jest.fn(({ applicationServerKey }) => Promise.resolve(subscription(applicationServerKey.buffer))) };
  const reg = { scope: `${ORIGIN}/apps/cartncodform/`, active: { scriptURL: `${ORIGIN}/apps/cartncodform/sw.js` },
    pushManager, update: jest.fn(() => Promise.resolve()) };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistrations: () => Promise.resolve([reg]) } });
  posts = [];
  global.fetch = jest.fn((url, opts) => {
    if (/subscribe-customer/.test(url)) posts.push(JSON.parse(opts.body));
    const body = /push-key/.test(url) ? { key: KEY } : /subscribe-customer/.test(url) ? { success: true } : {};
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
  });
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  return pushManager;
}
beforeEach(() => ['log', 'warn', 'error'].forEach((k) => jest.spyOn(console, k).mockImplementation(() => {})));
afterEach(() => jest.restoreAllMocks());

test('new shopper: signs up with our key and the server can read the token', async () => {
  const pm = load();
  const token = await window.CCFPush.subscribe();
  expect(Buffer.from(pm.subscribe.mock.calls[0][0].applicationServerKey).toString('base64url')).toBe(KEY);
  expect(posts[0].token).toBe(token);
  const { parseToken } = require('../utils/webPush');
  expect(parseToken(token)).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    keys: { p256dh: Buffer.alloc(65, 1).toString('base64url'), auth: Buffer.alloc(16, 2).toString('base64url') } });
});
test('signed up under the old Google key: moved to ours', async () => {
  const old = subscription(buf(65, 9));
  const pm = load(old);
  await window.CCFPush.subscribe();
  expect(old.unsubscribe).toHaveBeenCalled();
  expect(pm.subscribe).toHaveBeenCalledTimes(1);
});
test('two sign-ups at the same moment share one subscription', async () => {
  const old = subscription(buf(65, 9));
  const pm = load(old);
  const [a, b] = await Promise.all([window.CCFPush.subscribe(), window.CCFPush.subscribe()]);
  expect(a).toBe(b);
  expect(old.unsubscribe).toHaveBeenCalledTimes(1);
  expect(pm.subscribe).toHaveBeenCalledTimes(1);
});
test('already on our key: kept, same token', async () => {
  const pm = load(subscription(buf(65, 4)));
  const a = await window.CCFPush.subscribe();
  expect(await window.CCFPush.subscribe()).toBe(a);
  expect(pm.subscribe).not.toHaveBeenCalled();
});
test('no Google library or key is left on the storefront', () => {
  for (const f of [SCRIPT, SW, read('extensions/cartncodform-embed/blocks/push-notifications.liquid')]) {
    expect(f).not.toMatch(/firebasejs|AIza|firebase\./);
  }
});

describe('the worker', () => {
  const run = async (payload) => {
    const on = {};
    const shown = [];
    const self = { addEventListener: (t, f) => { on[t] = f; }, location: { origin: 'https://s' }, skipWaiting: () => {},
      registration: { showNotification: (title, o) => { shown.push({ title, ...o }); return Promise.resolve(); } } };
    // eslint-disable-next-line no-new-func
    new Function('self', 'clients', SW)(self, { openWindow: jest.fn(), claim: jest.fn() });
    on.push({ data: payload === undefined ? null : { json: () => { if (payload === 'bad') throw new Error('x'); return payload; } }, waitUntil: () => {} });
    await flush();
    return shown;
  };
  test('our message', async () => {
    const [n, ...rest] = await run({ data: { title: 'Hi', body: 'Cart', url: 'https://s/cart', imageUrl: 'https://s/a.jpg', icon: '' } });
    expect(rest).toHaveLength(0);
    expect(n).toMatchObject({ title: 'Hi', body: 'Cart', image: 'https://s/a.jpg', data: { url: 'https://s/cart' } });
  });
  test('an older Firebase message is shown once', async () => {
    const shown = await run({ from: '1', notification: { title: 'Old', body: 'B' }, data: { title: 'Old', url: 'https://s/x' }, fcmOptions: { link: 'https://s/y' } });
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ title: 'Old', body: 'B', data: { url: 'https://s/x' } });
  });
  test('empty or broken: something plain, no invented cart claim', async () => {
    expect((await run('bad'))[0].title).toBe('New message');
    expect((await run(undefined))[0].title).toBe('New message');
  });
});
