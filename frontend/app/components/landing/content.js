// All claims and numbers on the marketing page, in one place, so tests can check them against the code and docs.
// Every app below is built and live on main, except the ones marked `soon`. Evidence is next to each line.

export const PRICE_MONTHLY = 2000; // early access, ₹ per month (founder, 2026-12-21)
export const EMAILS_PER_MONTH = 10000; // early access limit, same as EARLY_ACCESS in backend/utils/plans.js (founder, 2026-12-23)
export const SMS_PER_MONTH = 500; // code SMS in the plan, same as otpPerMonth in backend/utils/plans.js
// The code SMS as the shopper gets it: the text approved on Jio's DLT, sender name SHRBAI.
export const OTP_SMS = { from: 'SHRBAI', code: '482913', text: 'is your ShopiReachBoost code to verify your mobile number for Cash on Delivery. It is valid for 10 minutes. Do not share it with anyone.' };
export const EXTRA_SMS = 0.6; // ₹ for each one after that, same as PRICE in backend/utils/smsExtra.js (founder, 2026-12-25)

// Meta's India rates per delivered message, before 18% GST (docs/whatsapp-competitor-pricing.md, checked 2026-12-21).
export const META_RATE = { utility: 0.115, marketing: 0.8631 };
// Published per-message prices of WhatsApp apps for Shopify that add a markup (same doc).
export const TYPICAL_RATE = { utility: [0.13, 0.6], marketing: [0.95, 1.6] };

// Example month: order updates are utility messages, cart reminders are marketing messages.
export const EXAMPLE = { updates: 1000, reminders: 500 };
export const exampleMetaBill = () => EXAMPLE.updates * META_RATE.utility + EXAMPLE.reminders * META_RATE.marketing; // 546.55
// Lowest: shared-number app, no plan fee (₹0.60 / ₹1.60). Highest: ₹2,799 plan + ₹0.150 / ₹0.958 per message.
export const EXAMPLE_TYPICAL = [
  EXAMPLE.updates * 0.6 + EXAMPLE.reminders * 1.6, // 1,400
  2799 + EXAMPLE.updates * 0.15 + EXAMPLE.reminders * 0.958, // 3,428
];

export const inr = (n, digits = 0) =>
  `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
export const roundTo = (n, step) => Math.round(n / step) * step;

// Groups of apps. `replaces` is the kind of app a seller would otherwise install for it, with its article.
export const GROUPS = [
  {
    key: 'cod',
    name: 'COD and orders',
    color: '#E8590C',
    apps: [
      // backend/utils/codChecks.js, services/codShopifyOrder.js, blocks/cod-button.liquid
      { icon: 'cod', name: 'COD order form', line: 'Pincode and phone checks, lands in Shopify Orders', replaces: 'a COD form app' },
      // services/advanceCheckout.js, extensions/hide-cod-advance
      { icon: 'prepaid', name: 'Partial COD', line: 'Advance paid at Shopify checkout, rest on delivery', replaces: 'a partial COD app' },
      // utils/prepaidOffer.js
      { icon: 'offer', name: 'Prepaid offer', line: 'A one-time code to pay online instead', replaces: 'a COD to prepaid app' },
      // utils/fakeOrderCheck.js
      { icon: 'shield', name: 'Fake order check', line: 'Flags repeat orders from refused phones and addresses', replaces: 'a COD risk app' },
      // utils/sms.js sendOtpSms: SMS first (phase 178, live 2026-12-26), the store's WhatsApp as the backup
      { icon: 'lock', name: 'COD OTP by SMS', line: 'An SMS code checks the phone before the order', replaces: 'an OTP app' },
      // backend/services/orderTracking.js, backend/utils/trackingPage.js (phase 144). It sends no messages yet.
      { icon: 'truck', name: 'Order tracking', line: 'Shoppers see where their order is and the cash to keep ready', replaces: 'an order tracking app' },
    ],
  },
  {
    key: 'msg',
    name: 'WhatsApp, push and email',
    color: '#16A34A',
    apps: [
      // services/whatsappAutomation.js: order_confirmation, abandoned_cart (5 min)
      { icon: 'whatsapp', name: 'WhatsApp messages', line: 'Order updates and cart reminders, from your number', replaces: 'a WhatsApp app' },
      // ccf-push.js (Firebase)
      { icon: 'push', name: 'Web push', line: 'Reaches visitors who never shared a number', replaces: 'a push notification app' },
      // screens/EmailTemplates.jsx, utils/emailBroadcast.js (Resend)
      { icon: 'email', name: 'Email', line: 'Ready templates and broadcasts', replaces: 'an email marketing app' },
      // utils/automationEvents.js: 12 events, push + email
      { icon: 'brain', name: 'Cart and win-back flows', line: 'Cart, checkout, browse and 60-day follow-ups', replaces: 'an abandoned cart app' },
    ],
  },
  {
    key: 'aov',
    name: 'Bigger orders',
    color: '#4F46E5',
    apps: [
      // extensions/quantity-tier-discount (Shopify discount function)
      { icon: 'tiers', name: 'Quantity offers', line: 'Buy more save more, buy X get Y, bundles', replaces: 'a volume discount app' },
      // assets/ccf-bxgy-cart.js, ccf-gift-guard.js
      { icon: 'bar', name: 'Cart progress bar', line: 'Next saving and free gift, right in the cart', replaces: 'a cart bar app' },
      // ccf-sticky-atc.js
      { icon: 'sticky', name: 'Sticky add to cart', line: 'The buy button stays on screen', replaces: 'a sticky cart app' },
      // utils/popupBehaviour.js, routes/googleSignIn.js
      { icon: 'popup', name: 'Discount popup', line: 'Exit intent, scroll or cart, with Google sign-in', replaces: 'a popup app' },
      // utils/playWin.js: 10 games
      { icon: 'game', name: 'Play and win', line: 'Ten games that trade a code for an email', replaces: 'a spin the wheel app' },
    ],
  },
  {
    key: 'store',
    name: 'Store pages',
    color: '#C2410C',
    apps: [
      // backend/routes/reels.js, reelsProxy.js, blocks/reels.liquid, assets/ccf-reels.js (home and product pages)
      { icon: 'reels', name: 'Shoppable reels', line: 'Product videos with an add to cart button', replaces: 'a shoppable video app' },
      // backend/utils/pincodeChecker.js, blocks/pincode-checker.liquid, assets/ccf-pincode.js (phase 130)
      { icon: 'pin', name: 'Pincode checker', line: 'Estimated delivery date and COD check', replaces: 'a pincode checker app' },
      // utils/sizeFinder.js
      { icon: 'size', name: 'Size finder', line: 'Height, weight and build, with try-on photos', replaces: 'a size chart app' },
      // routes/reviews.js
      { icon: 'review', name: 'Photo reviews', line: 'Stars, photos and a verified buyer badge', replaces: 'a reviews app' },
      // blocks back-in-stock / price-drop, push + email
      { icon: 'stock', name: 'Back in stock and price drop', line: 'Alerts by push and email', replaces: 'a stock alert app' },
    ],
  },
  {
    key: 'data',
    name: 'Shopper tracking',
    color: '#0EA5E9',
    apps: [
      // admin/screens/CustomerDetail.jsx, utils/firstTouch.js, services/moneySummary.js
      { icon: 'profile', name: 'Shopper timeline', line: 'Every visit, view, cart, order and message', replaces: 'an analytics app' },
    ],
  },
];

export const ALL_APPS = GROUPS.flatMap((g) => g.apps.map((a) => ({ ...a, group: g.key, color: g.color })));
export const LIVE_APPS = ALL_APPS.filter((a) => !a.soon);
export const SOON_APPS = ALL_APPS.filter((a) => a.soon);

// Storefront and admin events the app really records (blocks/push-notifications.liquid → StorefrontEvent;
// admin/screens/CustomerDetail.jsx timeline). Events, never screen recordings.
export const TRACKED = [
  'Visits, product views and searches',
  'Add to cart, cart and checkout',
  'Messages delivered and clicked',
  'Ad source: utm, Facebook, Google',
  'Sales each message brought back',
];

// Newest first, with event names the admin timeline uses (admin/screens/CustomerDetail.jsx).
export const TIMELINE = [
  { when: 'Today 9:12', what: 'Placed an order', detail: '₹2,499 · Cash on Delivery', dot: '#16A34A' },
  { when: 'Today 9:05', what: 'Clicked', detail: 'Cart reminder · push', dot: '#4F46E5' },
  { when: 'Yesterday 19:30', what: 'Delivered', detail: 'Cart reminder · push', dot: '#16A34A' },
  { when: 'Yesterday 18:22', what: 'Added to cart', detail: 'Mirror-work lehenga, M', dot: '#E8590C' },
  { when: 'Yesterday 18:15', what: 'Viewed product', detail: 'Mirror-work lehenga', dot: '#78716C' },
  { when: '3 Dec', what: 'Visited website', detail: 'First visit', dot: '#0EA5E9' },
];

// How it fits into Shopify. Each line is backed by code on main.
export const SHOPIFY_FIT = [
  // services/codShopifyOrder.js (AR8)
  { icon: 'cod', title: 'COD orders are Shopify orders', text: 'Stock, fulfilment and your courier app work as usual.' },
  // services/advanceCheckout.js + extensions/hide-cod-advance (AR9, AR9d)
  { icon: 'prepaid', title: 'Advance paid at Shopify checkout', text: 'Your own payment gateway. COD is hidden on that checkout.' },
  // extensions/quantity-tier-discount
  { icon: 'offer', title: 'Discounts run on Shopify Functions', text: 'Offers apply in the cart and checkout, not by script.' },
  // extensions/cartncodform-embed: 1 app embed + 10 app blocks
  { icon: 'popup', title: 'Added in the theme editor', text: 'One app embed and ten app blocks. No theme code.' },
  // admin/components/CodButtonSetup.jsx (CANVAS_PROMPT)
  { icon: 'spark', title: 'Works with Sidekick and Canvas', text: 'Paste the app’s ready prompt and Sidekick adds your COD button.' },
  // AdminHead.js: App Bridge, Polaris
  { icon: 'apps', title: 'Inside your Shopify admin', text: 'Every screen opens in Shopify. No new login.' },
];

// RTO cost calculator: the seller's own numbers. Starting values only, edited with the sliders.
// Cost counts shipping there and back, nothing else, so the result never overstates.
export const RTO_INPUTS = [
  { key: 'orders', label: 'Orders a month', min: 100, max: 10000, step: 100, start: 1000, show: (v) => v.toLocaleString('en-IN') },
  { key: 'cod', label: 'Paid by COD', min: 10, max: 90, step: 5, start: 50, show: (v) => `${v}%` },
  { key: 'rto', label: 'COD orders returned', min: 5, max: 60, step: 1, start: 25, show: (v) => `${v}%` },
  { key: 'cost', label: 'Shipping, there and back', min: 40, max: 400, step: 10, start: 150, show: (v) => inr(v) },
];
export const rtoMonth = ({ orders, cod, rto, cost }) => {
  const parcels = Math.round((orders * cod * rto) / 10000);
  return { parcels, month: parcels * cost, year: parcels * cost * 12 };
};

// Figures checked on the source pages on 2026-12-21. Quote them only with their source.
export const RTO_FACTS = [
  {
    figure: '52%',
    text: 'of D2C shipments were prepaid this festive season. The rest went as COD.',
    source: 'ClickPost, Great Indian Festive Report 2026',
    href: 'https://www.clickpost.ai/clickpost-great-indian-festive-report-2026',
  },
  {
    figure: '58%',
    text: 'of COD orders came back in the 2025 festive quarter. Prepaid: under 15%.',
    source: 'Unicommerce, India D2C Report 2026',
    href: 'https://unicommerce.com/india-d2c-report-2026-april/',
  },
];

export const PLAN_POINTS = [
  `All ${LIVE_APPS.length} apps, nothing locked`,
  'Meta bills WhatsApp, no markup',
  `${EMAILS_PER_MONTH.toLocaleString('en-IN')} emails a month`,
  `${SMS_PER_MONTH} free OTP SMS a month, then\u00a0${inr(EXTRA_SMS, 2)}\u00a0each`, // on a phone it breaks after the comma
  'Set up with you on a call',
];
