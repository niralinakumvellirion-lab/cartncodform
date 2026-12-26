'use strict';

/**
 * Phase 195 — a customer who opens a message's link on another phone or browser is recognised there: the signed mark
 * (utils/visitLink), what an opened link says about the visitor (services/visitorLinks), and taking it back when the
 * browser turns out to be somebody else's (services/profileService). Real MongoDB.
 */
process.env.SHOPIFY_API_SECRET = 'visit-secret';

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const LinkOpen = require('../models/LinkOpen');
const Profile = require('../models/Profile');
const ScheduledJob = require('../models/ScheduledJob');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const visitLink = require('../utils/visitLink');
const orderLink = require('../utils/orderLink');
const { opened } = require('../services/visitorLinks');
const { upsertProfile } = require('../services/profileService');

const SHOP = 'visit-shop.myshopify.com';
const OTHER = 'other-shop.myshopify.com';
const DAY = 24 * 60 * 60 * 1000;
const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const oid = () => new mongoose.Types.ObjectId();

describe('the mark', () => {
  const profileId = String(oid());
  const messageId = String(oid());

  test('names one order, or one customer of one message, and nothing else', () => {
    expect(visitLink.verify(visitLink.sign({ shop: SHOP, orderId: 1042 }))).toEqual({ shop: SHOP, orderId: '1042' });
    expect(visitLink.verify(visitLink.sign({ shop: SHOP, profileId, messageId }))).toEqual({ shop: SHOP, profileId, messageId });
    [{ shop: SHOP }, { shop: SHOP, profileId }, { shop: 'evil.com/a', orderId: 1 }, { shop: SHOP, orderId: '1|2' }, {}].forEach((x) => expect(visitLink.sign(x)).toBeNull());
  });
  test('a changed or old one is refused, and so is the code that opens an order', () => {
    const code = visitLink.sign({ shop: SHOP, orderId: 1042 });
    const other = `${Buffer.from(`visit-shop|o|1043||${Math.floor(Date.now() / DAY)}`).toString('base64url')}.${code.split('.')[1]}`;
    [other, `${code}x`, '', null, [code], orderLink.sign({ shop: SHOP, orderId: 1042 })].forEach((c) => expect(visitLink.verify(c)).toBeNull());
    expect(orderLink.verify(code)).toBeNull(); // and never the other way round: it must not open the order
    expect(visitLink.verify(code, Date.now() + 30 * DAY)).not.toBeNull();
    expect(visitLink.verify(code, Date.now() + 32 * DAY)).toBeNull();
  });
  test('goes at the end of an address, before a #, and only on a full one', () => {
    const who = { shop: SHOP, orderId: 7 };
    const code = visitLink.sign(who);
    expect(visitLink.mark('https://a.in/p', who)).toBe(`https://a.in/p?ccf_me=${code}`);
    expect(visitLink.mark('https://a.in/p?x=1#top', who)).toBe(`https://a.in/p?x=1&ccf_me=${code}#top`);
    expect(visitLink.mark('https://a.in/p', { shop: SHOP })).toBe('https://a.in/p');
    ['', null, undefined, 'javascript:alert(1)', '/p'].forEach((u) => expect(visitLink.mark(u, who)).toBe(u));
  });
});

describe('an opened link', () => {
  let mongod;
  let customer;
  const at = (session) => Profile.findOne({ shopDomain: SHOP, 'identifiers.sessionIds': session }).lean();
  const visit = (session, extra = {}) => upsertProfile(SHOP, { sessionId: session, ...extra }, { lastSeenAt: new Date() });
  const message = (over = {}) => ScheduledJob.create({
    shopDomain: SHOP, profileId: customer._id, signalType: 'cart_abandon', channel: 'email', status: 'sent', runAt: new Date(), sentAt: new Date(), ...over,
  });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([LinkOpen.init(), Profile.init(), WhatsAppOutbox.init()]);
  }, 60000);
  afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
  let log;
  beforeEach(async () => {
    log = [jest.spyOn(console, 'log').mockImplementation(() => {}), jest.spyOn(console, 'error').mockImplementation(() => {})];
    await Promise.all([LinkOpen, Profile, ScheduledJob, WhatsAppOutbox].map((M) => M.deleteMany({})));
    customer = await upsertProfile(SHOP, { email: 'asha@x.in', phone: '+919825031847', sessionId: sid(1) });
  });
  afterEach(() => {
    const said = log.flatMap((l) => l.mock.calls.flat()).join(' ');
    expect(said).not.toMatch(/asha@|98250|00000000-0000/);
    jest.restoreAllMocks();
  });

  test('on another phone: that visit becomes part of the customer, with what they did there', async () => {
    await visit(sid(2), { cartToken: 'cart2' });
    const job = String((await message())._id);
    expect(await opened(SHOP, { sessionId: sid(2), job })).toBe('joined');
    const p = await at(sid(2));
    expect(String(p._id)).toBe(String(customer._id));
    expect(p.identifiers).toMatchObject({ sessionIds: [sid(1), sid(2)], linkSessions: [sid(2)], cartTokens: ['cart2'], emails: ['asha@x.in'] });
    expect(await Profile.countDocuments({ shopDomain: SHOP })).toBe(1);
    expect(await opened(SHOP, { sessionId: sid(2), job })).toBe('known');
  });

  test('also before the visit itself was saved', async () => {
    expect(await opened(SHOP, { sessionId: sid(2), job: String((await message({ channel: 'whatsapp' }))._id) })).toBe('joined');
    await visit(sid(2));
    expect(await Profile.countDocuments({ shopDomain: SHOP })).toBe(1);
  });

  test('sent on to a friend: only the first browser counts, also when that is the one we knew', async () => {
    const job = String((await message())._id);
    expect(await opened(SHOP, { sessionId: sid(1), job })).toBe('known');
    expect(await opened(SHOP, { sessionId: sid(3), job })).toBe('later');
    expect(await at(sid(3))).toBeNull();
  });

  test('a visitor we know by name stays who they are', async () => {
    await upsertProfile(SHOP, { email: 'ravi@x.in', sessionId: sid(4) });
    expect(await opened(SHOP, { sessionId: sid(4), job: String((await message())._id) })).toBe('someone');
    expect((await at(sid(4))).identifiers.emails).toEqual(['ravi@x.in']);
    expect(await Profile.countDocuments({ shopDomain: SHOP })).toBe(2);
  });

  test('the buttons of a WhatsApp order message, and a campaign email, name their own customer', async () => {
    await WhatsAppOutbox.create({ shopDomain: SHOP, kind: 'order_confirmation', refId: '555', phone: '+919825031847', sendAfter: new Date(), status: 'sent' });
    expect(await opened(SHOP, { sessionId: sid(2), me: visitLink.sign({ shop: SHOP, orderId: '555' }) })).toBe('joined');
    const messageId = String(oid());
    const me = visitLink.sign({ shop: SHOP, profileId: String(customer._id), messageId });
    // Its ccf_job is shared by everyone the campaign went to, so the mark decides.
    expect(await opened(SHOP, { sessionId: sid(5), job: messageId, me })).toBe('joined');
    expect((await at(sid(5))).identifiers.linkSessions).toEqual([sid(2), sid(5)]);
    expect((await LinkOpen.find({}).lean()).map((l) => l.key).sort()).toEqual([`mail:${messageId}:${customer._id}`, 'order:555']);
  });

  test('says nothing about anyone when it is not one customer of this store', async () => {
    const nameless = await upsertProfile(SHOP, { sessionId: sid(8) });
    const jobs = await Promise.all([
      message({ channel: 'push' }), message({ status: 'pending' }), message({ sentAt: new Date(Date.now() - 31 * DAY) }),
      message({ profileId: nameless._id }), message({ profileId: null }), message({ shopDomain: OTHER }),
    ]);
    const tries = [...jobs.map((j) => ({ job: String(j._id) })), { job: String(oid()) }, { job: { $ne: null } }, { job: 'x' }, {},
      { me: visitLink.sign({ shop: SHOP, orderId: '999' }) }, { me: visitLink.sign({ shop: OTHER, profileId: String(customer._id), messageId: String(oid()) }) }];
    for (const t of tries) expect(await opened(SHOP, { sessionId: sid(9), ...t })).toBe('nobody');
    for (const s of [null, '', 'abc', { $ne: null }]) expect(await opened(SHOP, { sessionId: s, job: String((await message())._id) })).toBe('nobody');
    expect(await opened(null)).toBe('nobody');
    expect(await LinkOpen.countDocuments({})).toBe(0);
  });

  describe('it was somebody else after all', () => {
    beforeEach(async () => {
      expect(await opened(SHOP, { sessionId: sid(2), job: String((await message())._id) })).toBe('joined');
      await visit(sid(2), { cartToken: 'cart2' });
    });

    test('another email or phone there takes the browser off the customer', async () => {
      await upsertProfile(SHOP, { email: 'ravi@x.in', sessionId: sid(2), cartToken: 'cart2' });
      const ravi = await at(sid(2));
      expect(ravi.identifiers).toMatchObject({ emails: ['ravi@x.in'], phones: [], cartTokens: ['cart2'] });
      const asha = await Profile.findById(customer._id).lean();
      expect(asha.identifiers).toMatchObject({ emails: ['asha@x.in'], phones: ['+919825031847'], sessionIds: [sid(1)], linkSessions: [], cartTokens: [] });
    });

    test('their own email or phone there settles it, a new one later is only added', async () => {
      await upsertProfile(SHOP, { phone: '9825031847', sessionId: sid(2) }, {}, { defaultCountry: 'IN' });
      expect((await at(sid(2))).identifiers.linkSessions).toEqual([]);
      await upsertProfile(SHOP, { email: 'asha.work@x.in', sessionId: sid(2) });
      expect(await Profile.countDocuments({ shopDomain: SHOP })).toBe(1);
      expect((await at(sid(2))).identifiers.emails).toEqual(['asha@x.in', 'asha.work@x.in']);
    });
  });

  test('the storefront asks at POST /visit, and the answer is always the same', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/attribution', require('../routes/attribution'));
    const server = app.listen(0);
    const post = async (body) => {
      const r = await fetch(`http://127.0.0.1:${server.address().port}/api/attribution/visit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return [r.status, await r.text()];
    };
    try {
      expect(await post({ shopDomain: SHOP, sessionId: sid(2), job: String((await message())._id) })).toEqual([204, '']);
      expect(await post({ shopDomain: SHOP, sessionId: sid(3), job: 'nothing' })).toEqual([204, '']);
      expect(await post({})).toEqual([204, '']);
      expect(String((await at(sid(2)))._id)).toBe(String(customer._id));
    } finally { server.close(); }
  });
});
