/**
 * Phase 154: shopper emails come from the store's name; owner alerts keep ours.
 * The Resend SDK is mocked; the store lookup runs on an in-memory MongoDB.
 */
process.env.SHOPIFY_API_SECRET = 'test-secret';
process.env.RESEND_API_KEY = 'test-key';
process.env.FROM_EMAIL = 'ShopiReachBoost AI <notifications@example.com>';

const mockSend = jest.fn();
jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { send: mockSend } })),
}));

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const { FROM, addressOf, cleanName, fromFor, storeDisplayName, sendFromStore } = require('../utils/emailSender');
const { sendMarketingEmail, sendAbandonedCartEmail, sendNewCodOrderEmail } = require('../utils/email');

const SHOP = 'jaipur-threads.myshopify.com';
const ADDRESS = 'notifications@example.com';
let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Store.collection.insertOne({ shopDomain: SHOP, shopName: 'Jaipur Threads' });
  await Store.collection.insertOne({ shopDomain: 'no-name.myshopify.com' });
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(() => {
  mockSend.mockReset().mockResolvedValue({ data: { id: 'e1' }, error: null });
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => jest.restoreAllMocks());

describe('the sender line', () => {
  test('takes the address out of either form of FROM_EMAIL', () => {
    expect(addressOf('Some App <a@b.com>')).toBe('a@b.com');
    expect(addressOf('a@b.com')).toBe('a@b.com');
  });

  test.each([
    ['Jaipur Threads', `Jaipur Threads <${ADDRESS}>`],
    ["Priya's Sarees & More", `Priya's Sarees & More <${ADDRESS}>`],
    ['जयपुर साड़ी', `जयपुर साड़ी <${ADDRESS}>`],
    ['Threads, Inc.', `"Threads, Inc." <${ADDRESS}>`],
    ['', FROM],
    [null, FROM],
    ['<>"', FROM],
  ])('%p', (name, expected) => {
    expect(fromFor(name)).toBe(expected);
  });

  test('a name cannot add a header line or a second address', () => {
    const from = fromFor('Evil\r\nBcc: x@y.com <z@y.com>');
    expect(from).not.toMatch(/[\r\n]/);
    expect(from.match(/@/g)).toHaveLength(1);
    expect(addressOf(from)).toBe(ADDRESS);
  });

  test('a long name is cut, never inside an emoji', () => {
    expect(Array.from(cleanName('🧵'.repeat(100)))).toHaveLength(60);
  });
});

describe('the store name', () => {
  test('saved name, then the shop handle, then nothing', async () => {
    expect(await storeDisplayName(SHOP)).toBe('Jaipur Threads');
    expect(await storeDisplayName(SHOP, 'Given Name')).toBe('Given Name');
    expect(await storeDisplayName('no-name.myshopify.com')).toBe('no-name');
    expect(await storeDisplayName('unknown.myshopify.com')).toBe('unknown');
    expect(await storeDisplayName('')).toBe('');
  });

  test('a database error falls back to the handle and never throws', async () => {
    jest.spyOn(Store, 'findOne').mockImplementation(() => { throw new Error('db down'); });
    expect(await storeDisplayName(SHOP)).toBe('jaipur-threads');
  });
});

describe('real sends', () => {
  test('marketing email (automation, back in stock, price drop, birthday)', async () => {
    await sendMarketingEmail('priya@example.com', 'Back in stock', 'Hi', SHOP, '64a000000000000000000001');
    const call = mockSend.mock.calls[0][0];
    expect(call.from).toBe(`Jaipur Threads <${ADDRESS}>`);
    expect(call.html).toContain('notifications from Jaipur Threads.');
    expect(call.html).not.toContain(SHOP);
    expect(call.headers['List-Unsubscribe']).toBeTruthy();
  });

  test('cart reminder: store name as sender and in the footer, ours nowhere', async () => {
    const r = await sendAbandonedCartEmail({ email: 'priya@example.com', shopDomain: SHOP, cartItems: [] });
    expect(r.success).toBe(true);
    const call = mockSend.mock.calls[0][0];
    expect(call.from).toBe(`Jaipur Threads <${ADDRESS}>`);
    expect(call.html).toContain('This reminder was sent by Jaipur Threads');
    expect(call.html).not.toContain('ShopiReachBoost AI');
  });

  test('the store owner alert keeps our own sender', async () => {
    await sendNewCodOrderEmail({ name: 'Priya', shopDomain: SHOP, productPrice: 100, quantity: 1 }, 'owner@example.com');
    expect(mockSend.mock.calls[0][0].from).toBe(FROM);
  });
});

describe('when the email service answers with an error', () => {
  const message = { to: 'priya@example.com', subject: 'Hi', html: '<p>Hi</p>' };
  const resend = { emails: { send: mockSend } };

  test('name refused: goes out once more from the default sender', async () => {
    mockSend
      .mockResolvedValueOnce({ data: null, error: { name: 'validation_error', message: 'Invalid `from` field. The email address needs to follow the `Name <email@example.com>` format.' } })
      .mockResolvedValueOnce({ data: { id: 'e2' }, error: null });
    const r = await sendFromStore(resend, message, 'Odd Name');
    expect(r).toEqual({ data: { id: 'e2' }, error: null });
    expect(mockSend.mock.calls.map((c) => c[0].from)).toEqual([`Odd Name <${ADDRESS}>`, FROM]);
  });

  test.each([
    { name: 'rate_limit_exceeded', message: 'Too many requests' },
    { name: 'validation_error', message: 'Invalid `to` field.' },
  ])('any other error is passed on, never sent twice: $name', async (error) => {
    mockSend.mockResolvedValue({ data: null, error });
    const r = await sendFromStore(resend, message, 'Jaipur Threads');
    expect(r.error).toEqual(error);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });
});
