/**
 * Phase 170 — notifications on the app's own keys: works from any store address, no Google key.
 */
'use strict';

process.env.APP_CREDENTIALS_KEY = 'a'.repeat(64);

const mockFcm = jest.fn();
jest.mock('firebase-admin/app', () => ({ initializeApp: jest.fn(), getApps: jest.fn(() => []), cert: jest.fn() }));
jest.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEachForMulticast: mockFcm }) }));
jest.mock('../models/CustomerPushSubscription', () => ({ find: jest.fn() }));
jest.mock('../services/pushHygiene', () => ({
  handleStaleToken: jest.fn().mockResolvedValue({ removed: true }), markNoLiveDevice: jest.fn(),
  isStaleCode: (c) => c === 'messaging/registration-token-not-registered',
}));
let mockDoc = null;
jest.mock('../models/PushKeys', () => ({
  findById: jest.fn(() => ({ lean: async () => mockDoc })),
  updateOne: jest.fn(async (_q, u) => { if (!mockDoc) mockDoc = { _id: 'vapid', ...u.$setOnInsert }; }),
}));
jest.mock('web-push', () => ({ ...jest.requireActual('web-push'), sendNotification: jest.fn() }));

const crypto = require('crypto');

function token(endpoint = 'https://fcm.googleapis.com/fcm/send/abc:123') {
  const ecdh = crypto.createECDH('prime256v1');
  const parts = [endpoint, ecdh.generateKeys().toString('base64url'), crypto.randomBytes(16).toString('base64url')];
  return `wp1.${Buffer.from(JSON.stringify(parts)).toString('base64url')}`;
}
const fresh = () => {
  jest.resetModules();
  return { wp: require('../utils/webPush'), send: require('../utils/pushNotification'), lib: require('web-push'),
    keys: require('../models/PushKeys'), hygiene: require('../services/pushHygiene') };
};

beforeEach(() => {
  mockDoc = null;
  mockFcm.mockReset();
  ['log', 'warn', 'error'].forEach((k) => jest.spyOn(console, k).mockImplementation(() => {}));
});
afterEach(() => jest.restoreAllMocks());

describe('the key pair', () => {
  test('made once, private half encrypted, the same after a restart', async () => {
    const a = await fresh().wp.getPushKeys();
    expect(Buffer.from(a.publicKey, 'base64url')).toHaveLength(65);
    expect(JSON.stringify(mockDoc)).not.toContain(a.privateKey);
    const again = fresh();
    expect(await again.wp.getPushKeys()).toEqual(a);
    expect(again.keys.updateOne).not.toHaveBeenCalled();
  });
  test('two servers starting together end up with the same pair', async () => {
    const { wp, keys } = fresh();
    const other = { publicKey: 'x' };
    keys.updateOne.mockImplementationOnce(async (_q, u) => {
      Object.assign(other, u.$setOnInsert, { publicKey: 'first-one-in' });
      mockDoc = other;
      throw Object.assign(new Error('dup'), { code: 11000 });
    });
    expect((await wp.getPushKeys()).publicKey).toBe('first-one-in');
  });
  test('unreadable keys are never replaced', async () => {
    mockDoc = { _id: 'vapid', publicKey: 'p', privateKeyEnc: 'broken' };
    const { wp, keys } = fresh();
    expect(await wp.getPushKeys()).toBeNull();
    expect(keys.updateOne).not.toHaveBeenCalled();
  });
});

describe('who may be sent to', () => {
  test.each([
    'https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a',
    'https://wns2-pn1p.notify.windows.com/w/?token=a', 'https://web.push.apple.com/a',
  ])('browser push service: %s', (url) => {
    expect(fresh().wp.isUsableToken(token(url))).toBe(true);
  });
  test.each([
    'http://fcm.googleapis.com/a', 'https://evil.example/a', 'https://fcm.googleapis.com.evil.example/a',
    'https://127.0.0.1/a', 'https://fcm.googleapis.com:8443/a', 'https://user@fcm.googleapis.com/a', 'nonsense',
  ])('refused: %s', (url) => {
    expect(fresh().wp.isUsableToken(token(url))).toBe(false);
  });
  test('broken text refused, an old FCM token left alone', () => {
    const { wp } = fresh();
    expect(wp.isUsableToken('wp1.%%%')).toBe(false);
    expect(wp.isUsableToken('cXyz:APA91bOldFcmToken')).toBe(true);
  });
});

describe('sending', () => {
  test('works without Firebase; the message carries title, words, link and picture', async () => {
    const { send, lib } = fresh();
    lib.sendNotification.mockResolvedValue({ statusCode: 201 });
    const r = await send.sendPushToTokens('s.myshopify.com', [token()], { title: 'Hi', body: 'Your cart', url: 'https://s/cart', imageUrl: 'https://s/a.jpg' });
    expect(r).toMatchObject({ success: true, sent: 1 });
    const [sub, payload, opts] = lib.sendNotification.mock.calls[0];
    expect(sub.endpoint).toBe('https://fcm.googleapis.com/fcm/send/abc:123');
    expect(JSON.parse(payload)).toEqual({ data: { title: 'Hi', body: 'Your cart', url: 'https://s/cart', imageUrl: 'https://s/a.jpg', icon: 'https://s/a.jpg' } });
    expect(opts.vapidDetails.publicKey).toBe(mockDoc.publicKey);
    expect(mockFcm).not.toHaveBeenCalled();
  });
  test.each([[404, true], [410, true], [403, false], [500, false], [undefined, false]])(
    'answer %s: shopper removed = %s', async (statusCode, removed) => {
      const { send, lib, hygiene } = fresh();
      lib.sendNotification.mockRejectedValue(Object.assign(new Error('x'), { statusCode }));
      const r = await send.sendPushToTokens('s.myshopify.com', [token()], { title: 'Hi', body: 'B' });
      expect(r.sent).toBe(0);
      expect(hygiene.handleStaleToken).toHaveBeenCalledTimes(removed ? 1 : 0);
    });
  test('old and new sign-ups together: each its own way, answers in order', async () => {
    const app = require('firebase-admin/app');
    app.getApps.mockReturnValue([{}]);
    jest.resetModules();
    require('firebase-admin/app').getApps.mockReturnValue([{}]);
    const lib = require('web-push');
    const { sendPushToCustomers } = require('../utils/pushNotification');
    lib.sendNotification.mockResolvedValue({ statusCode: 201 });
    mockFcm.mockResolvedValue({ successCount: 1, responses: [{ success: true }, { success: false, error: { code: 'messaging/x' } }] });
    const list = ['old1', token(), 'old2', token()].map((t) => ({ token: t }));
    require('../models/CustomerPushSubscription').find.mockResolvedValue(list);
    const r = await sendPushToCustomers('s.myshopify.com', 'T', 'B', 'https://s', '');
    expect(mockFcm.mock.calls[0][0].tokens).toEqual(['old1', 'old2']);
    expect(r.sent).toBe(3);
    expect(r.recipients.map((x) => x.success)).toEqual([true, true, false, true]);
  });
  test('a very long message still fits what push services accept', () => {
    const { wp } = fresh();
    const p = wp.buildPayload({ title: 'T', body: 'ક'.repeat(3000), url: 'https://s', imageUrl: `https://s/${'a'.repeat(500)}` });
    expect(Buffer.byteLength(p)).toBeLessThan(3000);
    expect(JSON.parse(p).data.title).toBe('T');
  });
});
