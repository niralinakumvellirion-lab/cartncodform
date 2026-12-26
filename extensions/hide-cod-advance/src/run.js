'use strict';

/**
 * Phase AR9d — Partial COD advance checkout: hide Cash on Delivery, so the shopper pays the advance online.
 *
 * An advance checkout is a draft order made by backend/services/advanceCheckout.js. It carries the cart
 * attribute _ccf_advance (edit and Plus deposit drafts), and the edit draft has one custom line titled
 * ADVANCE_TITLE.
 *
 * Phase 186 — an offer "for the next order, paid online" (backend/services/orderOffers.js) marks its discount with
 * the metafield cartncodform.pay-online: with that code on the cart, Cash on Delivery is hidden too, but only while
 * another way to pay is left. Every other checkout is left alone.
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

function isOnlineOffer(cart) {
  return !!cart && (cart.discountApplications || []).some((d) => d && d.payOnline && d.payOnline.value === 'true');
}

function run(input) {
  const cart = input && input.cart;
  const advance = isAdvanceCheckout(cart);
  if (!advance && !isOnlineOffer(cart)) return { operations: [] };
  const methods = (input.paymentMethods || []).filter((m) => m && m.id);
  const cod = methods.filter((m) => COD_NAME.test(String(m.name || '')));
  if (!advance && cod.length === methods.length) return { operations: [] };
  return { operations: cod.map((m) => ({ paymentMethodHide: { paymentMethodId: m.id } })) };
}

// 'run' for Jest tests, the camelCase name for the CLI entry point.
module.exports = {
  run,
  isAdvanceCheckout,
  isOnlineOffer,
  ADVANCE_TITLE,
  COD_NAME,
  cartPaymentMethodsTransformRun: run,
};
