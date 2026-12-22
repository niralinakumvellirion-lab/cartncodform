'use strict';

/**
 * Phase W6d — COD form OTP where the shopper sends the code to the store's WhatsApp (utils/codOtp.js
 * startInbound / inboundStatus / matchInbound, POST /otp/start + /otp/status, the Meta webhook).
 * Real in-memory MongoDB; the webhook is driven through its event handler (its signature is tested in
 * whatsappWebhook.test.js). Nothing is sent to Meta.
 */

process.env.APP_CREDENTIALS_KEY = 'd'.repeat(64);
process.env.SHOPIFY_API_SECRET = 'otp-inbound-secret';

jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({
  ...jest.requireActual('../utils/shopify'),
  verifyProxySignature: (q) => q && q.signature === 'valid',
  refreshAccessTokenIfNeeded: jest.fn(async () => 'offline-tok'),
  fetchShopInfo: jest.fn(async () => ({ currencyCode: null })),
}));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn(async () => null) }));
jest.mock('../utils/email', () => ({ ...jest.requireActual('../utils/email'), sendNewCodOrderEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn() }));

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const CodOtp = require('../models/CodOtp');
const CodOtpInbox = require('../models/CodOtpInbox');
const CodOtpSettings = require('../models/CodOtpSettings');
const SavedAddress = require('../models/SavedAddress');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const { encryptSecret } = require('../utils/appCredentials');
const otp = require('../utils/codOtp');
const webhook = require('../routes/whatsappWebhook');

const SHOP = 'otp-in-shop.myshopify.com';
const OTHER_SHOP = 'other-in-shop.myshopify.com';
const PNID = '1469284262945449';
const OTHER_PNID = '1469284262945450';
const PHONE = '9825031847'; // test fixture
const E164 = '+919825031847';
const WA_ID = '919825031847';

let mongod;
let server;
let base;
let logSpy;
let warnSpy;
let msgSeq = 0;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  await mongoose.connect(mongod.getUri());
  await Promise.all([Store, CodOtp, CodOtpInbox, CodOtpSettings, SavedAddress, WhatsAppAccount, WhatsAppOptOut].map((m) => m.init()));
  const app = express();
  app.use(express.json());
  app.use('/apps/cartncodform', require('../routes/proxy'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  otp._ipHits.clear();
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

/** OTP on (all COD orders), Starter plan, WhatsApp connected; no OTP template (Meta refuses it today). */
async function readyStore(shopDomain = SHOP, pnid = PNID) {
  await Store.create({ shopDomain, accessToken: 't', plan: 'pro', planTier: 'starter', currencyCode: 'INR' });
  await CodOtpSettings.create({ shopDomain, enabled: true, mode: 'all', above: 500 });
  await WhatsAppAccount.create({
    shopDomain, wabaId: '1920206902685580', phoneNumberId: pnid, displayPhoneNumber: '+91 98250 31800',
    accessTokenEnc: encryptSecret('EAAG-test-token-1234567890'), status: 'connected',
  });
}

async function post(path, body) {
  const q = new URLSearchParams({ shop: SHOP, signature: 'valid' });
  const r = await fetch(`${base}/apps/cartncodform${path}?${q}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  return { status: r.status, body: await r.json() };
}

/** Meta's webhook: one text message to the store's number. `from: null` = Meta left the number out. */
async function inbound(text, { from = WA_ID, pnid = PNID, id, ts } = {}) {
  msgSeq += 1;
  const m = { id: id || `wamid.TEST${msgSeq}`, timestamp: String(ts || Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } };
  if (from) m.from = from;
  else m.from_user_id = 'IN.13491208655302741918';
  await webhook._handleEvent({
    object: 'whatsapp_business_account',
    entry: [{ id: '1920206902685580', changes: [{ field: 'messages', value: { metadata: { phone_number_id: pnid }, messages: [m] } }] }],
  });
}

const status = (ref) => post('/otp/status', { ref });
const allLogs = () => [...logSpy.mock.calls, ...warnSpy.mock.calls].map((c) => c.join(' ')).join('\n');

describe('starting a code (POST /otp/start)', () => {
  test('gives a wa.me link to the store number with the code typed in, and a secret ref', async () => {
    await readyStore();
    const r = await post('/otp/start', { phone: PHONE });
    expect(r.status).toBe(200);
    expect(r.body).toEqual(expect.objectContaining({ ok: true, channel: 'whatsapp_in', expiresIn: 600 }));
    expect(r.body.code).toMatch(/^\d{6}$/);
    expect(r.body.ref).toMatch(/^[0-9a-f]{48}$/);
    expect(r.body.text).toBe(`Verify my number: ${r.body.code}`);
    expect(r.body.waLink).toBe(`https://wa.me/919825031800?text=${encodeURIComponent(r.body.text)}`);
    const row = await CodOtp.findOne({ shopDomain: SHOP }).lean();
    expect(row).toEqual(expect.objectContaining({ channel: 'whatsapp_in', phone: E164, verifiedAt: null }));
    // Neither the code nor the ref is stored as is.
    expect(JSON.stringify(row)).not.toContain(r.body.code);
    expect(JSON.stringify(row)).not.toContain(r.body.ref);
    expect(allLogs()).not.toMatch(new RegExp(`${PHONE}|${r.body.code}`));
  });

  test('a bad number, OTP off, a plan without OTP, or no WhatsApp: no code', async () => {
    await readyStore();
    expect((await post('/otp/start', { phone: '12345' })).body.code).toBe('PHONE');

    await CodOtpSettings.updateOne({ shopDomain: SHOP }, { $set: { enabled: false } });
    expect((await post('/otp/start', { phone: PHONE })).body.code).toBe('OFF');
    await CodOtpSettings.updateOne({ shopDomain: SHOP }, { $set: { enabled: true } });

    await Store.updateOne({ shopDomain: SHOP }, { $set: { plan: 'free', planTier: 'free' } });
    expect((await post('/otp/start', { phone: PHONE })).body.code).toBe('OFF');
    await Store.updateOne({ shopDomain: SHOP }, { $set: { plan: 'pro', planTier: 'starter' } });

    await WhatsAppAccount.updateOne({ shopDomain: SHOP }, { $set: { status: 'in_review' } });
    const r = await post('/otp/start', { phone: PHONE });
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('OFF');
    expect(await CodOtp.countDocuments()).toBe(0);
  });

  test('needs a signed request', async () => {
    const r = await fetch(`${base}/apps/cartncodform/otp/start?shop=${SHOP}&signature=bad`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: PHONE }),
    });
    expect(r.status).toBe(403);
  });

  test('no 30 s wait (W6f: nothing is sent, a reloaded form gets a new code); 5 an hour per phone', async () => {
    await readyStore();
    const t0 = Date.now();
    const first = await otp.startInbound({ shopDomain: SHOP, phone: PHONE, ip: '1.1.1.1', now: new Date(t0) });
    const soon = await otp.startInbound({ shopDomain: SHOP, phone: PHONE, ip: '1.1.1.1', now: new Date(t0 + 5000) });
    expect(first.ok && soon.ok).toBe(true);
    expect(soon.ref).not.toBe(first.ref);
    expect(soon.code).not.toBe(first.code);
    for (let i = 2; i < 5; i += 1) {
      expect((await otp.startInbound({ shopDomain: SHOP, phone: PHONE, ip: `2.2.2.${i}`, now: new Date(t0 + i * 1000) })).ok).toBe(true);
    }
    const sixth = await otp.startInbound({ shopDomain: SHOP, phone: PHONE, ip: '3.3.3.3', now: new Date(t0 + 6000) });
    expect(sixth.code).toBe('TOO_MANY');
    // Both open codes still work for their own form.
    await otp.matchInbound({ shopDomain: SHOP, from: E164, text: first.text, msgId: 'wamid.FIRST', now: new Date(t0 + 7000) });
    expect((await otp.inboundStatus({ shopDomain: SHOP, ref: first.ref, now: new Date(t0 + 8000) })).state).toBe('verified');
    expect((await otp.inboundStatus({ shopDomain: SHOP, ref: soon.ref, now: new Date(t0 + 8000) })).state).toBe('waiting');
  });

  test(`at most ${otp.IN_OPEN_LIMIT} open codes per store`, async () => {
    await readyStore();
    const now = new Date();
    await CodOtp.insertMany(Array.from({ length: otp.IN_OPEN_LIMIT }, (_, i) => ({
      shopDomain: SHOP, phone: `+9198250${String(i).padStart(5, '0')}`, channel: 'whatsapp_in', codeHash: `h${i}`, inKey: `k${i}`,
      expiresAt: new Date(now.getTime() + 600000), createdAt: new Date(now.getTime() - 120000),
    })));
    expect((await otp.startInbound({ shopDomain: SHOP, phone: PHONE, ip: '4.4.4.4', now })).code).toBe('TOO_MANY');
  });
});

describe('the shopper sends it (Meta webhook) and the form collects the token (POST /otp/status)', () => {
  test('from the typed number: verified, with a token the order accepts and the saved address', async () => {
    await readyStore();
    await SavedAddress.create({ shopDomain: SHOP, phone: E164, name: 'Asha', email: '', address: '12 Ring Road', city: 'Surat', pincode: '395007' });
    const start = (await post('/otp/start', { phone: PHONE })).body;
    expect((await status(start.ref)).body).toEqual({ ok: true, state: 'waiting' });

    await inbound(start.text);
    const done = (await status(start.ref)).body;
    expect(done).toEqual(expect.objectContaining({ ok: true, state: 'verified' }));
    expect(done.token).toMatch(/^[0-9a-f]{48}$/);
    expect(done.saved).toEqual(expect.objectContaining({ name: 'Asha', pincode: '395007' }));
    expect(await otp.phoneVerifiedFor({ shopDomain: SHOP, phone: PHONE, token: done.token })).toBe(true);
    expect(await otp.phoneVerifiedFor({ shopDomain: SHOP, phone: '9825031848', token: done.token })).toBe(false);
    // The message text is never logged.
    expect(allLogs()).not.toContain(start.code);
    expect(allLogs()).not.toContain(WA_ID);
  });

  test('a typed-over message still works when it keeps "verify" and the code', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    await inbound(`verify ${start.code} thanks`);
    expect((await status(start.ref)).body.state).toBe('verified');
  });

  test('from another number: other_number, the code stays open; the third one closes it', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    await inbound(start.text, { from: '919825031848' });
    expect((await status(start.ref)).body).toEqual({ ok: true, state: 'other_number' });
    await inbound(start.text, { from: WA_ID });
    expect((await status(start.ref)).body.state).toBe('verified');

    await CodOtp.deleteMany({});
    const again = await otp.startInbound({ shopDomain: SHOP, phone: PHONE, ip: '5.5.5.5' });
    for (let i = 0; i < otp.IN_MAX_MISMATCH; i += 1) await inbound(again.text, { from: `91982503185${i}` });
    expect((await status(again.ref)).body.state).toBe('expired');
    await inbound(again.text); // too late, even from the right number
    expect((await status(again.ref)).body.state).toBe('expired');
  });

  test('Meta leaves the number out (WhatsApp username): no_phone, never verified', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    await inbound(start.text, { from: null });
    const r = (await status(start.ref)).body;
    expect(r).toEqual({ ok: true, state: 'no_phone' });
    expect(r.token).toBeUndefined();
  });

  test('the same message delivered twice is counted once', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    await inbound(start.text, { from: '919825031848', id: 'wamid.SAME' });
    await inbound(start.text, { from: '919825031848', id: 'wamid.SAME' });
    expect((await CodOtp.findOne({ shopDomain: SHOP }).lean()).mismatches).toBe(1);
  });

  test('an expired code, a message from before the code, or another store\'s code does nothing', async () => {
    await readyStore();
    await readyStore(OTHER_SHOP, OTHER_PNID);
    const start = (await post('/otp/start', { phone: PHONE })).body;

    await inbound(start.text, { pnid: OTHER_PNID }); // sent to another store's number
    await inbound(start.text, { ts: Math.floor(Date.now() / 1000) - 3600 }); // an hour before the code
    expect((await status(start.ref)).body.state).toBe('waiting');

    await CodOtp.updateOne({ shopDomain: SHOP }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await inbound(start.text);
    expect((await status(start.ref)).body.state).toBe('expired');
  });

  test('ordinary messages are left alone: a pincode, a number without "verify", and STOP still works', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    await inbound(`my pincode is ${start.code}`);
    await inbound(start.code);
    expect((await status(start.ref)).body.state).toBe('waiting');
    await inbound('STOP');
    expect(await WhatsAppOptOut.exists({ shopDomain: SHOP, phone: E164 })).toBeTruthy();
  });

  test('a code message is not read as STOP, and a wrong or unknown ref learns nothing', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    await inbound(start.text);
    expect(await WhatsAppOptOut.countDocuments()).toBe(0);
    expect((await status('f'.repeat(48))).body).toEqual({ ok: true, state: 'expired' });
    expect((await status('not-a-ref')).body).toEqual({ ok: true, state: 'expired' });
  });

  test('the typed-code check (/otp/verify) never accepts a code the shopper is meant to send', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    const r = await post('/otp/verify', { phone: PHONE, code: start.code });
    expect(r.body.ok).toBe(false);
    expect(r.body.code).toBe('EXPIRED');
  });

  test('the form only learns of a token for an hour after the check', async () => {
    await readyStore();
    const start = (await post('/otp/start', { phone: PHONE })).body;
    await inbound(start.text);
    await CodOtp.updateOne({ shopDomain: SHOP }, { $set: { verifiedAt: new Date(Date.now() - 61 * 60 * 1000) } });
    expect((await status(start.ref)).body).toEqual({ ok: true, state: 'expired' });
  });
});

describe('W6g: the form makes the code, the tap ties it to the number', () => {
  const REF_A = 'c'.repeat(48);
  const REF_B = 'd'.repeat(48);
  const begin = (over = {}) => post('/otp/start', { phone: PHONE, code: '482913', ref: REF_A, ...over });

  test("the form's code and ref are used; the message verifies it", async () => {
    await readyStore();
    const r = await begin();
    expect(r.status).toBe(200);
    expect(r.body).toEqual(expect.objectContaining({
      ok: true, ref: REF_A, code: '482913', text: 'Verify my number: 482913',
      waLink: 'https://wa.me/919825031800?text=Verify%20my%20number%3A%20482913',
    }));
    await inbound('Verify my number: 482913');
    expect((await status(REF_A)).body.state).toBe('verified');
  });

  test('the same start again (its answer was lost): the same row, counted once; another number or code with that ref is refused', async () => {
    await readyStore();
    const one = (await begin()).body;
    const two = (await begin()).body;
    expect(two).toEqual(expect.objectContaining({ ok: true, ref: REF_A, code: '482913', waLink: one.waLink }));
    expect(await CodOtp.countDocuments({ shopDomain: SHOP })).toBe(1); // the hourly limit counts rows: once
    const other = await begin({ phone: '9825031848' });
    expect(other.status).toBe(429);
    expect(other.body).toEqual(expect.objectContaining({ ok: false, code: 'REF' }));
    expect((await begin({ code: '111111' })).body.code).toBe('REF');
    await inbound('Verify my number: 482913');
    expect((await status(REF_A)).body.state).toBe('verified');
    expect((await begin()).body.ok).toBe(true); // asked again after the check: still the same row, no error
  });

  test('two starts with one ref at the same moment leave one row', async () => {
    await readyStore();
    const [a, b] = await Promise.all([begin(), begin()]);
    expect(a.body.ok && b.body.ok).toBe(true);
    expect(a.body.code).toBe('482913');
    expect(b.body.code).toBe('482913');
    expect(await CodOtp.countDocuments({ shopDomain: SHOP })).toBe(1);
  });

  test('a code already open for another number: the server picks another and returns its link', async () => {
    await readyStore();
    await begin({ phone: '9825031848', ref: REF_B });
    const r = (await begin()).body;
    expect(r.ok).toBe(true);
    expect(r.code).toMatch(/^[0-9]{6}$/);
    expect(r.code).not.toBe('482913');
    expect(r.waLink).toContain(encodeURIComponent(`Verify my number: ${r.code}`));
  });

  test('a message that comes before the start is held, and counts once the start lands', async () => {
    await readyStore();
    await inbound('Verify my number: 482913'); // WhatsApp was faster than the form's request
    expect(await CodOtpInbox.countDocuments({ shopDomain: SHOP })).toBe(1);
    expect(await CodOtp.countDocuments({ shopDomain: SHOP })).toBe(0);
    await begin();
    const s = (await status(REF_A)).body;
    expect(s.state).toBe('verified');
    expect(await otp.phoneVerifiedFor({ shopDomain: SHOP, phone: PHONE, token: s.token })).toBe(true);
    expect(await CodOtpInbox.countDocuments({ shopDomain: SHOP })).toBe(0);
    expect(allLogs()).not.toContain(WA_ID);
  });

  test("a held message from another number never verifies it; a held one without a number says no_phone", async () => {
    await readyStore();
    await inbound('Verify my number: 482913', { from: '919825031848' });
    await begin();
    expect((await status(REF_A)).body.state).toBe('waiting'); // only the typed number counts
    expect(await CodOtpInbox.countDocuments({ shopDomain: SHOP })).toBe(0);

    await inbound('Verify my number: 111111', { from: null });
    await begin({ code: '111111', ref: REF_B, phone: '9825031849' });
    expect((await status(REF_B)).body.state).toBe('no_phone');
  });

  test('held: once per message, not past 15 minutes, and at most IN_HOLD_LIMIT per store', async () => {
    await readyStore();
    const old = Math.floor(Date.now() / 1000) - 20 * 60;
    await inbound('Verify my number: 482913', { ts: old }); // sent 20 min ago
    await begin();
    expect((await status(REF_A)).body.state).toBe('waiting');

    await inbound('Verify my number: 111111', { id: 'wamid.SAME' });
    await inbound('Verify my number: 111111', { id: 'wamid.SAME' }); // Meta delivers it twice
    expect(await CodOtpInbox.countDocuments({ shopDomain: SHOP })).toBe(1);

    await CodOtpInbox.deleteMany({});
    await CodOtpInbox.insertMany(Array.from({ length: otp.IN_HOLD_LIMIT }, (_, i) => ({
      shopDomain: SHOP, inKey: `k${i}`, from: null, msgId: `wamid.FILL${i}`, at: new Date(),
    })));
    await inbound('Verify my number: 222222');
    expect(await CodOtpInbox.countDocuments({ shopDomain: SHOP })).toBe(otp.IN_HOLD_LIMIT);
  });

  test('a message Meta delivers late (sent up to 15 min before the start) still counts', async () => {
    await readyStore();
    await begin();
    await inbound('Verify my number: 482913', { ts: Math.floor(Date.now() / 1000) - 10 * 60 });
    expect((await status(REF_A)).body.state).toBe('verified');
  });

  test("the limits count taps, not form opens: the hourly limit still applies to the form's codes", async () => {
    await readyStore();
    for (let i = 0; i < 5; i += 1) {
      const r = await post('/otp/start', { phone: PHONE, code: String(100000 + i), ref: String(i).repeat(48) });
      expect(r.body.ok).toBe(true);
    }
    const sixth = await post('/otp/start', { phone: PHONE, code: '200000', ref: 'e'.repeat(48) });
    expect(sixth.body.code).toBe('TOO_MANY');
  });
});
