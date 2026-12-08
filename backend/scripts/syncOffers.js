#!/usr/bin/env node
'use strict';
/**
 * syncOffers.js — dry-run by default; pass --apply to execute. (Was syncQuantityTiers.js before Phase 85.)
 *
 * Usage:
 *   node backend/scripts/syncOffers.js                    # dry run
 *   node backend/scripts/syncOffers.js --apply            # move + sync all shops
 *   node backend/scripts/syncOffers.js --apply --shop=x   # single shop
 *
 * Shops: every shop with offers, plus every shop whose old quantityTiers were on or have a Shopify
 * discount. Apply calls syncOffers(), which first moves old quantityTiers to Offer #1 (once per shop)
 * and then pushes every offer to Shopify. Run once after deploying Phase 85 so the checkout function
 * gets the new settings without waiting for the merchant to open the app.
 *
 * Requires MONGODB_URI env var.
 */

const apply = process.argv.includes('--apply');
const shopArg = (process.argv.find((a) => a.startsWith('--shop=')) || '').slice(7);

if (!process.env.MONGODB_URI) {
  console.error('[syncOffers] MONGODB_URI is required');
  process.exit(1);
}

const mongoose = require('mongoose');
const DiscountConfig = require('../models/DiscountConfig');
const Offer = require('../models/Offer');
const { syncOffers } = require('../services/offerSync');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);

  const query = shopArg ? { shopDomain: shopArg } : {};
  const configs = await DiscountConfig.find(query).select('shopDomain quantityTiers offersMigratedAt').lean();
  const shops = new Set(await Offer.distinct('shopDomain', query));
  for (const c of configs) {
    const qt = c.quantityTiers;
    if (!c.offersMigratedAt && qt && (qt.enabled || qt.discountId)) shops.add(c.shopDomain);
  }

  console.log(`[syncOffers] Found ${shops.size} shop(s).`);
  if (!apply) console.log('[syncOffers] DRY RUN — pass --apply to execute.\n');

  for (const shop of shops) {
    const count = await Offer.countDocuments({ shopDomain: shop });
    console.log(`[${shop}] offers=${count}${count ? '' : ' (old tiers will become Offer #1)'}`);
    if (!apply) continue;
    try {
      const result = await syncOffers(shop);
      if (result.synced) console.log(`  ✓ synced ${result.results.length} offer(s)`);
      else console.error(`  ✗ sync failed: ${result.error}`);
    } catch (err) {
      console.error(`  ✗ exception: ${err.message}`);
    }
  }

  await mongoose.disconnect();
  console.log('\n[syncOffers] Done.');
})().catch((err) => {
  console.error('[syncOffers] Fatal:', err.message);
  process.exit(1);
});
