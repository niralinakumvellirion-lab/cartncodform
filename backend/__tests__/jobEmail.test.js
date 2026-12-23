'use strict';
/** Phase 159 — who an automatic email goes to. */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
jest.setTimeout(60000);
const AbandonedCustomer = require('../models/AbandonedCustomer');
const Profile = require('../models/Profile');
const { resolveJobEmail } = require('../services/jobEmail');

const SHOP = 'mail.myshopify.com';
let mongod;
beforeAll(async () => { mongod = await MongoMemoryServer.create(); await mongoose.connect(mongod.getUri()); });
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(() => Promise.all([AbandonedCustomer.deleteMany({}), Profile.deleteMany({})]));

const profile = (extra = {}) => Profile.create({ shopDomain: SHOP, channels: { email: { address: 'p@example.com' } }, ...extra });
const cart = (extra = {}) => AbandonedCustomer.create({
  shopDomain: SHOP, sessionId: 'c1', cartItems: [{ title: 'Kurta', quantity: 1, price: 20 }], cartValue: 20, ...extra,
});
const job = (p, extra = {}) => ({ shopDomain: SHOP, profileId: p && p._id, cartToken: 'c1', ...extra });

it("the cart's own email comes first", async () => {
  await cart({ email: 'c@example.com' });
  const r = await resolveJobEmail(job(await profile()));
  expect(r).toMatchObject({ hasCart: true, customer: { email: 'c@example.com' } });
});

it('a cart without an email uses the profile email and keeps its items', async () => {
  await cart();
  const r = await resolveJobEmail(job(await profile()));
  expect(r).toMatchObject({ hasCart: true, customer: { email: 'p@example.com', cartValue: 20, shopDomain: SHOP } });
  expect(r.customer.cartItems[0].title).toBe('Kurta');
});

it('no cart: the profile email, from channels or else identifiers', async () => {
  expect(await resolveJobEmail(job(await profile()))).toEqual({ hasCart: false, customer: { shopDomain: SHOP, email: 'p@example.com' } });
  const p = await profile({ channels: {}, identifiers: { emails: ['i@example.com'] } });
  expect((await resolveJobEmail(job(p))).customer.email).toBe('i@example.com');
});

it('someone who unsubscribed gets nothing, even with an email on the cart', async () => {
  await cart({ email: 'c@example.com' });
  expect(await resolveJobEmail(job(await profile({ suppressed: true })))).toEqual({ skip: 'profile_suppressed' });
});

it("never another shopper's cart, and never another store's profile", async () => {
  await cart({ sessionId: undefined, email: 'other@example.com' });
  expect((await resolveJobEmail(job(await profile(), { cartToken: null }))).customer.email).toBe('p@example.com');
  const foreign = await profile({ shopDomain: 'x.myshopify.com' });
  expect(await resolveJobEmail(job(foreign))).toEqual({ skip: 'No customer email for this cart' });
});

it('no email anywhere is skipped', async () => {
  expect(await resolveJobEmail(job(null))).toEqual({ skip: 'No customer email for this cart' });
});
