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
const { widgetSeenAt } = require('../utils/widgetSeen');
const mongoose = require('mongoose');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const { offeredPlan } = require('../utils/plans');
const Reel = require('../models/Reel');
const ReelConfig = require('../models/ReelConfig');
const reelFiles = require('../services/reelFiles');
const instagram = require('../services/instagram');
const { classifyLink, parseInstagramReel, pickerItem } = require('../utils/reelSources');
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
    source: r.source || 'upload',
    permalink: r.permalink || '',
    embedUrl: r.embedUrl || '',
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
  if (err && err.notConnected) return res.status(409).json({ error: err.message, field: 'instagram' });
  if (err && err.needsPermission) return res.json({ needsPermission: true, error: err.message });
  if (err && err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
  if (err && err.copyReason) {
    console.warn('[reels] video copy failed:', err.copyReason, err.detail); // never the link
    return res.status(400).json({ error: err.message, field: 'url' });
  }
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
      // Phase 158: is the Reels block on these pages of the theme?
      seen: { home: !!widgetSeenAt(req.store, 'reelsHome'), product: !!widgetSeenAt(req.store, 'reelsProduct') },
    });
  } catch (err) {
    return sendError(res, err, 'load your reels');
  }
});

router.post('/:shopDomain/upload-target', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    if (!(await roomFor(req.store))) return res.status(409).json({ error: LIMIT_ERROR(req.store), field: 'limit' });
    const file = checkUpload(req.body);
    const target = await reelFiles.createUploadTarget(shop, file);
    return res.json({ target });
  } catch (err) {
    return sendError(res, err, 'start the upload');
  }
});

const LIMIT_ERROR = (store) => `Your plan allows ${reelLimit(store)} reels. Delete one, or move to the ${offeredPlan().name} plan to add more.`;

/** Fields the seller set (products, pages, caption), with defaults. */
function sellerFields(b) {
  return sanitizeReelPatch({
    productIds: (b && b.productIds) || [],
    pages: b && Array.isArray(b.pages) && b.pages.length ? b.pages : PAGES.slice(),
    caption: (b && b.caption) || '',
  });
}

/** Saves a new reel at the end of the list. */
async function addReel(shop, fields) {
  const last = await Reel.findOne({ shopDomain: shop }).sort({ position: -1 }).select('position').lean();
  const doc = await Reel.create({
    shopDomain: shop,
    enabled: true,
    position: last ? (last.position || 0) + 1 : 0,
    ...fields,
  });
  return doc.toObject();
}

async function roomFor(store, extra = 1) {
  const limit = reelLimit(store);
  if (limit === null) return true;
  const count = await Reel.countDocuments({ shopDomain: store.shopDomain });
  return count + extra <= limit;
}

router.post('/:shopDomain', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const b = req.body || {};
    const resourceUrl = String(b.resourceUrl || '');
    if (!/^https:\/\/[^\s]+$/.test(resourceUrl) || resourceUrl.length > 2000) {
      return res.status(400).json({ error: 'The upload did not finish. Try again.', field: 'file' });
    }
    if (!(await roomFor(req.store))) return res.status(409).json({ error: LIMIT_ERROR(req.store), field: 'limit' });
    const patch = sellerFields(b);
    const { fileId } = await reelFiles.createVideoFile(shop, resourceUrl, patch.caption);
    const duration = Number(b.durationSec);
    const reel = await addReel(shop, {
      source: 'upload',
      fileId,
      status: 'processing',
      durationSec: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
      ...patch,
    });
    return res.status(201).json({ reel: adminReel(reel) });
  } catch (err) {
    return sendError(res, err, 'save the reel');
  }
});

/**
 * POST /api/reels/:shopDomain/from-link  { url, productIds, pages, caption }
 * An Instagram reel link is shown in Instagram's embedded player (ready at once). A direct video file
 * link (.mp4, Dropbox, Google Drive) is copied into Shopify Files (reelFiles.importVideo).
 */
router.post('/:shopDomain/from-link', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const b = req.body || {};
    const link = classifyLink(b.url);
    if (!(await roomFor(req.store))) return res.status(409).json({ error: LIMIT_ERROR(req.store), field: 'limit' });
    const patch = sellerFields(b);
    if (link.kind === 'instagram') {
      const dup = await Reel.findOne({ shopDomain: shop, embedUrl: link.embedUrl }).select('_id').lean();
      if (dup) return res.status(409).json({ error: 'This reel is already in your list.', field: 'url' });
      const reel = await addReel(shop, {
        source: 'embed', status: 'ready', embedUrl: link.embedUrl, permalink: link.permalink, ...patch,
      });
      return res.status(201).json({ reel: adminReel(reel) });
    }
    const { fileId } = await reelFiles.importVideo(shop, link.url, patch.caption);
    const reel = await addReel(shop, { source: 'link', fileId, status: 'processing', ...patch });
    return res.status(201).json({ reel: adminReel(reel) });
  } catch (err) {
    return sendError(res, err, 'add the reel');
  }
});

// ── Instagram account (Connect Instagram, services/instagram.js) ────────────
router.get('/:shopDomain/instagram', auth, async (req, res) => {
  try {
    return res.json(await instagram.status(req.store.shopDomain));
  } catch (err) {
    return sendError(res, err, 'check Instagram');
  }
});

router.get('/:shopDomain/instagram/connect-url', auth, (req, res) => {
  const url = instagram.connectUrl(req.store.shopDomain);
  if (!url) return res.status(503).json({ error: 'Connect Instagram is not set up yet.' });
  return res.json({ url });
});

router.delete('/:shopDomain/instagram', auth, async (req, res) => {
  try {
    await instagram.disconnect(req.store.shopDomain);
    return res.json({ ok: true });
  } catch (err) {
    return sendError(res, err, 'disconnect Instagram');
  }
});

/** Meta refuses the saved token: forget it, so the screen offers Connect again. The log keeps Meta's code. */
async function connectionLost(req, res, err) {
  console.warn('[reels] Instagram connection lost:', err.message);
  await instagram.disconnect(req.store.shopDomain).catch(() => {});
  const error = err.expired
    ? 'Your Instagram connection expired. Connect it again.'
    : 'Instagram did not let us read this account. Connect it again.';
  return res.status(409).json({ error, field: 'instagram' });
}

/** GET /api/reels/:shopDomain/instagram/media?after=&account= (account: one of the shared accounts) */
router.get('/:shopDomain/instagram/media', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const page = await instagram.listMedia(shop, { after: req.query.after, account: req.query.account });
    const imported = new Set((await Reel.find({ shopDomain: shop, igMediaId: { $ne: '' } }).select('igMediaId').lean())
      .map((r) => r.igMediaId));
    return res.json({ items: page.items.map((m) => pickerItem(m, imported)).filter(Boolean), after: page.after });
  } catch (err) {
    if (err && (err.expired || err.lostAccess)) return connectionLost(req, res, err);
    return sendError(res, err, 'load your Instagram reels');
  }
});

// What the seller reads when a picked reel could not be copied. "Check the link" makes no sense here.
const IMPORT_FAILED = 'Could not copy this reel. Please try again.';

/**
 * POST /api/reels/:shopDomain/instagram/import { mediaId, asLink, pages, productIds, caption }
 * Copies ONE reel into Shopify Files; the admin sends the picked reels one after another, so no request runs long.
 * Instagram sends no file for some reels (mostly those with its music): the answer is then { noFile, error }, and
 * the same call with asLink: true adds the reel by its link, played in Instagram's own player.
 */
router.post('/:shopDomain/instagram/import', auth, async (req, res) => {
  try {
    const shop = req.store.shopDomain;
    const b = req.body || {};
    const id = String(b.mediaId || '');
    if (!/^\d{1,30}$/.test(id)) return res.status(400).json({ error: 'Pick a reel.', field: 'mediaId' });
    if (!(await roomFor(req.store))) return res.status(409).json({ error: LIMIT_ERROR(req.store), field: 'limit' });
    const patch = sellerFields(b);
    const m = await instagram.getMedia(shop, id);
    const link = parseInstagramReel(m.permalink);
    const same = [{ igMediaId: id }, ...(b.asLink === true && link ? [{ embedUrl: link.embedUrl }] : [])];
    if (await Reel.exists({ shopDomain: shop, $or: same })) {
      return res.status(409).json({ error: 'This reel is already in your list.', field: 'mediaId' });
    }
    if (m.media_type !== 'VIDEO') return res.status(400).json({ error: 'This post is not a video.', field: 'mediaId' });
    const fields = { igMediaId: id, ...patch, caption: patch.caption || String(m.caption || '').split('\n')[0].slice(0, 120) };
    if (b.asLink === true && link) {
      const reel = await addReel(shop, {
        source: 'embed', status: 'ready', embedUrl: link.embedUrl, permalink: link.permalink, ...fields,
      });
      return res.status(201).json({ reel: adminReel(reel) });
    }
    if (!m.media_url) {
      const error = 'Instagram gave no video file, often due to its music.';
      return link ? res.json({ noFile: true, error }) : res.status(400).json({ error, field: 'mediaId' });
    }
    const { fileId } = await reelFiles.importVideo(shop, m.media_url, fields.caption);
    const reel = await addReel(shop, {
      source: 'instagram', fileId, status: 'processing', permalink: m.permalink || '', posterUrl: m.thumbnail_url || '', ...fields,
    });
    return res.status(201).json({ reel: adminReel(reel) });
  } catch (err) {
    if (err && err.expired) return connectionLost(req, res, err);
    if (err && ['link', 'unreachable'].includes(err.copyReason)) err.message = IMPORT_FAILED;
    return sendError(res, err, 'copy this reel');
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
      if (reel.fileId) await reelFiles.deleteFile(shop, reel.fileId);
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
