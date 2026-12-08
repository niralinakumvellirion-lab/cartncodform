'use strict';

/**
 * Loading a shop's offers, with the one-time move from the old one-per-shop
 * DiscountConfig.quantityTiers to Offer #1 (Phase 85).
 */

const Offer = require('../models/Offer');
const DiscountConfig = require('../models/DiscountConfig');
const { fromQuantityTiers } = require('../utils/offers');

/**
 * First read of a shop's offers: if the old tiers were ever turned on (or have a Shopify discount),
 * they become Offer #1 and keep the same Shopify discount. Runs once per shop (offersMigratedAt is set
 * atomically, so two requests at the same time cannot both create it).
 */
async function migrateIfNeeded(shopDomain) {
  const claimed = await DiscountConfig.findOneAndUpdate(
    { shopDomain, offersMigratedAt: null },
    { $set: { offersMigratedAt: new Date() } },
    { new: false }
  ).lean();
  if (!claimed) return false;   // no config yet, or already moved
  const qt = claimed.quantityTiers;
  if (!qt || !(qt.enabled || qt.discountId)) return false;
  await Offer.create({ shopDomain, ...fromQuantityTiers(qt) });
  return true;
}

/** True when this DiscountConfig (already loaded by the caller) has nothing left to move. */
function nothingToMove(cfg) {
  if (!cfg) return false;
  if (cfg.offersMigratedAt) return true;
  const qt = cfg.quantityTiers;
  return !qt || !(qt.enabled || qt.discountId);
}

/**
 * All offers of a shop, oldest first (lean).
 * `cfg`: the shop's DiscountConfig when the caller already has it, to skip the migration check
 * on storefront requests.
 */
async function loadOffers(shopDomain, cfg) {
  const shop = String(shopDomain || '').trim().toLowerCase();
  if (!shop) return [];
  let offers = await Offer.find({ shopDomain: shop }).sort({ createdAt: 1 }).lean();
  if (offers.length === 0 && !nothingToMove(cfg)) {
    try {
      if (await migrateIfNeeded(shop)) {
        offers = await Offer.find({ shopDomain: shop }).sort({ createdAt: 1 }).lean();
      }
    } catch (err) {
      console.error('[offers] migration failed:', err.message);
    }
  }
  return offers;
}

module.exports = { loadOffers, migrateIfNeeded };
