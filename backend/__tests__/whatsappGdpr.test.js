'use strict';

// GDPR coverage for the WhatsApp Cloud API models (phase W1).
jest.mock('../utils/shopify', () => ({ verifyWebhookHmac: jest.fn(() => true) }));
jest.mock('../utils/email', () => ({ sendAbandonedCartEmail: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn(), sendPushToCustomers: jest.fn() }));
jest.mock('../utils/productImage', () => ({ fetchProductImage: jest.fn() }));
jest.mock('../services/profileService', () => ({ upsertProfile: jest.fn() }));
jest.mock('../services/signalEngine', () => ({ computeSignalsForProfile: jest.fn() }));
jest.mock('../utils/subscriptionEvents', () => ({ recordSubscriptionEvent: jest.fn() }));

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const webhooks = require('../routes/webhooks');
const ComplianceRequest = require('../models/ComplianceRequest');
const Profile = require('../models/Profile');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppMessage = require('../models/WhatsAppMessage');
const WhatsAppOptOut = require('../models/WhatsAppOptOut');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const CodOtpInbox = require('../models/CodOtpInbox');

const SHOP = 'gdpr-wa.myshopify.com';
const A = '+919876543210';
const B = '+919811111111';
const OTHER = '+919822222222';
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
  jest.spyOn(console, 'log').mockImplementation(() => {});
  for (const phone of [A, B, OTHER]) {
    await WhatsAppMessage.create({ shopDomain: SHOP, phone, wamid: `wamid.${phone}`, status: 'sent' });
    await WhatsAppOptOut.create({ shopDomain: SHOP, phone });
  }
});

afterEach(() => jest.restoreAllMocks());

const redact = async (identifiers) => {
  const cr = await ComplianceRequest.create({ shopDomain: SHOP, topic: 'customers/redact', identifiers });
  await webhooks.runCustomersRedact(cr);
};

test('the WhatsApp models are wiped on shop/redact', () => {
  const names = webhooks.SHOP_REDACT_MODELS.map((M) => M.modelName);
  expect(names).toEqual(expect.arrayContaining(['WhatsAppAccount', 'WhatsAppMessage', 'WhatsAppOptOut', 'WhatsAppOutbox', 'WhatsAppTemplate']));
});

test("customers/redact deletes that shopper's queued WhatsApp messages (phase W3)", async () => {
  for (const [i, phone] of [A, B].entries()) {
    await WhatsAppOutbox.create({ shopDomain: SHOP, kind: 'order_confirmation', refId: `o${i}`, phone, vars: ['x'], sendAfter: new Date() });
  }
  await redact({ customerPhone: '98765 43210' });
  expect(await WhatsAppOutbox.exists({ shopDomain: SHOP, phone: A })).toBeNull();
  expect(await WhatsAppOutbox.exists({ shopDomain: SHOP, phone: B })).toBeTruthy();
});

test("customers/redact by phone deletes that shopper's WhatsApp log and opt-out only", async () => {
  await redact({ customerPhone: '98765 43210' });
  const left = (await WhatsAppMessage.find({ shopDomain: SHOP }).lean()).map((m) => m.phone).sort();
  expect(left).toEqual([B, OTHER].sort());
  expect(await WhatsAppOptOut.exists({ shopDomain: SHOP, phone: A })).toBeNull();
  expect(await WhatsAppOptOut.countDocuments({ shopDomain: SHOP })).toBe(2);
});

test("customers/redact deletes that shopper's held WhatsApp code messages; shop/redact all of them (phase W6g)", async () => {
  for (const [i, from] of [A, B, null].entries()) {
    await CodOtpInbox.create({ shopDomain: SHOP, inKey: `k${i}`, from, msgId: `wamid.H${i}`, at: new Date() });
  }
  await redact({ customerPhone: '98765 43210' });
  expect(await CodOtpInbox.exists({ shopDomain: SHOP, from: A })).toBeNull();
  expect(await CodOtpInbox.countDocuments({ shopDomain: SHOP })).toBe(2);
  expect(webhooks.SHOP_REDACT_MODELS.map((M) => M.modelName)).toContain('CodOtpInbox');
});

test("customers/redact by customer id finds the profile's WhatsApp number", async () => {
  await Profile.create({ shopDomain: SHOP, identifiers: { customerId: '42' }, channels: { whatsapp: { phone: B } } });
  await redact({ customerId: '42' });
  expect(await WhatsAppMessage.exists({ shopDomain: SHOP, phone: B })).toBeNull();
  expect(await WhatsAppOptOut.exists({ shopDomain: SHOP, phone: B })).toBeNull();
  expect(await WhatsAppMessage.exists({ shopDomain: SHOP, phone: A })).toBeTruthy();
});

test('shop/redact removes the connected account', async () => {
  await WhatsAppAccount.create({ shopDomain: SHOP, phoneNumberId: '1', accessTokenEnc: 'x.y.z', status: 'connected' });
  await Promise.all(webhooks.SHOP_REDACT_MODELS.map((M) => M.deleteMany({ shopDomain: SHOP })));
  expect(await WhatsAppAccount.countDocuments()).toBe(0);
  expect(await WhatsAppMessage.countDocuments()).toBe(0);
});

test("customers/redact also forgets which of that shopper's browsers opened a message link; shop/redact all (phase 195)", async () => {
  const LinkOpen = require('../models/LinkOpen');
  await Profile.create({ shopDomain: SHOP, identifiers: { phones: [A], sessionIds: ['s1', 's2'] } });
  for (const [i, sessionId] of ['s1', 's2', 's3'].entries()) await LinkOpen.create({ shopDomain: SHOP, key: `job:${i}`, sessionId });
  await redact({ customerPhone: A });
  expect((await LinkOpen.find({}).lean()).map((l) => l.sessionId)).toEqual(['s3']);
  expect(webhooks.SHOP_REDACT_MODELS.map((M) => M.modelName)).toContain('LinkOpen');
});
