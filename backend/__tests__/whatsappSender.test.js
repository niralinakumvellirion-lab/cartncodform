process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');

jest.mock('../utils/whatsappCloud', () => {
  const actual = jest.requireActual('../utils/whatsappCloud');
  return { ...actual, sendTemplate: jest.fn() };
});

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const Profile = require('../models/Profile');
const { encryptSecret } = require('../utils/appCredentials');
const { sendTemplate, WhatsAppApiError } = require('../utils/whatsappCloud');
const {
  sendWhatsAppTemplate,
  recordOptOut,
  clearOptOut,
  disconnectAccount,
  isOptedOut,
} = require('../services/whatsappSender');

const SHOP = 'wa-shop.myshopify.com';
const PHONE = '+919876543210';
const TEMPLATE = { name: 'order_confirmation', language: 'en' };
let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  sendTemplate.mockResolvedValue({ wamid: 'wamid.1' });
  await WhatsAppAccount.create({
    shopDomain: SHOP,
    wabaId: '1920206902685580',
    phoneNumberId: '1469284262945449',
    accessTokenEnc: encryptSecret('secret-token'),
    status: 'connected',
    connectedAt: new Date(),
  });
});

afterEach(() => jest.restoreAllMocks());

const send = (over = {}) => sendWhatsAppTemplate({ shopDomain: SHOP, to: PHONE, kind: 'test', template: TEMPLATE, ...over });

describe('sendWhatsAppTemplate', () => {
  test('sends from the connected number with the decrypted token and logs it', async () => {
    const r = await send();
    expect(r).toEqual({ sent: true, wamid: 'wamid.1' });
    expect(sendTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ phoneNumberId: '1469284262945449', accessToken: 'secret-token', to: PHONE, name: 'order_confirmation' })
    );
    const log = await WhatsAppMessage.findOne({ shopDomain: SHOP }).lean();
    expect(log).toMatchObject({ phone: PHONE, kind: 'test', templateName: 'order_confirmation', wamid: 'wamid.1', status: 'sent' });
  });

  test('turns an Indian national number into E.164', async () => {
    await send({ to: '98765 43210' });
    expect(sendTemplate.mock.calls[0][0].to).toBe(PHONE);
  });

  test.each([
    ['an invalid number', { to: '12' }, 'invalid_phone'],
    ['no template', { template: null }, 'no_template'],
    ['a shop with no account', { shopDomain: 'other.myshopify.com' }, 'not_connected'],
  ])('refuses %s', async (_l, over, reason) => {
    expect(await send(over)).toEqual({ sent: false, reason });
    expect(sendTemplate).not.toHaveBeenCalled();
  });

  test.each(['disconnected', 'error'])('refuses a %s account', async (status) => {
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status } });
    expect(await send()).toEqual({ sent: false, reason: 'not_connected' });
    expect(sendTemplate).not.toHaveBeenCalled();
  });

  test('refuses an expired token', async () => {
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { tokenExpiresAt: new Date(Date.now() - 1000) } });
    expect(await send()).toEqual({ sent: false, reason: 'token_expired' });
  });

  test('refuses a token it cannot decrypt', async () => {
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { accessTokenEnc: 'not.valid.cipher' } });
    expect(await send()).toEqual({ sent: false, reason: 'token_unreadable' });
    expect(sendTemplate).not.toHaveBeenCalled();
  });

  test('never messages a number that replied STOP', async () => {
    await recordOptOut(SHOP, PHONE);
    expect(await send()).toEqual({ sent: false, reason: 'opted_out' });
    expect(sendTemplate).not.toHaveBeenCalled();
    expect(await WhatsAppMessage.countDocuments()).toBe(0);
  });

  test('never messages a profile the seller marked opted out', async () => {
    await Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone: PHONE, optedOutAt: new Date() } } });
    expect(await send()).toEqual({ sent: false, reason: 'opted_out' });
    expect(sendTemplate).not.toHaveBeenCalled();
  });

  test("an opt-out in another shop doesn't block this one", async () => {
    await recordOptOut('other.myshopify.com', PHONE);
    expect((await send()).sent).toBe(true);
  });

  test('a Meta error is logged as failed with its code', async () => {
    sendTemplate.mockRejectedValue(new WhatsAppApiError(131030, 'Recipient phone number not in allowed list', 400));
    expect(await send()).toEqual({ sent: false, reason: 'api_error', errorCode: 131030 });
    const log = await WhatsAppMessage.findOne({ shopDomain: SHOP }).lean();
    expect(log).toMatchObject({ status: 'failed', errorCode: 131030, wamid: null });
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('connected');
  });

  test('an invalid-token error (190) flags the account so sending stops', async () => {
    sendTemplate.mockRejectedValue(new WhatsAppApiError(190, 'Error validating access token', 401));
    await send();
    const acc = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(acc.status).toBe('error');
    sendTemplate.mockClear();
    expect(await send()).toEqual({ sent: false, reason: 'not_connected' });
    expect(sendTemplate).not.toHaveBeenCalled();
  });

  test('the token never appears in the account JSON', async () => {
    const acc = await WhatsAppAccount.findOne({ shopDomain: SHOP });
    expect(JSON.stringify(acc)).not.toContain('accessTokenEnc');
    expect(acc.toObject().accessTokenEnc).toBeUndefined();
  });
});

describe('opt-out bookkeeping', () => {
  test('STOP creates one row (twice is fine) and stamps matching profiles', async () => {
    await Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone: PHONE } } });
    await recordOptOut(SHOP, PHONE);
    await recordOptOut(SHOP, PHONE);
    expect(await WhatsAppOptOut.countDocuments({ shopDomain: SHOP, phone: PHONE })).toBe(1);
    const p = await Profile.findOne({ shopDomain: SHOP }).lean();
    expect(p.channels.whatsapp.optedOutAt).toBeInstanceOf(Date);
  });

  test('START lifts both the row and the profile stamp', async () => {
    await Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone: PHONE } } });
    await recordOptOut(SHOP, PHONE);
    await clearOptOut(SHOP, PHONE);
    expect(await isOptedOut(SHOP, PHONE)).toBe(false);
    expect((await send()).sent).toBe(true);
  });

  test('disconnectAccount wipes the token', async () => {
    await disconnectAccount({ wabaId: '1920206902685580' }, 'Removed in Meta Business settings');
    const acc = await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
    expect(acc).toMatchObject({ status: 'disconnected', accessTokenEnc: null, lastError: 'Removed in Meta Business settings' });
    expect(acc.disconnectedAt).toBeInstanceOf(Date);
  });
});
