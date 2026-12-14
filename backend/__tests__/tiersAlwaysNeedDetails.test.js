'use strict';
// Phase 109b — "tier discount only after popup details" is always on (no switch).

const { tiersNeedDetails } = require('../utils/tiersNeedDetails');

describe('tier discount after popup details: always on', () => {
  test('on whenever the popup is on, whatever the old switch said', () => {
    expect(tiersNeedDetails({ popup: { enabled: true, tiersNeedDetails: false } })).toBe(true);
    expect(tiersNeedDetails({ popup: { enabled: true } })).toBe(true);
    expect(tiersNeedDetails({ popup: {} })).toBe(true);
  });
  test('popup off: no way to give details, so tier prices apply to all', () => {
    expect(tiersNeedDetails({ popup: { enabled: false, tiersNeedDetails: true } })).toBe(false);
    expect(tiersNeedDetails(null)).toBe(false);
  });
});

describe('admin and API have no switch', () => {
  const fs = require('fs');
  const path = require('path');
  test('Popup page shows no toggle for it', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../frontend/app/admin/screens/Settings.jsx'), 'utf8');
    expect(src).not.toMatch(/toggleTiersNeedDetails/);
    expect(src).not.toMatch(/aria-label="Tier discount only after popup details"/);
  });
  test('the popup save no longer accepts tiersNeedDetails', () => {
    const src = fs.readFileSync(path.join(__dirname, '../routes/profiles.js'), 'utf8');
    expect(src).not.toMatch(/set\['popup\.tiersNeedDetails'\]/);
  });
});

describe('one-time resync for older stores', () => {
  beforeEach(() => jest.resetModules());
  test('a failed sync is tried again on the next start', async () => {
    const updates = [];
    jest.doMock('../models/Store', () => ({
      find: () => ({ select: () => ({ lean: async () => [{ shopDomain: 'a.myshopify.com' }] }) }),
      updateOne: async (q) => { updates.push(q.shopDomain); },
    }));
    jest.doMock('../models/Offer', () => ({ countDocuments: async () => 2 }));
    const sync = require('../services/offerSync');
    await sync.resyncTiersNeedDetailsOnce(async () => ({ synced: false }));
    expect(updates).toEqual([]);
  });
  test('syncs stores with offers once, then marks them', async () => {
    const updates = [];
    jest.doMock('../models/Store', () => ({
      find: () => ({ select: () => ({ lean: async () => [{ shopDomain: 'a.myshopify.com' }, { shopDomain: 'b.myshopify.com' }] }) }),
      findOne: () => ({ select: () => ({ lean: async () => null }) }),
      updateOne: async (q, u) => { updates.push([q.shopDomain, Object.keys(u.$set)]); },
    }));
    jest.doMock('../models/Offer', () => ({
      countDocuments: async ({ shopDomain }) => (shopDomain === 'a.myshopify.com' ? 1 : 0),
      find: () => ({ sort: () => ({ lean: async () => [] }), lean: async () => [] }),
      updateMany: async () => {},
      updateOne: async () => {},
    }));
    const sync = require('../services/offerSync');
    const synced = [];
    await sync.resyncTiersNeedDetailsOnce(async (shop) => { synced.push(shop); return { synced: true }; });
    expect(synced).toEqual(['a.myshopify.com']); // only the store with offers
    expect(updates).toEqual([
      ['a.myshopify.com', ['tiersRuleSyncedAt']],
      ['b.myshopify.com', ['tiersRuleSyncedAt']],
    ]);
  });
});
