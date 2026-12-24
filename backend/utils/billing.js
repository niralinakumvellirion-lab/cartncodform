const { shopifyGraphQL } = require('./shopifyGraphQL');

// Price of the original single plan. Used only to price old subscription events that have no tier
// (finance stats). Plans and prices now come from Shopify managed pricing (utils/plans.js).
const PLAN_PRICE = 10;
const PLAN_CURRENCY = 'USD';
// The trial of the plans before phase 161, for the finance stats only. All-in-one has no trial (phase 164).
const TRIAL_DAYS = 30;

/**
 * Query Shopify for this shop's currently active subscription(s).
 * Returns the first ACTIVE subscription, or null.
 */
async function getActiveSubscription(shop, accessToken) {
  const query = `
    query {
      currentAppInstallation {
        activeSubscriptions {
          id
          name
          status
          test
          lineItems {
            plan {
              pricingDetails {
                ... on AppRecurringPricing { price { amount currencyCode } }
              }
            }
          }
        }
      }
    }
  `;
  const data = await shopifyGraphQL(shop, accessToken, query);
  const subs = data?.currentAppInstallation?.activeSubscriptions || [];
  return subs.find(s => s.status === 'ACTIVE') || null;
}

/**
 * True for Shopify partner development stores. Those stores have no payment
 * method, so a real (non-test) charge cannot be approved there; the charge
 * must be created with test: true. Any error → false (treat as a real store).
 */
async function isDevelopmentShop(shop, accessToken) {
  try {
    const data = await shopifyGraphQL(
      shop,
      accessToken,
      'query { shop { plan { partnerDevelopment } } }'
    );
    return data?.shop?.plan?.partnerDevelopment === true;
  } catch (err) {
    console.warn('[billing] could not check development store flag:', err.message);
    return false;
  }
}

/**
 * Whether a new subscription for this shop must be a test charge: always
 * outside production, and on development stores in production.
 */
async function shouldUseTestCharge(shop, accessToken) {
  if (process.env.NODE_ENV !== 'production') return true;
  return isDevelopmentShop(shop, accessToken);
}


// The app's handle in Shopify admin URLs ('cartncod-form' live; dev app overrides via env).
const { APP_HANDLE } = require('./appHandle');

/**
 * When the app's pricing is set in the Partner/Dev Dashboard (Shopify "managed" App Pricing), Shopify
 * refuses appSubscriptionCreate with "Cannot use the Billing API ... when on Shopify App Pricing".
 */
function isManagedPricingError(err) {
  const msg = err && err.message ? String(err.message) : '';
  return /Shopify App Pricing|managed pricing/i.test(msg);
}

/** Shopify-hosted plan page for a managed-pricing app (the merchant picks the plan and approves there). */
function managedPricingUrl(shop) {
  const store = String(shop || '').replace(/.myshopify.com$/i, '');
  return `https://admin.shopify.com/store/${store}/charges/${APP_HANDLE}/pricing_plans`;
}

module.exports = {
  getActiveSubscription, isDevelopmentShop, shouldUseTestCharge,
  isManagedPricingError, managedPricingUrl,
  PLAN_PRICE, PLAN_CURRENCY, TRIAL_DAYS, APP_HANDLE,
};
