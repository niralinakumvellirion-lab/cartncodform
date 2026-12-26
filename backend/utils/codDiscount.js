/**
 * Phase 36 — the COD form uses ONE discount: whichever saves the shopper more, the quantity tier or their
 * popup code. Same as Shopify's checkout today (popup codes are created combining with nothing).
 *
 * Popup codes exist only in Shopify, so the code is looked up there (never trusted from the browser): an
 * ACTIVE basic code, a percentage off all items. A COD order is not a Shopify order, so Shopify never counts
 * the use; one COD order per code is enforced here instead.
 */
const CodOrder = require('../models/CodOrder');
const Store = require('../models/Store');
const { refreshAccessTokenIfNeeded } = require('./shopify');
const { shopifyGraphQL } = require('./shopifyGraphQL');

const CODE_RE = /^[A-Za-z0-9_-]{3,40}$/;
const TOKEN_FIELDS =
  'shopDomain accessToken accessTokenExpiresAt refreshToken refreshTokenExpiresAt onlineAccessToken onlineTokenExpiresAt';

const QUERY = `query CodCode($code: String!) {
  codeDiscountNodeByCode(code: $code) {
    codeDiscount {
      __typename
      ... on DiscountCodeBasic {
        status
        customerGets {
          value { __typename ... on DiscountPercentage { percentage } }
          items { __typename ... on AllDiscountItems { allItems } }
        }
      }
    }
  }
}`;

function cleanCode(v) {
  const s = String(v || '').trim();
  return CODE_RE.test(s) ? s : '';
}

/** Shopify's answer (the GraphQL "data") → percent off (1-100), or null when it can't be used on a COD order. */
function percentFromNode(data) {
  const node = data && data.codeDiscountNodeByCode;
  const d = node && node.codeDiscount;
  if (!d || d.__typename !== 'DiscountCodeBasic' || d.status !== 'ACTIVE') return null;
  const gets = d.customerGets || {};
  const value = gets.value || {};
  const items = gets.items || {};
  if (value.__typename !== 'DiscountPercentage' || items.__typename !== 'AllDiscountItems' || items.allItems !== true) return null;
  const pct = Math.round(Number(value.percentage) * 10000) / 100; // 0.15 → 15
  return pct > 0 && pct <= 100 ? pct : null;
}

/**
 * The code's percent off, or null (unknown, inactive, not % off everything, already used on a COD order,
 * store not connected, Shopify unreachable). Never throws.
 */
async function lookupCodePercent(shop, code) {
  const c = cleanCode(code);
  if (!shop || !c) return null;
  try {
    const used = await CodOrder.exists({ shopDomain: shop, 'discount.code': c, status: { $ne: 'cancelled' } });
    if (used) return null;
    const store = await Store.findOne({ shopDomain: shop }).select(TOKEN_FIELDS);
    if (!store || !store.accessToken) return null;
    const token = await refreshAccessTokenIfNeeded(store);
    return percentFromNode(await shopifyGraphQL(shop, token, QUERY, { code: c }));
  } catch (err) {
    console.warn(`[cod] discount code lookup failed for ${shop}: ${err.message}`);
    return null;
  }
}

const cents = (n) => Math.round(Number(n) * 100);

/**
 * @param {number} price unit price
 * @param {number} qty
 * @param {{percent:number, amount:number}} tier  the quantity-tier saving (amount 0 = none)
 * @param {{code:string, percent?:number, amount?:number}|null} code
 * @returns {{ source:'tier'|'code'|'', code:string, percent:number, amount:number, total:number }}
 * Tie → the tier (it may carry free shipping / a gift).
 */
function pickBestDiscount(price, qty, tier, code) {
  const subtotalC = cents(price) * Math.max(1, Number(qty) || 1);
  const tierC = Math.min(subtotalC, Math.max(0, cents((tier && tier.amount) || 0)));
  // Rounded DOWN to the cent, like Shopify's cart and checkout (15% of 41.58 = 6.237 → 6.23), so the COD
  // total matches the store's own cart to the cent.
  // Phase 186: the code of an offer after an order may be a fixed amount off, never more than the order.
  const codeC = code && code.percent > 0 ? Math.floor((subtotalC * code.percent) / 100 + 1e-9)
    : code && code.amount > 0 ? Math.min(subtotalC, cents(code.amount)) : 0;
  let pick = { source: '', code: '', percent: 0, offC: 0 };
  if (tierC > 0) pick = { source: 'tier', code: '', percent: Number(tier.percent) || 0, offC: tierC };
  if (codeC > pick.offC) pick = { source: 'code', code: code.code, percent: code.percent || 0, offC: codeC };
  return {
    source: pick.source,
    code: pick.code,
    percent: pick.percent,
    amount: pick.offC / 100,
    total: (subtotalC - pick.offC) / 100,
  };
}

module.exports = { lookupCodePercent, pickBestDiscount, percentFromNode, cleanCode };
