'use strict';

// The WhatsApp message templates the app creates in every seller's WhatsApp Business Account
// (phase W3), and the plain-text variables filled in at send time. No database access here.
//
// Meta's rules this file follows: positional {{n}} body variables, never at the very start or end
// of the body; an example value for each; parameters with no newlines, tabs or long space runs.

const { PUBLIC_URL, LINK_BASE } = require('./orderLink');

const FOOTER = 'Reply STOP to unsubscribe';

// Phase 182: the buttons under an order message. Meta fills only the end of the address: a code signed by
// utils/orderLink.js, which routes/messageLinks.js turns into the seller's own pages.
const TRACK = { text: 'Track order', url: `${LINK_BASE}/track/` };
const ITEM = { text: 'View product', url: `${LINK_BASE}/item/` };
const ORDER_BUTTONS = [TRACK, ITEM];
const USE_OFFER = { text: 'Use my offer', url: `${LINK_BASE}/offer/` }; // phase 186
// The picture Meta reviews with every photo template (backend/assets/whatsapp).
const HEADER_EXAMPLE = { file: 'cart-image-example.jpg', type: 'image/jpeg' };

/**
 * Phase 185: a message about an order on its way: the product's photo (or a picture of ours), what was ordered and
 * one button. It has no plain version: `imageKey` is the template itself. Its values come by name (`fields`).
 */
const shippingTemplate = (key, setting, picture, button, body, fields, example) => ({
  key, setting, name: `srb_${key}_v1`, language: 'en', category: 'UTILITY', header: 'IMAGE', body, fields, example,
  buttons: [button], imageKey: key, headerExample: HEADER_EXAMPLE, fallbackImage: `${PUBLIC_URL}/wa/${picture}.jpg`, // backend/public/wa
});

/** Phase 186: an offer after an order (services/orderOffers). Selling, so Meta counts it as marketing. */
const offerTemplate = (key, body, fields) => ({
  ...shippingTemplate(key, 'offers', 'order-offer', USE_OFFER, body, fields, fields.map((k) => OFFER_EXAMPLE[k])),
  category: 'MARKETING', offer: true, // three templates behind one switch, which offersPage turns on with the first offer
});
const OFFER_EXAMPLE = { customer_name: 'Priya', offer: '₹200 off your next order', code: 'PRIYA200-K7QD', last_day: '7 January' };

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
    imageKey: 'order_confirmation_image', // phase 182: photo, what was ordered and two buttons
    libraryKey: 'order_confirmation_library', // phase W8: Meta Template Library version, when LIBRARY has one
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
    imageKey: 'abandoned_cart_image', // phase W7: the same reminder with the product photo on top
  },
  order_shipped: shippingTemplate(
    'order_shipped', 'orderShipped', 'order-shipped', TRACK,
    'Hi {{1}}, your order is on its way 🚚\n\n*{{2}}*\nOrder: {{3}}\nArriving: {{4}}\n\nTap below to see where it is.',
    ['customer_name', 'items', 'order_number', 'arriving'],
    ['Priya', 'Blue Cotton Kurta', '#1001', 'Monday, 28 December']
  ),
  order_arriving: shippingTemplate(
    'order_arriving', 'orderArriving', 'order-arriving', TRACK,
    'Hi {{1}}, your order arrives today 📦\n\n*{{2}}*\nOrder: {{3}}\nTotal: {{4}}\n\nPlease keep your phone close for the delivery.',
    ['customer_name', 'items', 'order_number', 'total_line'],
    ['Priya', 'Blue Cotton Kurta', '#1001', '₹1,299.00 (cash on delivery)']
  ),
  // Not "Reply here": a number that is only on the Cloud API has no inbox, so nobody would read the reply.
  order_delivered: shippingTemplate(
    'order_delivered', 'orderDelivered', 'order-delivered', ITEM,
    'Hi {{1}}, your order has arrived ✅\n\n*{{2}}*\nOrder: {{3}}\n\nWe hope you love it. If anything is wrong, {{4}} is happy to help.',
    ['customer_name', 'items', 'order_number', 'store_name'],
    ['Priya', 'Blue Cotton Kurta', '#1001', 'Demo Store']
  ),
  offer_open: offerTemplate(
    'offer_open',
    'Hi {{1}}, your order has arrived 🎁\n\nHere is {{2}}, as promised.\n\n*{{3}}*\nUse it by {{4}}, just tap below.',
    ['customer_name', 'offer', 'code', 'last_day']
  ),
  offer_reminder: offerTemplate(
    'offer_reminder',
    'Hi {{1}}, a quick reminder: {{2}} is still yours.\n\n*{{3}}*\nUse it by {{4}}, just tap below.',
    ['customer_name', 'offer', 'code', 'last_day']
  ),
  offer_last: offerTemplate(
    'offer_last',
    'Hi {{1}}, your offer ends tomorrow.\n\n{{2}} with the code\n*{{3}}*\n\nTap below to use it.',
    ['customer_name', 'offer', 'code']
  ),
};

const KEYS = Object.keys(TEMPLATES);

// Phase W7: the cart reminder with the photo of the cart's first product as an IMAGE header. Same words as v1.
// Not in TEMPLATES (no switch of its own): it rides on the abandonedCart switch. It only ever goes out with a
// photo; a cart without a usable photo, or a seller whose v2 Meta hasn't approved yet, gets v1.
// `headerExample` is the image Meta reviews at creation (uploaded with the Resumable Upload API).
const CART_IMAGE = {
  key: 'abandoned_cart_image',
  name: 'srb_abandoned_cart_v2',
  language: 'en',
  category: 'MARKETING',
  header: 'IMAGE',
  body: TEMPLATES.abandoned_cart.body,
  example: TEMPLATES.abandoned_cart.example,
  headerExample: HEADER_EXAMPLE,
};

// Phase 182: the order confirmation shoppers get: the product photo, what was ordered, the total and the buttons.
// Not in TEMPLATES (it rides on the orderConfirmation switch, like CART_IMAGE on its own). While Meta reviews it,
// or files it as marketing (which costs the seller seven times more), srb_order_confirmation_v1 goes out.
// `fields`: the value name for each {{n}}. `fallbackImage`: the header when a product has no usable photo.
const ORDER_IMAGE = {
  key: 'order_confirmation_image',
  name: 'srb_order_confirmation_v2',
  language: 'en',
  category: 'UTILITY',
  header: 'IMAGE',
  body:
    'Hi {{1}}, your order is confirmed ✅\n\n*{{2}}*\nOrder: {{3}}\nTotal: {{4}}\n\n' +
    '{{5}} is getting it ready. Tap below to track your order or see your item.',
  fields: ['customer_name', 'items', 'order_number', 'total_line', 'store_name'],
  example: ['Priya', 'Blue Cotton Kurta', '#1001', '₹1,299.00 (cash on delivery)', 'Demo Store'],
  buttons: ORDER_BUTTONS,
  headerExample: HEADER_EXAMPLE,
  fallbackImage: `${PUBLIC_URL}/wa/order-confirmed.jpg`, // backend/public/wa
};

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
const ALL_TEMPLATES = { ...TEMPLATES, [ORDER_IMAGE.key]: ORDER_IMAGE, [CART_IMAGE.key]: CART_IMAGE, [COD_OTP.key]: COD_OTP };

// Phase W8: Meta Template Library versions. Meta's docs: library templates hold fixed text, are categorised as
// UTILITY, and only a customised one "will have to go through review". The library can only be listed with a live
// token, so an entry goes here only after it was checked on a connected account (scripts/whatsappLibraryLookup.js).
// Shape: { library: '<Meta library name>', name: '<our name>', language: 'en_US', params: ['customer_name', ...]
// (our value for each {{n}} in order), buttonInputs?: [...] (Meta's library_template_button_inputs) }.
// null: off, our own template is used.
// Phase 177: Meta's "Order confirmed": "Hi {{1}}, We're getting your order {{2}} ready and will let you know when
// it's on the way." Seen in WhatsApp Manager's library 2026-12-24. It goes out only while ours isn't approved, so
// a new store's orders are confirmed without waiting for Meta's review.
const LIBRARY = {
  order_confirmation: {
    library: 'order_confirmed',
    name: 'srb_order_confirmed_ready_v1',
    language: 'en_US',
    params: ['customer_name', 'order_number'],
  },
};

/** The buttons under a message, whoever's words it carries ([] for none). */
function buttonsOf(message) {
  if (message === 'order_confirmation') return ORDER_BUTTONS;
  return (TEMPLATES[message] && TEMPLATES[message].buttons) || [];
}

/** The library template definition for `key` ('order_confirmation_library'), or null while LIBRARY has none. */
function libraryDef(key) {
  const message = Object.keys(TEMPLATES).find((k) => TEMPLATES[k].libraryKey === key);
  const entry = message ? LIBRARY[message] : null;
  if (!entry) return null;
  return { key, message, name: entry.name, language: entry.language, category: 'UTILITY', library: entry };
}

/** Any template we create, by key (library versions only while configured). */
function defFor(key) {
  return ALL_TEMPLATES[key] || libraryDef(key);
}

/** Our template definition with this Meta name, or null. */
function defByName(name) {
  const lib = Object.values(TEMPLATES).map((t) => t.libraryKey && libraryDef(t.libraryKey)).filter(Boolean);
  return [...Object.values(ALL_TEMPLATES), ...lib].find((d) => d.name === name) || null;
}

/**
 * Graph API body for POST /{waba}/message_templates. An IMAGE header template needs `headerHandle`: the handle
 * of its uploaded example image (whatsappCloud.uploadTemplateMedia).
 */
function createBody(def, { headerHandle } = {}) {
  if (def.library) {
    const entry = def.library;
    return {
      name: def.name,
      language: def.language,
      category: 'UTILITY', // Meta: "Must be UTILITY for use with Template Library"
      library_template_name: entry.library,
      ...(entry.buttonInputs ? { library_template_button_inputs: entry.buttonInputs } : {}),
    };
  }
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
  const components = [];
  if (def.header === 'IMAGE') {
    if (typeof headerHandle !== 'string' || !headerHandle) throw new Error(`${def.name} needs an uploaded example image`);
    components.push({ type: 'HEADER', format: 'IMAGE', example: { header_handle: [headerHandle] } });
  }
  components.push(
    { type: 'BODY', text: def.body, example: { body_text: [def.example] } },
    { type: 'FOOTER', text: FOOTER }
  );
  if (def.buttons) {
    components.push({
      type: 'BUTTONS',
      buttons: def.buttons.map((b) => ({ type: 'URL', text: b.text, url: `${b.url}{{1}}`, example: [`${b.url}example`] })),
    });
  }
  return { name: def.name, language: def.language, category: def.category, components };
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
 * Phase 182: how the order is paid, for the line with the total: 'paid', 'cash on delivery', '₹99.00 paid, ₹700.00 on
 * delivery', or '' when Shopify doesn't say. `cod_payment` { paid, due } comes from our Partial COD orders.
 */
function paymentNote(order) {
  const o = order || {};
  const cod = o.cod_payment;
  if (cod) {
    if (!(Number(cod.paid) > 0)) return 'cash on delivery';
    return `${formatMoney(cod.paid, o.currency)} paid, ${formatMoney(cod.due, o.currency)} on delivery`;
  }
  if (o.financial_status === 'paid') return 'paid';
  const gateways = [].concat(o.payment_gateway_names || [], o.gateway || []).join(' ');
  const tags = String(o.tags || '').split(',').map((t) => t.trim());
  const cash = /\bcash on delivery\b|\bcod\b/i.test(gateways) || tags.includes('COD');
  // Phase 185: a Partial COD order after its advance, as Shopify tells it.
  const due = Number(o.total_outstanding);
  const total = Number(o.current_total_price || o.total_price);
  if (cash && o.financial_status === 'partially_paid' && due > 0 && total > due) {
    return `${formatMoney(total - due, o.currency)} paid, ${formatMoney(due, o.currency)} on delivery`;
  }
  if (o.financial_status && o.financial_status !== 'pending') return '';
  return cash ? 'cash on delivery' : '';
}

/** Phase W8: the same values by name, for a seller's own message and library templates. */
function orderValues(order, store, shopDomain) {
  const [customer_name, order_number, store_name, total] = orderVars(order, store, shopDomain);
  const note = paymentNote(order);
  return {
    customer_name,
    items: itemSummary(order && order.line_items),
    order_number,
    store_name,
    total,
    total_line: note ? `${total} (${note})` : total, // phase 182
  };
}

function cartValues(checkout, store, shopDomain) {
  const c = checkout || {};
  const [customer_name, items, store_name, cart_link] = cartVars(c, store, shopDomain);
  const total = formatMoney(c.total_price, c.presentment_currency || c.currency) || 'as shown at checkout';
  return { customer_name, items, store_name, cart_link, total };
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

/**
 * Phase W7: the product whose photo heads the cart reminder: the first named line item, the one {{2}} names
 * (itemSummary). Shopify's checkout webhook has no image on line items, only product_id. null for a custom item.
 */
function cartProductId(checkout) {
  const items = Array.isArray(checkout && checkout.line_items) ? checkout.line_items : [];
  const first = items.find((i) => i && (i.title || i.name));
  const id = first && first.product_id != null ? String(first.product_id) : '';
  return /^\d{1,20}$/.test(id) ? id : null;
}

const HEADER_IMAGE_WIDTH = 1000; // px: a product photo this wide stays far under Meta's 5 MB image limit
const HEADER_IMAGE_PATH_RE = /\.(jpe?g|png)$/i; // Meta's template image types; WebP/AVIF/GIF are left out

/**
 * Phase W7: the product photo as a template header link, or null. Meta fetches the link itself and reports a
 * bad one only later on the status webhook (the message is lost), so only an https URL whose path ends in
 * .jpg/.jpeg/.png passes. Shopify CDN photos get `width=1000` so a huge original is resized.
 */
function headerImageUrl(raw) {
  let s = typeof raw === 'string' ? raw.trim() : '';
  if (s.startsWith('//')) s = `https:${s}`;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || !HEADER_IMAGE_PATH_RE.test(u.pathname)) return null;
  const shopifyCdn = u.hostname === 'cdn.shopify.com' || u.pathname.startsWith('/cdn/shop/');
  if (shopifyCdn && !u.searchParams.has('width')) u.searchParams.set('width', String(HEADER_IMAGE_WIDTH));
  return u.href.length <= 1000 ? u.href : null;
}

/**
 * Cloud API `components` for a send. `image`: the header photo link of an IMAGE header template (W7).
 * `linkCode`: the end of the address of every button in `buttons` (phase 182).
 */
function sendComponents(vars, { image, linkCode, buttons = ORDER_BUTTONS } = {}) {
  const out = [{ type: 'body', parameters: (vars || []).map((text) => ({ type: 'text', text: String(text) })) }];
  if (image) out.unshift({ type: 'header', parameters: [{ type: 'image', image: { link: String(image) } }] });
  if (linkCode) {
    buttons.forEach((_, i) => {
      out.push({ type: 'button', sub_type: 'url', index: String(i), parameters: [{ type: 'text', text: String(linkCode) }] });
    });
  }
  return out;
}

// ---------------------------------------------------------------- W8: the seller's own message

const FIELDS = {
  customer_name: { label: 'Customer name', example: 'Priya' },
  order_number: { label: 'Order number', example: '#1001' },
  total: { label: 'Total', example: '₹1,299.00' },
  store_name: { label: 'Store name', example: 'Demo Store' },
  items: { label: 'Items', example: 'Blue Cotton Kurta' },
  cart_link: { label: 'Cart link', example: 'https://demo-store.myshopify.com/cart' },
  arriving: { label: 'Arrival date', example: 'Monday, 28 December' }, // phase 185
  offer: { label: 'Offer', example: '₹200 off your next order' }, // phase 186, ready-made messages only
  code: { label: 'Code', example: 'PRIYA200-K7QD' },
  last_day: { label: 'Last day', example: '7 January' },
};
// The fields a seller may put in each message, in the order the editor offers them.
const CUSTOM_FIELDS = {
  order_confirmation: ['customer_name', 'items', 'order_number', 'total', 'store_name'],
  abandoned_cart: ['customer_name', 'items', 'total', 'store_name', 'cart_link'],
  order_shipped: ['customer_name', 'items', 'order_number', 'arriving', 'total', 'store_name'],
  order_arriving: ['customer_name', 'items', 'order_number', 'total', 'store_name'],
  order_delivered: ['customer_name', 'items', 'order_number', 'store_name'],
};
const CUSTOM_MAX_CHARS = 900; // Meta's body limit is 1024 with the values filled in
const CUSTOM_MAX_FIELDS = 10;
const CUSTOM_HEADERS = ['none', 'product', 'offer'];

/** Our ready-made words with the editor's {Field} names, to start the editor from. */
function readyMadeText(message) {
  const def = message === 'order_confirmation' ? ORDER_IMAGE : TEMPLATES[message];
  if (!def) return '';
  const fields = def.fields || ['customer_name', 'items', 'store_name', 'cart_link'];
  const label = (key) => FIELDS[key === 'total_line' ? 'total' : key].label;
  return def.body.replace(/\{\{(\d+)\}\}/g, (_, n) => `{${label(fields[Number(n) - 1])}}`);
}

/**
 * The seller's text -> Meta body. Fields are written {Customer name} (any case). Returns
 * { text, body, fields, example } or { error } in plain words. Meta's rules: numbered {{n}}, not first or last,
 * an example value each.
 */
function parseCustomText(message, raw) {
  const allowed = CUSTOM_FIELDS[message];
  if (!allowed) return { error: 'This message cannot be changed.' };
  const text = String(raw == null ? '' : raw)
    .replace(/\r\n?/g, '\n')
    .replace(/[\t\u00a0]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text) return { error: 'Write your message.' };
  if (text.length > CUSTOM_MAX_CHARS) return { error: `Keep it under ${CUSTOM_MAX_CHARS} characters.` };
  if (/\{\{|\}\}/.test(text)) return { error: 'Remove the { or } that is not part of a field.' };
  const fields = [];
  let body = '';
  let last = 0;
  for (const m of text.matchAll(/\{([^{}\n]{1,40})\}/g)) {
    const name = m[1].trim().toLowerCase();
    const key = allowed.find((k) => FIELDS[k].label.toLowerCase() === name);
    if (!key) return { error: `{${m[1].trim()}} can't be used here. Use ${allowed.map((k) => `{${FIELDS[k].label}}`).join(', ')}.` };
    fields.push(key);
    body += `${text.slice(last, m.index)}{{${fields.length}}}`;
    last = m.index + m[0].length;
  }
  body += text.slice(last);
  if (/[{}]/.test(body.replace(/\{\{\d+\}\}/g, ''))) return { error: 'Remove the { or } that is not part of a field.' };
  if (fields.length > CUSTOM_MAX_FIELDS) return { error: `Use at most ${CUSTOM_MAX_FIELDS} fields.` };
  if (body.startsWith('{{') || body.endsWith('}}')) return { error: 'Start and end the message with words, not a field.' };
  return { text, body, fields, example: fields.map((k) => FIELDS[k].example) };
}

/** Graph create body of a seller's version (`row`: WhatsAppCustomTemplate), via createBody. */
function customDef(row) {
  const parsed = parseCustomText(row.message, row.text);
  if (parsed.error) throw new Error(parsed.error);
  return {
    key: `${row.message}_custom`,
    name: row.name,
    language: row.language,
    category: row.category,
    ...(row.header !== 'none' ? { header: 'IMAGE' } : {}),
    ...(row.buttons ? { buttons: buttonsOf(row.message) } : {}), // phase 182
    body: parsed.body,
    example: parsed.example,
  };
}

// Meta's rejection codes in plain words for the seller (phase W8). Anything else: Meta's own text, cleaned.
const REJECTION_WORDS = {
  INVALID_FORMAT: "Meta says the format breaks its rules, often a field next to another field or too many fields for the length.",
  TAG_CONTENT_MISMATCH: "Meta says the words don't fit this kind of message.",
  INCORRECT_CATEGORY: "Meta says the words don't fit this kind of message.",
  PROMOTIONAL: 'Meta found it too promotional for this kind of message.',
  ABUSIVE_CONTENT: "Meta found words that break its rules.",
  SCAM: 'Meta flagged it as possibly misleading.',
};

function plainRejection(reason) {
  const code = typeof reason === 'string' ? reason.trim().toUpperCase() : '';
  if (!code || code === 'NONE') return 'Meta rejected it without a reason.';
  if (REJECTION_WORDS[code]) return REJECTION_WORDS[code];
  if (/^[A-Z_]+$/.test(code)) return `Meta rejected it (${code.toLowerCase().replace(/_/g, ' ')}).`;
  return cleanVar(reason, 160);
}

/** Send components from named values: one per field in order; null when a value is missing (an old queued row). */
function namedComponents(fields, values, { image, linkCode, buttons } = {}) {
  const v = values || {};
  const vars = (fields || []).map((k) => (v[k] != null && String(v[k]).trim() ? String(v[k]) : null));
  if (vars.some((x) => x == null)) return null;
  return sendComponents(vars, { image, linkCode, buttons });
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
  CART_IMAGE,
  ORDER_IMAGE,
  ORDER_BUTTONS,
  buttonsOf,
  COD_OTP,
  ALL_TEMPLATES,
  cartProductId,
  headerImageUrl,
  LIBRARY,
  libraryDef,
  defFor,
  defByName,
  FIELDS,
  CUSTOM_FIELDS,
  CUSTOM_HEADERS,
  CUSTOM_MAX_CHARS,
  readyMadeText,
  parseCustomText,
  customDef,
  namedComponents,
  plainRejection,
  paymentNote,
  orderValues,
  cartValues,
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
