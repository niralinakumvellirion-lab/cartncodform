'use strict';

// The WhatsApp message templates the app creates in every seller's WhatsApp Business Account
// (phase W3), and the plain-text variables filled in at send time. No database access here.
//
// Meta's rules this file follows: positional {{n}} body variables, never at the very start or end
// of the body; an example value for each; parameters with no newlines, tabs or long space runs.

const FOOTER = 'Reply STOP to unsubscribe';

const TEMPLATES = {
  order_confirmation: {
    key: 'order_confirmation',
    setting: 'orderConfirmation',
    name: 'srb_order_confirmation_v1',
    language: 'en',
    category: 'UTILITY',
    body:
      'Hi {{1}}, thank you for your order {{2}} from {{3}}. Your order total is {{4}}. ' +
      'We have received your order and are getting it ready.',
    example: ['Priya', '#1001', 'Demo Store', '₹1,299.00'],
  },
  abandoned_cart: {
    key: 'abandoned_cart',
    setting: 'abandonedCart',
    name: 'srb_abandoned_cart_v1',
    language: 'en',
    category: 'MARKETING',
    body:
      'Hi {{1}}, you left {{2}} in your cart at {{3}}. ' +
      'You can finish your order here: {{4}} (your items are saved).',
    example: ['Priya', 'Blue Cotton Kurta', 'Demo Store', 'https://demo-store.myshopify.com/cart'],
  },
};

const KEYS = Object.keys(TEMPLATES);

// Phase W6a: the COD form OTP, sent from the seller's number. A Meta AUTHENTICATION template: WhatsApp sets
// the text ("<code> is your verification code." + security line + expiry line); we add a copy-code button.
// Not in TEMPLATES, which lists the messages behind the WhatsApp settings switches.
const OTP_MINUTES = 10;
const COD_OTP = {
  key: 'cod_otp',
  name: 'srb_cod_otp_v1',
  language: 'en_US',
  category: 'AUTHENTICATION',
};

// Every template the app creates in a seller's WABA, by key.
const ALL_TEMPLATES = { ...TEMPLATES, [COD_OTP.key]: COD_OTP };

/** Graph API body for POST /{waba}/message_templates. */
function createBody(def) {
  if (def.category === 'AUTHENTICATION') {
    return {
      name: def.name,
      language: def.language,
      category: 'authentication',
      message_send_ttl_seconds: OTP_MINUTES * 60, // never delivered after the code has expired
      components: [
        { type: 'body', add_security_recommendation: true },
        { type: 'footer', code_expiration_minutes: OTP_MINUTES },
        { type: 'buttons', buttons: [{ type: 'otp', otp_type: 'copy_code', text: 'Copy code' }] },
      ],
    };
  }
  return {
    name: def.name,
    language: def.language,
    category: def.category,
    components: [
      { type: 'BODY', text: def.body, example: { body_text: [def.example] } },
      { type: 'FOOTER', text: FOOTER },
    ],
  };
}

/** One plain-text template parameter: no newlines/tabs, single spaces, trimmed, capped. */
function cleanVar(value, max = 60) {
  const s = String(value == null ? '' : value)
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function firstName(...candidates) {
  for (const c of candidates) {
    const word = cleanVar(c, 40).split(' ')[0];
    if (word) return word;
  }
  return 'there';
}

function formatMoney(amount, currency) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '';
  const code = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? currency : null;
  if (!code) return n.toFixed(2);
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: code }).format(n);
  } catch {
    return `${code} ${n.toFixed(2)}`;
  }
}

function itemSummary(items) {
  const list = (Array.isArray(items) ? items : []).filter((i) => i && (i.title || i.name));
  if (!list.length) return 'your items';
  const first = cleanVar(list[0].title || list[0].name, 40);
  const more = list.length - 1;
  if (!more) return first;
  return `${first} and ${more} more item${more === 1 ? '' : 's'}`;
}

function storeName(store, shopDomain) {
  const name = cleanVar(store && store.shopName, 40);
  if (name) return name;
  return cleanVar(String(shopDomain || '').replace(/\.myshopify\.com$/, ''), 40) || 'our store';
}

// Only an https link may go into a message; anything else falls back to the store's cart page.
function recoveryUrl(raw, shopDomain) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol === 'https:' && u.href.length <= 500) return u.href;
  } catch {
    /* fall through */
  }
  return `https://${shopDomain}/cart`;
}

/** {{1}} first name, {{2}} order number, {{3}} store, {{4}} total. */
function orderVars(order, store, shopDomain) {
  const o = order || {};
  const total = o.current_total_price_set?.shop_money?.amount ?? o.total_price;
  const currency = o.current_total_price_set?.shop_money?.currency_code || o.currency;
  return [
    firstName(o.customer?.first_name, o.billing_address?.first_name, o.shipping_address?.first_name),
    cleanVar(o.name || (o.order_number != null ? `#${o.order_number}` : ''), 30) || 'your order',
    storeName(store, shopDomain),
    formatMoney(total, currency) || 'as shown at checkout',
  ];
}

/** {{1}} first name, {{2}} what was left, {{3}} store, {{4}} link to finish the order. */
function cartVars(checkout, store, shopDomain) {
  const c = checkout || {};
  return [
    firstName(c.customer?.first_name, c.billing_address?.first_name, c.shipping_address?.first_name),
    itemSummary(c.line_items),
    storeName(store, shopDomain),
    recoveryUrl(c.abandoned_checkout_url, shopDomain),
  ];
}

/**
 * Phase W4d: sample values for the seller's "Send test" (Meta's hello_world goes out only from Meta's own test
 * numbers). Order confirmation: order #TEST of 1 in the store currency; abandoned cart: a test item.
 */
function testVars(key, store, shopDomain) {
  const name = storeName(store, shopDomain);
  if (key === 'abandoned_cart') return ['there', 'a test item', name, recoveryUrl(null, shopDomain)];
  const currency = store && typeof store.currencyCode === 'string' ? store.currencyCode : 'INR';
  return ['there', '#TEST', name, formatMoney(1, currency)];
}

/** Cloud API `components` for a send. */
function sendComponents(vars) {
  return [{ type: 'body', parameters: (vars || []).map((text) => ({ type: 'text', text: String(text) })) }];
}

/** Cloud API `components` for the OTP: the code goes in the body and in the copy-code button. */
function otpComponents(code) {
  const text = String(code);
  return [
    { type: 'body', parameters: [{ type: 'text', text }] },
    { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text }] },
  ];
}

module.exports = {
  FOOTER,
  TEMPLATES,
  KEYS,
  COD_OTP,
  ALL_TEMPLATES,
  OTP_MINUTES,
  otpComponents,
  createBody,
  cleanVar,
  firstName,
  formatMoney,
  itemSummary,
  storeName,
  recoveryUrl,
  orderVars,
  cartVars,
  testVars,
  sendComponents,
};
