'use strict';

/**
 * Phase AR9d — Partial COD advance checkout: hide Cash on Delivery, so the shopper pays the advance online.
 *
 * An advance checkout is a draft order made by backend/services/advanceCheckout.js. It carries the cart
 * attribute _ccf_advance (edit and Plus deposit drafts), and the edit draft has one custom line titled
 * ADVANCE_TITLE. Every other checkout is left alone.
 */

// Keep in sync with backend/services/advanceCheckout.js (ATTR) and backend/services/codShopifyOrder.js (ADVANCE_TITLE).
const ADVANCE_TITLE = 'Advance payment for your cash on delivery order';

// Shopify's "Cash on Delivery (COD)" and a seller's own manual method named like it ("COD", "Cash on delivery").
const COD_NAME = /cash\s*on\s*delivery|\bcod\b/i;

function isAdvanceCheckout(cart) {
  if (!cart) return false;
  if (cart.advanceAttr && String(cart.advanceAttr.value || '').trim()) return true;
  return (cart.lines || []).some((l) => l && l.merchandise
    && l.merchandise.__typename === 'CustomProduct' && l.merchandise.title === ADVANCE_TITLE);
}

function run(input) {
  if (!input || !isAdvanceCheckout(input.cart)) return { operations: [] };
  const operations = (input.paymentMethods || [])
    .filter((m) => m && m.id && COD_NAME.test(String(m.name || '')))
    .map((m) => ({ paymentMethodHide: { paymentMethodId: m.id } }));
  return { operations };
}

// 'run' for Jest tests, the camelCase name for the CLI entry point.
module.exports = {
  run,
  isAdvanceCheckout,
  ADVANCE_TITLE,
  COD_NAME,
  cartPaymentMethodsTransformRun: run,
};
