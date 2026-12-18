'use strict';

// Phase AR5: the compliance endpoint checks HMAC before anything else, whatever the topic.
jest.mock('../utils/shopify', () => ({ verifyWebhookHmac: jest.fn() }));
jest.mock('../utils/pushNotification', () => ({ sendPushToStore: jest.fn(), sendPushToCustomers: jest.fn() }));

const express = require('express');
const { verifyWebhookHmac } = require('../utils/shopify');
const webhooks = require('../routes/webhooks');

let server;
let base;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/webhooks', webhooks);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api/webhooks/compliance`;
});

afterAll(() => new Promise((r) => server.close(r)));

beforeEach(() => {
  jest.clearAllMocks();
  for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

const send = (topic) => fetch(base, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Shopify-Hmac-Sha256': 'sig', 'X-Shopify-Shop-Domain': 'h.myshopify.com', ...(topic ? { 'X-Shopify-Topic': topic } : {}) },
  body: JSON.stringify({ shop_domain: 'h.myshopify.com' }),
});

test('bad HMAC with no topic -> 401', async () => {
  verifyWebhookHmac.mockReturnValue(false);
  expect((await send(null)).status).toBe(401);
});

test('bad HMAC with an unknown topic -> 401', async () => {
  verifyWebhookHmac.mockReturnValue(false);
  expect((await send('shop/something')).status).toBe(401);
});

test('bad HMAC on a known topic -> 401', async () => {
  verifyWebhookHmac.mockReturnValue(false);
  expect((await send('customers/redact')).status).toBe(401);
});

test('good HMAC with an unknown topic -> 200', async () => {
  verifyWebhookHmac.mockReturnValue(true);
  expect((await send('shop/something')).status).toBe(200);
});
