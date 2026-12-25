'use strict';

// /api/platform/beta-apps — owner-only management of early-access store apps (phase 84b).

jest.mock('../models/Store');
jest.mock('../models/Profile');
jest.mock('../models/ScheduledJob');
jest.mock('../models/AuditLog');
jest.mock('../models/Staff');
jest.mock('../models/FestivalQueue');
jest.mock('../models/BetaApp');
jest.mock('../models/PlatformSetting', () => ({ findOne: jest.fn(() => ({ lean: async () => null })) })); // phase 179
jest.mock('../services/storeSuspension');

const mongoose = require('mongoose');
const express  = require('express');
const jwt      = require('jsonwebtoken');
const Staff    = require('../models/Staff');
const Store    = require('../models/Store');
const AuditLog = require('../models/AuditLog');
const BetaApp  = require('../models/BetaApp');
const creds    = require('../utils/appCredentials');

const PLATFORM_SECRET = 'platform-jwt-secret-for-beta-suite-44444444444';
const MAIN_ID = 'mainclientid0000000000000000000a';
const ownerId   = new mongoose.Types.ObjectId().toString();
const adminId   = new mongoose.Types.ObjectId().toString();
const appId     = new mongoose.Types.ObjectId().toString();

const GOOD = {
  shopDomain: 'friend-store.myshopify.com',
  clientId: 'betaclientid0000000000000000000b',
  clientSecret: 'fake-secret-aaaaaaaaaaaa',
};

let server, base, stored;

function chain(result) {
  const c = { sort: jest.fn(() => c), lean: jest.fn().mockResolvedValue(result) };
  return c;
}

beforeAll((done) => {
  process.env.PLATFORM_JWT_SECRET = PLATFORM_SECRET;
  process.env.SHOPIFY_API_SECRET  = 'shopify-api-secret-for-beta-suite';
  process.env.SHOPIFY_API_KEY     = MAIN_ID;
  process.env.APP_CREDENTIALS_KEY = 'b'.repeat(64);
  process.env.NODE_ENV            = 'test';
  require('../routes/platform/index')._resetConfigCache();
  const app = express();
  app.use(express.json());
  app.use('/api/platform', require('../routes/platform/index'));
  server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; server.unref(); done(); });
});
afterAll((done) => { creds.setBetaApps([]); if (server.closeAllConnections) server.closeAllConnections(); server.close(done); }, 15000);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.APP_CREDENTIALS_KEY = 'b'.repeat(64);
  stored = [];
  AuditLog.create.mockResolvedValue({});
  Staff.findById = jest.fn().mockImplementation((id) => ({
    lean: jest.fn().mockResolvedValue(
      id === adminId
        ? { _id: adminId, email: 'admin@p.test', role: 'admin', active: true }
        : { _id: ownerId, email: 'owner@p.test', role: 'owner', active: true }
    ),
  }));
  Store.find = jest.fn(() => chain([]));
  BetaApp.find = jest.fn(() => chain(stored));
  BetaApp.create = jest.fn(async (doc) => {
    const row = { _id: appId, createdAt: new Date(), ...doc };
    stored.push(row);
    return row;
  });
  BetaApp.findByIdAndUpdate = jest.fn(() => ({
    lean: jest.fn().mockResolvedValue(stored[0] ? { ...stored[0], active: false, secretEnc: undefined } : null),
  }));
});
afterEach(() => jest.restoreAllMocks());

function token(id) {
  return jwt.sign({ sub: id }, PLATFORM_SECRET, {
    algorithm: 'HS256', expiresIn: '1h', issuer: 'shopireachboost-platform', audience: 'platform-admin',
  });
}
async function call(method, path, body, staffId = ownerId) {
  const r = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token(staffId)}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, text, body: text ? JSON.parse(text) : {} };
}

describe('nextCode', () => {
  const { _nextCode } = require('../routes/platform/betaApps');
  test('counts up from the highest code', () => {
    expect(_nextCode([])).toBe('T001');
    expect(_nextCode(['T001', 'T007', 'bad'])).toBe('T008');
    expect(_nextCode(['T999'])).toBe('T1000');
  });
});

describe('access', () => {
  test('admin gets 403 on every route', async () => {
    expect((await call('GET', '/api/platform/beta-apps', null, adminId)).status).toBe(403);
    expect((await call('POST', '/api/platform/beta-apps', GOOD, adminId)).status).toBe(403);
    expect((await call('PATCH', `/api/platform/beta-apps/${appId}`, { active: false }, adminId)).status).toBe(403);
  });
});

describe('POST /api/platform/beta-apps', () => {
  test('adds T001 with an encrypted secret, reloads, audits, never returns the secret', async () => {
    const res = await call('POST', '/api/platform/beta-apps', GOOD);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ code: 'T001', shopDomain: GOOD.shopDomain, appHandle: 'shopireachboost-ai-t001', installed: false });
    expect(res.text).not.toContain(GOOD.clientSecret);
    expect(res.text).not.toContain('secret');

    const saved = BetaApp.create.mock.calls[0][0];
    expect(saved.secretEnc).not.toContain(GOOD.clientSecret);
    expect(creds.decryptSecret(saved.secretEnc)).toBe(GOOD.clientSecret);

    // Reloaded straight away: the new app is live for its store.
    expect(creds.appForShop(GOOD.shopDomain).clientId).toBe(GOOD.clientId);

    const audit = AuditLog.create.mock.calls[0][0];
    expect(audit.action).toBe('beta_app_added');
    expect(JSON.stringify(audit)).not.toContain(GOOD.clientSecret);
  });

  test('next code follows existing ones', async () => {
    stored.push({ _id: 'x', code: 'T004', clientId: 'otherclientid000000000000000000c', shopDomain: 'a.myshopify.com' });
    const res = await call('POST', '/api/platform/beta-apps', GOOD);
    expect(res.body.code).toBe('T005');
  });

  test('duplicate store or client ID → 409', async () => {
    stored.push({ _id: 'x', code: 'T001', clientId: 'otherclientid000000000000000000c', shopDomain: GOOD.shopDomain });
    expect((await call('POST', '/api/platform/beta-apps', GOOD)).status).toBe(409);
    stored[0].shopDomain = 'a.myshopify.com';
    stored[0].clientId = GOOD.clientId;
    expect((await call('POST', '/api/platform/beta-apps', GOOD)).status).toBe(409);
  });

  test('bad input → 400; main client ID refused', async () => {
    expect((await call('POST', '/api/platform/beta-apps', { ...GOOD, shopDomain: 'store.com' })).status).toBe(400);
    expect((await call('POST', '/api/platform/beta-apps', { ...GOOD, clientId: 'x' })).status).toBe(400);
    expect((await call('POST', '/api/platform/beta-apps', { ...GOOD, clientSecret: 'short' })).status).toBe(400);
    expect((await call('POST', '/api/platform/beta-apps', { ...GOOD, clientId: MAIN_ID })).status).toBe(400);
    expect((await call('POST', '/api/platform/beta-apps', { ...GOOD, appHandle: 'Bad Handle!' })).status).toBe(400);
    expect(BetaApp.create).not.toHaveBeenCalled();
  });

  test('no APP_CREDENTIALS_KEY → 503 and nothing saved', async () => {
    delete process.env.APP_CREDENTIALS_KEY;
    expect((await call('POST', '/api/platform/beta-apps', GOOD)).status).toBe(503);
    expect(BetaApp.create).not.toHaveBeenCalled();
  });
});

describe('GET /api/platform/beta-apps', () => {
  test('lists apps with install status, next code and key state; no secret', async () => {
    stored.push({ _id: appId, code: 'T001', clientId: GOOD.clientId, shopDomain: GOOD.shopDomain, active: true, secretEnc: 'enc' });
    Store.find = jest.fn(() => chain([{ shopDomain: GOOD.shopDomain, shopName: 'Friend', installedAt: new Date(), subscriptionStatus: 'ACTIVE' }]));
    const res = await call('GET', '/api/platform/beta-apps');
    expect(res.status).toBe(200);
    expect(res.body.nextCode).toBe('T002');
    expect(res.body.keyConfigured).toBe(true);
    expect(res.body.apps[0]).toMatchObject({ code: 'T001', installed: true, shopName: 'Friend' });
    expect(res.text).not.toContain('enc"');
    expect(res.text).not.toContain('secret');
    expect(BetaApp.find.mock.calls[0][1]).toBe('-secretEnc');
  });
});

describe('PATCH /api/platform/beta-apps/:id', () => {
  test('turn off: saved, audited, never returns the secret', async () => {
    stored.push({ _id: appId, code: 'T001', clientId: GOOD.clientId, shopDomain: GOOD.shopDomain, active: true });
    const res = await call('PATCH', `/api/platform/beta-apps/${appId}`, { active: false });
    expect(res.status).toBe(200);
    expect(res.body.active).toBe(false);
    expect(BetaApp.findByIdAndUpdate.mock.calls[0][1]).toEqual({ active: false });
    expect(AuditLog.create.mock.calls[0][0].action).toBe('beta_app_changed');
  });

  test('new secret is stored encrypted, never echoed', async () => {
    stored.push({ _id: appId, code: 'T001', clientId: GOOD.clientId, shopDomain: GOOD.shopDomain, active: true });
    const res = await call('PATCH', `/api/platform/beta-apps/${appId}`, { clientSecret: 'fake-secret-bbbbbbbbbbbb' });
    expect(res.status).toBe(200);
    const update = BetaApp.findByIdAndUpdate.mock.calls[0][1];
    expect(creds.decryptSecret(update.secretEnc)).toBe('fake-secret-bbbbbbbbbbbb');
    expect(res.text).not.toContain('fake-secret-bbbb');
    expect(JSON.stringify(AuditLog.create.mock.calls)).not.toContain('fake-secret-bbbb');
  });

  test('bad id, empty change, bad values → 400; unknown id → 404', async () => {
    expect((await call('PATCH', '/api/platform/beta-apps/nope', { active: false })).status).toBe(400);
    expect((await call('PATCH', `/api/platform/beta-apps/${appId}`, {})).status).toBe(400);
    expect((await call('PATCH', `/api/platform/beta-apps/${appId}`, { active: 'yes' })).status).toBe(400);
    expect((await call('PATCH', `/api/platform/beta-apps/${appId}`, { clientSecret: 'x' })).status).toBe(400);
    expect((await call('PATCH', `/api/platform/beta-apps/${appId}`, { active: false })).status).toBe(404);
  });
});

describe('Mark paid and extend trial (phase 84c)', () => {
  const DAY = 24 * 60 * 60 * 1000;
  let doc;

  beforeEach(() => {
    doc = { _id: appId, code: 'T001', clientId: GOOD.clientId, shopDomain: GOOD.shopDomain, active: true,
      trialDays: 3, trialStartedAt: new Date(Date.now() - 10 * DAY), paidUntil: null, planTier: 'pro', payments: [] };
    BetaApp.findById = jest.fn(() => ({ lean: jest.fn().mockImplementation(async () => ({ ...doc })) }));
    BetaApp.updateOne = jest.fn(async (_q, u) => {
      Object.assign(doc, u.$set || {});
      if (u.$push) doc.payments.push(u.$push.payments);
      return {};
    });
    Store.findOne = jest.fn(() => ({ lean: jest.fn().mockResolvedValue({ shopDomain: GOOD.shopDomain, installedAt: new Date(), suspended: true, suspendedReason: 'beta_payment_due', betaTier: 'pro' }) }));
    Store.updateOne = jest.fn().mockResolvedValue({});
  });

  test('payment: paid until ~1 month from now (trial long over), recorded, audited, store unlocked', async () => {
    const { unsuspendStore } = require('../services/storeSuspension');
    unsuspendStore.mockResolvedValue({ ok: true });
    const res = await call('POST', `/api/platform/beta-apps/${appId}/payments`, { amount: 999, method: 'upi', months: 1, note: 'UTR 123' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('active');
    const days = (new Date(res.body.paidUntil) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(32);
    expect(doc.payments[0]).toMatchObject({ amount: 999, method: 'upi', months: 1, by: 'owner@p.test' });
    expect(res.body.lastPayment).toMatchObject({ amount: 999, months: 1 });
    expect(unsuspendStore).toHaveBeenCalled();
    expect(AuditLog.create.mock.calls.some((c) => c[0].action === 'beta_payment_recorded')).toBe(true);
  });

  test('payment during the trial starts after the trial ends', async () => {
    doc.trialStartedAt = new Date(Date.now() - 1 * DAY);
    const res = await call('POST', `/api/platform/beta-apps/${appId}/payments`, { amount: 500, method: 'razorpay', months: 1 });
    const days = (new Date(res.body.paidUntil) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(34);
  });

  test('payment: bad input → 400; admin → 403', async () => {
    expect((await call('POST', `/api/platform/beta-apps/${appId}/payments`, { amount: -1, method: 'upi', months: 1 })).status).toBe(400);
    expect((await call('POST', `/api/platform/beta-apps/${appId}/payments`, { amount: 1, method: 'gold', months: 1 })).status).toBe(400);
    expect((await call('POST', `/api/platform/beta-apps/${appId}/payments`, { amount: 1, method: 'upi', months: 0 })).status).toBe(400);
    expect((await call('POST', `/api/platform/beta-apps/${appId}/payments`, { amount: 1, method: 'upi', months: 1 }, adminId)).status).toBe(403);
    expect(BetaApp.updateOne).not.toHaveBeenCalled();
  });

  test('extend trial: an ended trial restarts from now for the given days', async () => {
    const res = await call('POST', `/api/platform/beta-apps/${appId}/extend-trial`, { days: 3 });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('trial');
    expect(doc.trialDays).toBe(3);
    const left = (new Date(res.body.trialEndsAt) - Date.now()) / DAY;
    expect(left).toBeGreaterThan(2.9);
    expect(left).toBeLessThanOrEqual(3);
  });

  test('extend trial: a running trial gets more days; bad days → 400', async () => {
    doc.trialStartedAt = new Date(Date.now() - 1 * DAY);
    await call('POST', `/api/platform/beta-apps/${appId}/extend-trial`, { days: 2 });
    expect(doc.trialDays).toBe(5);
    expect((await call('POST', `/api/platform/beta-apps/${appId}/extend-trial`, { days: 99 })).status).toBe(400);
  });

  test('plan tier can be changed; bad tier → 400', async () => {
    stored.push(doc);
    expect((await call('PATCH', `/api/platform/beta-apps/${appId}`, { planTier: 'gold' })).status).toBe(400);
    expect((await call('PATCH', `/api/platform/beta-apps/${appId}`, { planTier: 'growth' })).status).toBe(200);
    expect(BetaApp.findByIdAndUpdate.mock.calls[0][1]).toEqual({ planTier: 'growth' });
  });
});
