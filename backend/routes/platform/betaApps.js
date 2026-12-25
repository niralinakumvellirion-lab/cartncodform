'use strict';

/**
 * Platform admin — early-access store apps ("ShopiReachBoost AI T001", T002, ...). Owner only.
 * Mounted at /api/platform/beta-apps by index.js.
 * No DELETE: an app is turned off, never removed, so the audit trail keeps its meaning.
 * The client secret is write-only: it is never returned, logged or put in audit meta.
 */

const express = require('express');
const BetaApp = require('../../models/BetaApp');
const Store   = require('../../models/Store');
const { requireStaff, requireRole } = require('../../middleware/requireStaff');
const { logAudit } = require('../../utils/auditLog');
const { encryptSecret, hasEncryptionKey, loadBetaApps, mainApp } = require('../../utils/appCredentials');
const { decideTopup, openOf } = require('../../services/smsTopups');
const { getUpiId, setUpiId } = require('../../utils/smsExtra');
const { betaState, nextPeriodStart, addMonths, syncBetaStore, trialEndOf } = require('../../utils/betaAccess');

const router = express.Router();
const OWNER_ONLY = [requireStaff, requireRole('owner')];

const SHOP_RE   = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const ID_RE     = /^[a-zA-Z0-9]{16,64}$/;
const CODE_RE   = /^T\d{3,}$/;
const HANDLE_RE = /^[a-z0-9-]{1,80}$/;
const OBJ_ID_RE = /^[a-f0-9]{24}$/;
const TIERS     = ['starter', 'growth', 'pro'];
const METHODS   = ['upi', 'razorpay', 'bank', 'cash', 'other'];

function cleanSecret(v) {
  return typeof v === 'string' ? v.trim() : '';
}
function validSecret(v) {
  return v.length >= 16 && v.length <= 200 && !/\s/.test(v);
}
function defaultHandle(code) {
  return `shopireachboost-ai-${code.toLowerCase()}`;
}

/** Next free code after the highest existing one: T001, T002, ... */
function nextCode(codes) {
  const max = codes.reduce((m, c) => {
    const n = CODE_RE.test(c || '') ? parseInt(c.slice(1), 10) : 0;
    return n > m ? n : m;
  }, 0);
  return `T${String(max + 1).padStart(3, '0')}`;
}

// Hand-built so the secret can never leak through a spread.
function toRow(app, store) {
  const installed = !!(store && store.installedAt && store.subscriptionStatus !== 'uninstalled');
  const state = betaState(app, store);
  const payments = Array.isArray(app.payments) ? app.payments : [];
  const last = payments.length ? payments[payments.length - 1] : null;
  const topup = openOf(app); // phase 179: extra SMS waiting for the owner
  return {
    status:      state.status,
    trialDays:   app.trialDays ?? 3,
    trialEndsAt: state.trialEndsAt,
    paidUntil:   state.paidUntil,
    planTier:    app.planTier || 'pro',
    lastPayment: last ? { amount: last.amount, currency: last.currency, method: last.method, months: last.months, paidAt: last.paidAt } : null,
    paymentsCount: payments.length,
    smsTopup:    topup ? { id: String(topup._id), sms: topup.sms, amount: topup.amount, at: topup.at } : null,
    id:          String(app._id),
    code:        app.code,
    name:        app.name || '',
    clientId:    app.clientId,
    shopDomain:  app.shopDomain,
    appHandle:   app.appHandle || '',
    active:      app.active !== false,
    createdAt:   app.createdAt || null,
    installed,
    installedAt: installed ? store.installedAt : null,
    shopName:    (store && store.shopName) || '',
  };
}

async function storesFor(domains) {
  if (!domains.length) return new Map();
  const stores = await Store.find(
    { shopDomain: { $in: domains } },
    'shopDomain shopName installedAt subscriptionStatus'
  ).lean();
  return new Map(stores.map((s) => [s.shopDomain, s]));
}

// ── GET / ─────────────────────────────────────────────────────────────────────

router.get('/', ...OWNER_ONLY, async (req, res) => {
  try {
    const apps = await BetaApp.find({}, '-secretEnc').sort({ createdAt: 1 }).lean();
    const stores = await storesFor(apps.map((a) => a.shopDomain));
    return res.json({
      apps:           apps.map((a) => toRow(a, stores.get(a.shopDomain))),
      nextCode:       nextCode(apps.map((a) => a.code)),
      keyConfigured:  hasEncryptionKey(),
      upiId:          await getUpiId(),
    });
  } catch (err) {
    console.error('[platform/beta-apps] list error:', err.message);
    return res.status(500).json({ error: 'Failed to load beta sellers' });
  }
});

// ── POST / ────────────────────────────────────────────────────────────────────

router.post('/', ...OWNER_ONLY, async (req, res) => {
  const body = req.body || {};
  const shopDomain = String(body.shopDomain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const clientId   = String(body.clientId || '').trim();
  const secret     = cleanSecret(body.clientSecret);
  const name       = String(body.name || '').trim().slice(0, 80);

  if (!hasEncryptionKey()) {
    return res.status(503).json({ error: 'APP_CREDENTIALS_KEY is not set on the server' });
  }
  if (!SHOP_RE.test(shopDomain)) {
    return res.status(400).json({ error: 'Store address must look like your-store.myshopify.com' });
  }
  if (!ID_RE.test(clientId)) {
    return res.status(400).json({ error: 'Client ID looks wrong. Copy it from the app in the Partner Dashboard.' });
  }
  if (clientId === mainApp().clientId) {
    return res.status(400).json({ error: 'That is the main app\'s Client ID. Use the new T app\'s Client ID.' });
  }
  if (!validSecret(secret)) {
    return res.status(400).json({ error: 'Client secret looks wrong. Copy it from the app in the Partner Dashboard.' });
  }

  try {
    const existing = await BetaApp.find({}, 'code clientId shopDomain').lean();
    if (existing.some((a) => a.shopDomain === shopDomain)) {
      return res.status(409).json({ error: 'This store already has a beta app' });
    }
    if (existing.some((a) => a.clientId === clientId)) {
      return res.status(409).json({ error: 'This Client ID is already added' });
    }

    let code = String(body.code || '').trim().toUpperCase();
    if (!code) code = nextCode(existing.map((a) => a.code));
    if (!CODE_RE.test(code)) {
      return res.status(400).json({ error: 'Code must look like T001' });
    }
    if (existing.some((a) => a.code === code)) {
      return res.status(409).json({ error: `${code} is already used` });
    }

    const appHandle = body.appHandle ? String(body.appHandle).trim().toLowerCase() : defaultHandle(code);
    if (!HANDLE_RE.test(appHandle)) {
      return res.status(400).json({ error: 'App handle can only have a-z, 0-9 and -' });
    }

    const created = await BetaApp.create({
      code,
      name: name || `ShopiReachBoost AI ${code}`,
      clientId,
      secretEnc: encryptSecret(secret),
      shopDomain,
      appHandle,
      active: true,
    });
    await loadBetaApps();

    await logAudit({
      staff:      req.staff,
      action:     'beta_app_added',
      shopDomain,
      meta:       { code },
      req,
    });

    const stores = await storesFor([shopDomain]);
    return res.status(201).json(toRow(created, stores.get(shopDomain)));
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ error: 'This store, Client ID or code is already added' });
    }
    console.error('[platform/beta-apps] add error:', err.message);
    return res.status(500).json({ error: 'Failed to add beta seller' });
  }
});

// ── PUT /upi ── Body: { upiId } ── phase 179: where early access sellers pay for extra SMS ('' = not on sale) ──

router.put('/upi', ...OWNER_ONLY, async (req, res) => {
  try {
    if (!(await setUpiId((req.body || {}).upiId))) {
      return res.status(400).json({ error: 'UPI ID must look like name@bank' });
    }
    await logAudit({ staff: req.staff, action: 'upi_id_changed', meta: {}, req });
    return res.json({ upiId: await getUpiId() });
  } catch (err) {
    console.error('[platform/beta-apps] UPI ID error:', err.message);
    return res.status(500).json({ error: 'Failed to save the UPI ID' });
  }
});

// ── PATCH /:id ────────────────────────────────────────────────────────────────

router.patch('/:id', ...OWNER_ONLY, async (req, res) => {
  if (!OBJ_ID_RE.test(req.params.id || '')) {
    return res.status(400).json({ error: 'Invalid id' });
  }
  const body = req.body || {};
  const update = {};
  const changed = [];

  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') return res.status(400).json({ error: 'active must be true or false' });
    update.active = body.active;
    changed.push('active');
  }
  if (body.appHandle !== undefined) {
    const h = String(body.appHandle).trim().toLowerCase();
    if (!HANDLE_RE.test(h)) return res.status(400).json({ error: 'App handle can only have a-z, 0-9 and -' });
    update.appHandle = h;
    changed.push('appHandle');
  }
  if (body.planTier !== undefined) {
    if (!TIERS.includes(body.planTier)) return res.status(400).json({ error: `Plan must be one of: ${TIERS.join(', ')}` });
    update.planTier = body.planTier;
    changed.push('planTier');
  }
  if (body.name !== undefined) {
    update.name = String(body.name).trim().slice(0, 80);
    changed.push('name');
  }
  if (body.clientSecret !== undefined) {
    const secret = cleanSecret(body.clientSecret);
    if (!validSecret(secret)) {
      return res.status(400).json({ error: 'Client secret looks wrong. Copy it from the app in the Partner Dashboard.' });
    }
    if (!hasEncryptionKey()) {
      return res.status(503).json({ error: 'APP_CREDENTIALS_KEY is not set on the server' });
    }
    update.secretEnc = encryptSecret(secret);
    changed.push('clientSecret');
  }
  if (!changed.length) {
    return res.status(400).json({ error: 'Nothing to change' });
  }

  try {
    const app = await BetaApp.findByIdAndUpdate(req.params.id, update, { new: true, projection: '-secretEnc' }).lean();
    if (!app) return res.status(404).json({ error: 'Beta seller not found' });
    await loadBetaApps();
    await syncBetaStore(app);

    await logAudit({
      staff:      req.staff,
      action:     'beta_app_changed',
      shopDomain: app.shopDomain,
      meta:       { code: app.code, changed, ...(update.active !== undefined ? { active: update.active } : {}) },
      req,
    });

    const stores = await storesFor([app.shopDomain]);
    return res.json(toRow(app, stores.get(app.shopDomain)));
  } catch (err) {
    console.error('[platform/beta-apps] change error:', err.message);
    return res.status(500).json({ error: 'Failed to change beta seller' });
  }
});

// ── Shared: load, save, re-sync, answer ──────────────────────────────────────

async function afterChange(req, res, app, action, meta) {
  await syncBetaStore(app);
  const fresh = await BetaApp.findById(app._id, '-secretEnc').lean();
  await logAudit({ staff: req.staff, action, shopDomain: app.shopDomain, meta: { code: app.code, ...meta }, req });
  const stores = await storesFor([app.shopDomain]);
  return res.json(toRow(fresh || app, stores.get(app.shopDomain)));
}

async function loadApp(req, res) {
  if (!OBJ_ID_RE.test(req.params.id || '')) {
    res.status(400).json({ error: 'Invalid id' });
    return null;
  }
  const app = await BetaApp.findById(req.params.id, '-secretEnc').lean();
  if (!app) {
    res.status(404).json({ error: 'Beta seller not found' });
    return null;
  }
  return app;
}

// ── POST /:id/payments (Mark paid) ───────────────────────────────────────────
// Body: { amount, method, months, note? }. The paid period starts after the current paid period or trial.

router.post('/:id/payments', ...OWNER_ONLY, async (req, res) => {
  const body = req.body || {};
  const amount = Number(body.amount);
  const months = Number(body.months);
  const method = String(body.method || '');
  const note = String(body.note || '').trim().slice(0, 200);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
    return res.status(400).json({ error: 'Enter the amount paid' });
  }
  if (!Number.isInteger(months) || months < 1 || months > 24) {
    return res.status(400).json({ error: 'Months must be 1 to 24' });
  }
  if (!METHODS.includes(method)) {
    return res.status(400).json({ error: `Method must be one of: ${METHODS.join(', ')}` });
  }
  try {
    const app = await loadApp(req, res);
    if (!app) return undefined;
    const now = new Date();
    const coversUntil = addMonths(nextPeriodStart(app, now), months);
    const payment = { amount, currency: 'INR', method, months, note, paidAt: now, coversUntil, by: req.staff?.email || '' };
    await BetaApp.updateOne({ _id: app._id }, { $set: { paidUntil: coversUntil }, $push: { payments: payment } });
    return afterChange(req, res, { ...app, paidUntil: coversUntil }, 'beta_payment_recorded', { amount, method, months });
  } catch (err) {
    console.error('[platform/beta-apps] payment error:', err.message);
    return res.status(500).json({ error: 'Failed to record the payment' });
  }
});

// ── POST /:id/sms-topups/:topupId ── Body: { add: true | false } ── phase 179 ──

router.post('/:id/sms-topups/:topupId', ...OWNER_ONLY, async (req, res) => {
  const add = (req.body || {}).add;
  if (typeof add !== 'boolean' || !OBJ_ID_RE.test(req.params.topupId || '')) {
    return res.status(400).json({ error: 'Invalid request' });
  }
  try {
    const app = await loadApp(req, res);
    if (!app) return undefined;
    const row = (app.smsTopups || []).find((t) => String(t._id) === req.params.topupId);
    const done = await decideTopup(app, req.params.topupId, add, req.staff?.email);
    if (!done) return res.status(409).json({ error: 'This request is already answered' });
    return afterChange(req, res, app, add ? 'sms_topup_added' : 'sms_topup_declined', { sms: row.sms, amount: row.amount });
  } catch (err) {
    console.error('[platform/beta-apps] SMS top-up error:', err.message);
    return res.status(500).json({ error: 'Failed to add the SMS' });
  }
});

// ── POST /:id/extend-trial ── Body: { days } (1-30) ──────────────────────────

router.post('/:id/extend-trial', ...OWNER_ONLY, async (req, res) => {
  const days = Number((req.body || {}).days);
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    return res.status(400).json({ error: 'Days must be 1 to 30' });
  }
  try {
    const app = await loadApp(req, res);
    if (!app) return undefined;
    const now = new Date();
    // A trial that already ended restarts from today, so "+3 days" always means 3 more days from now.
    const update = { trialDays: Math.min(365, (app.trialDays ?? 3) + days) };
    const end = trialEndOf(app);
    if (end && end < now) {
      update.trialStartedAt = now;
      update.trialDays = days;
    }
    await BetaApp.updateOne({ _id: app._id }, { $set: update });
    return afterChange(req, res, { ...app, ...update }, 'beta_trial_extended', { days });
  } catch (err) {
    console.error('[platform/beta-apps] extend trial error:', err.message);
    return res.status(500).json({ error: 'Failed to extend the trial' });
  }
});

module.exports = router;
module.exports._nextCode = nextCode;
