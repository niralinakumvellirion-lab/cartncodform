'use strict';

// Phase 125: Shopify store tokens are saved encrypted and every reader still gets the plain token.
process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Store = require('../models/Store');
const { sealToken, openToken, encryptStoredTokens, PREFIX } = require('../utils/tokenCrypto');

const SHOP = 'sealed-shop.myshopify.com';
const TOKENS = { accessToken: 'shpat_plain_offline', refreshToken: 'shprt_plain_refresh', onlineAccessToken: 'shpua_plain_online' };
let mongod;

const raw = () => Store.collection.findOne({ shopDomain: SHOP });
const expectSealed = (doc) => {
  for (const [k, plain] of Object.entries(TOKENS)) {
    expect([k, doc[k].startsWith(PREFIX)]).toEqual([k, true]);
    expect(doc[k]).not.toContain(plain);
  }
};
const expectPlain = (doc) => {
  for (const [k, plain] of Object.entries(TOKENS)) expect([k, doc[k]]).toEqual([k, plain]);
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Store.init();
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Store.deleteMany({});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe('saving', () => {
  it('create: the database holds only ciphertext, the document gives the plain token', async () => {
    const doc = await Store.create({ shopDomain: SHOP, ...TOKENS });
    expectSealed(await raw());
    expectPlain(doc);
  });

  it('updateOne $set (token refresh) and findOneAndUpdate upsert (OAuth callback) seal too', async () => {
    await Store.findOneAndUpdate({ shopDomain: SHOP }, { shopDomain: SHOP, ...TOKENS }, { upsert: true, new: true });
    expectSealed(await raw());
    await Store.updateOne({ shopDomain: SHOP }, { $set: { accessToken: 'shpat_next' } });
    const r = await raw();
    expect(r.accessToken.startsWith(PREFIX)).toBe(true);
    expect((await Store.findOne({ shopDomain: SHOP })).accessToken).toBe('shpat_next');
  });

  it('doc.save after a change seals, and saving without a change keeps the same ciphertext', async () => {
    const doc = await Store.create({ shopDomain: SHOP, ...TOKENS });
    const before = (await raw()).accessToken;
    doc.shopName = 'Renamed';
    await doc.save();
    expect((await raw()).accessToken).toBe(before);
    doc.onlineAccessToken = 'shpua_new';
    await doc.save();
    const r = await raw();
    expect(r.onlineAccessToken.startsWith(PREFIX)).toBe(true);
    expect(r.onlineAccessToken).not.toContain('shpua_new');
  });

  it('null and empty values stay as they are', async () => {
    await Store.create({ shopDomain: SHOP, accessToken: 'shpat_x', refreshToken: null });
    const r = await raw();
    expect(r.refreshToken).toBeNull();
    expect(r.onlineAccessToken).toBeNull();
    expect(sealToken('')).toBe('');
  });
});

describe('reading', () => {
  beforeEach(() => Store.create({ shopDomain: SHOP, ...TOKENS }));

  it('hydrated findOne and a select() of the token fields', async () => {
    expectPlain(await Store.findOne({ shopDomain: SHOP }));
    expectPlain(await Store.findOne({ shopDomain: SHOP }).select('shopDomain accessToken refreshToken onlineAccessToken'));
  });

  it('.lean() findOne, find and findOneAndUpdate', async () => {
    expectPlain(await Store.findOne({ shopDomain: SHOP }).lean());
    const [one] = await Store.find({ shopDomain: SHOP }).select('accessToken refreshToken onlineAccessToken').lean();
    expectPlain(one);
    expectPlain(await Store.findOneAndUpdate({ shopDomain: SHOP }, { $set: { shopName: 'x' } }, { new: true, lean: true }));
  });

  it('toJSON never holds a plain token', async () => {
    const json = JSON.stringify(await Store.findOne({ shopDomain: SHOP }));
    for (const plain of Object.values(TOKENS)) expect(json).not.toContain(plain);
  });
});

describe('tokens saved before phase 125', () => {
  beforeEach(() => Store.collection.insertOne({ shopDomain: SHOP, ...TOKENS }));

  it('still read as they are', async () => {
    expectPlain(await Store.findOne({ shopDomain: SHOP }));
    expectPlain(await Store.findOne({ shopDomain: SHOP }).lean());
  });

  it('are sealed once at start, and stay readable', async () => {
    expect(await encryptStoredTokens(Store)).toBe(1);
    expectSealed(await raw());
    expectPlain(await Store.findOne({ shopDomain: SHOP }).lean());
    expect(await encryptStoredTokens(Store)).toBe(0);
  });
});

describe('keys', () => {
  it('without APP_CREDENTIALS_KEY: saved plain with a warning, so installs never break', () => {
    const key = process.env.APP_CREDENTIALS_KEY;
    delete process.env.APP_CREDENTIALS_KEY;
    try {
      expect(sealToken('shpat_nokey')).toBe('shpat_nokey');
    } finally {
      process.env.APP_CREDENTIALS_KEY = key;
    }
  });

  it('a token sealed with another key opens as null, and nothing is logged with it', () => {
    const sealed = sealToken('shpat_other');
    const key = process.env.APP_CREDENTIALS_KEY;
    process.env.APP_CREDENTIALS_KEY = require('crypto').randomBytes(32).toString('hex');
    try {
      expect(openToken(sealed)).toBeNull();
      for (const call of console.warn.mock.calls) expect(call.join(' ')).not.toContain('shpat_other');
    } finally {
      process.env.APP_CREDENTIALS_KEY = key;
    }
    expect(openToken(sealed)).toBe('shpat_other');
  });
});
