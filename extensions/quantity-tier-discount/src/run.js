'use strict';

// Inline the pure helpers so the bundled function has no backend import.
// Authoritative implementation lives in backend/utils/quantityTiers.js —
// keep in sync if the logic changes.
function pickTier(tiers, qty) {
  if (!Array.isArray(tiers) || tiers.length === 0) return null;
  if (typeof qty !== 'number' || !Number.isFinite(qty) || qty < 1) return null;
  let best = null;
  for (const tier of tiers) {
    if (tier.minQty <= qty) best = tier;
  }
  return best;
}

// "₹200", "$15.50", or "200 AED" for currencies without a symbol here. Whole amounts drop ".00".
const CURRENCY_SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AUD: 'A$', CAD: 'C$', SGD: 'S$' };
function formatAmount(amount, currencyCode) {
  const n = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  const sym = CURRENCY_SYMBOLS[currencyCode];
  if (sym) return sym + n;
  return currencyCode ? `${n} ${currencyCode}` : n;
}

// Rewards carry upward (a gift on "Buy 3+" also applies at 4+). Same rule as
// backend/utils/quantityTiers.perksFor.
function perksFor(tiers, qty) {
  const out = { freeShipping: false, gift: null };
  for (const t of tiers || []) {
    if (!t || !(t.minQty <= qty)) continue;
    if (t.freeShipping === true) out.freeShipping = true;
    if (t.gift && t.gift.variantId) out.gift = t.gift;
  }
  return out;
}

/**
 * The one price rule shared by the storefront cards (ccf-tiers.js), the COD form and prepaid offer
 * (backend/utils/quantityTiers.js) and this function: the discounted unit price in cents is
 * priceCents x (100 - percent) / 100, rounded half-up. The product is an exact integer, so a half cent
 * is exactly .5 and always rounds up the same way.
 */
function discountedUnitCents(priceCents, percent) {
  return Math.round((priceCents * (100 - percent)) / 100);
}

/**
 * Amount off ONE item, as a Decimal string in the cart's currency: price - discounted price. Sent as a
 * fixed amount per item so Shopify does no rounding of its own: the cart's per-item price is then exactly
 * the price the product page showed (App Review 2.1.4: card 18.71 vs cart 18.72 with a percentage).
 * null when the price cannot be read.
 */
function perItemDiscount(amountPerQuantity, percent) {
  const priceCents = Math.round(Number(amountPerQuantity) * 100);
  if (!Number.isFinite(priceCents) || priceCents <= 0) return null;
  const off = priceCents - discountedUnitCents(priceCents, percent);
  return (off / 100).toFixed(2);
}

/**
 * 'free' steps (Buy X get Y free, Phase 86): the `freeQty` cheapest units of the product's paid lines
 * cost nothing. Returns [{ id, quantity }] — the lines and how many of their units are free.
 */
function freeUnits(lines, freeQty) {
  let left = Math.max(0, Math.floor(Number(freeQty) || 0));
  const byPrice = lines.slice().sort((a, b) =>
    Number(a.cost && a.cost.amountPerQuantity && a.cost.amountPerQuantity.amount) -
    Number(b.cost && b.cost.amountPerQuantity && b.cost.amountPerQuantity.amount));
  const out = [];
  for (const line of byPrice) {
    if (left <= 0) break;
    const n = Math.min(left, Number(line.quantity) || 0);
    if (n > 0) out.push({ id: line.id, quantity: n });
    left -= n;
  }
  return out;
}

function noDiscount() {
  return { operations: [] };
}

function readConfig(input) {
  try {
    let config =
      input &&
      input.discount &&
      input.discount.metafield &&
      input.discount.metafield.jsonValue;
    if (!config) return null;
    // Defensive: tolerate a JSON string in case schema or stub changes
    if (typeof config === 'string') config = JSON.parse(config);
    if (!config.enabled || !Array.isArray(config.tiers) || config.tiers.length === 0) return null;
    // Phase 108r: seller wants the tier discount only after the popup details.
    if (config.needsDetails) {
      const a = input.cart && input.cart.detailsAttr;
      if (!a || a.value !== '1') return null;
    }
    return config;
  } catch (_) {
    return null;
  }
}

// The widget adds a tier's free gift with the line property _ccf_gift=1.
function isGiftLine(line) {
  return !!(line && line.giftAttribute && line.giftAttribute.value);
}

// Phase 87: the cart drawer adds a picked free item with the line property _ccf_free=1.
function isFreeLine(line) {
  return !!(line && line.freeAttribute && line.freeAttribute.value);
}

// "gid://shopify/Product/123" → "123".
function numericId(gid) {
  const m = /(\d+)$/.exec(String(gid || ''));
  return m ? m[1] : '';
}

/**
 * Which products this discount (one offer) covers. Phase 85: each offer is its own discount.
 *   { mode:'products', products:[ids] } — only those
 *   { mode:'all', exclude:[ids] }       — all except products another offer picked
 *   no target (settings saved before Phase 85) — all products
 */
function coversProduct(config, productGid) {
  const t = config && config.target;
  if (!t || typeof t !== 'object') return true;
  const id = numericId(productGid);
  if (t.mode === 'products') return Array.isArray(t.products) && t.products.indexOf(id) !== -1;
  return !(Array.isArray(t.exclude) && t.exclude.indexOf(id) !== -1);
}

/**
 * Groups the cart's paid lines by product and picks each product's reached tier.
 * Gift lines are left out, so a free gift never counts toward a tier.
 * Products this offer does not cover are left out.
 * Returns [{ tier, qty, lines }] for products that reached a tier.
 */
function reachedTiers(input, config) {
  const productQty = Object.create(null);
  const linesByProduct = Object.create(null);
  const lines = (input && input.cart && input.cart.lines) || [];
  for (const line of lines) {
    if (!line.merchandise || line.merchandise.__typename !== 'ProductVariant') continue;
    if (isGiftLine(line) || isFreeLine(line)) continue;
    const pid = line.merchandise.product.id;
    if (!coversProduct(config, pid)) continue;
    productQty[pid] = (productQty[pid] || 0) + line.quantity;
    if (!linesByProduct[pid]) linesByProduct[pid] = [];
    linesByProduct[pid].push(line);
  }
  const out = [];
  for (const pid of Object.keys(productQty)) {
    const tier = pickTier(config.tiers, productQty[pid]);
    if (tier) out.push({ tier, qty: productQty[pid], lines: linesByProduct[pid] });
  }
  return out;
}

/** Phase 87: is this product in the offer's free-item pool? */
function inFreePool(config, productGid) {
  const fi = config && config.freeItems;
  if (!fi || fi.mode !== 'products') return true;
  return Array.isArray(fi.products) && fi.products.indexOf(numericId(productGid)) !== -1;
}

/**
 * 'bxgy' (Phase 87): the shopper buys minQty covered items (all covered products together), then up to
 * freeQty units of the picked free lines (_ccf_free, product in the pool) cost nothing, cheapest first.
 */
function bxgyCandidates(input, config) {
  const lines = (input && input.cart && input.cart.lines) || [];
  let paid = 0;
  const freeLines = [];
  for (const line of lines) {
    if (!line.merchandise || line.merchandise.__typename !== 'ProductVariant') continue;
    if (isGiftLine(line)) continue;
    const pid = line.merchandise.product.id;
    if (isFreeLine(line)) {
      if (inFreePool(config, pid)) freeLines.push(line);
    } else if (coversProduct(config, pid)) {
      paid += Number(line.quantity) || 0;
    }
  }
  const tier = pickTier(config.tiers, paid);
  if (!tier || freeLines.length === 0) return [];
  const free = Number(tier.freeQty) || 0;
  const units = freeUnits(freeLines, free);
  if (units.length === 0) return [];
  return [{
    targets: units.map((u) => ({ cartLine: { id: u.id, quantity: u.quantity } })),
    value: { percentage: { value: '100' } },
    message: `Buy ${tier.minQty}, get ${free} free`,
  }];
}

/**
 * 'bundle' (Phase 96): how n items split into set-price bundles — the biggest bundle that fits first,
 * again and again. Same rule as backend/utils/quantityTiers.bundleGroups. Returns [tier, ...].
 */
function bundleGroups(tiers, n) {
  const list = (tiers || []).filter((t) => t && Number(t.minQty) >= 1)
    .slice().sort((a, b) => Number(a.minQty) - Number(b.minQty));
  let left = Math.max(0, Math.floor(Number(n) || 0));
  const groups = [];
  for (let i = list.length - 1; i >= 0 && left > 0;) {
    const q = Number(list[i].minQty);
    if (q <= left) { groups.push(list[i]); left -= q; } else i -= 1;
  }
  return groups;
}

/**
 * 'bundle' (Phase 96): Buy N for a set price. Every covered item in the cart counts (products mixed).
 * Items are bundled dearest first, so the shopper gets the biggest saving; each bundle saves
 * (its items' prices − the set price), never below 0. One candidate with the whole saving, spread
 * by Shopify over the bundled units, so it never clashes with itself on a line.
 */
function bundleCandidates(input, config) {
  const lines = (input && input.cart && input.cart.lines) || [];
  const rate = Number(input && input.presentmentCurrencyRate) || 1;
  const currency = (input && input.cart && input.cart.cost && input.cart.cost.subtotalAmount &&
    input.cart.cost.subtotalAmount.currencyCode) || '';
  const units = [];
  for (const line of lines) {
    if (!line.merchandise || line.merchandise.__typename !== 'ProductVariant') continue;
    if (isGiftLine(line) || isFreeLine(line)) continue;
    if (!coversProduct(config, line.merchandise.product.id)) continue;
    const cents = Math.round(Number(line.cost && line.cost.amountPerQuantity && line.cost.amountPerQuantity.amount) * 100);
    if (!Number.isFinite(cents) || cents <= 0) continue;
    for (let k = 0; k < (Number(line.quantity) || 0); k++) units.push({ id: line.id, cents });
  }
  units.sort((a, b) => b.cents - a.cents);
  const groups = bundleGroups(config.tiers, units.length);
  let pos = 0;
  let offCents = 0;
  const qtyByLine = Object.create(null);
  const order = [];
  let shown = null;
  for (const tier of groups) {
    const n = Number(tier.minQty);
    const part = units.slice(pos, pos + n);
    pos += n;
    const sum = part.reduce((a, u) => a + u.cents, 0);
    const priceCents = Math.round(Number(tier.price) * rate * 100);
    const off = sum - priceCents;
    if (!(priceCents > 0) || off <= 0) continue;
    offCents += off;
    if (!shown) shown = { n, price: Math.round(Number(tier.price) * rate * 100) / 100 };
    for (const u of part) {
      if (!qtyByLine[u.id]) { qtyByLine[u.id] = 0; order.push(u.id); }
      qtyByLine[u.id] += 1;
    }
  }
  if (offCents <= 0) return [];
  return [{
    targets: order.map((id) => ({ cartLine: { id, quantity: qtyByLine[id] } })),
    value: { fixedAmount: { amount: (offCents / 100).toFixed(2), appliesToEachItem: false } },
    message: `Buy ${shown.n} for ${formatAmount(shown.price, currency)}`,
  }];
}

/**
 * Shopify Function entry point for cart.lines.discounts.generate.run.
 * - Each product that reaches a tier gets that tier's % or flat amount on its lines.
 * - If a reached tier has a free gift and the cart holds that gift (as a gift line),
 *   one unit of it is made free.
 * Candidates target different lines, so ALL applies each of them.
 */
function run(input) {
  const config = readConfig(input);
  if (!config) return noDiscount();

  if (config.discountType === 'bundle') {
    const c = bundleCandidates(input, config);
    if (c.length === 0) return noDiscount();
    return { operations: [{ productDiscountsAdd: { candidates: c, selectionStrategy: 'ALL' } }] };
  }

  if (config.discountType === 'bxgy') {
    const c = bxgyCandidates(input, config);
    if (c.length === 0) return noDiscount();
    return { operations: [{ productDiscountsAdd: { candidates: c, selectionStrategy: 'ALL' } }] };
  }

  // 'amount' tiers: a flat amount off the product's lines together (not per item). The amount is
  // set in the shop's currency; presentmentCurrencyRate converts it to the cart's currency.
  const isAmount = config.discountType === 'amount';
  const isFree = config.discountType === 'free';
  const rate = Number(input && input.presentmentCurrencyRate) || 1;
  const currency = (input && input.cart && input.cart.cost && input.cart.cost.subtotalAmount &&
    input.cart.cost.subtotalAmount.currencyCode) || '';

  const reached = reachedTiers(input, config);
  const candidates = [];
  for (const { tier, lines } of reached) {
    const targets = lines.map((l) => ({ cartLine: { id: l.id } }));
    if (isFree) {
      const free = Number(tier.freeQty) || 0;
      const units = freeUnits(lines, free);
      if (units.length === 0) continue;
      candidates.push({
        targets: units.map((u) => ({ cartLine: { id: u.id, quantity: u.quantity } })),
        value: { percentage: { value: '100' } },
        message: `Buy ${tier.minQty - free}, get ${free} free`,
      });
    } else if (isAmount) {
      const amount = Math.round(Number(tier.amount) * rate * 100) / 100;
      if (!(amount > 0)) continue;
      candidates.push({
        targets,
        value: { fixedAmount: { amount: amount.toFixed(2), appliesToEachItem: false } },
        message: `Buy ${tier.minQty}+, save ${formatAmount(amount, currency)}`,
      });
    } else if (Number(tier.percent) > 0) {
      // One candidate per cart line: the amount off is worked out from that line's own unit price
      // (variants can have different prices), as a fixed amount per item (App Review 2.1.4).
      for (const line of lines) {
        const amount = perItemDiscount(
          line.cost && line.cost.amountPerQuantity && line.cost.amountPerQuantity.amount,
          Number(tier.percent)
        );
        if (amount === null || Number(amount) <= 0) continue;
        candidates.push({
          targets: [{ cartLine: { id: line.id } }],
          value: { fixedAmount: { amount, appliesToEachItem: true } },
          message: `Buy ${tier.minQty}+, save ${tier.percent}%`,
        });
      }
    }
  }

  // Free gift: one unit of the first gift line whose variant is a reached tier's gift.
  const giftVariants = new Set(
    reached.map((r) => {
      const g = perksFor(config.tiers, r.qty).gift;
      return g && g.variantId;
    }).filter(Boolean)
  );
  if (giftVariants.size) {
    const lines = (input && input.cart && input.cart.lines) || [];
    const giftLine = lines.find((l) =>
      isGiftLine(l) && l.merchandise && giftVariants.has(l.merchandise.id));
    if (giftLine) {
      candidates.push({
        targets: [{ cartLine: { id: giftLine.id, quantity: 1 } }],
        value: { percentage: { value: '100' } },
        message: 'Free gift',
      });
    }
  }

  if (candidates.length === 0) return noDiscount();

  return {
    operations: [{
      productDiscountsAdd: {
        candidates,
        selectionStrategy: 'ALL',
      },
    }],
  };
}

/**
 * Shopify Function entry point for cart.delivery-options.discounts.generate.run.
 * Free shipping on every delivery group when any product reaches a tier with freeShipping.
 */
function runDelivery(input) {
  const config = readConfig(input);
  if (!config) return noDiscount();
  const free = reachedTiers(input, config).some((r) => perksFor(config.tiers, r.qty).freeShipping);
  if (!free) return noDiscount();
  const groups = (input && input.cart && input.cart.deliveryGroups) || [];
  if (groups.length === 0) return noDiscount();
  return {
    operations: [{
      deliveryDiscountsAdd: {
        candidates: [{
          targets: groups.map((g) => ({ deliveryGroup: { id: g.id } })),
          value: { percentage: { value: '100' } },
          message: 'Free shipping',
        }],
        selectionStrategy: 'ALL',
      },
    }],
  };
}

// Export both names: 'run' for Jest tests, the camelCase names for the CLI entry points.
module.exports = {
  run,
  runDelivery,
  cartLinesDiscountsGenerateRun: run,
  cartDeliveryOptionsDiscountsGenerateRun: runDelivery,
  discountedUnitCents,
  perItemDiscount,
  coversProduct,
  freeUnits,
  bxgyCandidates,
  bundleGroups,
  bundleCandidates,
};
