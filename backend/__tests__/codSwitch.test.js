/**
 * Phase 140: the seller's On/Off switch for the COD form.
 */
jest.mock('../models/Store', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn() }));
jest.mock('../utils/shopifyGraphQL', () => ({ shopifyGraphQL: jest.fn() }));
jest.mock('../utils/shopify', () => ({ refreshAccessTokenIfNeeded: jest.fn(async () => 'tok') }));

const Store = require('../models/Store');
const { shopifyGraphQL } = require('../utils/shopifyGraphQL');
const { isCodOff, setCodOn } = require('../utils/codSwitch');
const { statusFromDocs } = require('../utils/featureStatus');

const chain = (v) => ({ select: () => ({ lean: async () => v }) });
const chainUpd = (v) => ({ select: async () => v });

beforeEach(() => jest.clearAllMocks());

test('isCodOff reads the saved switch; errors never block orders', async () => {
  Store.findOne.mockReturnValue(chain({ codFormOff: true }));
  expect(await isCodOff('a.myshopify.com')).toBe(true);
  Store.findOne.mockReturnValue(chain(null));
  expect(await isCodOff('a.myshopify.com')).toBe(false);
  Store.findOne.mockImplementation(() => { throw new Error('db'); });
  expect(await isCodOff('a.myshopify.com')).toBe(false);
  expect(await isCodOff('')).toBe(false);
});

test('setCodOn saves and writes the app metafield the theme block reads', async () => {
  Store.findOneAndUpdate.mockReturnValue(chainUpd({ shopDomain: 'a.myshopify.com', codFormOff: true }));
  shopifyGraphQL
    .mockResolvedValueOnce({ currentAppInstallation: { id: 'gid://shopify/AppInstallation/1' } })
    .mockResolvedValueOnce({ metafieldsSet: { userErrors: [] } });
  const out = await setCodOn('a.myshopify.com', false);
  expect(Store.findOneAndUpdate).toHaveBeenCalledWith({ shopDomain: 'a.myshopify.com' }, { $set: { codFormOff: true } }, { new: true });
  expect(out).toEqual({ on: false, synced: true });
  const vars = shopifyGraphQL.mock.calls[1][3];
  expect(vars.m[0]).toEqual({ ownerId: 'gid://shopify/AppInstallation/1', namespace: 'cartncodform', key: 'cod_off', type: 'boolean', value: 'true' });
});

test('setCodOn still saves when Shopify fails', async () => {
  Store.findOneAndUpdate.mockReturnValue(chainUpd({ shopDomain: 'a.myshopify.com', codFormOff: false }));
  shopifyGraphQL.mockRejectedValue(new Error('down'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(await setCodOn('a.myshopify.com', true)).toEqual({ on: true, synced: false });
  Store.findOneAndUpdate.mockReturnValue(chainUpd(null));
  expect(await setCodOn('none.myshopify.com', true)).toBeNull();
});

test('Features page shows COD off when switched off', () => {
  expect(statusFromDocs({ store: { codFormSeenAt: new Date(), codFormOff: true } }).cod).toBe(false);
  expect(statusFromDocs({ store: { codFormSeenAt: new Date() } }).cod).toBe(true);
});
