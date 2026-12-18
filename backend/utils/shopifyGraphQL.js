const axios = require('axios');
const { API_VERSION } = require('./shopify');

/**
 * Execute a GraphQL query/mutation against the Shopify Admin API.
 * opts.timeout (ms): give up after this long (shopper-facing calls); none by default.
 */
async function shopifyGraphQL(shop, accessToken, query, variables = {}, opts = {}) {
  const res = await axios.post(
    `https://${shop}/admin/api/${API_VERSION}/graphql.json`,
    { query, variables },
    {
      headers: {
        'X-Shopify-Access-Token': accessToken,
        'Content-Type': 'application/json',
      },
      ...(opts && opts.timeout ? { timeout: opts.timeout } : {}),
    }
  );
  if (res.data.errors) {
    throw new Error(`GraphQL error: ${JSON.stringify(res.data.errors)}`);
  }
  return res.data.data;
}

module.exports = { shopifyGraphQL };
