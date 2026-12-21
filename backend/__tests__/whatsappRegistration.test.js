// Phase W4d: numbers whose new WhatsApp account Meta holds for review (services/whatsappRegistration.js).
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');

jest.mock('../utils/whatsappCloud', () => {
  const actual = jest.requireActual('../utils/whatsappCloud');
  return {
    ...actual,
    registerPhone: jest.fn(),
    subscribeApp: jest.fn(),
    getWabaReviewStatus: jest.fn(),
    getCodeVerificationStatus: jest.fn(),
    getPhoneNumberStatus: jest.fn(),
  };
});
jest.mock('../services/whatsappAutomation', () => ({
  resetTemplates: jest.fn().mockResolvedValue(0),
  ensureTemplate: jest.fn().mockResolvedValue(true),
}));

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const { encryptSecret, decryptSecret } = require('../utils/appCredentials');
const {
  registerPhone, subscribeApp, getWabaReviewStatus, getCodeVerificationStatus, getPhoneNumberStatus, WhatsAppApiError,
} = require('../utils/whatsappCloud');
const automation = require('../services/whatsappAutomation');
const {
  processReviewHolds, applyAccountReview, isReviewHold, completeRegistration, REJECTED_TEXT, AUTO_REGISTER_TRIES,
  SLOW_RETRY_MS,
} = require('../services/whatsappRegistration');

const SHOP = 'held.myshopify.com';
const WABA = '1745814980889061';
const PNID = '1469284262945449';
const TOKEN = 'EAAG-test-token-that-is-long-enough-1234567890';
const PIN = '246810';
const HOUR = 60 * 60 * 1000;
const REG_FAILED = 'Meta did not finish setting up this number (error 100). Connect again.';
const HOLD = new WhatsAppApiError(100, '(#100) Invalid parameter', 400, null, {
  details: 'Phone not linked to WABA - Unverified WABA: Your WhatsApp Business account is not verified.',
});

let mongod;
let logSpy;
let warnSpy;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  jest.clearAllMocks();
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  registerPhone.mockResolvedValue(true);
  subscribeApp.mockResolvedValue(true);
  getWabaReviewStatus.mockResolvedValue('PENDING');
  getCodeVerificationStatus.mockResolvedValue('VERIFIED');
  getPhoneNumberStatus.mockResolvedValue('PENDING');
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

function held(extra = {}) {
  return WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: WABA, phoneNumberId: PNID, displayPhoneNumber: '+91 98988 16322',
    accessTokenEnc: encryptSecret(TOKEN), registrationPinEnc: encryptSecret(PIN), connectedVia: 'embedded_signup',
    status: 'in_review', reviewStatus: 'PENDING', reviewCheckAt: new Date(Date.now() - 1000),
    messages: { orderConfirmation: true }, ...extra,
  });
}

const load = () => WhatsAppAccount.findOne({ shopDomain: SHOP }).lean();
const allLogs = () => [...logSpy.mock.calls, ...warnSpy.mock.calls].map((c) => c.join(' ')).join('\n');

describe('poller: held accounts', () => {
  test('still held: no registration, next look in an hour', async () => {
    await held();
    const now = new Date();
    expect(await processReviewHolds(now)).toBe(1);
    expect(registerPhone).not.toHaveBeenCalled();
    const a = await load();
    expect(a.status).toBe('in_review');
    expect(a.reviewCheckAt.getTime()).toBe(now.getTime() + HOUR);
    expect(await processReviewHolds(now)).toBe(0); // not due again within the hour
  });

  test('Meta stopped holding it: registers at once with the saved PIN, connects, adds templates', async () => {
    await held();
    getWabaReviewStatus.mockResolvedValueOnce('APPROVED');
    await processReviewHolds(new Date());
    expect(registerPhone).toHaveBeenCalledWith({ phoneNumberId: PNID, accessToken: TOKEN, pin: PIN });
    expect(subscribeApp).toHaveBeenCalledWith({ wabaId: WABA, accessToken: TOKEN });
    const a = await load();
    expect(a.status).toBe('connected');
    expect(a.lastError).toBeNull();
    expect(a.reviewCheckAt).toBeNull();
    expect(a.registerTries).toHaveLength(1);
    expect(automation.ensureTemplate).toHaveBeenCalledWith(SHOP, expect.any(String));
    expect(allLogs()).not.toContain(TOKEN);
    expect(allLogs()).not.toContain(PIN);
  });

  test('Meta says approved but still refuses: stays held, tries again only after 8 hours', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held({ reviewStatus: 'APPROVED', registerTries: [new Date(Date.now() - 2 * HOUR)] });
    await processReviewHolds(new Date());
    expect(registerPhone).not.toHaveBeenCalled(); // last try 2 h ago
    expect((await load()).status).toBe('in_review');

    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { registerTries: [new Date(Date.now() - 9 * HOUR)], reviewCheckAt: new Date(0) } });
    registerPhone.mockRejectedValueOnce(HOLD);
    await processReviewHolds(new Date());
    expect(registerPhone).toHaveBeenCalledTimes(1);
    const a = await load();
    expect(a.status).toBe('in_review');
    expect(a.lastError).toBeNull();
    expect(a.registerTries).toHaveLength(2);
  });

  test(`at most ${AUTO_REGISTER_TRIES} registrations in 72 hours, even right after Meta's webhook`, async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    const tries = Array.from({ length: AUTO_REGISTER_TRIES }, (_, i) => new Date(Date.now() - (10 + i * 9) * HOUR));
    await held({ reviewStatus: 'APPROVED', registerTries: tries, registerAsap: true });
    await processReviewHolds(new Date());
    expect(registerPhone).not.toHaveBeenCalled();
    expect((await load()).status).toBe('in_review');
  });

  test("Meta's APPROVED webhook registers on the next tick, without waiting for the 8-hour gap", async () => {
    await held({ registerTries: [new Date(Date.now() - HOUR)], reviewCheckAt: new Date(Date.now() + 30 * 60 * 1000) });
    expect(await applyAccountReview(WABA, { decision: 'APPROVED' })).toBe(1);
    const marked = await load();
    expect(marked.registerAsap).toBe(true);
    expect(marked.reviewStatus).toBe('APPROVED');
    getWabaReviewStatus.mockResolvedValueOnce('APPROVED');
    await processReviewHolds(new Date());
    expect(registerPhone).toHaveBeenCalledTimes(1);
    const a = await load();
    expect(a.status).toBe('connected');
    expect(a.registerAsap).toBe(false);
  });

  test("Meta's register limit (133016) keeps it held and waits a day", async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held({ reviewStatus: 'PENDING' });
    registerPhone.mockRejectedValueOnce(new WhatsAppApiError(133016, 'Account register deregister rate limit exceeded', 400));
    const now = new Date();
    await processReviewHolds(now);
    const a = await load();
    expect(a.status).toBe('in_review');
    expect(a.reviewCheckAt.getTime()).toBe(now.getTime() + 24 * HOUR);
  });

  test('rejected by Meta (status read or webhook): fails with a plain reason, no more checks', async () => {
    await held();
    getWabaReviewStatus.mockResolvedValueOnce('REJECTED');
    await processReviewHolds(new Date());
    let a = await load();
    expect(a.status).toBe('error');
    expect(a.lastError).toBe(REJECTED_TEXT);
    expect(registerPhone).not.toHaveBeenCalled();
    expect(await processReviewHolds(new Date())).toBe(0);

    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status: 'in_review', lastError: null } });
    expect(await applyAccountReview(WABA, { decision: 'REJECTED' })).toBe(1);
    a = await load();
    expect(a.status).toBe('error');
    expect(a.lastError).toBe(REJECTED_TEXT);
  });

  test('a registration failure that is not a hold ends the waiting with Meta\'s reason', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held();
    registerPhone.mockRejectedValueOnce(new WhatsAppApiError(133005, 'Two step verification PIN Mismatch', 400));
    await processReviewHolds(new Date());
    const a = await load();
    expect(a.status).toBe('error');
    expect(a.lastError).toMatch(/two-step verification PIN/);
    expect(await processReviewHolds(new Date())).toBe(0);
  });

  test('an unreadable token ends the waiting: connect again', async () => {
    await held({ accessTokenEnc: 'not-a-real.cipher.text' });
    await processReviewHolds(new Date());
    const a = await load();
    expect(a.status).toBe('error');
    expect(a.lastError).toMatch(/Connect WhatsApp again/);
    expect(getWabaReviewStatus).not.toHaveBeenCalled();
  });

  test('two ticks at once take the account only once', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held();
    const now = new Date();
    await Promise.all([processReviewHolds(now), processReviewHolds(now)]);
    expect(registerPhone).toHaveBeenCalledTimes(1);
  });

  test('connected, disconnected and needs_code accounts are left alone', async () => {
    await held({ status: 'connected' });
    await WhatsAppAccount.create({ shopDomain: 'b.myshopify.com', status: 'needs_code', phoneNumberId: '2222222', accessTokenEnc: encryptSecret(TOKEN) });
    await WhatsAppAccount.create({ shopDomain: 'c.myshopify.com', status: 'disconnected', phoneNumberId: '3333333' });
    expect(await processReviewHolds(new Date())).toBe(0);
    expect(getWabaReviewStatus).not.toHaveBeenCalled();
  });
});

describe('poller: numbers saved before W4d as "Meta did not finish setting up this number" (the test store)', () => {
  async function oldError(extra = {}) {
    const doc = await held({ status: 'error', lastError: REG_FAILED, ...extra });
    // Saved before W4d: no review fields at all.
    await WhatsAppAccount.collection.updateOne({ _id: doc._id }, { $unset: { reviewStatus: '', reviewCheckAt: '', registerAsap: '' } });
  }

  test('Meta holding the account: switches to in_review without a registration', async () => {
    await oldError();
    await processReviewHolds(new Date());
    expect(registerPhone).not.toHaveBeenCalled();
    const a = await load();
    expect(a.status).toBe('in_review');
    expect(a.lastError).toBeNull();
    expect(decryptSecret(a.registrationPinEnc)).toBe(PIN);
  });

  test('Meta says approved but registration says Unverified WABA: one try, then in_review', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    registerPhone.mockRejectedValueOnce(HOLD);
    await oldError();
    await processReviewHolds(new Date());
    expect(registerPhone).toHaveBeenCalledTimes(1);
    expect((await load()).status).toBe('in_review');
  });

  test('Meta fine now: registers and connects', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await oldError();
    await processReviewHolds(new Date());
    expect((await load()).status).toBe('connected');
  });

  test('a number Meta still wants a code for goes to Send code', async () => {
    getCodeVerificationStatus.mockResolvedValueOnce('NOT_VERIFIED');
    await oldError();
    await processReviewHolds(new Date());
    const a = await load();
    expect(a.status).toBe('needs_code');
    expect(a.codeSentAt).toBeNull();
    expect(registerPhone).not.toHaveBeenCalled();
  });

  test('sorted once: a failure that is not a hold is not retried every tick', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    registerPhone.mockRejectedValue(new WhatsAppApiError(100, '(#100) Invalid parameter', 400));
    await oldError();
    await processReviewHolds(new Date());
    await processReviewHolds(new Date(Date.now() + 2 * HOUR));
    expect(registerPhone).toHaveBeenCalledTimes(1);
    expect((await load()).status).toBe('error');
  });

  test('other errors (token, pasted-token accounts) are not touched', async () => {
    await oldError({ lastError: 'Access token is no longer valid' });
    await WhatsAppAccount.create({
      shopDomain: 'tok.myshopify.com', status: 'error', connectedVia: 'token', lastError: REG_FAILED,
      phoneNumberId: '4444444', accessTokenEnc: encryptSecret(TOKEN),
    });
    expect(await processReviewHolds(new Date())).toBe(0);
  });
});

describe("Meta's account_review_update webhook", () => {
  test('only held accounts of that WhatsApp account change; bad input is ignored', async () => {
    await held();
    await WhatsAppAccount.create({ shopDomain: 'live.myshopify.com', wabaId: WABA, status: 'connected', phoneNumberId: '5555555' });
    expect(await applyAccountReview('999999999', { decision: 'APPROVED' })).toBe(0);
    expect(await applyAccountReview(WABA, { decision: '' })).toBe(0);
    expect(await applyAccountReview('not-an-id', { decision: 'APPROVED' })).toBe(0);
    expect(await applyAccountReview(WABA, { decision: 'DEFERRED' })).toBe(1);
    expect((await load()).reviewStatus).toBe('DEFERRED');
    expect(await applyAccountReview(WABA, { decision: 'APPROVED' })).toBe(1);
    const live = await WhatsAppAccount.findOne({ shopDomain: 'live.myshopify.com' }).lean();
    expect(live.status).toBe('connected');
    expect(live.registerAsap).toBe(false);
  });
});

test('isReviewHold: #100 about the WhatsApp account only', () => {
  expect(isReviewHold(HOLD)).toBe(true);
  expect(isReviewHold(new WhatsAppApiError(100, '(#100) Invalid parameter', 400, null, { userMsg: 'ખાતરી કર્યા વગરનું WABA' }))).toBe(true);
  expect(isReviewHold(new WhatsAppApiError(100, '(#100) Invalid parameter', 400))).toBe(false);
  expect(isReviewHold(new WhatsAppApiError(133005, 'x', 400, null, { details: 'WABA' }))).toBe(false);
  expect(isReviewHold(new Error('WABA'))).toBe(false);
});

describe('Meta slow to register (phase W4d)', () => {
  const SLOW = new WhatsAppApiError(null, 'timeout of 60000ms exceeded', null, null, { timedOut: true });

  test('a timed-out register: the number connected anyway is saved as connected, no second call', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held({ status: 'needs_code' });
    registerPhone.mockRejectedValueOnce(SLOW);
    getPhoneNumberStatus.mockResolvedValueOnce('CONNECTED');
    const out = await completeRegistration(SHOP, await load(), TOKEN);
    expect(out.status).toBe(200);
    expect(registerPhone).toHaveBeenCalledTimes(1);
    const a = await load();
    expect(a.status).toBe('connected');
    expect(a.settingUpSince).toBeNull();
  });

  test('a timed-out register, number not connected: the poller tries again after 2 minutes, without the 8-hour gap', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held({ status: 'needs_code' });
    registerPhone.mockRejectedValueOnce(SLOW);
    const now = new Date();
    const out = await completeRegistration(SHOP, await load(), TOKEN, { now });
    expect(out).toEqual({ status: 202, body: { settingUp: true } });
    let a = await load();
    expect(a.status).toBe('in_review');
    expect(a.lastError).toBeNull();
    expect(a.reviewCheckAt.getTime()).toBe(now.getTime() + SLOW_RETRY_MS);

    expect(await processReviewHolds(new Date(now.getTime() + 60 * 1000))).toBe(0); // not before 2 minutes
    await processReviewHolds(new Date(now.getTime() + SLOW_RETRY_MS + 1000));
    expect(registerPhone).toHaveBeenCalledTimes(2);
    a = await load();
    expect(a.status).toBe('connected');
    expect(a.settingUpSince).toBeNull();
  });

  test('the poller sees the number connected (Meta finished late): connected without a new register call', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held({ reviewStatus: 'APPROVED', settingUpSince: new Date(Date.now() - 3 * 60 * 1000), registerAsap: true });
    getPhoneNumberStatus.mockResolvedValueOnce('CONNECTED');
    await processReviewHolds(new Date());
    expect(registerPhone).not.toHaveBeenCalled();
    const a = await load();
    expect(a.status).toBe('connected');
    expect(a.settingUpSince).toBeNull();
  });

  test('the server stopped during a register call: the poller takes it over once the guard passes', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held({
      reviewStatus: null, settingUpSince: new Date(Date.now() - 11 * 60 * 1000), registerAsap: true,
      registerTries: [new Date(Date.now() - 11 * 60 * 1000)], reviewCheckAt: new Date(Date.now() - 60 * 1000),
    });
    await processReviewHolds(new Date());
    expect(registerPhone).toHaveBeenCalledTimes(1);
    expect((await load()).status).toBe('connected');
  });

  test('while a register call runs the account shows as being set up', async () => {
    getWabaReviewStatus.mockResolvedValue('APPROVED');
    await held({ status: 'needs_code' });
    let during;
    registerPhone.mockImplementationOnce(async () => {
      during = await load();
      return true;
    });
    await completeRegistration(SHOP, await load(), TOKEN);
    expect(during.status).toBe('in_review');
    expect(during.settingUpSince).toBeInstanceOf(Date);
    expect(during.reviewCheckAt.getTime()).toBeGreaterThan(Date.now() + 9 * 60 * 1000);
  });
});

describe('COD form OTP template when the number connects (W6a on W4c/W4d)', () => {
  const CodOtpSettings = require('../models/CodOtpSettings');
  const keys = () => automation.ensureTemplate.mock.calls.map((c) => c[1]);

  test('auto-register by the poller, COD OTP on: the OTP template is added', async () => {
    await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all' });
    await held();
    getWabaReviewStatus.mockResolvedValueOnce('APPROVED');
    await processReviewHolds(new Date());
    expect((await load()).status).toBe('connected');
    expect(keys()).toEqual(expect.arrayContaining(['order_confirmation', 'cod_otp']));
  });

  test('registered after the SMS code (or a connect), COD OTP on: the OTP template is added', async () => {
    await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all' });
    await held({ status: 'needs_code', reviewStatus: null, reviewCheckAt: null });
    const out = await completeRegistration(SHOP, await load(), TOKEN, { review: 'APPROVED' });
    expect(out.status).toBe(200);
    expect(keys()).toContain('cod_otp');
  });

  test('COD OTP off: only the automatic messages get templates', async () => {
    await held();
    getWabaReviewStatus.mockResolvedValueOnce('APPROVED');
    await processReviewHolds(new Date());
    expect((await load()).status).toBe('connected');
    expect(keys()).not.toContain('cod_otp');
    expect(keys()).toContain('order_confirmation');
  });

  test('still held: no OTP template yet', async () => {
    await CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all' });
    await held();
    await processReviewHolds(new Date());
    expect(automation.ensureTemplate).not.toHaveBeenCalled();
  });
});
