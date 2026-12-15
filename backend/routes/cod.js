const express = require('express');
const CodOrder = require('../models/CodOrder');
const Store = require('../models/Store');
const { sendNewCodOrderEmail } = require('../utils/email');
const { sendPushToStore } = require('../utils/pushNotification');
const { requireAuth } = require('../middleware/requireOwner');
const { upsertProfile } = require('../services/profileService');
const { checkCodContact } = require('../utils/codChecks');

const router = express.Router();

/**
 * POST /api/cod/order
 * Public endpoint — the customer-facing COD form posts here.
 *
 * Body: { shopDomain, name, phone, address, city, pincode, productName, productPrice, quantity }
 */
router.post('/order', async (req, res) => {
  try {
    const {
      shopDomain,
      name,
      phone,
      address,
      city,
      pincode,
      productName,
      productPrice,
      quantity,
    } = req.body;

    if (!shopDomain || !name || !phone || !address) {
      return res
        .status(400)
        .json({ error: 'shopDomain, name, phone and address are required' });
    }

    // A mobile number the seller can call and a 6-digit pincode (utils/codChecks.js).
    const contact = checkCodContact({ phone, pincode });
    if (!contact.ok) {
      return res.status(400).json({ field: contact.field, error: contact.error });
    }

    const order = await CodOrder.create({
      shopDomain: shopDomain.trim().toLowerCase(),
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      city: (city || '').trim() || contact.city || '', // blank -> the pincode's city (utils/pincodes.js)
      pincode: contact.pincode,
      productName: (productName || '').trim(),
      productPrice: Number(productPrice) || 0,
      quantity: Number(quantity) || 1,
      status: 'pending',
    });

    console.log(`[cod] New COD order for ${order.shopDomain} — orderId: ${order._id}`);

    // Identity resolution — the verified COD phone is the strongest identity
    // anchor for an Indian D2C shopper. Fire-and-forget.
    upsertProfile(order.shopDomain, {
      phone: phone,
      email: req.body.email || null,
    }, {
      'channels.email.address': req.body.email || undefined,
      'channels.email.source': req.body.email ? 'cod' : undefined,
      'channels.email.capturedAt': req.body.email ? new Date() : undefined,
      lastSeenAt: new Date(),
    }).catch((err) => console.error('[profile] upsert error:', err.message));

    // Notify the store owner about the new COD order.
    const store = await Store.findOne({ shopDomain: order.shopDomain });
    const ownerEmail = (store && store.ownerEmail) || process.env.TEST_OWNER_EMAIL;
    if (ownerEmail) {
      sendNewCodOrderEmail(order, ownerEmail, { currency: store && store.currencyCode });
      console.log('[cod] New COD order email triggered for owner'); // never log the address (PII)
    } else {
      console.log('[cod] No owner email available (set TEST_OWNER_EMAIL) — skipping notification');
    }

    // Push-notify the store owner about the new COD order.
    sendPushToStore(
      order.shopDomain,
      '📦 New COD Order',
      `${order.name} placed a COD order for ${order.productName}`
    );

    return res.status(201).json({ success: true, order });
  } catch (err) {
    console.error('[cod] POST /order error:', err.message);
    return res.status(500).json({ error: 'Failed to save COD order' });
  }
});

/**
 * PATCH /api/cod/order/:id
 * Owner updates the status of a COD order (pending/confirmed/cancelled).
 */
router.patch('/order/:id', requireAuth, async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['pending', 'confirmed', 'cancelled'];

    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `status must be one of ${allowed.join(', ')}` });
    }

    const existingOrder = await CodOrder.findById(req.params.id);
    if (!existingOrder) {
      return res.status(404).json({ error: 'COD order not found' });
    }

    if (req.shopDomain !== existingOrder.shopDomain) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const order = await CodOrder.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );

    console.log(`[cod] Order ${order._id} status -> ${status}`);
    return res.json({ success: true, order });
  } catch (err) {
    console.error('[cod] PATCH /order/:id error:', err.message);
    return res.status(500).json({ error: 'Failed to update COD order' });
  }
});

module.exports = router;
