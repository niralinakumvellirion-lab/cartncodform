'use strict';

/**
 * Phase 158 — the built-in words of each automatic message, used when a store has no AI copy (Free, Starter) or
 * the AI cannot answer. Before this, every push and email said "You left something behind", also a thank-you
 * after an order. Factual only (App Review 1.1.4): no stock, deadline, "new arrivals" or "saved for you" claims.
 */

const { paragraphs, escapeHtml } = require('./emailLook');

const CART_SIGNALS = new Set(['cart_abandon', 'checkout_abandon']);

const DEFAULT_PUSH = { title: 'You left something behind', body: 'Come back and complete your order.' };
const DEFAULT_EMAIL = {
  subject: 'You left items in your cart',
  body: 'Hi,\n\nYou left items in your cart. Come back anytime.\n\nThanks',
};

const PUSH = {
  cart_abandon: DEFAULT_PUSH,
  checkout_abandon: { title: 'Almost there', body: 'You can finish your checkout whenever you are ready.' },
  browse_abandon: { title: 'Still interested?', body: 'Take another look at the product you viewed.' },
  high_intent: { title: 'Still thinking about it?', body: 'Take another look at the product you keep coming back to.' },
  price_hesitation: { title: 'Still thinking about it?', body: 'Take another look at the details before you decide.' },
  price_drop: { title: 'The price dropped', body: 'A product you looked at now costs less.' },
  back_in_stock: { title: "It's back in stock", body: 'A product you looked at is available again.' },
  cod_to_prepaid: { title: 'Thank you for your order', body: 'Next time you can pay online and keep no cash ready.' },
  post_purchase_d3: { title: 'Thank you for your order', body: 'We hope you are happy with it. Tell us if you need any help.' },
  email_capture: { title: 'Get our updates by email', body: 'Visit the store and leave your email to hear from us.' },
  lapsing: { title: 'It has been a while', body: 'Come back and browse the store whenever you like.' },
  winback: { title: 'We would love to see you again', body: "Take a look around the store whenever you're ready." },
  order_shipped: { title: 'Your order is on its way', body: 'Tap to see where it is.' },
  order_arriving: { title: 'Arriving today', body: 'Please keep your phone close for the delivery.' },
  order_delivered: { title: 'Your order has arrived', body: 'We hope you love it. Tell us if anything is wrong.' },
  birthday: { title: 'Happy Birthday! 🎂', body: 'Celebrate with a personal discount just for you.' },
};

const EMAIL = {
  cart_abandon: DEFAULT_EMAIL,
  checkout_abandon: {
    subject: 'Almost there: complete your order',
    body: 'Hi,\n\nYou were close to finishing your order. You can complete checkout whenever you are ready.\n\nThanks',
  },
  browse_abandon: {
    subject: 'Still interested?',
    body: 'Hi,\n\nYou looked at one of our products. Take another look whenever you like.\n\nThanks',
  },
  high_intent: {
    subject: 'Still thinking about it?',
    body: 'Hi,\n\nYou came back to one of our products a few times. Take another look whenever you like.\n\nThanks',
  },
  price_hesitation: {
    subject: 'Still thinking about it?',
    body: 'Hi,\n\nTake another look at the details of what you were viewing before you decide.\n\nThanks',
  },
  price_drop: {
    subject: 'The price dropped',
    body: 'Hi,\n\nA product you looked at now costs less.\n\nThanks',
  },
  back_in_stock: {
    subject: "It's back in stock",
    body: 'Hi,\n\nA product you looked at is available again.\n\nThanks',
  },
  cod_to_prepaid: {
    subject: 'Pay online next time',
    body: 'Hi,\n\nThank you for your order. Next time you can pay online, so you do not need to keep cash ready for the delivery.\n\nThanks',
  },
  post_purchase_d3: {
    subject: 'How is your order?',
    body: 'Hi,\n\nThank you for your order. We hope you are happy with it. Tell us if you need any help.\n\nThanks',
  },
  email_capture: {
    subject: 'Get our updates by email',
    body: 'Hi,\n\nVisit the store whenever you like to see what we have.\n\nThanks',
  },
  lapsing: {
    subject: 'It has been a while',
    body: 'Hi,\n\nCome back and browse the store whenever you like.\n\nThanks',
  },
  winback: {
    subject: 'We would love to see you again',
    body: "Hi,\n\nIt has been a while. Take a look around the store whenever you're ready.\n\nThanks",
  },
  order_shipped: {
    subject: 'Your order is on its way',
    body: 'Hi,\n\nYour order is on its way. Open it any time to see where it is.\n\nThanks',
  },
  order_arriving: {
    subject: 'Your order arrives today',
    body: 'Hi,\n\nYour order is out for delivery. Please keep your phone close.\n\nThanks',
  },
  order_delivered: {
    subject: 'Your order has arrived',
    body: 'Hi,\n\nYour order has arrived. We hope you love it. Tell us if anything is wrong.\n\nThanks',
  },
  birthday: {
    subject: 'Happy Birthday from us! 🎂',
    body: 'Wishing you a wonderful birthday!\n\nWe have a personal discount code just for you — use it on your next order.\n\nEnjoy your day!',
  },
};

/** What each event means, for the AI prompt (the bare key, e.g. "lapsing", says little). */
const MEANING = {
  cart_abandon: 'added to cart but did not check out',
  checkout_abandon: 'reached checkout but did not order',
  browse_abandon: 'viewed a product and added nothing to the cart',
  high_intent: 'viewed the same product several times and never added it to the cart',
  price_hesitation: 'looked at the price, then left without adding to the cart',
  price_drop: 'a product they viewed now costs less',
  back_in_stock: 'a product they viewed is available again',
  cod_to_prepaid: 'has already ordered with Cash on Delivery; invite them to pay online next time',
  post_purchase_d3: 'bought three days ago; thank them, do not sell',
  email_capture: 'gets push messages only; invite them to leave their email on the store',
  lapsing: 'a buyer who has not visited in 21 days',
  winback: 'a buyer who has not visited in 60 days',
  birthday: 'their birthday is coming',
};

/** { title, body, subject } in the built-in words for this event and channel. Unknown event: the cart words. */
function fallbackCopy(signalType, channel) {
  const c = channel === 'email' ? EMAIL[signalType] || DEFAULT_EMAIL : PUSH[signalType] || DEFAULT_PUSH;
  return { title: c.title || '', body: c.body, subject: c.subject || '' };
}

/** True when the message is about a cart, so an email may list the cart and link to it. */
function isCartSignal(signalType) {
  return !signalType || CART_SIGNALS.has(signalType);
}

/** The body of a plain (not cart) message as email HTML, with one link to the store. */
function plainEmailHtml(body, url, label = 'Visit the store') {
  return `${paragraphs(body)}`
    + `<p style="margin:20px 0 0;"><a href="${escapeHtml(url)}" style="color:#1d4ed8;">${escapeHtml(label)}</a></p>`;
}

module.exports = { fallbackCopy, isCartSignal, plainEmailHtml, MEANING, PUSH, EMAIL };
