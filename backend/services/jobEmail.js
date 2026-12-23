'use strict';

const AbandonedCustomer = require('../models/AbandonedCustomer');
const Profile = require('../models/Profile');

/**
 * Phase 159 — who an automatic email goes to: the email saved with the cart, else the one on the
 * shopper's profile. Someone who unsubscribed gets nothing, whichever email it would have been.
 *
 * Returns { skip } (a ScheduledJob.error value) or { customer, hasCart }. customer is what
 * sendAbandonedCartEmail takes; hasCart false = there are no cart items to list in the email.
 */
async function resolveJobEmail(job) {
  const profile = job.profileId
    ? await Profile.findOne({ _id: job.profileId, shopDomain: job.shopDomain })
      .select('suppressed channels.email.address identifiers.emails').lean()
    : null;
  if (profile && profile.suppressed) return { skip: 'profile_suppressed' };

  // Without a cart token the query would match any cart saved without one: another shopper's.
  const cart = job.cartToken
    ? await AbandonedCustomer.findOne({ shopDomain: job.shopDomain, sessionId: job.cartToken }).lean()
    : null;
  if (cart && cart.email) return { customer: cart, hasCart: true };

  const email = (profile && profile.channels && profile.channels.email && profile.channels.email.address)
    || (profile && profile.identifiers && (profile.identifiers.emails || [])[0]);
  if (!email) return { skip: 'No customer email for this cart' };
  return {
    customer: { ...(cart || { shopDomain: job.shopDomain }), email },
    hasCart: !!(cart && (cart.cartItems || []).length),
  };
}

module.exports = { resolveJobEmail };
