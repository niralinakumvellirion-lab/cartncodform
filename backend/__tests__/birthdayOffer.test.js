/**
 * Phase 168 — the birthday gift for someone who tells us their birthday when it is already close.
 * The nightly sweep only looks exactly `leadDays` ahead, so before this they got "Your gift will arrive before
 * your birthday" and then nothing.
 */
jest.mock('../models/Store', () => ({ findOne: jest.fn() }));
jest.mock('../models/AutomationConfig', () => ({ findOne: jest.fn() }));
jest.mock('../models/ScheduledJob', () => ({ create: jest.fn() }));

const Store = require('../models/Store');
const AutomationConfig = require('../models/AutomationConfig');
const ScheduledJob = require('../models/ScheduledJob');
const { birthdayRunAt, daysUntilBirthday, createBirthdayJob, scheduleBirthdayIfSoon } = require('../services/birthdayOffer');

const SHOP = 'demo.myshopify.com';
const NOW = new Date('2026-12-24T09:30:00Z'); // 3 pm in India
const CONFIG = { birthdayDiscount: { enabled: true, leadDays: 3 } };
const STORE = { shopDomain: SHOP, timezone: 'Asia/Kolkata', plan: 'all-in-one', subscriptionStatus: 'active' };
const profile = (month, day, extra = {}) => ({
  _id: 'p1', birthday: { month, day, lastOfferYear: null }, channels: { email: { address: 'me@example.com' } }, ...extra,
});

let store;
let auto;
beforeEach(() => {
  jest.clearAllMocks();
  store = STORE;
  auto = null;
  Store.findOne.mockImplementation(() => ({ select: () => ({ lean: async () => store }) }));
  AutomationConfig.findOne.mockImplementation(() => ({ lean: async () => auto }));
  ScheduledJob.create.mockResolvedValue({});
});

describe('days until the birthday, in the store timezone', () => {
  test('today, later this year, already gone, over New Year', () => {
    expect(daysUntilBirthday(12, 24, 'Asia/Kolkata', NOW)).toBe(0);
    expect(daysUntilBirthday(12, 27, 'Asia/Kolkata', NOW)).toBe(3);
    expect(daysUntilBirthday(12, 23, 'Asia/Kolkata', NOW)).toBe(364);
    expect(daysUntilBirthday(1, 2, 'Asia/Kolkata', NOW)).toBe(9);
  });
  test('the store day counts, not the UTC day', () => {
    const lateEvening = new Date('2026-12-24T20:00:00Z'); // already 25 Dec in India
    expect(daysUntilBirthday(12, 25, 'Asia/Kolkata', lateEvening)).toBe(0);
    expect(daysUntilBirthday(12, 25, 'America/New_York', lateEvening)).toBe(1);
  });
  test('29 February counts as the 28th in a normal year', () => {
    expect(daysUntilBirthday(2, 29, 'Asia/Kolkata', new Date('2027-02-26T06:00:00Z'))).toBe(2);
    expect(daysUntilBirthday(2, 29, 'Asia/Kolkata', new Date('2028-02-26T06:00:00Z'))).toBe(3);
  });
});

describe('saving a birthday that is close', () => {
  test.each([[12, 25], [12, 26], [12, 27]])('%i/%i is within 3 days: the gift goes out at the next 9 am', async (m, d) => {
    expect(await scheduleBirthdayIfSoon(SHOP, profile(m, d), CONFIG, NOW)).toBe(true);
    const job = ScheduledJob.create.mock.calls[0][0];
    expect(job).toMatchObject({ shopDomain: SHOP, profileId: 'p1', signalType: 'birthday', channel: 'email', status: 'pending' });
    expect(job.runAt.toISOString()).toBe('2026-12-25T03:30:00.000Z'); // 9 am in India
  });
  test('today: sent now', async () => {
    await scheduleBirthdayIfSoon(SHOP, profile(12, 24), CONFIG, NOW);
    expect(ScheduledJob.create.mock.calls[0][0].runAt).toBe(NOW);
  });
  test('further away: left to the nightly sweep', async () => {
    expect(await scheduleBirthdayIfSoon(SHOP, profile(12, 28), CONFIG, NOW)).toBe(false);
    expect(ScheduledJob.create).not.toHaveBeenCalled();
  });
  test('push when there is no email, nothing when there is neither', async () => {
    await scheduleBirthdayIfSoon(SHOP, profile(12, 25, { channels: { push: { subscribed: true } } }), CONFIG, NOW);
    expect(ScheduledJob.create.mock.calls[0][0].channel).toBe('push');
    expect(await scheduleBirthdayIfSoon(SHOP, profile(12, 25, { channels: {} }), CONFIG, NOW)).toBe(false);
  });
  test('one gift a year, whatever date they type next', async () => {
    const p = profile(12, 25);
    p.birthday.lastOfferYear = 2026;
    expect(await scheduleBirthdayIfSoon(SHOP, p, CONFIG, NOW)).toBe(false);
  });
  test.each([
    ['gift off', () => ({ config: { birthdayDiscount: { enabled: false } } })],
    ['unsubscribed', () => ({ p: profile(12, 25, { suppressed: true }) })],
    ['profile not saved', () => ({ p: null })],
    ['store suspended', () => { store = { ...STORE, suspended: true }; return {}; }],
    ['store without a plan', () => { store = { ...STORE, plan: 'none', noFreePlan: true, noPlanSince: new Date(0), subscriptionStatus: 'none' }; return {}; }],
    ['automation off', () => { auto = { enabled: false }; return {}; }],
  ])('nothing when: %s', async (_name, setup) => {
    const { p = profile(12, 25), config = CONFIG } = setup();
    expect(await scheduleBirthdayIfSoon(SHOP, p, config, NOW)).toBe(false);
    expect(ScheduledJob.create).not.toHaveBeenCalled();
  });
  test('a database error never reaches the shopper', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    ScheduledJob.create.mockRejectedValue(new Error('down'));
    await expect(scheduleBirthdayIfSoon(SHOP, profile(12, 25), CONFIG, NOW)).resolves.toBe(false);
    spy.mockRestore();
  });
});

test('one already waiting (sweep and sign-up at the same time) is not an error', async () => {
  ScheduledJob.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 11000 }));
  await expect(createBirthdayJob(SHOP, profile(12, 27), NOW)).resolves.toBe(false);
});

test('9 am moves out of the quiet hours, and to tomorrow when it has passed', () => {
  expect(birthdayRunAt('Asia/Kolkata', 22, 8, NOW).toISOString()).toBe('2026-12-25T03:30:00.000Z');
  expect(birthdayRunAt('Asia/Kolkata', 22, 11, NOW).toISOString()).toBe('2026-12-25T05:30:00.000Z');
  expect(birthdayRunAt('Asia/Kolkata', 22, 8, new Date('2026-12-24T01:00:00Z')).toISOString()).toBe('2026-12-24T03:30:00.000Z');
});
