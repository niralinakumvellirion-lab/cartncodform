// What each automatic message is called, the same on every screen as on the Automation page
// (backend/utils/automationEvents.js and orderUpdates.js have the same names).
export const MESSAGE_NAMES = {
  cart_abandon: 'Cart left behind',
  checkout_abandon: 'Checkout left behind',
  browse_abandon: 'Looked, didn’t add',
  high_intent: 'Viewed 3 times',
  price_hesitation: 'Stopped at the price',
  price_drop: 'Price dropped',
  back_in_stock: 'Back in stock',
  post_purchase_d3: '3 days after buying',
  lapsing: 'Away for 21 days',
  email_capture: 'No email yet',
  cod_to_prepaid: 'Ordered with COD',
  winback: 'Away for 60 days',
  order_shipped: 'Shipped',
  order_arriving: 'Out for delivery',
  order_delivered: 'Delivered',
  // backend/utils/orderOffers.js
  offer_placed: 'Offer, order placed',
  offer_shipped: 'Offer, shipped',
  offer_arriving: 'Offer, out for delivery',
  offer_delivered: 'Offer, delivered',
  offer_reminder: 'Offer, reminder',
  offer_last: 'Offer, ends tomorrow',
};
