'use strict';

/**
 * "Find my size" — admin settings.
 *   GET /api/size-finder/:shopDomain/config   settings (defaults + Indian starter charts if never saved)
 *   PUT /api/size-finder/:shopDomain/config   save settings ({ settings })
 * Both: requireAuth + requireStoreOwner, scoped by shopDomain from the verified token.
 */

const express = require('express');
const { widgetSeenAt } = require('../utils/widgetSeen');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const SizeFinderConfig = require('../models/SizeFinderConfig');
const {
  sanitizeSettings, withDefaults, sanitizeChart, sanitizeAnswers, estimateBody, recommendSize,
  STORE_TYPE_CATALOG, MEASURE_TYPES, publicMeasure, sanitizeMeasureChart, sanitizeMeasure, recommendByMeasure,
  BABY, sanitizeBabyChart, sanitizeBabyAnswers, recommendBaby, PRODUCT_WORDS, KIND_NAMES,
  LEHENGA, sanitizeLehengaChart, sanitizeLehengaAnswers, recommendLehenga,
} = require('../utils/sizeFinder');

// What the admin needs besides the settings: the search words and each measure type's words/ranges.
const ADMIN_META = {
  storeTypes: STORE_TYPE_CATALOG,
  measureTypes: Object.fromEntries(Object.keys(MEASURE_TYPES).map((t) => [t, publicMeasure(t)])),
  babyType: BABY,
  lehengaType: LEHENGA, // phase 41: lehenga / chaniya choli chart fields and words
  // Products whose name / type / tags have these words get that kind's finder in any store (phase 21).
  productWords: PRODUCT_WORDS,
  kindNames: KIND_NAMES,
};

const router = express.Router();

router.get('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const doc = await SizeFinderConfig.findOne({ shopDomain: req.store.shopDomain }).lean();
    return res.json({ settings: withDefaults(doc), ...ADMIN_META, seenAt: widgetSeenAt(req.store, 'size') });
  } catch (err) {
    console.error('[size-finder] GET config error:', err.message);
    return res.status(500).json({ error: 'Could not load the size finder settings' });
  }
});

router.put('/:shopDomain/config', requireAuth, requireStoreOwner, async (req, res) => {
  let clean;
  try {
    clean = sanitizeSettings(req.body && req.body.settings);
  } catch (err) {
    if (err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
    console.error('[size-finder] PUT validation error:', err.message);
    return res.status(500).json({ error: 'Could not save the size finder settings' });
  }
  try {
    const shop = req.store.shopDomain;
    const doc = await SizeFinderConfig.findOneAndUpdate(
      { shopDomain: shop },
      { $set: { ...clean, updatedAt: new Date() }, $setOnInsert: { shopDomain: shop } },
      { upsert: true, new: true }
    ).lean();
    return res.json({ settings: withDefaults(doc), ...ADMIN_META });
  } catch (err) {
    console.error('[size-finder] PUT config error:', err.message);
    return res.status(500).json({ error: 'Could not save the size finder settings' });
  }
});

/**
 * POST /api/size-finder/:shopDomain/preview — the admin's live preview.
 * Body: { chart (rows for the chosen gender, may be unsaved), answers { gender, heightCm, weightKg,
 * shape, fit } } → { size, outOfRange, reasons }. Same maths as the storefront; nothing is saved.
 */
router.post('/:shopDomain/preview', requireAuth, requireStoreOwner, (req, res) => {
  // Shoes / rings / bangles: { storeType, chart: [{ size, value }], value }.
  // Baby: { storeType: 'baby', chart: [{ size, maxLength, maxWeight, maxAge }], answers }.
  const type = req.body && req.body.storeType;
  // Lehenga: { storeType: 'lehenga', chart: [lehenga rows], answers: { heightCm, bustCm, waistCm, hipsCm | weightKg, shape } }.
  if (type === 'lehenga') {
    const answers = sanitizeLehengaAnswers(req.body.answers);
    if (!answers) return res.status(400).json({ error: 'The height or measurements are out of range' });
    let rows;
    try {
      rows = sanitizeLehengaChart(req.body.chart);
    } catch (err) {
      if (err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
      return res.status(500).json({ error: 'Could not work out a size' });
    }
    if (!rows.length) return res.status(400).json({ error: 'This size chart is empty' });
    const r = recommendLehenga(rows, answers);
    return res.json({ size: r.size, outOfRange: r.outOfRange, reasons: r.reasons });
  }
  if (type === 'baby') {
    const answers = sanitizeBabyAnswers(req.body.answers);
    if (!answers) return res.status(400).json({ error: 'The baby’s details are out of range' });
    let rows;
    try {
      rows = sanitizeBabyChart(req.body.chart);
    } catch (err) {
      if (err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
      return res.status(500).json({ error: 'Could not work out a size' });
    }
    if (!rows.length) return res.status(400).json({ error: 'This size chart is empty' });
    const r = recommendBaby(rows, answers);
    return res.json({ size: r.size, outOfRange: r.outOfRange, reasons: r.reasons });
  }
  if (MEASURE_TYPES[type]) {
    const value = sanitizeMeasure(req.body.value, type);
    if (value == null) return res.status(400).json({ error: 'The measurement is out of range' });
    let rows;
    try {
      rows = sanitizeMeasureChart(req.body.chart, type);
    } catch (err) {
      if (err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
      return res.status(500).json({ error: 'Could not work out a size' });
    }
    if (!rows.length) return res.status(400).json({ error: 'This size chart is empty' });
    const r = recommendByMeasure(rows, value, type);
    return res.json({ size: r.size, outOfRange: r.outOfRange, reasons: r.reasons });
  }
  const answers = sanitizeAnswers(req.body && req.body.answers);
  if (!answers) return res.status(400).json({ error: 'Height or weight is out of range' });
  let chart;
  try {
    chart = sanitizeChart(req.body && req.body.chart, answers.gender);
  } catch (err) {
    if (err.isValidation) return res.status(400).json({ error: err.message, field: err.field });
    return res.status(500).json({ error: 'Could not work out a size' });
  }
  if (!chart.length) return res.status(400).json({ error: 'This size chart is empty' });
  const result = recommendSize(chart, estimateBody(answers), answers.fit);
  return res.json({ size: result.size, outOfRange: result.outOfRange, reasons: result.reasons });
});

/**
 * Try-on pictures the seller uploads (phase 47) — free, no AI.
 *   GET    /:shopDomain/tryon                    products with pictures: [{ productId, productTitle, bodies }]
 *   GET    /:shopDomain/tryon/:productId         that product's pictures: [{ body, image (data URL), updatedAt }]
 *   PUT    /:shopDomain/tryon/:productId/:body   { image: data URL, productTitle } → saved (shown to shoppers)
 *   DELETE /:shopDomain/tryon/:productId/:body
 */
const TryOnImage = require('../models/TryOnImage');
const T = require('../utils/tryOnImages');

function tryOnParams(req, res) {
  const { productId, body } = req.params;
  if (!T.PRODUCT_ID_RE.test(String(productId))) { res.status(400).json({ error: 'Pick a product again.' }); return false; }
  if (body !== undefined && !T.BODIES.includes(body)) { res.status(400).json({ error: 'Pick Slim, Average or Curvy.' }); return false; }
  return true;
}

router.get('/:shopDomain/tryon', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const rows = await TryOnImage.find({ shopDomain: req.store.shopDomain })
      .select('productId productTitle body updatedAt').sort({ updatedAt: -1 }).lean();
    const byId = new Map();
    for (const r of rows) {
      if (!byId.has(r.productId)) byId.set(r.productId, { productId: r.productId, productTitle: r.productTitle || '', bodies: [] });
      const p = byId.get(r.productId);
      p.bodies.push(r.body);
      if (!p.productTitle && r.productTitle) p.productTitle = r.productTitle;
    }
    return res.json({ products: [...byId.values()], maxProducts: T.MAX_PRODUCTS });
  } catch (err) {
    console.error('[size-finder] tryon list error:', err.message);
    return res.status(500).json({ error: 'Could not load the try-on pictures' });
  }
});

router.get('/:shopDomain/tryon/:productId', requireAuth, requireStoreOwner, async (req, res) => {
  if (!tryOnParams(req, res)) return undefined;
  try {
    const rows = await TryOnImage.find({ shopDomain: req.store.shopDomain, productId: String(req.params.productId) })
      .select('body mime data updatedAt').lean();
    const images = rows.map((r) => ({
      body: r.body,
      image: `data:${r.mime};base64,${Buffer.from(r.data.buffer || r.data).toString('base64')}`,
      updatedAt: r.updatedAt,
    }));
    return res.json({ images });
  } catch (err) {
    console.error('[size-finder] tryon get error:', err.message);
    return res.status(500).json({ error: 'Could not load the try-on pictures' });
  }
});

router.put('/:shopDomain/tryon/:productId/:body', requireAuth, requireStoreOwner, async (req, res) => {
  if (!tryOnParams(req, res)) return undefined;
  const pic = T.parseImage(req.body && req.body.image);
  if (pic.error) return res.status(400).json({ error: pic.error });
  const shop = req.store.shopDomain;
  const productId = String(req.params.productId);
  try {
    const known = await TryOnImage.exists({ shopDomain: shop, productId });
    if (!known) {
      const count = (await TryOnImage.distinct('productId', { shopDomain: shop })).length;
      if (count >= T.MAX_PRODUCTS) {
        return res.status(400).json({ error: `You can add pictures to ${T.MAX_PRODUCTS} products. Delete some first.` });
      }
    }
    const productTitle = T.cleanTitle(req.body && req.body.productTitle);
    await TryOnImage.updateOne(
      { shopDomain: shop, productId, body: req.params.body },
      { $set: { mime: pic.mime, data: pic.data, bytes: pic.data.length, status: 'approved', updatedAt: new Date(), ...(productTitle ? { productTitle } : {}) } },
      { upsert: true }
    );
    if (productTitle) await TryOnImage.updateMany({ shopDomain: shop, productId }, { $set: { productTitle } });
    return res.json({ ok: true, body: req.params.body, bytes: pic.data.length });
  } catch (err) {
    console.error('[size-finder] tryon save error:', err.message);
    return res.status(500).json({ error: 'Could not save the picture. Try again.' });
  }
});

router.delete('/:shopDomain/tryon/:productId/:body', requireAuth, requireStoreOwner, async (req, res) => {
  if (!tryOnParams(req, res)) return undefined;
  try {
    await TryOnImage.deleteOne({ shopDomain: req.store.shopDomain, productId: String(req.params.productId), body: req.params.body });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[size-finder] tryon delete error:', err.message);
    return res.status(500).json({ error: 'Could not delete the picture. Try again.' });
  }
});

module.exports = router;
