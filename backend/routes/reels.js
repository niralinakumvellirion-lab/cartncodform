'use strict';

/**
 * Shoppable reels — admin (phase 126). Every route: requireAuth + requireStoreOwner, scoped by the
 * shopDomain of the verified token (req.store.shopDomain).
 *   GET    /api/reels/:shopDomain                  reels, settings, plan limit
 *   POST   /api/reels/:shopDomain/upload-target    staged upload address for one video (browser uploads to Shopify)
 *   POST   /api/reels/:shopDomain                  save the uploaded video as a reel
 *   GET    /api/reels/:shopDomain/:id/status       re-check a processing video
 *   PATCH  /api/reels/:shopDomain/:id              products, pages, caption, on/off
 *   DELETE /api/reels/:shopDomain/:id              delete the reel and its Shopify file
 *   POST   /api/reels/:shopDomain/reorder          { ids: [...] } new order
 *   PUT    /api/reels/:shopDomain/config           { enabled, layout, title }
 * A store whose token lacks write_files gets 200 { needsPermission: true, error } so the screen can ask
 * the seller to approve the new permission.
 */

const express = require('express');
const mongoose = require('mongoose');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const Reel = require('../models/Reel');
const ReelConfig = require('../models/ReelConfig');
const reelFiles = require('../services/reelFiles');
const {
  reelLimit, canAddReel, checkUpload, sanitizeReelPatch, sanitizeConfig, configWithDefaults, reorderIds,
  cleanProductIds, MAX_PRODUCTS, PAGES,
} = require('../utils/reels');

const router = express.Router();
const auth = [requireAuth, requireStoreOwner];
const STATUS_CHECKS_PER_LIST = 5;

function adminReel(r, products) {
  const ids = r.productIds || [];
  return {
    id: String(r._id),
    status: r.status,
    videoUrl: r.videoUrl || '',
    posterUrl: r.posterUrl || '',
    durationSec: r.durationSec,
    caption: r.caption || '',
    productIds: ids,
    // Names and pictures for the list. A draft or deleted product is left out.
    products: products ? ids.map((id) => products.get(String(id))).filter(Boolean)
      .map((p) => ({ id: p.id, title: p.title, image: p.image || '' })) : [],
    pages: r.pages || [],
    enabled: r.enabled !== false,
    position: r.position || 0,
    views: r.views || 0,
    productTaps: r.productTaps || 0,
    addToCarts: r.addToCarts || 0,
    createdAt: r.createdAt,
  };
}

function sendError(res, err, what) {
  if (err && err.needsPermission) return res.json({ needsPermission: true, error: err.message });
  if (err && err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
  console.error(`[reels] ${what} error:`, err && err.message);
  return res.status(500).json({ error: `Could not ${what}. Please try again.` });
}

/** Asks Shopify about a processing reel and saves the result. Returns the updated reel. */
async function refreshStatus(reel) {
  if (reel.status !== 'processing') return reel;
  const s = await reelFiles.videoStatus(reel.shopDomain, reel.fileId);
  if (s.status === 'processing') return reel;
  const $set = s.status === 'ready'
    ? { status: 'ready', videoUrl: s.videoUrl, posterUrl: s.posterUrl, durationSec: s.durationSec }
    : { status: 'failed' };
  return Reel.findOneAndUpdate({ _id: reel._id, shopDomain: reel.shopDomain }, { $set }, { new: true }).lean();
}

function validId(id) {
  return mongoose.isValidObjectId(id);
}

router.get('/:shopDomain', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    let reels = await Reel.find({ shopDomain: shop }).sort({ position: 1, createdAt: 1 }).lean();
    let checks = 0;
    reels = await Promise.all(reels.map(async (r) => {
      if (r.status !== 'processing' || checks >= STATUS_CHECKS_PER_LIST) return r;
      checks += 1;
      try { return (await refreshStatus(r)) || r; } catch { return r; }
    }));
    const cfg = await ReelConfig.findOne({ shopDomain: shop }).lean();
    let products = new Map();
    try {
      products = await reelFiles.productsForReels(shop, reels.flatMap((r) => r.productIds || []));
    } catch (err) {
      if (!err || !err.needsPermission) console.warn('[reels] product lookup failed:', err && err.message);
    }
    return res.json({
      reels: reels.map((r) => adminReel(r, products)),
      config: configWithDefaults(cfg),
      limit: reelLimit(req.store),
      maxProducts: MAX_PRODUCTS,
    });
  } catch (err) {
    return sendError(res, err, 'load your reels');
  }
});

router.post('/:shopDomain/upload-target', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const count = await Reel.countDocuments({ shopDomain: shop });
    if (!canAddReel(req.store, count)) {
      return res.status(409).json({ error: `Your plan allows ${reelLimit(req.store)} reels. Delete one or upgrade to add more.`, field: 'limit' });
    }
    const file = checkUpload(req.body);
    const target = await reelFiles.createUploadTarget(shop, file);
    return res.json({ target });
  } catch (err) {
    return sendError(res, err, 'start the upload');
  }
});

router.post('/:shopDomain', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const b = req.body || {};
    const resourceUrl = String(b.resourceUrl || '');
    if (!/^https:\/\/[^\s]+$/.test(resourceUrl) || resourceUrl.length > 2000) {
      return res.status(400).json({ error: 'The upload did not finish. Try again.', field: 'file' });
    }
    const count = await Reel.countDocuments({ shopDomain: shop });
    if (!canAddReel(req.store, count)) {
      return res.status(409).json({ error: `Your plan allows ${reelLimit(req.store)} reels. Delete one or upgrade to add more.`, field: 'limit' });
    }
    const patch = sanitizeReelPatch({
      productIds: b.productIds || [],
      pages: b.pages && b.pages.length ? b.pages : PAGES.slice(),
      caption: b.caption || '',
    });
    const { fileId } = await reelFiles.createVideoFile(shop, resourceUrl, patch.caption);
    const last = await Reel.findOne({ shopDomain: shop }).sort({ position: -1 }).select('position').lean();
    const duration = Number(b.durationSec);
    const doc = await Reel.create({
      shopDomain: shop,
      fileId,
      status: 'processing',
      durationSec: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
      ...patch,
      enabled: true,
      position: last ? (last.position || 0) + 1 : 0,
    });
    return res.status(201).json({ reel: adminReel(doc.toObject()) });
  } catch (err) {
    return sendError(res, err, 'save the reel');
  }
});

router.post('/:shopDomain/reorder', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const owned = (await Reel.find({ shopDomain: shop }).sort({ position: 1, createdAt: 1 }).select('_id').lean()).map((r) => String(r._id));
    const order = reorderIds(req.body && req.body.ids, owned);
    if (order.length) {
      await Reel.bulkWrite(order.map((id, i) => ({
        updateOne: { filter: { _id: id, shopDomain: shop }, update: { $set: { position: i } } },
      })));
    }
    return res.json({ ok: true, ids: order });
  } catch (err) {
    return sendError(res, err, 'save the order');
  }
});

router.put('/:shopDomain/config', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const clean = sanitizeConfig(req.body);
    const doc = await ReelConfig.findOneAndUpdate(
      { shopDomain: shop },
      { $set: clean, $setOnInsert: { shopDomain: shop } },
      { upsert: true, new: true }
    ).lean();
    return res.json({ config: configWithDefaults(doc) });
  } catch (err) {
    return sendError(res, err, 'save the settings');
  }
});

router.get('/:shopDomain/:id/status', auth, async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Reel not found' });
  try {
    const reel = await Reel.findOne({ _id: req.params.id, shopDomain: req.store.shopDomain }).lean();
    if (!reel) return res.status(404).json({ error: 'Reel not found' });
    const updated = (await refreshStatus(reel)) || reel;
    return res.json({ reel: adminReel(updated) });
  } catch (err) {
    return sendError(res, err, 'check the video');
  }
});

router.patch('/:shopDomain/:id', auth, async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Reel not found' });
  try {
    const patch = sanitizeReelPatch(req.body);
    const reel = await Reel.findOneAndUpdate(
      { _id: req.params.id, shopDomain: req.store.shopDomain },
      { $set: patch },
      { new: true }
    ).lean();
    if (!reel) return res.status(404).json({ error: 'Reel not found' });
    return res.json({ reel: adminReel(reel) });
  } catch (err) {
    return sendError(res, err, 'save the reel');
  }
});

router.delete('/:shopDomain/:id', auth, async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Reel not found' });
  try {
    const shop = req.store.shopDomain;
    const reel = await Reel.findOne({ _id: req.params.id, shopDomain: shop }).lean();
    if (!reel) return res.status(404).json({ error: 'Reel not found' });
    try {
      await reelFiles.deleteFile(shop, reel.fileId);
    } catch (err) {
      // The reel still goes: a file left in Shopify Files is harmless and the seller can delete it there.
      console.warn('[reels] Shopify file delete failed:', err && err.message);
    }
    await Reel.deleteOne({ _id: reel._id, shopDomain: shop });
    return res.json({ ok: true });
  } catch (err) {
    return sendError(res, err, 'delete the reel');
  }
});

module.exports = router;
module.exports._test = { adminReel, cleanProductIds };
