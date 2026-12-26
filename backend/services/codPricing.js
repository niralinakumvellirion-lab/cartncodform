'use strict';

/**
 * Money on a COD order, decided on the server: the quantity-tier saving of the product's offer, the shopper's
 * popup code (checked with Shopify), and ONE discount — whichever saves more (Phase 36).
 * Used by POST /cod-order and by the Partial COD advance (Phase 111), so both agree on the total.
 */
const { offerForProduct } = require('../utils/offers');
const { loadOffers } = require('./offers');

const NO_TIER = Object.freeze({ percent: 0, amount: 0, freeShipping: false, freeGift: '' });

/** -> { tierDiscount, best: { source, code, percent, amount, total } } */
async function codOrderMoney({ shop, price, quantity, productId, discountCode }) {
  let tierDiscount = { percent: 0, amount: 0 };
  try {
    const { pickTier, tierSaving, perksFor } = require('../utils/quantityTiers');
    // Phase 85: the offer of the ordered product (or the all-products offer).
    const offer = offerForProduct(await loadOffers(shop), productId);
    const qt = offer && offer.volume;
    if (qt && Array.isArray(qt.tiers) && qt.tiers.length > 0) {
      const tier = pickTier(qt.tiers, quantity);
      if (tier) {
        // percent: % tier (0 for a flat-amount tier); amount: money saved on this order.
        const perks = perksFor(qt.tiers, quantity);
        tierDiscount = {
          percent: Number(tier.percent) || 0,
          amount: tierSaving(price, quantity, tier, qt.discountType, qt.tiers),
          freeShipping: perks.freeShipping,
          freeGift: perks.gift ? String(perks.gift.title || 'Free gift').slice(0, 60) : '',
        };
      }
    }
  } catch (_) { /* no tier */ }

  // The code is checked with Shopify here (never trusted from the browser).
  const { lookupCodePercent, pickBestDiscount, cleanCode } = require('../utils/codDiscount');
  const askedCode = cleanCode(discountCode);
  // Phase 186: the code of an offer after an order is ours, so its own rules decide (services/orderOffers).
  const offer = askedCode ? await require('./orderOffers').codeOnCodForm(shop, askedCode, productId).catch(() => ({ refused: true })) : null;
  const codePct = askedCode && !offer ? await lookupCodePercent(shop, askedCode) : null;
  const best = pickBestDiscount(price, quantity, tierDiscount,
    offer && !offer.refused ? { code: askedCode, ...offer } : codePct ? { code: askedCode, percent: codePct } : null);
  // The code replaces the tier (its perks too: Shopify's checkout gives one or the other).
  if (best.source === 'code') tierDiscount = { ...NO_TIER };
  return { tierDiscount, best };
}

module.exports = { codOrderMoney };
