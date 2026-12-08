'use strict';

// Beta stores: trial, paid period, lock and unlock (phase 84c).

jest.mock('../models/BetaApp');
jest.mock('../models/Store');
jest.mock('../services/storeSuspension');

const BetaApp = require('../models/BetaApp');
const Store = require('../models/Store');
const { suspendStore, unsuspendStore } = require('../services/storeSuspension');
const {
  LOCK_REASON, addMonths, betaState, nextPeriodStart, syncBetaStore,
} = require('../utils/betaAccess');
const { tierOf, needsPlanChoice } = require('../utils/plans');

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-10T10:00:00Z');
const ago = (days) => new Date(NOW.getTime() - days * DAY);
const later = (days) => new Date(NOW.getTime() + days * DAY);

const installed = { shopDomain: 's.myshopify.com', installedAt: ago(1), subscriptionStatus: null, suspended: false };
const app = (o = {}) => ({ _id: 'a1', code: 'T001', shopDomain: 's.myshopify.com', active: true, trialDays: 3, planTier: 'pro', ...o });

function storeIs(doc) {
  Store.findOne = jest.fn(() => ({ lean: jest.fn().mockResolvedValue(doc) }));
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Store.updateOne = jest.fn().mockResolvedValue({});
  BetaApp.updateOne = jest.fn().mockResolvedValue({});
  suspendStore.mockResolvedValue({ ok: true });
  unsuspendStore.mockResolvedValue({ ok: true });
});
afterEach(() => jest.restoreAllMocks());

describe('betaState', () => {
  test('waiting until installed; off when turned off', () => {
    expect(betaState(app(), null, NOW).status).toBe('waiting');
    expect(betaState(app({ active: false }), installed, NOW)).toMatchObject({ status: 'off', allowed: false });
  });
  test('trial for 3 days from the first install, then payment due', () => {
    expect(betaState(app({ trialStartedAt: ago(2) }), installed, NOW)).toMatchObject({ status: 'trial', allowed: true });
    expect(betaState(app({ trialStartedAt: ago(4) }), installed, NOW)).toMatchObject({ status: 'payment_due', allowed: false });
    // Installed but trial not saved yet: counts as trial (sync saves the start).
    expect(betaState(app(), installed, NOW).status).toBe('trial');
  });
  test('paid period wins, and ends', () => {
    expect(betaState(app({ trialStartedAt: ago(40), paidUntil: later(5) }), installed, NOW).status).toBe('active');
    expect(betaState(app({ trialStartedAt: ago(40), paidUntil: ago(1) }), installed, NOW).status).toBe('payment_due');
  });
});

describe('dates', () => {
  test('addMonths keeps month ends sane', () => {
    expect(addMonths(new Date('2027-01-31T00:00:00Z'), 1).toISOString()).toBe('2027-02-28T00:00:00.000Z');
    expect(addMonths(new Date('2026-12-10T10:00:00Z'), 12).toISOString()).toBe('2027-12-10T10:00:00.000Z');
  });
  test('next paid period starts after the trial or the current paid period, never in the past', () => {
    expect(nextPeriodStart(app({ trialStartedAt: ago(1) }), NOW)).toEqual(later(2));
    expect(nextPeriodStart(app({ trialStartedAt: ago(10), paidUntil: later(7) }), NOW)).toEqual(later(7));
    expect(nextPeriodStart(app({ trialStartedAt: ago(10), paidUntil: ago(3) }), NOW)).toEqual(NOW);
  });
});

describe('syncBetaStore', () => {
  test('first install: starts the trial at install time and sets the tier', async () => {
    storeIs({ ...installed, betaTier: null });
    const r = await syncBetaStore(app(), NOW);
    expect(BetaApp.updateOne).toHaveBeenCalledWith({ _id: 'a1', trialStartedAt: null }, { $set: { trialStartedAt: installed.installedAt } });
    expect(Store.updateOne).toHaveBeenCalledWith({ shopDomain: 's.myshopify.com' }, { $set: { betaTier: 'pro' } });
    expect(r.status).toBe('trial');
    expect(suspendStore).not.toHaveBeenCalled();
  });

  test('trial over and unpaid: locks with the beta reason', async () => {
    storeIs({ ...installed, betaTier: 'pro' });
    const r = await syncBetaStore(app({ trialStartedAt: ago(5) }), NOW);
    expect(r.changed).toContain('locked');
    expect(suspendStore).toHaveBeenCalledWith('s.myshopify.com', expect.objectContaining({ reason: LOCK_REASON }));
  });

  test('paid: lifts our own lock', async () => {
    storeIs({ ...installed, betaTier: 'pro', suspended: true, suspendedReason: LOCK_REASON });
    const r = await syncBetaStore(app({ trialStartedAt: ago(5), paidUntil: later(30) }), NOW);
    expect(r.changed).toContain('unlocked');
    expect(unsuspendStore).toHaveBeenCalled();
  });

  test('never lifts a manual suspension', async () => {
    storeIs({ ...installed, betaTier: 'pro', suspended: true, suspendedReason: 'abuse' });
    await syncBetaStore(app({ trialStartedAt: ago(5), paidUntil: later(30) }), NOW);
    expect(unsuspendStore).not.toHaveBeenCalled();
    expect(suspendStore).not.toHaveBeenCalled();
  });

  test('not installed or turned off: nothing changes', async () => {
    storeIs(null);
    await syncBetaStore(app(), NOW);
    storeIs({ ...installed });
    await syncBetaStore(app({ active: false, trialStartedAt: ago(9) }), NOW);
    expect(Store.updateOne).not.toHaveBeenCalled();
    expect(suspendStore).not.toHaveBeenCalled();
  });

  test('plan tier change is applied', async () => {
    storeIs({ ...installed, betaTier: 'pro' });
    await syncBetaStore(app({ trialStartedAt: ago(1), planTier: 'growth' }), NOW);
    expect(Store.updateOne).toHaveBeenCalledWith({ shopDomain: 's.myshopify.com' }, { $set: { betaTier: 'growth' } });
  });
});

describe('plans with betaTier', () => {
  test('beta tier wins over the Shopify plan and skips the plan screen', () => {
    expect(tierOf({ plan: 'free', betaTier: 'growth' })).toBe('growth');
    expect(needsPlanChoice({ plan: 'free', betaTier: 'pro', installedAt: NOW })).toBe(false);
    expect(tierOf({ plan: 'free' })).toBe('free');
  });
});
