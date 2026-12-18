const express = require('express');
const mongoose = require('mongoose');
const { requireAuth, requireStoreOwner } = require('../middleware/requireOwner');
const fake = require('../utils/fakeOrderCheck');

// Phase 117 — Fake order check: settings, mark an order refused / fake, the flagged phones list.
const router = express.Router();

async function payload(shopDomain) {
  const [settings, flagged] = await Promise.all([fake.getSettings(shopDomain), fake.flaggedList(shopDomain)]);
  return { settings, flagged };
}

/** GET /api/fake-order-check/:shopDomain -> { settings: { enabled, action }, flagged: [...] } */
router.get('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    return res.json(await payload(req.store.shopDomain));
  } catch (err) {
    console.error('[fake-order] load error:', err.message);
    return res.status(500).json({ error: 'Could not load the fake order check' });
  }
});

/** PUT /api/fake-order-check/:shopDomain  body: { enabled, action: 'warn'|'online'|'block' } */
router.put('/:shopDomain', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const checked = fake.sanitizeSettings(req.body || {});
    if (!checked.ok) return res.status(400).json({ error: checked.error });
    await fake.saveSettings(req.store.shopDomain, checked.settings);
    return res.json(await payload(req.store.shopDomain));
  } catch (err) {
    console.error('[fake-order] save error:', err.message);
    return res.status(500).json({ error: 'Could not save the fake order check' });
  }
});

/** POST /api/fake-order-check/:shopDomain/orders/:id/flag  body: { flag: 'refused'|'fake'|'' } */
router.post('/:shopDomain/orders/:id/flag', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    const flag = (req.body && req.body.flag) || '';
    if (flag && !fake.FLAGS.includes(flag)) return res.status(400).json({ error: 'Unknown mark' });
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ error: 'Order not found' });
    const order = await fake.setFlag(req.store.shopDomain, req.params.id, flag);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    return res.json({ ok: true, order: { _id: order._id, flag: order.flag, flaggedAt: order.flaggedAt } });
  } catch (err) {
    console.error('[fake-order] flag error:', err.message);
    return res.status(500).json({ error: 'Could not mark the order' });
  }
});

/** POST /api/fake-order-check/:shopDomain/unblock  body: { key } — key from the flagged list */
router.post('/:shopDomain/unblock', requireAuth, requireStoreOwner, async (req, res) => {
  try {
    await fake.unblockPhone(req.store.shopDomain, (req.body && req.body.key) || '');
    return res.json(await payload(req.store.shopDomain));
  } catch (err) {
    console.error('[fake-order] unblock error:', err.message);
    return res.status(500).json({ error: 'Could not unblock' });
  }
});

module.exports = router;
