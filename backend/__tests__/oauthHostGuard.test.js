// Every Shopify token grant POSTs client_id + client_secret to the shop's host,
// so utils/shopify refuses any host that isn't a shop's own *.myshopify.com.
process.env.SHOPIFY_API_KEY = 'test_key';
process.env.SHOPIFY_API_SECRET = 'test_secret';

jest.mock('axios');
jest.mock('../models/Store');

const axios = require('axios');
const { exchangeCodeForToken, buildAuthUrl } = require('../utils/shopify');

const BAD_HOSTS = [
  'attacker.example.com',
  'evil.com/.myshopify.com',
  'shop.myshopify.com:8443',
  'shop.myshopify.com.evil.com',
  'Shop.myshopify.com',
  '',
  undefined,
  ['shop.myshopify.com'],
];

beforeEach(() => {
  jest.clearAllMocks();
  axios.post.mockResolvedValue({ data: { access_token: 'a' } });
});

describe('OAuth host guard', () => {
  test.each(BAD_HOSTS)('exchangeCodeForToken(%p) throws and sends nothing', async (shop) => {
    await expect(exchangeCodeForToken(shop, 'code')).rejects.toThrow(/non-myshopify/);
    expect(axios.post).not.toHaveBeenCalled();
  });

  test.each(BAD_HOSTS)('buildAuthUrl(%p) throws', (shop) => {
    expect(() => buildAuthUrl(shop, 'https://api.example.test/cb', 'n')).toThrow(/non-myshopify/);
  });

  test('a real shop host still works', async () => {
    await exchangeCodeForToken('good-shop.myshopify.com', 'code');
    expect(axios.post.mock.calls[0][0]).toBe('https://good-shop.myshopify.com/admin/oauth/access_token');
    expect(buildAuthUrl('good-shop.myshopify.com', 'https://api.example.test/cb', 'n'))
      .toMatch(/^https:\/\/good-shop\.myshopify\.com\/admin\/oauth\/authorize\?/);
  });
});
