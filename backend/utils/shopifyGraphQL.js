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

/** Shopify says a scope or a protected customer field is not approved for this app. */
function isAccessError(e) {
  const code = e && e.extensions && e.extensions.code;
  return code === 'ACCESS_DENIED' || /access denied|not approved/i.test(String((e && e.message) || ''));
}

/**
 * Like shopifyGraphQL, for queries with fields this app may not be approved for (phase 144): Shopify sends
 * those as null next to an error, and the rest of the data is kept. Any other error throws, and so does a
 * reply without data. Error text is a short code: Shopify's own can quote the query.
 */
async function shopifyGraphQLPartial(shop, accessToken, query, variables = {}, opts = {}) {
  let res;
  try {
    res = await axios.post(
      `https://${shop}/admin/api/${API_VERSION}/graphql.json`,
      { query, variables },
      {
        headers: { 'X-Shopify-Access-Token': accessToken, 'Content-Type': 'application/json' },
        timeout: opts.timeout || 8000,
      }
    );
  } catch (e) {
    throw Object.assign(new Error(`shopify_http_${(e.response && e.response.status) || 'failed'}`), { code: 'http' });
  }
  const { data, errors } = res.data || {};
  const list = Array.isArray(errors) ? errors : errors ? [errors] : [];
  const denied = list.length > 0 && list.every(isAccessError);
  if (list.length && !denied) throw Object.assign(new Error('shopify_error'), { code: 'shopify' });
  if (!data) throw Object.assign(new Error(denied ? 'shopify_denied' : 'shopify_empty'), { code: denied ? 'denied' : 'shopify' });
  return { data, denied };
}

module.exports = { shopifyGraphQL, shopifyGraphQLPartial };
