/**
 * Phase 186: offers after an order, from the order to the day the code is used, with a real database, the real
 * webhooks and the real poller. Shopify, Meta, the push service and the email service are stand-ins.
 */
process.env.SHOPIFY_API_SECRET = 'test-secret';
process.env.RESEND_API_KEY = 'test-key';
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');
delete process.env.LLM_API_KEY;

const mockSend = jest.fn();
jest.mock('resend', () => ({ Resend: jest.fn().mockImplementation(() => ({ emails: { send: mockSend } })) }));
jest.mock('../utils/pushNotification', () => ({ sendPushToCustomers: jest.fn(), sendPushToProfile: jest.fn(), sendPushToStore: jest.fn(), buildClickUrl: jest.fn() }));
jest.mock('../utils/productImage', () => ({
  ...jest.requireActual('../utils/productImage'),
  fetchProductImage: jest.fn().mockResolvedValue(null),
  fetchProductImageWithTimeout: jest.fn().mockResolvedValue('https://cdn.shopify.com/kurta.jpg'),
}));
jest.mock('../utils/timezone', () => ({ ...jest.requireActual('../utils/timezone'), isQuietNow: jest.fn(() => false) }));
jest.mock('../services/signalEngine', () => ({ runNightlySignals: jest.fn(), computeSignalsForProfile: jest.fn() }));
jest.mock('../services/hideCodCustomization', () => ({ ensureHideCod: jest.fn().mockResolvedValue('ready') }));
jest.mock('../utils/whatsappCloud', () => ({ ...jest.requireActual('../utils/whatsappCloud'), sendTemplate: jest.fn(), createTemplate: jest.fn(), getTemplatesByName: jest.fn(), uploadTemplateMedia: jest.fn() }));
const mockShopify = jest.fn();
jest.mock('../utils/shopifyGraphQL', () => ({ ...jest.requireActual('../utils/shopifyGraphQL'), shopifyGraphQL: (...a) => mockShopify(...a) }));

const crypto = require('crypto');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const AutomationConfig = require('../models/AutomationConfig');
const OfferGrant = require('../models/OfferGrant');
const OrderOffer = require('../models/OrderOffer');
const Profile = require('../models/Profile');
const PurchaseRecord = require('../models/PurchaseRecord');
const ScheduledJob = require('../models/ScheduledJob');
const Shipment = require('../models/Shipment');
const O = require('../utils/orderOffers');
const Store = require('../models/Store');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const { encryptSecret } = require('../utils/appCredentials');
const { sendPushToCustomers, sendPushToProfile } = require('../utils/pushNotification');
const { sendTemplate } = require('../utils/whatsappCloud');
const { ensureHideCod } = require('../services/hideCodCustomization');
const { processWhatsAppOutbox } = require('../services/whatsappAutomation');
const { noteOrder, processShipments } = require('../services/shippingUpdates');
const { codOrderMoney } = require('../services/codPricing');
const offers = require('../services/orderOffers');
const page = require('../services/offersPage');
const orderLink = require('../utils/orderLink');
const visitLink = require('../utils/visitLink');
const app = require('../server');

const tick = app._processScheduledJobs;

const SHOP = 'jaipur-threads.myshopify.com';
const PHONE = '+919825031847';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
let mongod;
let server;
let base;
let states; // what Shopify says about an order: { cancelledAt, displayFinancialStatus }
let refuse; // Shopify refuses the next discount

const token = async () => 'shpat_real';
const deps = { token, isQuietNow: () => false };
const created = () => mockShopify.mock.calls.filter((c) => /discountCode(Basic|FreeShipping)Create/.test(c[2])).map((c) => c[3].d);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Shipment.init(), WhatsAppOutbox.init(), ScheduledJob.init(), OfferGrant.init()]);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);
afterAll(async () => { await new Promise((ok) => server.close(ok)); await mongoose.disconnect(); await mongod.stop(); }, 60000);
beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  jest.clearAllMocks();
  page._internals.cache.clear();
  mockSend.mockResolvedValue({ data: { id: 'e1' }, error: null });
  sendPushToCustomers.mockResolvedValue({ success: true, sent: 1, tokensFound: 1 });
  sendPushToProfile.mockResolvedValue({ success: true, sent: 1, tokensFound: 1 });
  let n = 0;
  sendTemplate.mockImplementation(async () => ({ wamid: `wamid.${n += 1}` }));
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  states = {};
  refuse = 0;
  mockShopify.mockImplementation(async (shop, tok, query, vars) => {
    if (query.includes('CcfOfferOrder')) return { order: { cancelledAt: null, displayFinancialStatus: 'PENDING', ...(states[vars.id.split('/').pop()] || {}) } };
    if (query.includes('CcfOfferProducts')) return { nodes: vars.ids.map((id) => ({ legacyResourceId: id.split('/').pop(), title: `Product ${id.split('/').pop()}`, handle: 'a-product', status: 'ACTIVE', featuredMedia: null })) };
    const err = refuse > 0 ? [{ field: ['code'], message: 'Shopify is busy' }] : [];
    if (query.includes('BasicCreate')) { refuse -= 1; return { discountCodeBasicCreate: { codeDiscountNode: err.length ? null : { id: 'gid://shopify/DiscountCodeNode/1' }, userErrors: err } }; }
    if (query.includes('FreeShippingCreate')) return { discountCodeFreeShippingCreate: { codeDiscountNode: { id: 'gid://shopify/DiscountCodeNode/2' }, userErrors: [] } };
    if (query.includes('metafieldsSet')) return { metafieldsSet: { userErrors: [] } };
    if (query.includes('discountCodeDelete')) return { discountCodeDelete: { deletedCodeDiscountId: vars.id, userErrors: [] } };
    throw new Error(`unexpected: ${query.slice(0, 60)}`);
  });
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_real', shopName: 'Jaipur Threads', ownerEmail: 'delivered@resend.dev', currencyCode: 'INR', plan: 'pro', subscriptionStatus: 'active' });
  await AutomationConfig.create({ shopDomain: SHOP, enabled: true });
});
afterEach(() => jest.restoreAllMocks());

const KURTA = { kind: 'product', productId: '987654', title: 'Blue Cotton Kurta', handle: 'blue-cotton-kurta' };
const DUPATTA = { kind: 'product', productId: '55', title: 'Silk Dupatta', handle: 'silk-dupatta' };
const offer = (extra = {}) => OrderOffer.create({ shopDomain: SHOP, buy: { kind: 'any' }, give: { kind: 'amount', value: 200 }, target: { kind: 'next' }, opens: 'done', days: 10, enabled: true, ...extra });
const order = (id = 5001, extra = {}) => ({
  id, name: `#${id}`, email: 'delivered@resend.dev', currency: 'INR', total_price: '1299.00', financial_status: 'pending',
  payment_gateway_names: ['Cash on Delivery (COD)'], customer: { id: 77, first_name: 'Priya' },
  shipping_address: { first_name: 'Priya', phone: '9825031847', country_code: 'IN' },
  line_items: [{ product_id: 987654, title: 'Blue Cotton Kurta', quantity: 1, current_quantity: 1, price: '1299.00' }], discount_codes: [], ...extra,
});
const shopper = (extra = {}) => Profile.create({
  shopDomain: SHOP, identifiers: { customerId: '77', emails: ['delivered@resend.dev'], cartTokens: ['cart_1'] },
  channels: { push: { subscribed: true }, email: { address: 'delivered@resend.dev' }, whatsapp: { phone: PHONE, consentedAt: new Date() } }, ...extra,
});
const parcel = (displayStatus, extra = {}) => ({
  id: 'gid://shopify/Fulfillment/1', status: 'SUCCESS', displayStatus, createdAt: ago(MIN), deliveredAt: null, estimatedDeliveryAt: null,
  trackingInfo: [], events: { nodes: [] }, ...extra,
});
/** The parcel as Shopify has it now, then a look by the poller. */
async function moves(displayStatus, extra = {}, id = 5001) {
  await noteOrder(SHOP, order(id, { fulfillments: [{ id: 1, status: 'success', shipment_status: displayStatus, created_at: ago(MIN) }] }));
  await Shipment.updateMany({}, { nextCheckAt: new Date(Date.now() - 1000) });
  const node = { id: `gid://shopify/Order/${id}`, cancelledAt: null, requiresShipping: true, displayFulfillmentStatus: 'FULFILLED', fulfillments: [parcel(displayStatus, extra)] };
  await processShipments(new Date(), { graphql: async () => ({ data: { nodes: [node] }, errors: [] }), token, offers: { token } });
}
const arrives = (id) => moves('DELIVERED', { deliveredAt: ago(MIN) }, id);
const run = (now = new Date()) => offers.processOffers(now, deps);
const jobs = async () => (await ScheduledJob.find({ shopDomain: SHOP }).sort({ createdAt: 1 }).lean());
const grant = () => OfferGrant.findOne({ shopDomain: SHOP }).lean();
async function whatsapp(kinds = ['order_shipped', 'order_arriving', 'order_delivered', 'offer_open', 'offer_reminder', 'offer_last']) {
  await WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: '1920206902685580', phoneNumberId: '1469284262945449', accessTokenEnc: encryptSecret('EAAG-token-long-enough-12345'), status: 'connected',
    messages: { orderShipped: true, orderArriving: true, orderDelivered: true, offers: true },
  });
  await WhatsAppTemplate.create(kinds.map((key) => ({ shopDomain: SHOP, key, name: `srb_${key}_v1`, language: 'en', status: 'APPROVED', category: key.startsWith('offer') ? 'MARKETING' : 'UTILITY' })));
}
const sentTexts = () => sendTemplate.mock.calls.map(([a]) => JSON.stringify(a));
const proxied = (extra) => {
  const q = { shop: SHOP, timestamp: String(Math.floor(Date.now() / 1000)), path_prefix: '/apps/cartncodform', logged_in_customer_id: '', ...extra };
  const msg = Object.keys(q).sort().map((k) => `${k}=${q[k]}`).join('');
  return new URLSearchParams({ ...q, signature: crypto.createHmac('sha256', 'test-secret').update(msg).digest('hex') }).toString();
};

describe('from the order to the last day', () => {
  test('one message at every step, the code when it opens', async () => {
    await offer();
    await shopper();
    expect(await offers.start(SHOP, order())).toBe('new');
    await run();
    await tick();
    expect(sendPushToCustomers.mock.calls[0].slice(1, 4)).toEqual(['Your order is confirmed', '₹200 off your next order opens when it arrives.', expect.stringMatching(/\/apps\/cartncodform\/track\?k=/)]);

    await moves('IN_TRANSIT');
    await tick();
    expect(sendPushToCustomers.mock.calls[1].slice(1, 3)).toEqual(['Your order is on its way', '₹200 off your next order opens when it arrives.']);
    expect(created()).toHaveLength(0); // no code before it opens
    expect(await offers.cardFor(SHOP, 'gid://shopify/Order/5001')).toEqual({ open: false, big: '₹200 off', on: 'your next order', opens: 'Opens when this arrives' });

    await arrives();
    const g = await grant();
    expect(g).toMatchObject({ state: 'open', code: expect.stringMatching(/^PRIYA200-[A-Z2-9]{4}$/) });
    const [d] = created();
    expect(d).toMatchObject({ code: g.code, usageLimit: 1, appliesOncePerCustomer: true, customerGets: { value: { discountAmount: { amount: '200.00', appliesOnEachItem: false } }, items: { all: true } } });
    expect(d.endsAt).toBe(g.endsAt.toISOString());
    expect(Math.round((g.endsAt - Date.now()) / DAY)).toBeGreaterThanOrEqual(10);
    await tick();
    expect(sendPushToCustomers.mock.calls[2].slice(1, 4)).toEqual([
      'It’s here, and so is your offer', `Use ${g.code} for ₹200 off your next order by ${g.lastDay}.`, expect.stringMatching(/\/apps\/cartncodform\/offer\?k=/),
    ]);

    await run(new Date(+g.reminderAt - MIN));
    expect(await jobs()).toHaveLength(3); // not yet
    await run(new Date(+g.reminderAt + MIN));
    await run(new Date(+g.reminderAt + 2 * MIN));
    await run(new Date(+g.lastAt + MIN));
    await tick(); // the first of the two goes out, the other waits: two a day is the limit here
    expect((await jobs()).map((j) => j.signalType)).toEqual(['offer_placed', 'offer_shipped', 'offer_delivered', 'offer_reminder', 'offer_last']);
    expect(mockSend).not.toHaveBeenCalled(); // one way at a time

    await run(new Date(+g.endsAt + MIN));
    expect(await grant()).toMatchObject({ state: 'ended', phone: null, values: null });
    expect(mockShopify.mock.calls.some((c) => c[2].includes('discountCodeDelete'))).toBe(true);
  });

  test('on WhatsApp: the opening replaces the plain "delivered", the reminders are the offer’s own', async () => {
    await offer();
    await shopper();
    await whatsapp();
    await offers.start(SHOP, order());
    await moves('IN_TRANSIT');
    await arrives();
    await processWhatsAppOutbox();
    const rows = await WhatsAppOutbox.find().sort({ createdAt: 1 }).lean();
    expect(rows.map((r) => [r.kind, r.status, r.reason])).toEqual([['order_shipped', 'sent', null], ['offer_open', 'sent', null]]);
    const g = await grant();
    expect(sentTexts()[1]).toContain(g.code);
    expect(sentTexts()[1]).toContain('₹200 off your next order');
    expect((await jobs()).map((j) => j.signalType)).toEqual(['offer_shipped']); // no second message about the same thing
    await run(new Date(+g.reminderAt + MIN));
    await run(new Date(+g.lastAt + MIN));
    expect((await WhatsAppOutbox.find().sort({ createdAt: 1 }).lean()).map((r) => r.kind)).toEqual(['order_shipped', 'offer_open', 'offer_reminder', 'offer_last']);
    expect((await grant()).told.map((t) => t.way)).toEqual(['push', 'whatsapp', 'whatsapp', 'whatsapp']);
  });

  test('no courier update: it opens 7 days after shipping and never says "arrived"', async () => {
    await offer();
    await shopper();
    await offers.start(SHOP, order());
    await moves('IN_TRANSIT');
    await run(new Date(Date.now() + 6 * DAY));
    expect((await grant()).state).toBe('waiting');
    await run(new Date(Date.now() + 7 * DAY + HOUR));
    expect((await grant()).state).toBe('open');
    await ScheduledJob.updateMany({ signalType: 'offer_delivered' }, { runAt: new Date() }); // the poller has no other clock
    await tick();
    const said = sendPushToCustomers.mock.calls.pop();
    expect(said[1]).toBe('Your offer is waiting');
    // It does arrive later: the plain news, not the offer once more.
    await arrives();
    expect((await jobs()).map((j) => j.signalType).pop()).toBe('order_delivered');
  });

  test('opens right away, and by email when there are no notifications', async () => {
    await offer({ opens: 'now', days: 5, words: { placed: { email: { title: 'A gift, {Customer name}', body: '{Offer}: {Code}\n\nThanks' } } } });
    await shopper({ channels: { email: { address: 'delivered@resend.dev' } } });
    await offers.start(SHOP, order());
    await run();
    await tick();
    const mail = mockSend.mock.calls[0][0];
    const { code } = await grant();
    expect(mail.subject).toBe('A gift, Priya');
    expect(mail.html).toContain(`₹200 off your next order: ${code}`);
    expect(mail.html).toContain('Use my offer');
    expect(mail.html).toContain(`${SHOP}/apps/cartncodform/offer?k=`);
  });

  test('a step switched off, a stopped offer, a refused code', async () => {
    const o = await offer({ off: ['placed', 'shipped'] });
    await shopper();
    await offers.start(SHOP, order());
    await run();
    await moves('IN_TRANSIT');
    expect((await jobs()).map((j) => j.signalType)).toEqual(['order_shipped']); // the plain one still goes
    await OrderOffer.updateOne({ _id: o._id }, { enabled: false }); // no new customers, but this one was promised it
    refuse = 1;
    await arrives();
    expect(await grant()).toMatchObject({ state: 'waiting', tries: 1 });
    expect((await jobs()).map((j) => j.signalType).pop()).toBe('order_delivered');
    await run(new Date(Date.now() + 11 * MIN));
    expect((await grant()).state).toBe('open');
  });
});

describe('who gets it', () => {
  test('one per order, the closest one, never twice, one a week', async () => {
    const any = await offer();
    const cod = await offer({ buy: { kind: 'cod' } });
    const kurta = await offer({ buy: KURTA });
    await shopper();
    expect(await offers.start(SHOP, order(1))).toBe('new');
    expect(String((await grant()).offerId)).toBe(String(kurta._id));
    expect(await offers.start(SHOP, order(1))).toBe('has_it');
    expect(await offers.start(SHOP, order(2, { line_items: [{ product_id: 5, title: 'Cap', quantity: 1, price: '99' }] }))).toBe('enough');
    await Store.updateOne({ shopDomain: SHOP }, { 'caps.offersPerWeek': 3 });
    expect(await offers.start(SHOP, order(3, { line_items: [{ product_id: 5, title: 'Cap', quantity: 1, price: '99' }] }))).toBe('new');
    expect(await offers.start(SHOP, order(4, { line_items: [{ product_id: 5, title: 'Cap', quantity: 1, price: '99' }], payment_gateway_names: ['razorpay'], financial_status: 'paid' }))).toBe('new');
    expect((await OfferGrant.find().sort({ createdAt: 1 }).lean()).map((g) => String(g.offerId))).toEqual([kurta, cod, any].map((o) => String(o._id)));
  });

  test('nobody to reach, unsubscribed, sending off, no plan', async () => {
    expect(await offers.start(SHOP, order())).toBe('none');
    await offer();
    expect(await offers.start(SHOP, order())).toBe('nobody');
    await shopper({ suppressed: true, channels: {} });
    expect(await offers.start(SHOP, order())).toBe('nobody');
    await AutomationConfig.updateOne({ shopDomain: SHOP }, { enabled: false });
    expect(await offers.start(SHOP, order())).toBe('off');
    expect(await OfferGrant.countDocuments()).toBe(0);
  });
});

describe('used, cancelled, deleted', () => {
  const opened = async (extra) => { await offer({ opens: 'now', ...extra }); await shopper(); await offers.start(SHOP, order()); await run(); return grant(); };

  test('the code was used: its messages stop and the order counts', async () => {
    const g = await opened();
    expect(await offers.used(SHOP, order(9, { discount_codes: [{ code: g.code.toLowerCase() }], total_price: '899.00', payment_gateway_names: ['razorpay'], financial_status: 'paid' }))).toBe(1);
    expect(await grant()).toMatchObject({ state: 'used', usedOrderId: '9', orderTotal: 899, paidOnline: true });
    expect((await jobs()).every((j) => j.status === 'cancelled')).toBe(true);
    await run(new Date(+g.reminderAt + MIN));
    expect(await jobs()).toHaveLength(1);
  });

  test('a message that was already waiting is not sent after the offer is over', async () => {
    const g = await opened();
    await OfferGrant.updateOne({ _id: g._id }, { state: 'used' });
    await tick();
    expect(sendPushToCustomers).not.toHaveBeenCalled();
    expect((await jobs())[0]).toMatchObject({ status: 'skipped', error: 'offer_over' });
    expect((await grant()).told[0].way).toBeNull();
  });

  test('Shopify’s webhooks do it: ordered, refunded, cancelled', async () => {
    await offer();
    await shopper();
    const post = (path, body) => {
      const raw = JSON.stringify(body);
      const headers = { 'Content-Type': 'application/json', 'X-Shopify-Shop-Domain': SHOP, 'X-Shopify-Hmac-Sha256': crypto.createHmac('sha256', 'test-secret').update(raw).digest('base64') };
      return fetch(`${base}/api/webhooks/${path}`, { method: 'POST', headers, body: raw }).then((res) => expect(res.status).toBe(200));
    };
    const until = async (fn) => { for (let i = 0; i < 60; i += 1) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };
    await post('order', order());
    expect(await until(grant)).toBe(true);
    await post('order-updated', order(5001, { financial_status: 'refunded' }));
    expect(await grant()).toMatchObject({ state: 'stopped', why: 'order_refunded', phone: null });
    await OfferGrant.deleteMany({});
    await offers.start(SHOP, order());
    await post('order-cancelled', order(5001, { cancelled_at: ago(0) }));
    expect((await grant()).state).toBe('stopped');
  });

  test('a refunded order never opens one', async () => {
    states[5001] = { displayFinancialStatus: 'REFUNDED' };
    expect((await opened()).state).toBe('stopped');
    expect(created()).toHaveLength(0);
  });

  test('a customer who asks to be deleted leaves nothing behind', async () => {
    const g = await opened();
    expect(await offers.redactCustomer(SHOP, { phones: [PHONE], profileIds: [g.profileId] })).toBe(1);
    expect(await grant()).toMatchObject({ state: 'stopped', orderId: `redacted-${g._id}`, profileId: null, phone: null, values: null, code: null });
  });
});

describe('using it', () => {
  const opened = async (extra) => { await offer({ opens: 'now', ...extra }); await shopper(); await offers.start(SHOP, order()); await run(); return grant(); };
  const k = () => orderLink.sign({ shop: SHOP, orderId: '5001', productId: '987654' });

  test('the button hands the code to the COD form and to Shopify', async () => {
    const g = await opened({ target: DUPATTA, give: { kind: 'percent', value: 15 } });
    expect(created()[0].customerGets).toEqual({ value: { percentage: 0.15 }, items: { products: { productsToAdd: ['gid://shopify/Product/55'] } } });
    const get = (path) => fetch(base + path, { redirect: 'manual' });
    expect((await get(`/go/offer/${k()}`)).headers.get('location')).toBe(visitLink.mark(`https://${SHOP}/apps/cartncodform/offer?k=${k()}`, { shop: SHOP, orderId: '5001' }));
    const html = await (await get(`/apps/cartncodform/offer?${proxied({ k: k(), ccf_src: 'push', ccf_job: 'a'.repeat(24), evil: '"><script>' })}`)).text();
    expect(html).toContain(`"code":"${g.code}","pct":15,"pid":"55"`);
    expect(html).toContain(`/discount/${g.code}?redirect=${encodeURIComponent(`/products/silk-dupatta?ccf_src=push&ccf_job=${'a'.repeat(24)}`)}`);
    expect(html).not.toContain('evil');
    // Phase 195: whose message it was goes along to the store's page
    const me = visitLink.sign({ shop: SHOP, orderId: '5001' });
    expect(await (await get(`/apps/cartncodform/offer?${proxied({ k: k(), ccf_me: me })}`)).text()).toContain(encodeURIComponent(`/products/silk-dupatta?ccf_me=${me}`));
    expect((await get(`/apps/cartncodform/offer?k=${k()}`)).status).toBe(401);
    await OfferGrant.updateMany({}, { state: 'ended' });
    expect(await (await get(`/apps/cartncodform/offer?${proxied({ k: k() })}`)).text()).toContain('location.replace("/")');
  });

  test('on the COD form: only our own rules, for the right product', async () => {
    const g = await opened({ target: DUPATTA });
    const money = (productId, code = g.code) => codOrderMoney({ shop: SHOP, price: 1299, quantity: 1, productId, discountCode: code });
    expect((await money('55')).best).toMatchObject({ source: 'code', code: g.code, amount: 200, total: 1099 });
    expect((await money('987654')).best.source).not.toBe('code');
    expect(await offers.usedOnCodForm(SHOP, g.code, 1099)).toBe(true);
    expect((await money('55')).best.source).not.toBe('code'); // once
    await run();
    expect(mockShopify.mock.calls.some((c) => c[2].includes('discountCodeDelete'))).toBe(true);
  });

  test('a message never starts with a small letter', () => {
    const v = { offer: 'free delivery on your next order' };
    expect(O.fill('{Offer} opens when it arrives.', v)).toBe('Free delivery on your next order opens when it arrives.');
    expect(O.fill('Good news. {Offer}.\n{offer}, for you: {Offer}', v)).toBe('Good news. Free delivery on your next order.\nFree delivery on your next order, for you: free delivery on your next order');
  });

  test('"paid online": marked for the checkout, refused on the COD form; free delivery has its own code', async () => {
    const g = await opened({ target: { kind: 'online' }, give: { kind: 'amount', value: 100 } });
    expect(mockShopify.mock.calls.find((c) => c[2].includes('metafieldsSet'))[3].m[0]).toMatchObject({ namespace: 'cartncodform', key: 'pay-online', value: 'true' });
    expect(await offers.codeOnCodForm(SHOP, g.code, '55')).toEqual({ refused: true });
    expect((await offers.linkFor(SHOP, '5001', 'x')).claim).toBeUndefined();
    await OfferGrant.deleteMany({});
    await OrderOffer.updateMany({}, { give: { kind: 'free' }, target: { kind: 'next' } });
    await offers.start(SHOP, order());
    await run();
    expect(created()[1]).toMatchObject({ code: expect.stringMatching(/^PRIYAFREE-/), destination: { all: true } });
  });
});

describe('the Offers tab', () => {
  const body = { buy: { kind: 'any' }, give: { kind: 'amount', value: 200 }, target: { kind: 'next' }, opens: 'done', days: 10, off: [], words: {} };
  const store = () => Store.findOne({ shopDomain: SHOP });

  test('save, change, stop, and one running offer per buyer', async () => {
    const s = await store();
    const { status, offer: made } = await page.save(s, null, body);
    expect(status).toBe(201);
    expect(made).toMatchObject({ enabled: true, isNew: true, numbers: { got: 0, waiting: 0, used: 0, earned: 0 } });
    expect(await page.save(s, null, body)).toMatchObject({ status: 409, error: expect.stringContaining('every order') });
    expect((await page.save(s, made.id, { enabled: false })).offer.enabled).toBe(false);
    expect((await page.save(s, null, { ...body, target: { kind: 'online' } })).status).toBe(201);
    expect(ensureHideCod).toHaveBeenCalledTimes(1);
    expect((await page.save(s, made.id, { enabled: true })).status).toBe(409);
    expect((await page.save(s, made.id, { days: 15 })).offer).toMatchObject({ days: 15, give: { kind: 'amount', value: 200 } });
    expect((await page.save(s, '000000000000000000000000', { days: 15 })).status).toBe(404);
    expect((await page.save(s, null, { ...body, give: { kind: 'free' }, target: DUPATTA })).error).toContain('Free delivery');
    expect((await page.save(s, null, { ...body, buy: { kind: 'product' } })).error).toBe('Choose the product the customer buys.');
    expect((await page.save(s, null, { ...body, words: { placed: { push: { title: 'x'.repeat(66), body: 'hi' } } } })).error).toContain('65');
  });

  test('numbers of the month and what each step sent', async () => {
    const o = await offer({ opens: 'now' });
    await shopper();
    await offers.start(SHOP, order());
    await run();
    const g = await grant();
    await offers.used(SHOP, order(9, { discount_codes: [{ code: g.code }], total_price: '899.00' }));
    const out = await page.list(await store());
    expect(out.offers[0]).toMatchObject({ id: String(o._id), isNew: false, numbers: { got: 1, waiting: 0, used: 1, earned: 899 }, sent: { placed: 1 } });
    expect(out.days).toEqual([{ day: new Date().getUTCDate(), used: 1, earned: 899 }]);
    expect((await page.list(await store(), { month: 'last' })).offers[0].numbers.got).toBe(0);
  });

  test('ideas come from the store’s own orders, and say nothing without enough of them', async () => {
    expect((await page.list(await store())).ideas.map((i) => [i.id, i.why])).toEqual([['again', null], ['online', null], ['own', null]]);
    page._internals.cache.clear();
    await Profile.create(Array.from({ length: 12 }, (_, i) => ({ shopDomain: SHOP, identifiers: { customerId: `c${i}` }, orders: { count: 1, lastOrderAt: new Date(), codCount: i < 8 ? 1 : 0, prepaidCount: i < 8 ? 0 : 1 } })));
    await PurchaseRecord.create(Array.from({ length: 12 }, (_, i) => ({ shopDomain: SHOP, orderId: String(i), customerId: `c${i}`, productIds: i < 6 ? ['987654', '55'] : ['987654'] })));
    const { ideas } = await page.list(await store());
    expect(ideas.map((i) => i.id)).toEqual(['again', 'pair', 'online', 'own']);
    expect(ideas[0].why).toEqual({ kind: 'once', n: 12 });
    expect(ideas[1]).toMatchObject({ why: { kind: 'pair', n: 6, of: 12 }, offer: { buy: { kind: 'product', productId: '987654', title: 'Product 987654' }, target: { kind: 'product', productId: '55' } } });
    expect(ideas[2].why).toEqual({ kind: 'cod', n: 7 });
    for (const i of ideas) expect((await page.save(await store(), null, { ...i.offer, buy: { ...i.offer.buy }, enabled: false })).status).toBe(201);
  });

  test('our words for every step, and whether Meta still checks the WhatsApp ones', async () => {
    const seen = async () => (await page.list(await store()));
    const { words, whatsapp } = await seen();
    for (const opens of ['now', 'ship', 'done']) for (const step of O.KEYS) for (const way of ['push', 'email']) expect(words[opens][step][way]).toEqual(O.wordsAt(opens, step, way));
    expect(Object.keys(whatsapp.words)).toEqual(['delivered', 'reminder', 'last']);
    expect(whatsapp.words.reminder).toMatch(/\{offer\}[\s\S]*\{code\}[\s\S]*\{last day\}/i);
    await WhatsAppTemplate.deleteMany({ shopDomain: SHOP });
    await WhatsAppAccount.deleteMany({ shopDomain: SHOP });
    expect((await seen()).whatsapp.checking).toBe(false); // no WhatsApp: nothing to wait for
    await WhatsAppAccount.create({ shopDomain: SHOP, status: 'connected', wabaId: 'w', phoneNumberId: 'p', messages: { offers: true } });
    expect((await seen()).whatsapp.checking).toBe(true); // not sent to Meta yet
    const row = (key, status) => ({ shopDomain: SHOP, wabaId: 'w', key, name: `srb_${key}`, language: 'en', status });
    await WhatsAppTemplate.create([row('offer_open', 'APPROVED'), row('offer_reminder', 'APPROVED'), row('offer_last', 'PENDING')]);
    expect((await seen()).whatsapp.checking).toBe(true);
    await WhatsAppTemplate.updateMany({ key: 'offer_last' }, { status: 'APPROVED' });
    expect((await seen()).whatsapp.checking).toBe(false);
  });

  test('a test goes to the store’s own address', async () => {
    expect(await page.test(await store(), { offer: body, step: 'delivered' })).toEqual({ status: 200, sent: true });
    const mail = mockSend.mock.calls[0][0];
    expect([].concat(mail.to)).toEqual(['delivered@resend.dev']);
    expect(mail.subject).toBe('It’s here, and so is your offer');
    expect(mail.html).toContain('PRIYA200-K7QD');
    expect(await page.test(await store(), { offer: body, step: 'nope' })).toMatchObject({ status: 400 });
  });
});
