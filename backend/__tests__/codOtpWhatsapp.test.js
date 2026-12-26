'use strict';

/**
 * Phase W6a — the COD form OTP sent on WhatsApp from the seller's own number: the authentication template
 * (utils/whatsappTemplates.js), its creation in the seller's WABA (utils/codOtp.ensureOtpTemplate, the admin
 * route), the channel choice (formBoot), POST /otp/send + /otp/verify on WhatsApp, the STOP gate, the
 * per-store daily cap and failure clean-up. Meta's API is faked (utils/whatsappCloud); real in-memory MongoDB.
 */

process.env.APP_CREDENTIALS_KEY = 'b'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'otp-wa-test-secret';

jest.mock('../utils/whatsappCloud', () => {
  const actual = jest.requireActual('../utils/whatsappCloud');
  return { ...actual, sendTemplate: jest.fn(), createTemplate: jest.fn(), getTemplatesByName: jest.fn() };
});
jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../middleware/requireOwner', () => {
  const Store = require('../models/Store');
  const owner = async (req, res, next) => {
    req.store = await Store.findOne({ shopDomain: req.params.shopDomain });
    if (!req.store) return res.status(404).json({ error: 'Store not found' });
    return next();
  };
  return {
    requireAuth: (req, _res, next) => next(),
    requireStoreOwner: owner,
    requireStoreOwnerAnyPlan: owner,
    requireNotSuspended: (_req, _res, next) => next(),
  };
});
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOrder = require('../models/CodOrder');
const CodOtp = require('../models/CodOtp');
const CodOtpSettings = require('../models/CodOtpSettings');
const SavedAddress = require('../models/SavedAddress');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const { encryptSecret } = require('../utils/appCredentials');
const cloud = require('../utils/whatsappCloud');
const T = require('../utils/whatsappTemplates');
const automation = require('../services/whatsappAutomation');
const otp = require('../utils/codOtp');

const SHOP = 'otp-wa-shop.myshopify.com';
const WABA = '1920206902685580';
const PNID = '1469284262945449';
const TOKEN = 'EAAG-test-token-that-is-long-enough-1234567890';
const PHONE = '9825031847';
const E164 = '+919825031847';

let mongod;
let server;
let base;
const realFetch = global.fetch;
let sms = [];

const store = (tier = 'starter') => Store.create({ shopDomain: SHOP, accessToken: 't', plan: 'pro', planTier: tier, currencyCode: 'INR', shopName: 'Demo Store' });
const turnOn = (over = {}) => CodOtpSettings.create({ shopDomain: SHOP, enabled: true, mode: 'all', above: 500, ...over });
const connect = (over = {}) => WhatsAppAccount.create({
  shopDomain: SHOP, wabaId: WABA, phoneNumberId: PNID, accessTokenEnc: encryptSecret(TOKEN), status: 'connected', ...over,
});
const otpTemplate = (status = 'APPROVED') => WhatsAppTemplate.create({
  shopDomain: SHOP, key: 'cod_otp', name: 'srb_cod_otp_v1', language: 'en_US', category: 'AUTHENTICATION', status, metaTemplateId: 'tpl-otp-1',
});
/** OTP on, Starter plan, WhatsApp connected, OTP template approved; MSG91 not set (like production today). */
async function readyStore() {
  await store();
  await turnOn();
  await connect();
  await otpTemplate();
}

async function req(method, path, body) {
  const q = path.startsWith('/apps/') ? `?${new URLSearchParams({ shop: SHOP, signature: 'valid' })}` : '';
  const r = await realFetch(`${base}${path}${q}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch (_) { json = { text }; }
  return { status: r.status, body: json };
}
const send = (phone = PHONE) => req('POST', '/apps/cartncodform/otp/send', { phone });
const verify = (code, phone = PHONE) => req('POST', '/apps/cartncodform/otp/verify', { phone, code });
const sentCode = () => {
  const call = cloud.sendTemplate.mock.calls[cloud.sendTemplate.mock.calls.length - 1][0];
  return call.components[0].parameters[0].text;
};
async function waitFor(check, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 25));
  }
}

beforeAll(async () => {
  // mongod gets 60 s to start (default 10 s): a slow start on a busy machine failed the whole file.
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store, CodOrder, CodOtp, CodOtpSettings, SavedAddress, WhatsAppAccount, WhatsAppTemplate, WhatsAppMessage, WhatsAppOptOut].map((m) => m.init()));
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  app.use('/api/cod-otp', require('../routes/codOtp'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  global.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  delete process.env.MSG91_AUTH_KEY;
  delete process.env.MSG91_OTP_TEMPLATE_ID;
  otp._ipHits.clear();
  sms = [];
  global.fetch = jest.fn(async (url, opts) => {
    if (String(url).startsWith('https://control.msg91.com/')) {
      sms.push(JSON.parse(opts.body).recipients[0]);
      return { ok: true, status: 200, json: async () => ({ type: 'success' }) };
    }
    return realFetch(url, opts);
  });
  cloud.sendTemplate.mockResolvedValue({ wamid: 'wamid.OTP1' });
  cloud.createTemplate.mockResolvedValue({ id: 'tpl-otp-1', status: 'APPROVED', category: 'AUTHENTICATION' });
  cloud.getTemplatesByName.mockResolvedValue([]);
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
});
afterEach(() => jest.restoreAllMocks());

describe('the OTP template', () => {
  it('is an AUTHENTICATION template with a copy-code button, kept off the settings switches', () => {
    expect(T.createBody(T.COD_OTP)).toEqual({
      name: 'srb_cod_otp_v1',
      language: 'en_US',
      category: 'authentication',
      message_send_ttl_seconds: 600,
      components: [
        { type: 'body', add_security_recommendation: true },
        { type: 'footer', code_expiration_minutes: 10 },
        { type: 'buttons', buttons: [{ type: 'otp', otp_type: 'copy_code', text: 'Copy code' }] },
      ],
    });
    expect(Object.keys(T.TEMPLATES)).toEqual(['order_confirmation', 'abandoned_cart', 'order_shipped', 'order_arriving', 'order_delivered', 'offer_open', 'offer_reminder', 'offer_last']);
    expect(Object.keys(T.ALL_TEMPLATES)).toEqual(['order_confirmation', 'abandoned_cart', 'order_shipped', 'order_arriving', 'order_delivered', 'offer_open', 'offer_reminder', 'offer_last', 'order_confirmation_image', 'abandoned_cart_image', 'cod_otp']); // W7, 182: with photo
    // The other templates keep their own create body.
    expect(T.createBody(T.TEMPLATES.order_confirmation).category).toBe('UTILITY');
  });

  it('sends the code in the body and in the copy-code button', () => {
    expect(T.otpComponents('042817')).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: '042817' }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: '042817' }] },
    ]);
  });

  it('the settings screen summary still lists only the switch messages', async () => {
    await otpTemplate();
    expect(Object.keys(await automation.templateSummary(SHOP))).toEqual(['orderConfirmation', 'abandonedCart', 'orderShipped', 'orderArriving', 'orderDelivered']);
  });

  it("Meta's status webhook updates the OTP template", async () => {
    await connect();
    await otpTemplate('PENDING');
    const n = await automation.applyTemplateStatusEvent(WABA, {
      message_template_name: 'srb_cod_otp_v1', message_template_language: 'en_US', event: 'APPROVED', message_template_id: 'tpl-otp-1',
    });
    expect(n).toBe(1);
    expect((await WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'cod_otp' }).lean()).status).toBe('APPROVED');
  });
});

describe('creating the template in the seller WABA', () => {
  it('switching OTP on with WhatsApp connected creates it', async () => {
    await store();
    await connect();
    const r = await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all' });
    expect(r.status).toBe(200);
    expect(cloud.createTemplate).toHaveBeenCalledTimes(1);
    const arg = cloud.createTemplate.mock.calls[0][0];
    expect(arg).toMatchObject({ wabaId: WABA, accessToken: TOKEN });
    expect(arg.body).toEqual(T.createBody(T.COD_OTP));
    const row = await WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'cod_otp' }).lean();
    expect(row).toMatchObject({ name: 'srb_cod_otp_v1', language: 'en_US', status: 'APPROVED', metaTemplateId: 'tpl-otp-1' });
  });

  it('is not created without WhatsApp, with OTP off, or again once it exists', async () => {
    await store();
    expect((await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all' })).status).toBe(200);
    expect(cloud.createTemplate).not.toHaveBeenCalled();
    await connect();
    expect((await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: false, mode: 'all' })).status).toBe(200);
    expect(cloud.createTemplate).not.toHaveBeenCalled();
    await otpTemplate('PENDING');
    expect((await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all' })).status).toBe(200);
    expect(cloud.createTemplate).not.toHaveBeenCalled();
  });

  it('adopts the copy Meta already has when the name is taken', async () => {
    await store();
    await connect();
    cloud.createTemplate.mockRejectedValue(new cloud.WhatsAppApiError(100, 'Template name already exists'));
    cloud.getTemplatesByName.mockResolvedValue([{ id: 'meta-9', name: 'srb_cod_otp_v1', language: 'en_US', status: 'APPROVED', category: 'AUTHENTICATION' }]);
    expect((await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all' })).status).toBe(200);
    expect(await WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'cod_otp' }).lean()).toMatchObject({ status: 'APPROVED', metaTemplateId: 'meta-9' });
  });

  it('a Meta error never fails the settings save; the row says CREATE_FAILED', async () => {
    await store();
    await connect();
    cloud.createTemplate.mockRejectedValue(new cloud.WhatsAppApiError(200, 'Permissions error'));
    const r = await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all' });
    expect(r.status).toBe(200);
    expect(r.body.settings.enabled).toBe(true);
    expect((await WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'cod_otp' }).lean()).status).toBe('CREATE_FAILED');
  });

  it('opening the OTP settings creates it for a store that switched OTP on earlier', async () => {
    await store();
    await turnOn();
    await connect();
    expect((await req('GET', `/api/cod-otp/${SHOP}`)).status).toBe(200);
    const row = await waitFor(() => WhatsAppTemplate.findOne({ shopDomain: SHOP, key: 'cod_otp' }).lean());
    expect(row).toMatchObject({ status: 'APPROVED' });
    expect(cloud.createTemplate).toHaveBeenCalledTimes(1);
  });

  it('ensureOtpTemplate never throws', async () => {
    jest.spyOn(CodOtpSettings, 'findOne').mockImplementation(() => { throw new Error('db down'); });
    await expect(otp.ensureOtpTemplate(SHOP)).resolves.toBeNull();
  });
});

describe('the admin screen data (W6c)', () => {
  it('GET reports the channel, the sending number and the OTP message status', async () => {
    await readyStore();
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { displayPhoneNumber: '+91 98250 31847' });
    const r = await req('GET', `/api/cod-otp/${SHOP}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      channel: 'whatsapp',
      whatsapp: { connected: true, number: '+91 98250 31847', template: 'APPROVED', reason: null },
      settings: { enabled: true, mode: 'all' },
      smsReady: false,
    });
  });

  it('GET waits for the first create so the screen shows Meta\'s answer', async () => {
    await store();
    await turnOn();
    await connect();
    cloud.createTemplate.mockResolvedValue({ id: 'tpl-otp-2', status: 'PENDING', category: 'AUTHENTICATION' });
    const r = await req('GET', `/api/cod-otp/${SHOP}`);
    expect(r.body.whatsapp).toMatchObject({ connected: true, template: 'PENDING' });
    expect(r.body.channel).toBeNull(); // not approved yet: the form asks no code
  });

  it('not connected: connected false, NOT_CREATED, no channel', async () => {
    await store();
    await turnOn();
    const r = await req('GET', `/api/cod-otp/${SHOP}`);
    expect(r.body).toMatchObject({ channel: null, whatsapp: { connected: false, number: null, template: 'NOT_CREATED' } });
  });

  it('a create error shows with its reason, and PUT tries again', async () => {
    await store();
    await turnOn();
    await connect();
    cloud.createTemplate.mockRejectedValueOnce(new cloud.WhatsAppApiError(200, 'Permissions error'));
    const first = await req('GET', `/api/cod-otp/${SHOP}`);
    expect(first.body.whatsapp.template).toBe('CREATE_FAILED');
    expect(first.body.whatsapp.reason).toBeTruthy();
    const again = await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: true, mode: 'all' });
    expect(again.body).toMatchObject({ channel: 'whatsapp', whatsapp: { template: 'APPROVED' } });
  });

  it('W6f: Meta refused the code message but the number is known: the shopper sends it, switched on or off', async () => {
    await store();
    await turnOn();
    await connect();
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { displayPhoneNumber: '+91 98250 31847' });
    cloud.createTemplate.mockRejectedValue(new cloud.WhatsAppApiError(200, 'Permissions error'));
    const on = await req('GET', `/api/cod-otp/${SHOP}`);
    expect(on.body).toMatchObject({ available: true, channel: 'whatsapp_in', way: 'whatsapp_in', whatsapp: { template: 'CREATE_FAILED', number: '+91 98250 31847' } });
    const off = await req('PUT', `/api/cod-otp/${SHOP}`, { enabled: false, mode: 'all' });
    expect(off.body).toMatchObject({ available: true, channel: null, way: 'whatsapp_in', settings: { enabled: false } }); // still connected
    await WhatsAppTemplate.updateOne({ shopDomain: SHOP, key: 'cod_otp' }, { status: 'APPROVED' }); // Meta approves it later
    const later = await req('GET', `/api/cod-otp/${SHOP}`);
    expect(later.body).toMatchObject({ channel: null, way: 'whatsapp' });
  });

  it('W6f: no way to send a code: way is null; no plan quota: null too', async () => {
    await store();
    await turnOn();
    expect((await req('GET', `/api/cod-otp/${SHOP}`)).body.way).toBeNull();
    await connect();
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { displayPhoneNumber: '+91 98250 31847' });
    await Store.updateOne({ shopDomain: SHOP }, { plan: 'free', planTier: 'free' });
    const free = await req('GET', `/api/cod-otp/${SHOP}`);
    expect(free.body).toMatchObject({ allowed: false, way: null, channel: null });
  });
});

describe('which channel the form uses', () => {
  it('WhatsApp when connected and the template is approved, with no SMS set up', async () => {
    await readyStore();
    expect(await otp.formBoot(SHOP)).toEqual({ mode: 'all', above: 0, channel: 'whatsapp' });
    const page = await req('GET', '/apps/cartncodform/cod-form');
    expect(page.status).toBe(200);
    expect(page.body.text).toContain('"channel":"whatsapp"');
  });

  it('no OTP while the template is not approved, or when WhatsApp is disconnected (no SMS)', async () => {
    await store();
    await turnOn();
    await connect();
    await otpTemplate('PENDING');
    expect(await otp.formBoot(SHOP)).toBeNull();
    await WhatsAppTemplate.updateOne({ shopDomain: SHOP, key: 'cod_otp' }, { status: 'APPROVED' });
    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { status: 'disconnected' });
    expect(await otp.formBoot(SHOP)).toBeNull();
  });

  it('SMS when MSG91 is set up and WhatsApp is not ready', async () => {
    process.env.MSG91_AUTH_KEY = 'msg91-test';
    process.env.MSG91_OTP_TEMPLATE_ID = 'tpl-1';
    await store();
    await turnOn();
    await connect();
    await otpTemplate('PENDING');
    expect(await otp.formBoot(SHOP)).toEqual({ mode: 'all', above: 0, channel: 'sms' });
  });

  it('phase 178: SMS first even with the WhatsApp code approved; WhatsApp once the month\'s SMS are used up', async () => {
    process.env.MSG91_AUTH_KEY = 'msg91-test';
    process.env.MSG91_OTP_TEMPLATE_ID = 'tpl-1';
    await readyStore();
    expect((await otp.formBoot(SHOP)).channel).toBe('sms');
    expect((await req('GET', `/api/cod-otp/${SHOP}`)).body).toMatchObject({ channel: 'sms', way: 'sms', smsReady: true, whatsapp: { connected: true } });
    await CodOtpSettings.updateOne({ shopDomain: SHOP }, { usageMonth: otp.monthKey(), usageSent: 300 });
    expect((await otp.formBoot(SHOP)).channel).toBe('whatsapp');
  });

  it('the seller switch and an OTP plan are still needed; the SMS month quota does not stop WhatsApp', async () => {
    await readyStore();
    await CodOtpSettings.updateOne({ shopDomain: SHOP }, { usageMonth: otp.monthKey(), usageSent: 300 });
    expect((await otp.formBoot(SHOP)).channel).toBe('whatsapp');
    await Store.updateOne({ shopDomain: SHOP }, { planTier: 'free' });
    expect(await otp.formBoot(SHOP)).toBeNull();
    await Store.updateOne({ shopDomain: SHOP }, { planTier: 'starter' });
    await CodOtpSettings.updateOne({ shopDomain: SHOP }, { enabled: false });
    expect(await otp.formBoot(SHOP)).toBeNull();
  });
});

describe('sending and checking the code on WhatsApp', () => {
  it('sends from the seller number, uses no SMS quota, and a correct code verifies the order', async () => {
    await readyStore();
    const r = await send();
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, resendIn: 30, channel: 'whatsapp' });
    expect(cloud.sendTemplate).toHaveBeenCalledTimes(1);
    const call = cloud.sendTemplate.mock.calls[0][0];
    expect(call).toMatchObject({ phoneNumberId: PNID, accessToken: TOKEN, to: E164, name: 'srb_cod_otp_v1', language: 'en_US' });
    const code = sentCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(call.components).toEqual(T.otpComponents(code));
    expect(sms).toHaveLength(0);
    expect((await CodOtpSettings.findOne({ shopDomain: SHOP }).lean()).usageSent || 0).toBe(0);

    const row = await CodOtp.findOne({ shopDomain: SHOP }).lean();
    expect(row.channel).toBe('whatsapp');
    expect(JSON.stringify(row)).not.toContain(code);
    const msg = await WhatsAppMessage.findOne({ shopDomain: SHOP }).lean();
    expect(msg).toMatchObject({ kind: 'cod_otp', templateName: 'srb_cod_otp_v1', status: 'sent', wamid: 'wamid.OTP1' });
    expect(JSON.stringify(msg)).not.toContain(code);

    const wrong = await verify(code === '000000' ? '111111' : '000000');
    expect(wrong.body).toMatchObject({ ok: false, code: 'WRONG', error: 'Wrong code. Please check WhatsApp and try again.' });
    const ok = await verify(code);
    expect(ok.status).toBe(200);
    expect(ok.body.ok).toBe(true);
    expect(await otp.phoneVerifiedFor({ shopDomain: SHOP, phone: PHONE, token: ok.body.token })).toBe(true);
  });

  it("today's limits stay: one code per 30 s per number", async () => {
    await readyStore();
    expect((await send()).status).toBe(200);
    const again = await send();
    expect(again.status).toBe(429);
    expect(again.body.code).toBe('TOO_SOON');
    expect(cloud.sendTemplate).toHaveBeenCalledTimes(1);
  });

  it('a number that replied STOP gets no code; the form can go on without it', async () => {
    await readyStore();
    await WhatsAppOptOut.create({ shopDomain: SHOP, phone: E164, source: 'reply_stop' });
    const r = await send();
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ ok: false, code: 'SEND_FAILED', channel: 'whatsapp' });
    expect(cloud.sendTemplate).not.toHaveBeenCalled();
    expect(await CodOtp.countDocuments({ shopDomain: SHOP })).toBe(0);
  });

  it('a Meta error removes the code and says so', async () => {
    await readyStore();
    cloud.sendTemplate.mockRejectedValue(new cloud.WhatsAppApiError(131026, 'Message undeliverable'));
    const r = await send();
    expect(r.body).toMatchObject({ ok: false, code: 'SEND_FAILED', error: 'We could not send the code on WhatsApp. You can place your order without it.' });
    expect(await CodOtp.countDocuments({ shopDomain: SHOP })).toBe(0);
    expect(await WhatsAppMessage.findOne({ shopDomain: SHOP, kind: 'cod_otp' }).lean()).toMatchObject({ status: 'failed', errorCode: 131026 });
  });

  it(`stops at ${otp.WA_DAY_LIMIT} WhatsApp codes per store in 24 hours`, async () => {
    await readyStore();
    const now = Date.now();
    const row = (i, ageMs) => ({
      shopDomain: SHOP, phone: `+9198${String(i).padStart(8, '0')}`, channel: 'whatsapp', codeHash: 'x',
      expiresAt: new Date(now + 60000), createdAt: new Date(now - ageMs),
    });
    await CodOtp.insertMany([
      ...Array.from({ length: otp.WA_DAY_LIMIT - 1 }, (_, i) => row(i, 60 * 60 * 1000)),
      row(9999, 25 * 60 * 60 * 1000), // older than a day: does not count
    ]);
    expect((await send()).status).toBe(200);
    const capped = await send('9825031848');
    expect(capped.status).toBe(429);
    expect(capped.body).toMatchObject({ ok: false, code: 'TOO_MANY', channel: 'whatsapp' });
    expect(cloud.sendTemplate).toHaveBeenCalledTimes(1);
  });

  it('an order without the code is marked phone not verified when OTP was due', async () => {
    await readyStore();
    expect(await otp.otpDue(SHOP, 999)).toBe(true);
    expect(await otp.phoneVerifiedFor({ shopDomain: SHOP, phone: PHONE, token: null })).toBe(false);
  });
});
