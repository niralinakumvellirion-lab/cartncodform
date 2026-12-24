'use strict';

/**
 * Upsell offers admin API (Phase 85). Every change re-syncs all of the shop's offers to Shopify
 * (services/offerSync.js); a sync failure never fails the save, it comes back as syncError.
 *
 *   GET    /api/offers/:shopDomain            -> { offers, limits }
 *   POST   /api/offers/:shopDomain            -> { offer, synced, syncError }
 *   PATCH  /api/offers/:shopDomain/:id        -> { offer, synced, syncError }
 *   DELETE /api/offers/:shopDomain/:id        -> { deleted: true }
 *   POST   /api/offers/:shopDomain/sync       -> { synced, syncError, offers }
 */

const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

const Offer = require('../models/Offer');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { loadOffers } = require('../services/offers');
const { syncOffers, removeOfferDiscount } = require('../services/offerSync');
const { popupAsksDetails } = require('../utils/tiersNeedDetails');
const { sanitizeOffer, findConflict, toApi, MAX_OFFERS, MAX_PRODUCTS } = require('../utils/offers');

function shopOf(req) {
  return String(req.params.shopDomain || '').trim().toLowerCase();
}

async function syncAndRead(shop, offerId) {
  let sync;
  try {
    sync = await syncOffers(shop);
  } catch (err) {
    console.error('[offers] sync error (non-fatal):', err.message);
    sync = { synced: false, error: String(err.message || 'Sync failed').slice(0, 300), results: [] };
  }
  const mine = offerId ? (sync.results || []).find((r) => r.offerId === String(offerId)) : null;
  const synced = mine ? mine.synced : sync.synced;
  const syncError = mine ? (mine.error || null) : (sync.error || null);
  const offer = offerId ? await Offer.findById(offerId).lean() : null;
  return { offer: offer ? toApi(offer) : null, synced, syncError };
}

router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const offers = await loadOffers(shopOf(req));
    return res.json({
      offers: offers.map(toApi),
      limits: { maxOffers: MAX_OFFERS, maxProducts: MAX_PRODUCTS },
      // Phase 89: the shop's button colour, reported by the storefront ('' until a product page loads).
      themeColor: (req.store && req.store.themeColor) || '',
      // Phase 167: does the store's popup ask for an email or phone? Without it an offer can't wait for it.
      popupAsks: popupAsksDetails(req.store),
    });
  } catch (err) {
    console.error('[offers] GET error:', err.message);
    return res.status(500).json({ error: 'Could not load offers' });
  }
});

router.post('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = shopOf(req);
  try {
    const existing = await loadOffers(shop);
    let next;
    try {
      next = sanitizeOffer(req.body || {}, null);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    const conflict = findConflict([...existing, { ...next, _id: 'new' }], 'new');
    if (conflict) return res.status(400).json({ error: conflict });

    const created = await Offer.create({ shopDomain: shop, type: 'volume', ...next });
    return res.status(201).json(await syncAndRead(shop, created._id));
  } catch (err) {
    console.error('[offers] POST error:', err.message);
    return res.status(500).json({ error: 'Could not save the offer' });
  }
});

router.patch('/:shopDomain/:id', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = shopOf(req);
  const id = String(req.params.id || '');
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ error: 'Offer not found' });
  try {
    const existing = await loadOffers(shop);
    const current = existing.find((o) => String(o._id) === id);
    if (!current) return res.status(404).json({ error: 'Offer not found' });
    let next;
    try {
      next = sanitizeOffer(req.body || {}, current);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    const conflict = findConflict(existing.map((o) => (String(o._id) === id ? { ...o, ...next } : o)), id);
    if (conflict) return res.status(400).json({ error: conflict });

    await Offer.updateOne({ _id: current._id, shopDomain: shop }, { $set: next });
    return res.json(await syncAndRead(shop, current._id));
  } catch (err) {
    console.error('[offers] PATCH error:', err.message);
    return res.status(500).json({ error: 'Could not save the offer' });
  }
});

router.delete('/:shopDomain/:id', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = shopOf(req);
  const id = String(req.params.id || '');
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ error: 'Offer not found' });
  try {
    const offer = await Offer.findOne({ _id: id, shopDomain: shop }).lean();
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    // Remove the Shopify discount first: an offer deleted here but still live at checkout would be worse.
    try {
      await removeOfferDiscount(shop, offer.discountId, offer.nativeDiscountIds);
    } catch (err) {
      console.error('[offers] delete discount failed:', err.message);
      return res.status(502).json({ error: `Shopify did not remove the discount: ${String(err.message).slice(0, 200)}` });
    }
    await Offer.deleteOne({ _id: offer._id, shopDomain: shop });
    // Other offers may change (the all-products offer no longer leaves out this offer's products).
    const sync = await syncOffers(shop).catch((e) => ({ synced: false, error: e.message }));
    return res.json({ deleted: true, synced: sync.synced, syncError: sync.error || null });
  } catch (err) {
    console.error('[offers] DELETE error:', err.message);
    return res.status(500).json({ error: 'Could not delete the offer' });
  }
});

router.post('/:shopDomain/sync', requireAuth, requireStoreOwner, async (req, res) => {
  const shop = shopOf(req);
  try {
    const sync = await syncOffers(shop);
    const offers = await loadOffers(shop);
    return res.json({ synced: sync.synced, syncError: sync.error || null, offers: offers.map(toApi) });
  } catch (err) {
    console.error('[offers] sync error:', err.message);
    return res.json({ synced: false, syncError: String(err.message || 'Sync failed').slice(0, 300) });
  }
});

module.exports = router;
