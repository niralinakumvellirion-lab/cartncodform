// Phase W8: the seller's own WhatsApp messages (services/whatsappCustom.js), how the poller picks what to send,
// and the settings routes for them.
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');
process.env.SHOPIFY_API_SECRET = 'custom-secret';

jest.mock('../middleware/requireOwner', () => ({
  requireAuth: (req, _res, next) => {
    req.shopDomain = req.headers['x-test-shop'] || 'custom.myshopify.com';
    next();
  },
  requireStoreOwner: (req, res, next) => {
    if (req.shopDomain !== req.params.shopDomain) return res.status(403).json({ error: 'Not authorized for this store' });
    next();
  },
}));

jest.mock('../utils/whatsappCloud', () => {
  const actual = jest.requireActual('../utils/whatsappCloud');
  return { ...actual, createTemplate: jest.fn(), getTemplatesByName: jest.fn(), uploadTemplateMedia: jest.fn() };
});

jest.mock('../utils/cloudinary', () => ({ uploadImage: jest.fn(), uploadToCloudinary: jest.fn() }));

const express = require('express');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const WhatsAppTemplate = require('../models/WhatsAppTemplate');
const WhatsAppCustomTemplate = require('../models/WhatsAppCustomTemplate');
const WhatsAppOutbox = require('../models/WhatsAppOutbox');
const Profile = require('../models/Profile');
const Store = require('../models/Store');
const { encryptSecret } = require('../utils/appCredentials');
const cloud = require('../utils/whatsappCloud');
const { uploadImage } = require('../utils/cloudinary');
const T = require('../utils/whatsappTemplates');
const orderLink = require('../utils/orderLink');
const auto = require('../services/whatsappAutomation');
const custom = require('../services/whatsappCustom');
const router = require('../routes/whatsappCloud');

const SHOP = 'custom.myshopify.com';
const WABA = '1920206902685580';
const TOKEN = 'EAAG-test-token-that-is-long-enough-1234567890';
const PHONE = '+919876543210';
const HANDLE = '4::aW1hZ2UvanBlZw==:ARZ';
const CLOUD = 'srbcloud';
const OFFER = `https://res.cloudinary.com/${CLOUD}/image/upload/v1/offer.jpg`;
const PHOTO = 'https://cdn.shopify.com/s/files/1/0001/files/blue-kurta.jpg?v=1699';
const MIN = 60 * 1000;
const ORDER_TEXT = 'Hi {Customer name}, we got order {Order number} for {Total}. Thank you!';

let mongod;
let server;
let base;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([WhatsAppTemplate.init(), WhatsAppOutbox.init(), WhatsAppAccount.init(), WhatsAppCustomTemplate.init()]);
  const app = express();
  app.use(express.json({ limit: '10mb' })); // as server.js
  app.use('/api/whatsapp-cloud', router);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
}, 60000);

beforeEach(async () => {
  for (const col of Object.values(mongoose.connection.collections)) await col.deleteMany({});
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.CLOUDINARY_CLOUD_NAME = CLOUD;
  process.env.CLOUDINARY_UPLOAD_PRESET = 'preset';
  process.env.META_APP_ID = '2205743563355364';
  process.env.WHATSAPP_BETA_SHOPS = SHOP;
  cloud.createTemplate.mockResolvedValue({ id: '5551', status: 'PENDING', category: 'UTILITY' });
  cloud.getTemplatesByName.mockResolvedValue([]);
  cloud.uploadTemplateMedia.mockResolvedValue(HANDLE);
});

afterEach(() => {
  jest.restoreAllMocks();
  T.LIBRARY.order_confirmation = READY_MADE;
});

const READY_MADE = T.LIBRARY.order_confirmation;

async function setup({ approved = ['order_confirmation', 'abandoned_cart'], messages = { orderConfirmation: true, abandonedCart: true } } = {}) {
  await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', shopName: 'Demo Store', timezone: 'Asia/Kolkata' });
  await WhatsAppAccount.create({
    shopDomain: SHOP, wabaId: WABA, phoneNumberId: '1469284262945449', accessTokenEnc: encryptSecret(TOKEN), status: 'connected', messages,
  });
  for (const key of approved) {
    const name = { order_confirmation: 'srb_order_confirmation_v1', abandoned_cart: 'srb_abandoned_cart_v1' }[key];
    await WhatsAppTemplate.create({ shopDomain: SHOP, key, name, language: 'en', status: 'APPROVED', metaTemplateId: `t-${key}` });
  }
  await Profile.create({ shopDomain: SHOP, channels: { whatsapp: { phone: PHONE, consentedAt: new Date(), source: 'popup' } } });
}

const approvedCustom = (extra = {}) => WhatsAppCustomTemplate.create({
  shopDomain: SHOP, message: 'order_confirmation', rev: 1, name: 'srb_order_confirmation_c1', category: 'UTILITY',
  text: ORDER_TEXT, fields: ['customer_name', 'order_number', 'total'], header: 'none', status: 'APPROVED', metaTemplateId: 'c-1', ...extra,
});

const order = (extra = {}) => ({
  id: 5550001, name: '#1042', phone: '98765 43210', customer: { first_name: 'Priya' },
  current_total_price_set: { shop_money: { amount: '1299.00', currency_code: 'INR' } },
  line_items: [{ title: 'Blue Kurta', product_id: 632910392 }], ...extra,
});

async function call(method, path, body, shop = SHOP) {
  const res = await fetch(`${base}/api/whatsapp-cloud/${path}`, {
    method, headers: { 'Content-Type': 'application/json', 'x-test-shop': shop }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

// ---------------------------------------------------------------- submitting

describe('submitCustom', () => {
  test('saves c1, creates it at Meta as UTILITY with our footer, and the ready-made one stays in use', async () => {
    await setup();
    const out = await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT, header: 'none' });
    expect(out.status).toBe(200);
    const { body, wabaId, accessToken } = cloud.createTemplate.mock.calls[0][0];
    expect({ wabaId, accessToken }).toEqual({ wabaId: WABA, accessToken: TOKEN });
    expect(body).toEqual({
      name: 'srb_order_confirmation_c1', language: 'en', category: 'UTILITY',
      components: [
        { type: 'BODY', text: 'Hi {{1}}, we got order {{2}} for {{3}}. Thank you!', example: { body_text: [['Priya', '#1001', '₹1,299.00']] } },
        { type: 'FOOTER', text: 'Reply STOP to unsubscribe' },
        { // phase 182: the order message keeps its buttons
          type: 'BUTTONS',
          buttons: ['track', 'item'].map((to, i) => ({
            type: 'URL', text: ['Track order', 'View product'][i], url: `https://api.shopireachboost.com/go/${to}/{{1}}`, example: [`https://api.shopireachboost.com/go/${to}/example`],
          })),
        },
      ],
    });
    expect(cloud.uploadTemplateMedia).not.toHaveBeenCalled();
    expect(out.custom.orderConfirmation).toMatchObject({
      sending: null,
      latest: { text: ORDER_TEXT, header: 'none', offerImageUrl: null, status: 'PENDING', reason: null },
    });
    const row = await WhatsAppCustomTemplate.findOne({ shopDomain: SHOP }).lean();
    expect(row).toMatchObject({ rev: 1, buttons: true, metaTemplateId: '5551', fields: ['customer_name', 'order_number', 'total'] });
  });

  test('the cart reminder is MARKETING; the product photo header uploads our example image', async () => {
    await setup();
    cloud.createTemplate.mockResolvedValue({ id: '5552', status: 'PENDING', category: 'MARKETING' });
    await custom.submitCustom(SHOP, 'abandonedCart', { text: 'Hi {Customer name}, {Items} are waiting: {Cart link} .', header: 'product' });
    const upload = cloud.uploadTemplateMedia.mock.calls[0][0];
    expect(upload).toMatchObject({ fileName: 'cart-image-example.jpg', fileType: 'image/jpeg', accessToken: TOKEN });
    expect(Buffer.isBuffer(upload.bytes)).toBe(true);
    const { body } = cloud.createTemplate.mock.calls[0][0];
    expect(body).toMatchObject({ name: 'srb_abandoned_cart_c1', category: 'MARKETING' });
    expect(body.components[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: [HANDLE] } });
  });

  test("the offer image header uploads the seller's own image as Meta's example", async () => {
    await setup();
    const fetchImage = jest.fn().mockResolvedValue({ bytes: Buffer.from([1, 2, 3]), type: 'image/png' });
    await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT, header: 'offer', offerImageUrl: OFFER }, { fetchImage });
    expect(fetchImage).toHaveBeenCalledWith(OFFER);
    expect(cloud.uploadTemplateMedia.mock.calls[0][0]).toMatchObject({ fileName: 'offer-image.png', fileType: 'image/png' });
    expect((await WhatsAppCustomTemplate.findOne({}).lean()).offerImageUrl).toBe(OFFER);
  });

  test('wrong input is refused in plain words and nothing reaches Meta', async () => {
    await setup();
    const submit = (setting, input) => custom.submitCustom(SHOP, setting, input);
    expect(await submit('backInStock', { text: 'Hi there' })).toEqual({ status: 400, error: 'This message cannot be changed.' });
    expect((await submit('orderConfirmation', { text: 'Hi {Cart link} x' })).error).toMatch(/can't be used here/);
    expect(await submit('orderConfirmation', { text: ORDER_TEXT, header: 'video' })).toEqual({ status: 400, error: 'Pick an image option.' });
    const notOurs = ['https://evil.example/offer.jpg', `https://res.cloudinary.com/other/image/upload/v1/a.jpg`, `http://res.cloudinary.com/${CLOUD}/image/upload/a.jpg`, null];
    for (const url of notOurs) {
      expect(await submit('orderConfirmation', { text: ORDER_TEXT, header: 'offer', offerImageUrl: url })).toEqual({ status: 400, error: 'Add your offer image first.' });
    }
    expect(cloud.createTemplate).not.toHaveBeenCalled();
    expect(await WhatsAppCustomTemplate.countDocuments()).toBe(0);
  });

  test('not connected: 409', async () => {
    expect(await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT })).toEqual({ status: 409, error: 'Connect WhatsApp first.' });
  });

  test("Meta's refusal is kept with a plain reason; a bad token marks the account", async () => {
    await setup();
    cloud.createTemplate.mockRejectedValueOnce(new cloud.WhatsAppApiError(100, 'Invalid parameter', { title: 'Body has too many variables' }));
    const out = await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT });
    expect(out.status).toBe(200);
    expect(out.custom.orderConfirmation.latest.status).toBe('CREATE_FAILED');
    expect(out.custom.orderConfirmation.latest.reason).toEqual(expect.any(String));
    cloud.createTemplate.mockRejectedValueOnce(new cloud.WhatsAppApiError(190, 'Invalid OAuth access token'));
    await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT });
    expect((await WhatsAppAccount.findOne({ shopDomain: SHOP }).lean()).status).toBe('error');
  });

  test('an unreadable offer image fails as CREATE_FAILED with words for the seller', async () => {
    await setup();
    const fetchImage = jest.fn().mockRejectedValue(new Error('boom'));
    await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT, header: 'offer', offerImageUrl: OFFER }, { fetchImage });
    const row = await WhatsAppCustomTemplate.findOne({}).lean();
    expect(row.status).toBe('CREATE_FAILED');
    expect(cloud.createTemplate).not.toHaveBeenCalled();
  });

  test('a new version supersedes older ones in review but not the approved one that is sending', async () => {
    await setup();
    await approvedCustom();
    await custom.submitCustom(SHOP, 'orderConfirmation', { text: 'Hello {Customer name}, order {Order number} is in.' });
    await custom.submitCustom(SHOP, 'orderConfirmation', { text: 'Hey {Customer name}, order {Order number} is in.' });
    const rows = await WhatsAppCustomTemplate.find({}).sort({ rev: 1 }).lean();
    expect(rows.map((r) => [r.name, r.status, r.superseded])).toEqual([
      ['srb_order_confirmation_c1', 'APPROVED', false],
      ['srb_order_confirmation_c2', 'PENDING', true],
      ['srb_order_confirmation_c3', 'PENDING', false],
    ]);
    const summary = (await custom.customSummary(SHOP)).orderConfirmation;
    expect(summary.sending.text).toBe(ORDER_TEXT);
    expect(summary.latest.text).toBe('Hey {Customer name}, order {Order number} is in.');
  });

  test(`at most ${custom.DAILY_LIMIT} submissions a day`, async () => {
    await setup();
    const now = new Date();
    await WhatsAppCustomTemplate.insertMany(Array.from({ length: custom.DAILY_LIMIT }, (_, i) => ({
      shopDomain: SHOP, message: 'order_confirmation', rev: i + 1, name: `srb_order_confirmation_c${i + 1}`, category: 'UTILITY',
      text: ORDER_TEXT, status: 'CREATE_FAILED', createdAt: now,
    })));
    expect((await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT })).status).toBe(429);
  });

  test('removeCustom goes back to the ready-made message; the next version still gets a new name', async () => {
    await setup();
    await approvedCustom();
    const out = await custom.removeCustom(SHOP, 'orderConfirmation');
    expect(out.custom.orderConfirmation).toMatchObject({ sending: null, latest: null });
    expect(await custom.activeCustom(SHOP, 'order_confirmation')).toBeNull();
    await custom.submitCustom(SHOP, 'orderConfirmation', { text: ORDER_TEXT });
    expect(cloud.createTemplate.mock.calls[0][0].body.name).toBe('srb_order_confirmation_c2');
  });

  test('a new WABA forgets them (resetTemplates)', async () => {
    await approvedCustom();
    await auto.resetTemplates(SHOP);
    expect(await WhatsAppCustomTemplate.countDocuments()).toBe(0);
  });
});

describe('isOurOfferImage', () => {
  test('only https jpg/png in our own Cloudinary folder', () => {
    expect(custom.isOurOfferImage(OFFER)).toBe(true);
    expect(custom.isOurOfferImage(OFFER.replace('.jpg', '.PNG'))).toBe(true);
    expect(custom.isOurOfferImage(OFFER.replace('.jpg', '.gif'))).toBe(false);
    expect(custom.isOurOfferImage(`https://user:pw@res.cloudinary.com/${CLOUD}/image/upload/a.jpg`)).toBe(false);
    expect(custom.isOurOfferImage(`https://res.cloudinary.com.evil.io/${CLOUD}/image/upload/a.jpg`)).toBe(false);
    delete process.env.CLOUDINARY_CLOUD_NAME;
    expect(custom.isOurOfferImage(OFFER)).toBe(false);
  });
});

// ---------------------------------------------------------------- Meta's answer

describe("Meta's decision", () => {
  const pending = (extra = {}) => approvedCustom({ status: 'PENDING', lastSyncedAt: null, ...extra });

  test('the webhook approves a version by name, only on shops of that WABA', async () => {
    await setup();
    await pending();
    await WhatsAppCustomTemplate.create({ shopDomain: 'other.myshopify.com', message: 'order_confirmation', rev: 1, name: 'srb_order_confirmation_c1', category: 'UTILITY', text: ORDER_TEXT, status: 'PENDING' });
    const n = await auto.applyTemplateStatusEvent(WABA, { event: 'APPROVED', message_template_name: 'srb_order_confirmation_c1', message_template_id: 777 });
    expect(n).toBe(1);
    expect(await WhatsAppCustomTemplate.findOne({ shopDomain: SHOP }).lean()).toMatchObject({ status: 'APPROVED', metaTemplateId: '777' });
    expect((await WhatsAppCustomTemplate.findOne({ shopDomain: 'other.myshopify.com' }).lean()).status).toBe('PENDING');
    expect((await custom.customSummary(SHOP)).orderConfirmation.sending.text).toBe(ORDER_TEXT);
  });

  test("a rejection keeps Meta's reason in plain words and nothing changes what sends", async () => {
    await setup();
    await pending();
    await auto.applyTemplateStatusEvent(WABA, { event: 'REJECTED', message_template_name: 'srb_order_confirmation_c1', reason: 'INVALID_FORMAT' });
    const s = (await custom.customSummary(SHOP)).orderConfirmation;
    expect(s.sending).toBeNull();
    expect(s.latest).toMatchObject({ status: 'REJECTED', reason: expect.stringMatching(/format breaks its rules/) });
  });

  test('names that are not ours are ignored', async () => {
    await setup();
    expect(await auto.applyTemplateStatusEvent(WABA, { event: 'APPROVED', message_template_name: 'someone_else_c1' })).toBe(0);
  });

  test('the poller asks Meta about versions in review not checked for 10 minutes', async () => {
    await setup();
    const now = new Date();
    await pending({ lastSyncedAt: new Date(now - 11 * MIN) });
    await approvedCustom({ rev: 2, name: 'srb_order_confirmation_c2', status: 'PENDING', lastSyncedAt: new Date(now - 2 * MIN) });
    cloud.getTemplatesByName.mockResolvedValue([{ id: 'c-1', name: 'srb_order_confirmation_c1', language: 'en', status: 'REJECTED', rejectedReason: 'PROMOTIONAL', category: 'UTILITY' }]);
    expect(await custom.syncPendingCustom(now)).toBe(1);
    expect(cloud.getTemplatesByName).toHaveBeenCalledTimes(1);
    expect(cloud.getTemplatesByName.mock.calls[0][0].name).toBe('srb_order_confirmation_c1');
    const row = await WhatsAppCustomTemplate.findOne({ rev: 1 }).lean();
    expect(row).toMatchObject({ status: 'REJECTED', reason: expect.stringMatching(/promotional/) });
  });

  test('processWhatsAppOutbox runs the custom status check each round', async () => {
    const syncPendingCustom = jest.fn().mockResolvedValue(0);
    await auto.processWhatsAppOutbox(new Date(), { syncPendingCustom, sendWhatsAppTemplate: jest.fn() });
    expect(syncPendingCustom).toHaveBeenCalledTimes(1);
    // A failure there never stops sending.
    await expect(auto.processWhatsAppOutbox(new Date(), { syncPendingCustom: jest.fn().mockRejectedValue(new Error('x')), sendWhatsAppTemplate: jest.fn() })).resolves.toBeDefined();
  });
});

// ---------------------------------------------------------------- sending

describe('what the poller sends (phase W8)', () => {
  const send = jest.fn();
  const run = (extra = {}) => auto.processWhatsAppOutbox(new Date(Date.now() + MIN), {
    sendWhatsAppTemplate: send, isQuietNow: () => false, productImage: jest.fn().mockResolvedValue(PHOTO), addImageTemplate: jest.fn(),
    syncPendingCustom: jest.fn(), ...extra,
  });
  const sent = () => send.mock.calls[0][0].template;
  const body = (...texts) => ({ type: 'body', parameters: texts.map((text) => ({ type: 'text', text })) });
  const header = (link) => ({ type: 'header', parameters: [{ type: 'image', image: { link } }] });

  beforeEach(() => send.mockReset().mockResolvedValue({ sent: true, wamid: 'wamid.w8' }));

  test("the seller's approved version goes out with its own fields in order", async () => {
    await setup();
    await approvedCustom();
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    expect(sent()).toEqual({ name: 'srb_order_confirmation_c1', language: 'en', components: [body('Priya', '#1042', '₹1,299.00')] });
  });

  test('phase 182: a version made with the buttons sends the code for them; one made before has none', async () => {
    await setup();
    await approvedCustom({ buttons: true });
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    const [text, ...buttons] = sent().components;
    expect(text).toEqual(body('Priya', '#1042', '₹1,299.00'));
    expect(buttons.map((b) => [b.type, b.sub_type, b.index])).toEqual([['button', 'url', '0'], ['button', 'url', '1']]);
    expect(orderLink.verify(buttons[0].parameters[0].text)).toEqual({ shop: SHOP, orderId: '5550001', productId: '632910392' });
  });

  test('a version in review or rejected never goes out: the ready-made one does', async () => {
    await setup();
    await approvedCustom({ status: 'PENDING' });
    await approvedCustom({ rev: 2, name: 'srb_order_confirmation_c2', status: 'REJECTED' });
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    expect(sent().name).toBe('srb_order_confirmation_v1');
  });

  test('approved own version sends even while the ready-made one waits for Meta', async () => {
    await setup({ approved: [] });
    await approvedCustom();
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    expect(sent().name).toBe('srb_order_confirmation_c1');
  });

  test('product photo header: filled from Shopify per send; no photo falls back to the ready-made one', async () => {
    await setup();
    await approvedCustom({ header: 'product' });
    await auto.queueOrderConfirmation(SHOP, order());
    const productImage = jest.fn().mockResolvedValue(PHOTO);
    await run({ productImage });
    expect(productImage).toHaveBeenCalledWith(SHOP, '632910392');
    expect(sent().components).toEqual([header(`${PHOTO}&width=1000`), body('Priya', '#1042', '₹1,299.00')]);

    send.mockClear();
    await auto.queueOrderConfirmation(SHOP, order({ id: 5550002, name: '#1043' }));
    await run({ productImage: jest.fn().mockResolvedValue(null) });
    expect(sent().name).toBe('srb_order_confirmation_v1');
  });

  test('offer image header: the same image link on every send', async () => {
    await setup();
    await approvedCustom({ header: 'offer', offerImageUrl: OFFER });
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    expect(sent().components[0]).toEqual(header(OFFER));
  });

  test('an only-image own version that cannot be filled, with nothing else approved, is skipped', async () => {
    await setup({ approved: [] });
    await approvedCustom({ header: 'product' });
    await auto.queueOrderConfirmation(SHOP, order());
    await run({ productImage: jest.fn().mockResolvedValue(null) });
    expect(send).not.toHaveBeenCalled();
    expect((await WhatsAppOutbox.findOne({}).lean())).toMatchObject({ status: 'skipped', reason: 'no_image' });
  });

  test('a row queued before W8 (no named values) uses the ready-made one', async () => {
    await setup();
    await approvedCustom();
    await auto.queueOrderConfirmation(SHOP, order());
    await WhatsAppOutbox.updateMany({}, { $set: { values: null } });
    await run();
    expect(sent().name).toBe('srb_order_confirmation_v1');
  });

  test('the cart reminder uses its own version with the cart total and link', async () => {
    await setup();
    await WhatsAppCustomTemplate.create({
      shopDomain: SHOP, message: 'abandoned_cart', rev: 1, name: 'srb_abandoned_cart_c1', category: 'MARKETING', status: 'APPROVED',
      text: 'Hi {Customer name}, {Total} of {Items} waits: {Cart link} .', fields: ['customer_name', 'total', 'items', 'cart_link'], header: 'none',
    });
    await auto.queueAbandonedCart(SHOP, {
      token: 'chk_1', phone: '+91 98765 43210', billing_address: { first_name: 'Priya', country_code: 'IN' }, total_price: '999.00', currency: 'INR',
      line_items: [{ title: 'Blue Kurta', product_id: 1 }], abandoned_checkout_url: 'https://custom.myshopify.com/r?key=k',
    });
    await auto.processWhatsAppOutbox(new Date(Date.now() + 2 * 60 * MIN), {
      sendWhatsAppTemplate: send, isQuietNow: () => false, productImage: jest.fn(), addImageTemplate: jest.fn(), syncPendingCustom: jest.fn(),
    });
    expect(sent()).toEqual({ name: 'srb_abandoned_cart_c1', language: 'en', components: [body('Priya', '₹999.00', 'Blue Kurta', 'https://custom.myshopify.com/r?key=k')] });
  });

  // Phase 177: Meta's ready-made order message bridges the wait for ours.
  const metaAnswers = async ({ body }) => ({ id: body.name, status: body.library_template_name ? 'APPROVED' : 'PENDING', category: 'UTILITY' });

  test("a new store's orders are confirmed with Meta's ready-made message, then with ours once Meta approves it", async () => {
    await setup({ approved: [] });
    cloud.createTemplate.mockImplementation(metaAnswers);
    await auto.ensureTemplate(SHOP, 'order_confirmation');
    expect(cloud.createTemplate.mock.calls.map((c) => c[0].body.name)).toContain('srb_order_confirmation_v2'); // phase 182
    expect(cloud.createTemplate.mock.calls[2][0].body).toEqual({
      name: 'srb_order_confirmed_ready_v1', language: 'en_US', category: 'UTILITY', library_template_name: 'order_confirmed',
    });
    // The settings card says it sends.
    expect((await auto.templateSummary(SHOP)).orderConfirmation.status).toBe('APPROVED');
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    expect(sent()).toEqual({ name: 'srb_order_confirmed_ready_v1', language: 'en_US', components: [body('Priya', '#1042')] });

    await auto.applyTemplateStatusEvent(WABA, { event: 'APPROVED', message_template_name: 'srb_order_confirmation_v1', message_template_language: 'en' });
    await auto.queueOrderConfirmation(SHOP, order({ id: 5550002, name: '#1043' }));
    await run();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].template.name).toBe('srb_order_confirmation_v1');
    expect(send.mock.calls[1][0].template.components).toEqual([body('Priya', '#1043', 'Demo Store', '₹1,299.00')]);
  });

  test("a store whose own message Meta rejected keeps the ready-made one; the seller's version still comes first", async () => {
    await setup({ approved: [] });
    cloud.createTemplate.mockImplementation(metaAnswers);
    await auto.ensureTemplate(SHOP, 'order_confirmation');
    await auto.applyTemplateStatusEvent(WABA, { event: 'REJECTED', reason: 'NONE', message_template_name: 'srb_order_confirmation_v1' });
    await auto.queueOrderConfirmation(SHOP, order());
    await run();
    expect(send.mock.calls[0][0].template.name).toBe('srb_order_confirmed_ready_v1');
    await approvedCustom();
    await auto.queueOrderConfirmation(SHOP, order({ id: 5550002 }));
    await run();
    expect(send.mock.calls[1][0].template.name).toBe('srb_order_confirmation_c1');
  });

  test('a store with our message approved never asks for the ready-made one; Meta refusing it changes nothing', async () => {
    await setup();
    await auto.ensureTemplate(SHOP, 'order_confirmation');
    expect(cloud.createTemplate.mock.calls.map((c) => c[0].body.name)).toEqual(['srb_order_confirmation_v2']); // phase 182, never the ready-made one

    await WhatsAppTemplate.deleteMany({});
    cloud.createTemplate.mockImplementation(async ({ body }) => {
      if (body.library_template_name) throw new cloud.WhatsAppApiError(100, 'Invalid parameter');
      return { id: '1', status: 'PENDING', category: 'UTILITY' };
    });
    cloud.getTemplatesByName.mockResolvedValue([]);
    expect(await auto.ensureTemplate(SHOP, 'order_confirmation')).toMatchObject({ key: 'order_confirmation', status: 'PENDING' });
    expect((await auto.templateSummary(SHOP)).orderConfirmation).toMatchObject({ status: 'PENDING', reason: null });
    expect(await auto.queueOrderConfirmation(SHOP, order())).toEqual({ queued: false, reason: 'not_ready' });
  });
});

// ---------------------------------------------------------------- routes

describe('settings routes (phase W8)', () => {
  test('PUT custom submits for review; DELETE goes back; GET shows it', async () => {
    await setup();
    const put = await call('PUT', `${SHOP}/messages/orderConfirmation/custom`, { text: ORDER_TEXT, header: 'none' });
    expect(put.status).toBe(200);
    expect(put.json.custom.orderConfirmation.latest).toMatchObject({ status: 'PENDING', text: ORDER_TEXT });
    const get = await call('GET', SHOP);
    expect(get.json.custom.orderConfirmation.latest.status).toBe('PENDING');
    expect(get.json.custom.orderConfirmation.readyMade).toMatch(/^Hi \{Customer name\}/);
    const del = await call('DELETE', `${SHOP}/messages/orderConfirmation/custom`);
    expect(del.json.custom.orderConfirmation.latest).toBeNull();
  });

  test('errors come back as words with their status', async () => {
    await setup();
    const bad = await call('PUT', `${SHOP}/messages/orderConfirmation/custom`, { text: '{Total}' });
    expect(bad).toMatchObject({ status: 400, json: { error: expect.stringMatching(/Start and end/) } });
    expect((await call('PUT', `${SHOP}/messages/backInStock/custom`, { text: 'Hi x' })).status).toBe(400);
  });

  test("another store's messages and non-beta shops are refused", async () => {
    expect((await call('PUT', `other.myshopify.com/messages/orderConfirmation/custom`, { text: ORDER_TEXT })).status).toBe(403);
    expect((await call('POST', `other.myshopify.com/offer-image`, { dataUrl: 'data:image/png;base64,AAAA' })).status).toBe(403);
    process.env.WHATSAPP_BETA_SHOPS = '';
    expect((await call('PUT', `${SHOP}/messages/orderConfirmation/custom`, { text: ORDER_TEXT })).status).toBe(404);
    expect((await call('DELETE', `${SHOP}/messages/orderConfirmation/custom`)).status).toBe(404);
    expect((await call('POST', `${SHOP}/offer-image`, { dataUrl: 'data:image/png;base64,AAAA' })).status).toBe(404);
  });

  test('offer image: JPG/PNG up to 5 MB, stored on our Cloudinary', async () => {
    uploadImage.mockResolvedValue({ url: OFFER, width: 800, height: 800 });
    const ok = await call('POST', `${SHOP}/offer-image`, { dataUrl: 'data:image/jpeg;base64,/9j/AAAA' });
    expect(ok).toEqual({ status: 200, json: { url: OFFER } });
    expect(uploadImage).toHaveBeenCalledWith('data:image/jpeg;base64,/9j/AAAA');
    expect((await call('POST', `${SHOP}/offer-image`, { dataUrl: 'data:image/gif;base64,R0lG' })).status).toBe(400);
    expect((await call('POST', `${SHOP}/offer-image`, { dataUrl: 'data:image/svg+xml;base64,PHN2' })).status).toBe(400);
    const big = `data:image/png;base64,${'A'.repeat(Math.ceil((5 * 1024 * 1024 + 10) * 4 / 3))}`;
    expect((await call('POST', `${SHOP}/offer-image`, { dataUrl: big })).status).toBe(413);
    uploadImage.mockResolvedValue({ url: 'https://elsewhere.example/a.jpg' });
    expect((await call('POST', `${SHOP}/offer-image`, { dataUrl: 'data:image/png;base64,AAAA' })).status).toBe(502);
    delete process.env.CLOUDINARY_UPLOAD_PRESET;
    expect((await call('POST', `${SHOP}/offer-image`, { dataUrl: 'data:image/png;base64,AAAA' })).status).toBe(503);
  });
});
