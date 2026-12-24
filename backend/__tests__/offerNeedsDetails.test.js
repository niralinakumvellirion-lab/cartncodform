'use strict';
// Phase 167: each offer says who gets the discount: every shopper, or only those who filled in the popup.

const { offerNeedsDetails, popupAsksDetails, ASKING_STYLE_IDS, RULE_KEYS } = require('../utils/tiersNeedDetails');
const { sanitizeOffer, toApi } = require('../utils/offers');

const asking = { popup: { enabled: true, styleId: 'offer_clean' } };
const plain = { popup: { enabled: true, styleId: 'classic' } };
const offer = (needsDetails) => ({ volume: { needsDetails } });

describe('can the popup ask for details?', () => {
  test('only the popup designs the storefront saves details from count', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-push.js'), 'utf8');
    const ids = src.match(/var CCF_SKETCH_STYLE_IDS = \[([^\]]+)\]/)[1].match(/\w+/g);
    expect([...ASKING_STYLE_IDS].sort()).toEqual([...ids].sort());
  });
  test('a new store (plain popup) can not', () => {
    expect(popupAsksDetails(plain)).toBe(false);
    expect(popupAsksDetails({ popup: { enabled: true } })).toBe(false);
    expect(popupAsksDetails({ popup: {} })).toBe(false);
    expect(popupAsksDetails(null)).toBe(false);
  });
  test('popup off: no', () => {
    expect(popupAsksDetails({ popup: { enabled: false, styleId: 'offer_clean' } })).toBe(false);
  });
  test('both the computer and the phone popup must ask', () => {
    expect(popupAsksDetails(asking)).toBe(true);
    const phone = (on, styleId) => ({ popup: { ...asking.popup, mobileStyleOverride: on }, mobilePopup: { styleId } });
    expect(popupAsksDetails(phone(true, 'top_bar'))).toBe(false);
    expect(popupAsksDetails(phone(false, 'top_bar'))).toBe(true); // the phone follows the computer
    expect(popupAsksDetails(phone(true, 'offer_sheet'))).toBe(true);
    expect(popupAsksDetails({ ...phone(true, 'offer_sheet'), popup: { enabled: true, styleId: 'classic', mobileStyleOverride: true } })).toBe(false);
  });
});

describe('who gets the discount', () => {
  test('every shopper: never waits', () => {
    expect(offerNeedsDetails(offer(false), asking)).toBe(false);
  });
  test('shoppers who fill in the popup: waits, but only when the popup asks', () => {
    expect(offerNeedsDetails(offer(true), asking)).toBe(true);
    expect(offerNeedsDetails(offer(true), plain)).toBe(false);
  });
  test('an offer older than the choice keeps waiting as before', () => {
    expect(offerNeedsDetails(offer(undefined), asking)).toBe(true);
    expect(offerNeedsDetails(offer(undefined), plain)).toBe(false);
  });
});

describe('saving the choice', () => {
  const body = { name: 'A', enabled: true, discountType: 'percent', tiers: [{ minQty: 2, percent: 5 }] };
  test('a new offer is for every shopper unless the seller says otherwise', () => {
    expect(sanitizeOffer(body, null).volume.needsDetails).toBe(false);
    expect(sanitizeOffer({ ...body, needsDetails: true }, null).volume.needsDetails).toBe(true);
  });
  test('turning an older offer on or off does not make the choice for the seller', () => {
    const old = { _id: '1', ...sanitizeOffer(body, null) };
    delete old.volume.needsDetails;
    expect(sanitizeOffer({ enabled: false }, old).volume).not.toHaveProperty('needsDetails');
    expect(toApi(old).needsDetails).toBeNull();
  });
  test('kept by a save that does not mention it; a wrong value is refused', () => {
    const saved = { _id: '1', ...sanitizeOffer({ ...body, needsDetails: true }, null) };
    expect(sanitizeOffer({ enabled: false }, saved).volume.needsDetails).toBe(true);
    expect(toApi(saved).needsDetails).toBe(true);
    expect(() => sanitizeOffer({ needsDetails: 'yes' }, saved)).toThrow(/needsDetails/);
  });
  test('the popup save syncs the discounts when a field the rule reads changed', () => {
    expect(RULE_KEYS).toEqual(['popup.enabled', 'popup.styleId', 'popup.mobileStyleOverride', 'mobilePopup.styleId']);
    const src = require('fs').readFileSync(require('path').join(__dirname, '../routes/profiles.js'), 'utf8');
    expect(src).toMatch(/RULE_KEYS\.some\(\(k\) => k in set\)/);
  });
});

describe('the popup page has no store-wide switch', () => {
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
      ['a.myshopify.com', ['tiersRuleSyncedAt', 'tiersRuleVersion']],
      ['b.myshopify.com', ['tiersRuleSyncedAt', 'tiersRuleVersion']],
    ]);
  });
});
