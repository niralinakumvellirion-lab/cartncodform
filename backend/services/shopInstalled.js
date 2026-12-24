'use strict';

/**
 * Phase 173 — is the app installed on this store right now?
 *
 * 48 hours after an uninstall Shopify asks us to delete everything we hold for the store (shop/redact). A seller
 * who installed the app again in between is using that data, and Shopify's docs don't say that the request is
 * then cancelled. So the deletion job asks here first.
 *
 *   true  = Shopify accepts the store's token: installed, keep the data.
 *   false = marked uninstalled, or Shopify refuses the token: delete.
 *   throws when Shopify gave no clear answer: the job tries again later instead of guessing.
 */
const axios = require('axios');
const Store = require('../models/Store');
const { API_VERSION, refreshAccessTokenIfNeeded } = require('../utils/shopify');

const TIMEOUT_MS = 10000;

async function isInstalled(shopDomain) {
  const store = await Store.findOne({ shopDomain });
  if (!store || store.uninstalledAt || store.subscriptionStatus === 'uninstalled') return false;

  const token = await refreshAccessTokenIfNeeded(store);
  if (!token) throw new Error('no usable store token'); // for example a saved token we cannot read
  try {
    const { data } = await axios.post(
      `https://${shopDomain}/admin/api/${API_VERSION}/graphql.json`,
      { query: '{ shop { id } }' },
      { headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' }, timeout: TIMEOUT_MS }
    );
    if (data && data.data && data.data.shop && data.data.shop.id) return true;
    throw new Error('Shopify did not say whether the app is installed');
  } catch (err) {
    if (!(err.response && err.response.status === 401)) throw err;
    // Refused. An old token is refused on an installed store too, so that only counts as "not installed" when
    // the token should still work, or when there is nothing left to renew it with.
    const now = await Store.findOne({ shopDomain }, { accessTokenExpiresAt: 1, refreshToken: 1 });
    const stillGood = now && now.accessTokenExpiresAt && now.accessTokenExpiresAt > new Date();
    if (!now || stillGood || !now.refreshToken) return false;
    throw new Error('the store token could not be renewed');
  }
}

module.exports = { isInstalled };
