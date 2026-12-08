const express = require('express');
const { appForShop } = require('../utils/appCredentials');

// GET /api/app-config?shop=<x>.myshopify.com -> { clientId }
// Public on purpose: the admin page needs the right App Bridge key before any session token exists,
// and a client ID is not a secret (it is in every install URL). No secret or store data is returned.
const router = express.Router();

router.get('/', (req, res) => {
  const shop = String(req.query.shop || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    return res.status(400).json({ error: 'Invalid shop' });
  }
  res.set('Cache-Control', 'public, max-age=60');
  return res.json({ clientId: appForShop(shop).clientId || null });
});

module.exports = router;
