'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { apiGet, apiSend, BACKEND_URL, checkSuspended } from '../../../lib/api';
import { StageBadge, useWhatsapp, getCustomerEmail } from './customerShared';
import { EmailPreviewFrame } from '../components/EmailPreviewFrame';
import { MESSAGE_NAMES } from '../components/messageNames';
import { adminHref } from '../components/EmptyState';
import { useMoney } from '../components/money';
import InlineStyle from '../../components/InlineStyle';
import { Button, Empty, Field, Foot, Icon, Loading, MessagePhone, Note, Numbers, Option, Page, Places, Section, Seg, Side } from '../look';

const SIGNAL_LABELS = { ...MESSAGE_NAMES, festival: 'Festival broadcast', manual: 'Manual send' };

const EVENT_LABELS = {
  page_view: 'Visited website',
  push_prompt_shown: 'Popup shown',
  push_prompt_accepted: 'Accepted notifications',
  product_view: 'Viewed product',
  add_to_cart: 'Added to cart',
  reached_checkout: 'Reached checkout',
  purchase: 'Placed an order',
};

const EVENT_ICONS = {
  page_view: ['home', ''],
  push_prompt_shown: ['push', ''],
  push_prompt_accepted: ['push', 't-done'],
  product_view: ['look', 't-back'],
  add_to_cart: ['cart', 't-cart'],
  reached_checkout: ['checkout', 't-look'],
  purchase: ['done', 't-done'],
};
const WAY_ICONS = { push: ['push', 't-look'], email: ['mail', 't-cart'], whatsapp: ['wa', 't-done'] };
const PICTURE = 'M4 5h16v14H4zM4 16l4.500-4.500 3.500 3.500 2.500-2.500L20 17M9 9.500h.01';

// Converts a raw storefront path (e.g. /collections/all,
// /products/some-handle) into a human-readable label for the journey
// timeline.
function getFriendlyPath(path) {
  if (!path) return '';
  // Homepage
  if (path === '/' || path === '') return 'Homepage';
  // Product page
  if (path.startsWith('/products/')) {
    const handle = path.replace('/products/', '').split('?')[0];
    return 'Product: ' + handle.replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }
  // Collection page
  if (path.startsWith('/collections/')) {
    const handle = path.replace('/collections/', '').split('?')[0];
    if (handle === 'all') return 'All Products';
    return 'Collection: ' + handle.replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }
  // Cart page
  if (path.startsWith('/cart')) return 'Cart';
  // Checkout
  if (path.startsWith('/checkout') ||
      path.includes('checkouts')) return 'Checkout';
  // Search
  if (path.startsWith('/search')) return 'Search';
  // Pages
  if (path.startsWith('/pages/')) {
    const handle = path.replace('/pages/', '').split('?')[0];
    return 'Page: ' + handle.replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }
  // Blog
  if (path.startsWith('/blogs/')) return 'Blog';
  // Account
  if (path.startsWith('/account')) return 'Account';
  // Fallback — clean up the path
  return path.split('?')[0].replace(/-/g, ' ').replace(/\//g, ' › ').trim();
}

function formatCDDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** What happened to a sent message, in the words of the Sent messages page. */
const RESULTS = {
  delivered: ['Delivered', ''],
  opened: ['Opened', 'is-tap'],
  clicked: ['Tapped', 'is-tap'],
  converted: ['Bought', 'is-ok'],
  failed: ['Failed', 'is-bad'],
  sent: ['Sent', ''],
  pending: ['Waiting', 'is-wait'],
  skipped: ['Not sent', ''],
  cancelled: ['Not sent', ''],
};
function ResultChip({ outcome, status }) {
  const [label, tone] = RESULTS[outcome || status] || [outcome || status || '', ''];
  return label ? <span className={`lo-ch ${tone}`.trim()}>{label}</span> : null;
}

// What a new notification starts with, by the customer's strongest signal.
const SUGGESTIONS = {
  cart_abandon: {
    title: (product) => (product ? `Your ${product} is waiting` : 'Your cart is waiting'),
    body: () => "Complete your order whenever you're ready.",
  },
  high_intent: {
    title: (product) => (product ? `Still thinking about ${product}?` : 'Still interested?'),
    body: () => 'Come back and take another look.',
  },
  price_hesitation: {
    title: () => 'Worth every rupee',
    body: (product) => (product ? `Here's why ${product} is worth it.` : 'Quality that speaks for itself.'),
  },
  lapsing: {
    title: () => 'We miss you!',
    body: () => 'Come back and browse the store any time.',
  },
  winback: {
    title: () => "It's been a while...",
    body: () => "We'd love to see you again. Take a look around the store.",
  },
};

const NOTIFICATION_SUGGESTIONS = [
  {
    category: 'Cart & Purchase',
    suggestions: [
      {
        label: 'Cart reminder',
        title: 'Your cart is waiting!',
        body: "You left something behind. Complete your order whenever you're ready.",
      },
      {
        label: 'Checkout nudge',
        title: 'Almost there!',
        body: 'Your order is just one step away. Finish checkout now.',
      },
    ],
  },
  {
    category: 'Offers & Discounts',
    suggestions: [
      {
        label: 'Flash sale',
        title: '⚡ Flash Sale — 24 hours only!',
        body: 'Up to 30% off on selected items. Shop now before it ends.',
      },
      {
        label: 'Exclusive discount',
        title: 'A special offer just for you 🎁',
        body: 'As a valued customer, enjoy an exclusive discount on your next order.',
      },
      {
        label: 'Limited time',
        title: '⏰ Offer expires tonight!',
        body: "Don't miss out — your discount code expires at midnight.",
      },
    ],
  },
  {
    category: 'Product Updates',
    suggestions: [
      {
        label: 'New arrival',
        title: '✨ New collection just dropped!',
        body: 'Fresh styles are here. Be the first to explore our new arrivals.',
      },
      {
        label: 'Back in stock',
        title: "It's back! 🎉",
        body: 'The item you were eyeing is back in stock.',
      },
      {
        label: 'Price drop',
        title: '📉 Price just dropped!',
        body: 'Good news — the price on your saved item just went down.',
      },
    ],
  },
  {
    category: 'Re-engagement',
    suggestions: [
      {
        label: 'Win back',
        title: 'We miss you! 💛',
        body: "It's been a while. Come back and see what's new in store.",
      },
      {
        label: 'Loyalty reward',
        title: "You've earned a reward! 🏆",
        body: "Thank you for being a loyal customer. Here's something special for you.",
      },
      {
        label: 'Special occasion',
        title: '🎂 A special treat for you!',
        body: 'Wishing you a wonderful day — enjoy a little something from us.',
      },
    ],
  },
  {
    category: 'Post Purchase',
    suggestions: [
      {
        label: 'Thank you',
        title: 'Thank you for your order! 🙏',
        body: "We're preparing your order. You'll hear from us soon.",
      },
      {
        label: 'Review request',
        title: 'How did we do? ⭐',
        body: "We'd love to hear your feedback on your recent purchase.",
      },
      {
        label: 'Cross-sell',
        title: 'Complete the look 👗',
        body: 'Customers who bought this also loved these items.',
      },
    ],
  },
];

const EMAIL_SUGGESTIONS = [
  {
    category: 'Cart & Purchase',
    suggestions: [
      {
        label: 'Cart reminder',
        subject: 'You left something behind',
        body: "Hi there,\n\nYou left items in your cart. Complete your purchase whenever you're ready.\n\nWarm regards,\nThe Team",
      },
      {
        label: 'Friendly reminder',
        subject: 'A quick reminder about your cart',
        body: "Hi there,\n\nJust a reminder that you left items in your cart. Complete your order whenever you're ready.\n\nWarm regards,\nThe Team",
      },
    ],
  },
  {
    category: 'Offers',
    suggestions: [
      {
        label: 'Special discount',
        subject: 'A special offer just for you',
        body: 'Hi there,\n\nWe have an exclusive offer waiting for you. Visit our store and use your discount at checkout.\n\nWarm regards,\nThe Team',
      },
      {
        label: 'Free shipping',
        subject: 'Free shipping on your next order',
        body: 'Hi there,\n\nGood news! Your next order qualifies for free shipping. Shop now and save.\n\nWarm regards,\nThe Team',
      },
    ],
  },
  {
    category: 'Re-engagement',
    suggestions: [
      {
        label: 'We miss you',
        subject: "We miss you! Here's something special",
        body: "Hi there,\n\nIt's been a while! We'd love to see you again. Come back and explore the store.\n\nWarm regards,\nThe Team",
      },
      {
        label: 'New arrivals',
        subject: 'New arrivals you might like',
        body: "Hi there,\n\nWe've just added new products to our collection. Come check out what's new!\n\nWarm regards,\nThe Team",
      },
    ],
  },
  {
    category: 'Post Purchase',
    suggestions: [
      {
        label: 'Thank you',
        subject: 'Thank you for your order!',
        body: 'Hi there,\n\nThank you for your recent purchase! We hope you love it. Feel free to reach out if you have any questions.\n\nWarm regards,\nThe Team',
      },
      {
        label: 'Review request',
        subject: 'How was your experience?',
        body: "Hi there,\n\nWe hope you're enjoying your purchase! We'd love to hear your feedback. Leave us a review and help other customers.\n\nWarm regards,\nThe Team",
      },
    ],
  },
];

// --- WhatsApp suggestion types -----------------------------------------------
// Each type: { key, purpose, title, reason(customer), preview(customer),
//             eligible(customer, waProfile) }
// purpose 'followup' requires consent; 'order' is non-promotional.

const WA_SUGGESTION_TYPES = [
  {
    key: 'cart_reminder',
    purpose: 'followup',
    title: 'Cart reminder',
    reason: (c) => {
      const cart = c?.profile?.identifiers?.cartTokens;
      return cart?.length ? 'Has an abandoned cart' : 'Cart detected';
    },
    preview: () => "You left something in your cart — complete your order whenever you're ready.",
    eligible: (c, wa) => !!(wa?.canFollowup && c?.profile?.identifiers?.cartTokens?.length > 0),
  },
  {
    key: 'welcome_offer',
    purpose: 'followup',
    title: 'Welcome',
    reason: () => 'New subscriber, no order yet',
    preview: () => "Welcome! We're glad you're here — explore our collection.",
    eligible: (c, wa) => !!(wa?.canFollowup && (c?.profile?.orders?.count || 0) === 0),
  },
  {
    key: 'cod_confirmation',
    purpose: 'order',
    title: 'COD order confirmation',
    reason: () => 'Cash on Delivery order placed',
    preview: () => "We're confirming your Cash on Delivery order — keep your phone handy for delivery.",
    eligible: (c, wa) => !!(wa?.canOrder && (c?.profile?.orders?.codCount || 0) > 0),
  },
  {
    key: 'order_thank_you',
    purpose: 'order',
    title: 'Thank you for the order',
    reason: (c) => {
      const last = c?.profile?.orders?.lastOrderAt;
      if (!last) return 'Has a recent order';
      const days = Math.floor((Date.now() - new Date(last)) / 86400000);
      return days <= 1 ? 'Ordered today' : `Ordered ${days} day${days > 1 ? 's' : ''} ago`;
    },
    preview: () => "Thank you for your order! We're getting it ready for you.",
    eligible: (c, wa) => !!(wa?.canOrder && (c?.profile?.orders?.count || 0) > 0),
  },
  {
    key: 'win_back',
    purpose: 'followup',
    title: 'We miss you',
    reason: (c) => {
      const last = c?.profile?.lastSeenAt;
      if (!last) return 'Not seen recently';
      const days = Math.floor((Date.now() - new Date(last)) / 86400000);
      return `Not seen for ${days} day${days !== 1 ? 's' : ''}`;
    },
    preview: () => "It's been a while — we miss you! Come check out what's new.",
    eligible: (c, wa) => {
      if (!wa?.canFollowup) return false;
      const last = c?.profile?.lastSeenAt;
      if (!last) return false;
      return (Date.now() - new Date(last)) >= 30 * 86400000;
    },
  },
  {
    key: 'product_followup',
    purpose: 'followup',
    title: 'Product follow-up',
    reason: (c) => {
      const p = c?.topProducts?.[0]?.title;
      return p && !/^\d+$/.test(p) ? `Viewed ${p}` : 'Viewed products, no purchase';
    },
    preview: () => 'Still thinking about what you saw? Take another look.',
    eligible: (c, wa) =>
      !!(wa?.canFollowup && c?.topProducts?.length > 0 && (c?.profile?.orders?.count || 0) === 0),
  },
];

/**
 * rankWaSuggestions(customer, waProfile) → [recommended, ...alternatives]
 * Returns 1–3 eligible suggestion objects, best first. If none are eligible,
 * returns one neutral 'say_hello' placeholder (purpose: 'followup', needs consent)
 * or an empty array when canFollowup is also false.
 *
 * Priority order (highest first):
 *   cod_confirmation, cart_reminder, order_thank_you, welcome_offer,
 *   win_back, product_followup
 */
const WA_RANK_ORDER = [
  'cod_confirmation', 'cart_reminder', 'order_thank_you',
  'welcome_offer', 'win_back', 'product_followup',
];

function rankWaSuggestions(customer, waProfile) {
  const ranked = WA_RANK_ORDER
    .map(key => WA_SUGGESTION_TYPES.find(t => t.key === key))
    .filter(t => t && t.eligible(customer, waProfile));

  if (ranked.length === 0 && waProfile?.canFollowup) {
    return [{
      key: 'say_hello',
      purpose: 'followup',
      title: 'Say hello',
      reason: () => 'Subscriber with no specific signal',
      preview: () => "Hi there! We have something special waiting for you in our store.",
      eligible: () => true,
    }];
  }

  // canOrder=true but canFollowup=false and no eligible order suggestions
  // (e.g. phone present but opted out of follow-ups, no orders yet).
  // Without this fallback the composer renders with no selectable message.
  if (ranked.length === 0 && waProfile?.canOrder) {
    return [{
      key: 'say_hello',
      purpose: 'order',
      title: 'Say hello',
      reason: () => 'WhatsApp enabled',
      preview: () => "Hi there! We have something for you.",
      eligible: () => true,
    }];
  }

  return ranked.slice(0, 3);
}

// Resolve first name from customer profile (mirrors backend resolveFirstName).
function resolveWaFirstName(customer) {
  const profile = customer?.profile;
  const email =
    profile?.channels?.email?.address ||
    profile?.identifiers?.emails?.[0];
  if (!email) return 'there';
  const local = email.split('@')[0].split(/[._+]/)[0];
  return local.charAt(0).toUpperCase() + local.slice(1);
}

// Full message body per template key — WITHOUT the store link (server appends it).
// Mirrors WA_TEMPLATES in backend/routes/whatsapp.js.
const WA_TEMPLATE_BODY = {
  cart_reminder: (n, s) =>
    `Hi ${n}! 🛒 You left something in your cart at ${s}.\n\n` +
    `Complete your order whenever you're ready.\n\n` +
    `Reply STOP to opt out.`,
  welcome_offer: (n, s) =>
    `Hi ${n}! Welcome to ${s}. 🎉\n\n` +
    `We're glad you're here. Explore our collection and find something you'll love.\n\n` +
    `Reply STOP to opt out.`,
  cod_confirmation: (n, s) =>
    `Hi ${n}! This is ${s}.\n\n` +
    `We're confirming your Cash on Delivery order. Please keep your phone handy for delivery.\n\n` +
    `Reply STOP to opt out.`,
  order_thank_you: (n, s) =>
    `Hi ${n}! Thank you for your order at ${s}. 🙏\n\n` +
    `We're getting it ready for you.\n\n` +
    `Reply STOP to opt out.`,
  win_back: (n, s) =>
    `Hi ${n}! It's been a while — we miss you at ${s}. 💛\n\n` +
    `Come check out what's new.\n\n` +
    `Reply STOP to opt out.`,
  product_followup: (n, s) =>
    `Hi ${n}! Still thinking about what you saw at ${s}?\n\n` +
    `Take another look whenever you're ready.\n\n` +
    `Reply STOP to opt out.`,
  say_hello: (n, s) =>
    `Hi ${n}! This is ${s}.\n\n` +
    `We have something special for you. Come take a look.\n\n` +
    `Reply STOP to opt out.`,
};

/** Ready words in one list: picking one fills the fields. */
function Ideas({ list, value, onPick }) {
  return (
    <Field label="Start from an idea">
      <select className="lo-i" value={value} onChange={(e) => { const [a, b] = e.target.value.split('.'); onPick(e.target.value, e.target.value ? list[a].suggestions[b] : null); }}>
        <option value="">Our words for this customer</option>
        {list.map((c, a) => (
          <optgroup key={c.category} label={c.category}>{c.suggestions.map((s, b) => <option key={s.label} value={`${a}.${b}`}>{s.label}</option>)}</optgroup>
        ))}
      </select>
    </Field>
  );
}

const Facts = ({ list }) => (
  <dl className="cd-dl">{list.filter(Boolean).map(([name, value]) => <div key={name}><dt>{name}</dt><dd title={typeof value === 'string' ? value : undefined}>{value}</dd></div>)}</dl>
);

const Thumb = ({ src }) => {
  const [broken, setBroken] = useState(false);
  return <span className="lo-sq cd-th">{src && !broken ? <img src={src} alt="" onError={() => setBroken(true)} /> : <Icon d={PICTURE} />}</span>;
};

/* ─── The three ways to write to them ─── */

/** The chat on the customer's phone: the words as they are sent, then the link the server adds. */
function WaPhone({ text, product, shop, name }) {
  const host = (shop || '').replace(/\.myshopify\.com$/, '');
  return (
    <div className="lo-fo">
      <div className="fo" role="img" aria-label={`What your customer sees: ${text}`}>
        <div className="sc" aria-hidden="true">
          <div className="sb is-l"><span>9:24</span></div>
          <div className="wa">
            <header><Icon name="left" /><span className="av">{(name || 'S').charAt(0).toUpperCase()}</span><span>{name}</span></header>
            <div className="bo">
              <div className="bu cd-bu">
                {product ? <div className="cd-lk">{product.imageUrl ? <img src={product.imageUrl} alt="" /> : null}<b>{product.title || product.handle}</b><span>{host}</span></div> : null}
                {text.trim().split('\n').map((t, i) => <p key={i}>{t}</p>)}
                <p className="cd-ur">{product ? `https://${shop}/products/${product.handle}` : `https://${shop}`}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function WaComposer({
  customer, waProfile, shop, profileId,
  sendWhatsapp, waSendError, waFallbackUrl, clearWaError,
  selectedWaSuggestion, setSelectedWaSuggestion,
  showWaOptOutConfirm, setShowWaOptOutConfirm, optOutWhatsapp, waOptingOut,
  selectedProduct, setSelectedProduct,
  onMessageChange, result,
}) {
  const suggestions = rankWaSuggestions(customer, waProfile);
  const selected = selectedWaSuggestion || suggestions[0] || null;

  const [messageText, setMessageText] = useState('');
  const [dirtyText, setDirtyText] = useState(false);
  const [pendingSuggestion, setPendingSuggestion] = useState(null);
  const taRef = useRef(null);

  const firstName = resolveWaFirstName(customer);
  const storeName = (shop || '').split('.')[0];
  const MAX_CHARS = 1000;

  function buildBody(key) {
    const fn = WA_TEMPLATE_BODY[key];
    if (fn) return fn(firstName, storeName);
    return selected?.purpose === 'order'
      ? `Hi ${firstName}! This is ${storeName}.\n\nWe wanted to reach out about your order.\n\nReply STOP to opt out.`
      : `Hi ${firstName}! You left something in your cart at ${storeName}.\n\nComplete your order whenever you're ready.\n\nReply STOP to opt out.`;
  }

  // Refill textarea whenever the selected suggestion changes.
  useEffect(() => {
    if (!selected) return;
    setMessageText(buildBody(selected.key));
    setDirtyText(false);
    setPendingSuggestion(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.key, firstName, storeName]);

  // The dark side shows the message as it is typed.
  useEffect(() => {
    if (onMessageChange) onMessageChange(messageText);
  }, [messageText, onMessageChange]);

  // Auto-grow textarea up to ~10 rows (240 px).
  function autoGrow(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 240) + 'px';
  }
  useEffect(() => { autoGrow(taRef.current); }, [messageText]);

  function insertAt(text) {
    const ta = taRef.current;
    if (!ta) return;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const next = messageText.slice(0, s) + text + messageText.slice(e);
    setMessageText(next);
    setDirtyText(true);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(s + text.length, s + text.length);
    });
  }

  function handleSuggestionClick(s) {
    if (s.key === selected?.key) return;
    if (dirtyText) { setPendingSuggestion(s); return; }
    setSelectedWaSuggestion(s);
  }

  function confirmReplace() {
    setSelectedWaSuggestion(pendingSuggestion);
    setPendingSuggestion(null);
  }

  function handleSend() {
    const trimmed = messageText.trim();
    if (!selected || !trimmed || trimmed.length > MAX_CHARS) return;
    const tpl = selected.key === 'say_hello' ? undefined : selected.key;
    sendWhatsapp({
      shopDomain: shop, profileId, purpose: selected.purpose,
      template: tpl, message: trimmed,
      productHandle: selectedProduct?.handle || null,
    });
  }

  const charCount = messageText.length;
  const overLimit = charCount > MAX_CHARS;
  const nearLimit = charCount > MAX_CHARS * 0.9 && !overLimit;
  const isEmpty = !messageText.trim();

  return (
    <>
      <Section>
        <div className="cd-fs">
          {waFallbackUrl
            ? <Note icon="wa" onClose={clearWaError} action={<Button small href={waFallbackUrl}>Open WhatsApp</Button>}>Your browser blocked the new window.</Note>
            : waSendError ? <Note bad onClose={clearWaError}>{waSendError}</Note> : null}

          {suggestions.length > 1 ? (
            <div className="cd-op" role="radiogroup" aria-label="Suggested messages">
              {suggestions.map((s, i) => (
                <Option key={s.key} name="wa-suggestion" checked={selected?.key === s.key} onChange={() => handleSuggestionClick(s)} hint={s.reason(customer)}>
                  {s.title}{i === 0 ? <span className="lo-ch is-ok">Best now</span> : null}
                </Option>
              ))}
            </div>
          ) : null}

          {pendingSuggestion ? (
            <Note icon="again" action={<><Button small onClick={confirmReplace}>Replace</Button><Button small kind="l" onClick={() => setPendingSuggestion(null)}>Keep mine</Button></>}>
              Replace your words with “{pendingSuggestion.title}”?
            </Note>
          ) : null}

          {Array.isArray(waProfile?.recentProducts) && waProfile.recentProducts.length > 0 ? (
            <Field label="Link in the message">
              <select className="lo-i" value={selectedProduct?.handle || ''} onChange={(e) => setSelectedProduct(waProfile.recentProducts.find((p) => p.handle === e.target.value) || null)}>
                {waProfile.recentProducts.map((p) => <option key={p.handle} value={p.handle}>{p.title || p.handle}</option>)}
                <option value="">Your store’s home page</option>
              </select>
            </Field>
          ) : null}

          {selected ? (
            <div className="lo-f">
              <div className="cd-lb"><label htmlFor="wa-msg-edit">Message</label>
                <button type="button" className="lo-a" onClick={() => insertAt(firstName)} aria-label="Insert customer name">+ Name</button>
                <button type="button" className="lo-a" onClick={() => insertAt(storeName)} aria-label="Insert store name">+ Store</button>
                {dirtyText ? <button type="button" className="lo-a" onClick={() => { setMessageText(buildBody(selected.key)); setDirtyText(false); }} aria-label="Reset to suggestion text">Reset</button> : null}
              </div>
              <textarea
                id="wa-msg-edit" ref={taRef} className="lo-i cd-ta" value={messageText} rows={4} aria-label="WhatsApp message" aria-describedby="wa-char-count"
                aria-invalid={overLimit || undefined}
                onChange={(e) => { setMessageText(e.target.value); setDirtyText(true); autoGrow(e.target); }}
              />
              <small id="wa-char-count" className={overLimit ? 'lo-er' : undefined}>
                {overLimit || nearLimit ? `${charCount} of ${MAX_CHARS} letters${overLimit ? ', too long' : ''}` : 'WhatsApp opens with these words. Press Send there.'}
              </small>
            </div>
          ) : null}
        </div>
      </Section>
      {showWaOptOutConfirm ? (
        <Foot>
          <p>Stop WhatsApp to this customer?</p>
          <Button kind="l" onClick={() => setShowWaOptOutConfirm(false)} aria-label="Cancel opt-out">Cancel</Button>
          <Button kind="bad" onClick={optOutWhatsapp} disabled={waOptingOut} aria-label="Confirm opt-out">{waOptingOut ? 'Removing…' : 'Yes, stop'}</Button>
        </Foot>
      ) : (
        <Foot>
          {waProfile?.whatsapp?.consentedAt ? <Button kind="bad" onClick={() => setShowWaOptOutConfirm(true)} aria-label="Remove customer from WhatsApp list">Stop WhatsApp</Button> : null}
          {result}
          {selected ? <Button onClick={handleSend} disabled={isEmpty || overLimit} aria-label={`Send WhatsApp: ${selected.title}`}>Open in WhatsApp</Button> : null}
        </Foot>
      )}
    </>
  );
}

function NotificationComposer({ customer, shop, onSent, onError, onTitleChange, onBodyChange, result }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [idea, setIdea] = useState('');

  const rawTopProductTitle = customer?.topProducts?.[0]?.title || '';
  const hasTopProduct = !!(rawTopProductTitle && !/^\d+$/.test(rawTopProductTitle));
  const productImage = customer?.topProducts?.[0]?.imageUrl || null;

  // Auto-fill based on the customer's top signal whenever the selected
  // customer changes.
  function ourWords() {
    const signal = customer?.topSignal?.type;
    const rawProduct = customer?.topProducts?.[0]?.title || '';
    const product = /^\d+$/.test(rawProduct) ? '' : rawProduct;
    // Keep push titles short — truncate product name to ≤22 chars.
    const shortProduct = product.length > 22 ? product.slice(0, 22).trimEnd() + '…' : product;
    const suggestion = SUGGESTIONS[signal] || {
      title: () => 'Hello from the store',
      body: () => 'We have something special for you.',
    };
    setTitle(suggestion.title(shortProduct));
    setBody(suggestion.body(product));
  }
  useEffect(() => { ourWords(); setIdea(''); }, [customer]); // eslint-disable-line react-hooks/exhaustive-deps

  // The dark side shows the words as they are typed.
  useEffect(() => { if (onTitleChange) onTitleChange(title); }, [title, onTitleChange]);
  useEffect(() => { if (onBodyChange) onBodyChange(body); }, [body, onBodyChange]);

  async function send() {
    if (!title || !body || sending) return;
    setSending(true);
    try {
      await apiSend('/api/push/send-journey', 'POST', {
        profileId: customer.profile._id,
        title,
        body,
        url: customer.topProducts?.[0]
          ? `https://${shop}/products/${customer.topProducts[0].productId}`
          : `https://${shop}`,
        imageUrl: productImage || undefined,
      });
      onSent();
      setTitle('');
      setBody('');
      setIdea('');
    } catch (e) {
      onError(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <Section>
        <div className="cd-fs">
          <Ideas list={NOTIFICATION_SUGGESTIONS} value={idea} onPick={(id, s) => { setIdea(id); if (s) { setTitle(s.title); setBody(s.body); } else ourWords(); }} />
          <Field label="Title"><input className="lo-i" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Notification title" /></Field>
          <Field label="Message"><textarea className="lo-i" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Notification message" rows={3} /></Field>
          <Facts list={[['Tapping it opens', hasTopProduct ? rawTopProductTitle : customer.topProducts?.[0] ? 'The product they looked at' : 'Your store']]} />
        </div>
      </Section>
      <Foot>{result}<Button onClick={send} disabled={sending || !title || !body}>{sending ? 'Sending…' : 'Send now'}</Button></Foot>
    </>
  );
}

function EmailComposer({
  customer, shop, onSent, onError,
  onPreviewHtmlChange, onPreviewLoadingChange,
  onPreviewSubjectChange, onPreviewWarningsChange, onEmailModeChange, result,
}) {
  const [emailMode, setEmailMode] = useState('write');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [idea, setIdea] = useState('');

  const [templates, setTemplates] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);
  const [templateSending, setTemplateSending] = useState(false);
  const [templateLoading, setTemplateLoading] = useState(false);
  const previewTimer  = useRef(null);
  const reqCountRef   = useRef(0);

  // Fetch the template list. Called on mount, on mode switch, and on tab focus.
  const fetchTemplates = useCallback(() => {
    if (!shop) return;
    apiGet(`/api/email-templates?shop=${encodeURIComponent(shop)}`)
      .then((d) => setTemplates(d?.templates || []))
      .catch(() => {});
  }, [shop]);

  // Initial fetch on mount + whenever shop changes.
  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  // Re-fetch when the user opens "Use a template" mode so they always see the
  // current saved version (covers the case where they edited a template in
  // another tab or in the Email Templates screen without causing a full remount).
  useEffect(() => {
    if (emailMode === 'template') fetchTemplates();
  }, [emailMode, fetchTemplates]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Re-fetch when the tab regains focus (e.g. user navigated to Email Templates,
  // saved a change, and switched back to this tab).
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible') fetchTemplates();
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchTemplates]);

  useEffect(() => {
    if (emailMode !== 'write') return;
    const profileId = customer?.profile?._id;
    if (!subject || !body || !profileId) {
      if (onPreviewHtmlChange) onPreviewHtmlChange('');
      return;
    }
    clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(async () => {
      if (onPreviewLoadingChange) onPreviewLoadingChange(true);
      try {
        const res = await apiSend('/api/push/preview-journey-email', 'POST',
          { profileId, subject, body });
        const html = res?.html || '';
        if (onPreviewHtmlChange) onPreviewHtmlChange(html);
      } catch (_) {
        if (onPreviewHtmlChange) onPreviewHtmlChange('');
      } finally {
        if (onPreviewLoadingChange) onPreviewLoadingChange(false);
      }
    }, 600);
    return () => clearTimeout(previewTimer.current);
  }, [subject, body, customer?.profile?._id, emailMode]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Sync subject to parent for the desktop preview header (write mode only).
  useEffect(() => {
    if (emailMode === 'write' && onPreviewSubjectChange) onPreviewSubjectChange(subject);
  }, [subject, emailMode]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Clear preview when switching modes; tell parent which mode is active.
  useEffect(() => {
    if (onPreviewHtmlChange) onPreviewHtmlChange('');
    if (onPreviewLoadingChange) onPreviewLoadingChange(false);
    if (onPreviewSubjectChange) onPreviewSubjectChange('');
    if (onPreviewWarningsChange) onPreviewWarningsChange(null);
    if (onEmailModeChange) onEmailModeChange(emailMode);
    setSelectedTemplateId(null);
  }, [emailMode]);  // eslint-disable-line react-hooks/exhaustive-deps

  const productImage = customer?.topProducts?.[0]?.imageUrl || null;

  function ourWords() {
    const signal = customer?.topSignal?.type;
    const rawProduct = customer?.topProducts?.[0]?.title || '';
    const product = /^\d+$/.test(rawProduct) ? '' : rawProduct;
    const suggestions = {
      cart_abandon: {
        subject: 'You left something behind',
        body: `Hi there,\n\nWe noticed you added ${product || 'some items'} to your cart but didn't complete your purchase.\n\nCome back and complete your order whenever you're ready.\n\nWarm regards,\nThe Team`,
      },
      high_intent: {
        subject: `Still thinking about ${product || 'your saved item'}?`,
        body: `Hi there,\n\nWe noticed you've been checking out ${product || 'one of our products'} multiple times.\n\nWe think you're going to love it! Here's what makes it special...\n\nDon't wait too long — stock is limited.\n\nWarm regards,\nThe Team`,
      },
      lapsing: {
        subject: "We miss you! Here's something special",
        body: `Hi there,\n\nIt's been a while since your last visit and we miss you!\n\nCome back and explore the store — we'd love to see you again.\n\nWarm regards,\nThe Team`,
      },
    };
    const s = suggestions[signal] || {
      subject: 'A message from our store',
      body: 'Hi there,\n\nThank you for being a valued customer. We have something special for you.\n\nWarm regards,\nThe Team',
    };
    setSubject(s.subject);
    setBody(s.body);
  }
  useEffect(() => { ourWords(); setIdea(''); }, [customer]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    if (!subject || !body || sending) return;
    setSending(true);
    try {
      await apiSend('/api/push/send-journey-email', 'POST', {
        profileId: customer.profile._id,
        subject,
        body,
        imageUrl: productImage || undefined,
      });
      onSent();
    } catch (e) {
      onError(e.message);
    } finally {
      setSending(false);
    }
  }

  /* ── template-mode helpers ── */
  async function loadTemplatePreview(id) {
    const myReq = ++reqCountRef.current;
    setTemplateLoading(true);
    if (onPreviewLoadingChange) onPreviewLoadingChange(true);
    try {
      const res = await apiGet(`/api/email-templates/${encodeURIComponent(id)}/preview`);
      if (myReq !== reqCountRef.current) return; // stale — a newer request is in flight
      const html = res?.html || '';
      const warns = res?.warnings || null;
      if (onPreviewHtmlChange) onPreviewHtmlChange(html);
      if (onPreviewWarningsChange) onPreviewWarningsChange(warns);
    } catch (_) {
      if (myReq !== reqCountRef.current) return;
      if (onPreviewHtmlChange) onPreviewHtmlChange('');
      if (onPreviewWarningsChange) onPreviewWarningsChange(null);
    } finally {
      if (myReq === reqCountRef.current) {
        setTemplateLoading(false);
        if (onPreviewLoadingChange) onPreviewLoadingChange(false);
      }
    }
  }

  async function sendTemplate() {
    const profileId = customer?.profile?._id;
    if (!selectedTemplateId || !profileId || templateSending) return;
    setTemplateSending(true);
    try {
      await apiSend(`/api/email-templates/${encodeURIComponent(selectedTemplateId)}/send`, 'POST',
        { profileId });
      onSent();
    } catch (e) {
      onError(e.message);
    } finally {
      setTemplateSending(false);
    }
  }

  function handleSelectTemplate(t) {
    setSelectedTemplateId(t._id);
    if (onPreviewSubjectChange) onPreviewSubjectChange(t.subject || '');
    loadTemplatePreview(t._id);
  }

  const kindOf = (type) => ({ special_offer: 'Special offer', festival: 'Festival' })[type] || '';
  const manage = <Link className="lo-a" href={adminHref('/admin/email-templates')}>Edit templates</Link>;

  return (
    <>
      <Section>
        <div className="cd-fs">
          <Seg label="Kind of email" value={emailMode} list={[['write', 'Write a message'], ['template', 'Use a template']]} onChange={setEmailMode} />
          {emailMode === 'write' ? (
            <>
              <Ideas list={EMAIL_SUGGESTIONS} value={idea} onPick={(id, s) => { setIdea(id); if (s) { setSubject(s.subject); setBody(s.body); } else ourWords(); }} />
              <Field label="Subject"><input className="lo-i" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Email subject" /></Field>
              <Field label="Message"><textarea className="lo-i cd-ta is-mail" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Email message" rows={6} /></Field>
            </>
          ) : templates.length === 0 ? (
            <Empty title="No templates yet" action={<Button href="/admin/email-templates">Make a template</Button>} />
          ) : (
            <div className="cd-op" role="radiogroup" aria-label="Templates">
              {templates.map((t) => (
                <Option key={t._id} name="email-template" checked={selectedTemplateId === t._id} onChange={() => handleSelectTemplate(t)}>
                  {t.name}{kindOf(t.type) ? <span className="lo-ch">{kindOf(t.type)}</span> : null}
                </Option>
              ))}
            </div>
          )}
        </div>
      </Section>
      <Foot>
        {emailMode === 'template' && templates.length ? manage : null}
        {result}
        {emailMode === 'write'
          ? <Button onClick={send} disabled={sending || !subject || !body}>{sending ? 'Sending…' : 'Send email now'}</Button>
          : templates.length ? <Button onClick={sendTemplate} disabled={!selectedTemplateId || templateSending || templateLoading}>{templateSending ? 'Sending…' : 'Send template now'}</Button> : null}
      </Foot>
    </>
  );
}

/** The message as the customer gets it, on their phone or a computer. */
function Seen({ way, device, setDevice, push, mail, wa, store }) {
  const places = <Places label="Where they see it" value={device} list={[['mobile', 'Phone'], ['desktop', 'Computer']]} onChange={setDevice} />;
  if (way === 'whatsapp') return <Side><WaPhone text={wa.text} product={wa.product} shop={wa.shop} name={store.name} /></Side>;
  if (way === 'push') {
    const title = push.title || 'Notification title';
    const body = push.body || 'Notification message';
    return (
      <Side>
        {places}
        {device === 'mobile' ? <MessagePhone way="push" title={title} body={body} photo={push.photo} store={store} /> : (
          <div className="lo-win cd-dn"><small>{store.name}</small><b>{title}</b><p>{body}</p>{push.photo ? <img src={push.photo} alt="" /> : null}</div>
        )}
      </Side>
    );
  }
  return (
    <Side>
      {places}
      {!mail.html && !mail.loading && mail.template ? <p className="cd-pk">The template you pick shows here</p> : (
        <div className={`lo-win cd-ma is-${device}`}>
          <header><b>{mail.subject || 'Email subject'}</b><small>{store.name}, notifications@shopireachboost.com</small></header>
          <EmailPreviewFrame html={mail.html} device={device} loading={mail.loading} templateMode={mail.template} warnings={mail.warnings} />
        </div>
      )}
    </Side>
  );
}

function formatActiveHoursRange(hours) {
  if (!hours || hours.length === 0) return null;
  const sorted = [...hours].sort((a, b) => a - b);
  const fmtH = (h) => {
    const ampm = h >= 12 ? 'pm' : 'am';
    const h12 = h % 12 || 12;
    return `${h12} ${ampm}`;
  };
  const [a, z] = [fmtH(sorted[0]), fmtH(sorted[sorted.length - 1])];
  return a === z ? `Around ${a}` : `${a} to ${z}`;
}

const timeOf = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
function dayName(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  now.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** One message we sent them. attr: what a WhatsApp message led to. */
function SentRow({ n, ts, attr }) {
  const [icon, tone] = WAY_ICONS[n.channel] || WAY_ICONS.push;
  const kind = SIGNAL_LABELS[n.signalType] || n.signalType || '';
  const name = n.title || (n.channel === 'whatsapp' ? 'Opened in WhatsApp' : kind || 'Message');
  const led = attr ? [attr.purchase && ['Placed order', 'is-ok'], attr.checkout_start && ['Reached checkout', 'is-tap'], attr.add_to_cart && ['Added to cart', 'is-tap'], attr.revisit && ['Came back', 'is-tap']].filter(Boolean) : [];
  return (
    <li className="lo-ro">
      <div className="lo-rw">
        <span className={`lo-sq ${tone}`}><Icon name={icon} /></span>
        <div className="lo-nm" title={name}>{name}{kind && kind !== name ? <span>{kind}</span> : null}</div>
        {led.length ? <span className="cd-ch">{led.map(([label, t]) => <span key={label} className={`lo-ch ${t}`}>{label}</span>)}</span> : null}
        <ResultChip outcome={n.outcome} status={n.status} />
        <span className="lo-co">{timeOf(ts)}</span>
      </div>
    </li>
  );
}

/** One thing they did in the store. */
function DidRow({ e, ts }) {
  const [icon, tone] = EVENT_ICONS[e.type] || ['home', ''];
  const what = e.type === 'product_view' || e.type === 'add_to_cart' ? e.meta?.productTitle || getFriendlyPath(e.path).replace(/^Product: /, '')
    : e.type === 'page_view' ? getFriendlyPath(e.path) : '';
  return (
    <li className="lo-ro">
      <div className="lo-rw">
        <span className={`lo-sq ${tone}`}><Icon name={icon} /></span>
        <div className="lo-nm">{EVENT_LABELS[e.type]}{what ? <span>{what}</span> : null}</div>
        <span className="lo-co">{timeOf(ts)}</span>
      </div>
    </li>
  );
}

export default function CustomerDetail({ shop, profileId, from, fid }) {
  const fmt = useMoney(); // the store's currency
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState('story');
  const [device, setDevice] = useState('mobile');
  const [realName, setRealName] = useState('');
  const [store, setStore] = useState({ name: (shop || '').split('.')[0] });
  const [sendResult, setSendResult] = useState('');
  const [timelineFilter, setTimelineFilter] = useState('all');
  const [showAllTimeline, setShowAllTimeline] = useState(false);

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  // What the open composer has written so far, for the dark side.
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [emailPreviewHtml, setEmailPreviewHtml] = useState('');
  const [emailPreviewLoading, setEmailPreviewLoading] = useState(false);
  const [emailPreviewSubject, setEmailPreviewSubject] = useState('');
  const [emailPreviewWarnings, setEmailPreviewWarnings] = useState(null);
  const [emailIsTemplateMode, setEmailIsTemplateMode] = useState(false);
  const [waMessageText, setWaMessageText] = useState('');

  const [waProfile, setWaProfile] = useState(null);
  const [showWaOptOutConfirm, setShowWaOptOutConfirm] = useState(false);
  const [waOptingOut, setWaOptingOut] = useState(false);
  const [selectedWaSuggestion, setSelectedWaSuggestion] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const { sendWhatsapp, waError: waSendError, waFallbackUrl, clearWaError } = useWhatsapp();

  // "Notifications sent" section — every ScheduledJob for this customer
  // (brain/automation + festival/manual broadcasts), a separate fetch
  // from the journey load above so a slow/failed notifications call
  // never blocks the rest of the page.
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(true);
  const [notifError, setNotifError] = useState('');

  const loadNotifications = useCallback(async (ctl) => {
    if (!shop || !profileId) {
      setNotifLoading(false);
      return;
    }
    setNotifLoading(true);
    setNotifError('');
    try {
      const data = await apiGet(
        `/api/queue/${encodeURIComponent(shop)}/customer/${encodeURIComponent(profileId)}/notifications`
      );
      if (ctl?.aborted) return;
      setNotifications(data?.notifications || []);
    } catch (e) {
      if (ctl?.aborted) return;
      setNotifError(e.message || 'Failed to load notifications');
    } finally {
      if (!ctl?.aborted) setNotifLoading(false);
    }
  }, [shop, profileId]);

  useEffect(() => {
    const ctl = { aborted: false };
    loadNotifications(ctl);
    return () => { ctl.aborted = true; };
  }, [loadNotifications]);

  const loadWaProfile = useCallback(async (ctl) => {
    if (!shop || !profileId) return;
    try {
      const data = await apiGet(
        `/api/whatsapp/${encodeURIComponent(shop)}/profile/${encodeURIComponent(profileId)}`
      );
      if (ctl?.aborted) return;
      setWaProfile(data);
      setSelectedProduct(data?.recentProducts?.[0] || null);
    } catch {
      if (ctl?.aborted) return;
      setWaProfile(null);
      setSelectedProduct(null);
    }
  }, [shop, profileId]);

  useEffect(() => {
    const ctl = { aborted: false };
    loadWaProfile(ctl);
    return () => { ctl.aborted = true; };
  }, [loadWaProfile]);

  const load = useCallback(async (ctl) => {
    if (!shop || !profileId || profileId === 'undefined') {
      setLoading(false);
      setNotFound(true);
      return;
    }
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const data = await apiGet(
        `/api/events/${encodeURIComponent(shop)}/journey?profileId=${encodeURIComponent(profileId)}`
      );
      if (ctl?.aborted) return;
      if (data?.customers?.length > 0) {
        setCustomer(data.customers[0]);
      } else {
        setCustomer(null);
        setNotFound(true);
      }
    } catch (e) {
      if (ctl?.aborted) return;
      setError(e.message || 'Failed to load customer');
    } finally {
      if (!ctl?.aborted) setLoading(false);
    }
  }, [shop, profileId]);

  useEffect(() => {
    const ctl = { aborted: false };
    load(ctl);
    return () => { ctl.aborted = true; };
  }, [load]);

  // The journey has no name in it; the list this page opens from shows one.
  useEffect(() => {
    if (!shop || !profileId || profileId === 'undefined') return undefined;
    let gone = false;
    apiGet(`/api/profiles/${encodeURIComponent(shop)}/profiles/${encodeURIComponent(profileId)}`)
      .then((d) => { if (!gone) setRealName((d?.profile?.name || '').trim()); }).catch(() => {});
    apiGet(`/api/profiles/${encodeURIComponent(shop)}/settings`)
      .then((d) => { if (!gone && d?.shopName) setStore({ name: d.shopName, logoUrl: d.logoUrl || null }); }).catch(() => {});
    return () => { gone = true; };
  }, [shop, profileId]);

  // Explicit param, not router.back(): the same wherever the page was opened from (reload, shared link).
  const back = from === 'queue' && fid ? { label: 'notification', href: `/admin/queue/${fid}` } : { label: 'customers', href: '/admin/customers' };

  if (loading) return <Page title="Customer" back={back}><Loading label="Loading this customer" /></Page>;
  if (error) return <Page title="Customer" back={back} bare note={<Note bad action={<Button small onClick={() => load({ aborted: false })}>Try again</Button>}>{error}</Note>} />;
  if (notFound || !customer) return <Page title="Customer" back={back}><Empty title="Customer not found" /></Page>;

  const profile = customer.profile || {};
  const email = getCustomerEmail(profile);
  const phone = profile.channels?.whatsapp?.phone || profile.identifiers?.phones?.[0];
  const displayName = realName || email || phone || `Anonymous shopper #${String(profile._id || profileId).slice(-5)}`;
  const hasPush = !!profile.channels?.push?.subscribed;
  const hasEmail = !!(profile.channels?.email?.address || email);

  const events = (customer.recentEvents || []).filter((e) => EVENT_LABELS[e.type]);

  // Numbers: from the messages already loaded and the products they viewed. One that was opened, tapped or bought from arrived too.
  const arrived = (n) => ['delivered', 'opened', 'clicked', 'converted'].includes(n.outcome);
  const arrivedCount = notifications.filter(arrived).length;
  const failedCount    = notifications.filter(n => n.outcome === 'failed').length;
  const heldCount      = notifications.filter(n => ['skipped', 'cancelled'].includes(n.outcome)).length;
  // Use the API-supplied total (all products) if available; fall back to summing top-3
  const totalProductViews = customer.totalProductViews
    || (customer.topProducts || []).reduce((s, p) => s + (p.count || 0), 0);

  // Warning bar: same signalType sent 5+ times with fewer than half delivered
  const signalGroups = {};
  for (const n of notifications) {
    if (!n.signalType) continue;
    if (!signalGroups[n.signalType]) signalGroups[n.signalType] = { total: 0, delivered: 0 };
    signalGroups[n.signalType].total++;
    if (arrived(n)) signalGroups[n.signalType].delivered++;
  }
  const warningEntry       = Object.entries(signalGroups).find(([, v]) => v.total >= 5 && v.delivered < v.total / 2) || null;
  const warningSignalType  = warningEntry?.[0];
  const warningTotal       = warningEntry?.[1]?.total;
  const warningDelivered   = warningEntry?.[1]?.delivered;

  // Merged timeline: notifications + storefront events, newest-first
  const ALL_TIMELINE = [
    ...notifications.map(n => ({ _type: 'sent',  ts: n.sentAt || n.runAt, n })),
    ...events.map(e =>          ({ _type: 'event', ts: e.ts, e })),
  ].filter(x => x.ts).sort((a, b) => new Date(b.ts) - new Date(a.ts));

  const filteredTimeline = ALL_TIMELINE.filter(x =>
    timelineFilter === 'all'  ? true :
    timelineFilter === 'them' ? x._type === 'event' :
    x._type === 'sent'
  );
  const TIMELINE_CAP    = 30;
  const visibleTimeline = showAllTimeline ? filteredTimeline : filteredTimeline.slice(0, TIMELINE_CAP);

  const groupedTimeline = [];
  let lastDay = '';
  for (const item of visibleTimeline) {
    const day = dayName(item.ts);
    if (day !== lastDay) { groupedTimeline.push({ day, items: [] }); lastDay = day; }
    groupedTimeline[groupedTimeline.length - 1].items.push(item);
  }

  const canWa = !!(waProfile && (waProfile.canFollowup || waProfile.canOrder));

  async function handleDownload() {
    setDownloading(true);
    setDownloadError('');
    let objectUrl = null;
    try {
      const token = await window.shopify.idToken();
      const url = `${BACKEND_URL}/api/export/${encodeURIComponent(shop)}/customer/${encodeURIComponent(profileId)}`;
      const res = await fetch(url, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        checkSuspended(res.status, body);
        throw new Error('Export failed');
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const fnMatch = cd.match(/filename="([^"]+)"/);
      const filename = fnMatch ? fnMatch[1] : 'customer-activity.xlsx';
      objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (_) {
      setDownloadError("Couldn't prepare the file. Please try again.");
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setDownloading(false);
    }
  }

  async function optOutWhatsapp() {
    setWaOptingOut(true);
    try {
      await apiSend(`/api/whatsapp/${encodeURIComponent(shop)}/opt-out`, 'POST', { profileId });
      setShowWaOptOutConfirm(false);
      const ctl = { aborted: false };
      await loadWaProfile(ctl);
    } catch (e) {
      setSendResult('Error: ' + (e.message || 'opt-out failed'));
    } finally {
      setWaOptingOut(false);
    }
  }

  const activeHoursLabel = formatActiveHoursRange(customer.activeHours);

  // What a WhatsApp message led to
  const attrByJob = {};
  for (const a of (waProfile?.attribution || [])) {
    attrByJob[a.jobId] = a;
  }

  const tabs = [
    { id: 'story', name: 'What happened', icon: 'clock' },
    hasPush && { id: 'push', name: 'Send a notification', icon: 'push' },
    hasEmail && { id: 'email', name: 'Send an email', icon: 'mail', tone: 'cart' },
    canWa && { id: 'whatsapp', name: 'Send a WhatsApp', icon: 'wa', tone: 'done' },
  ].filter(Boolean);
  const open = tabs.some((t) => t.id === tab) ? tab : 'story';

  function handleSent() {
    setSendResult('Sent!');
    loadNotifications({ aborted: false });
    setTimeout(() => setSendResult(''), 3000);
  }
  const handleError = (msg) => setSendResult(`Error: ${msg || 'Something went wrong'}`);
  const failed = sendResult.startsWith('Error');
  const result = !sendResult ? null : failed
    ? <p role="alert" className="cd-no">{sendResult.replace(/^Error: /, '')}</p>
    : <p role="status" className="cd-ok">Sent</p>;

  const orders = profile.orders || {};
  const count = (n) => (notifLoading ? '–' : n);
  const waState = canWa ? 'Can be messaged'
    : { opted_out: 'Opted out', no_phone: 'No phone number', invalid_phone: 'Phone number does not work' }[waProfile?.orderReason] || 'No';

  const photo = customer.topProducts?.[0]?.imageUrl || null;
  return (
    <Page
      title={displayName} back={back} beside={<StageBadge customer={profile} />}
      right={<Button kind="l" small onClick={handleDownload} disabled={downloading} aria-label="Download customer activity as Excel">{downloading ? 'Preparing…' : 'Download last 90 days'}</Button>}
      note={<>
        {downloadError ? <Note bad onClose={() => setDownloadError('')}>{downloadError}</Note> : null}
        {!notifLoading && warningEntry ? (
          <Note bad><b>{SIGNAL_LABELS[warningSignalType] || warningSignalType}</b> went out {warningTotal} times and arrived {warningDelivered === 1 ? 'once' : `${warningDelivered} times`}. Pause it for this customer, or use email.</Note>
        ) : null}
      </>}
      tabs={tabs.length > 1 ? tabs : undefined} tab={open} onTab={(t) => { setSendResult(''); setTab(t); }}
      side={open === 'story' ? null : (
        <Seen
          way={open} device={device} setDevice={setDevice} store={store}
          push={{ title: pushTitle, body: pushBody, photo }}
          mail={{ html: emailPreviewHtml, loading: emailPreviewLoading, subject: emailPreviewSubject, warnings: emailPreviewWarnings, template: emailIsTemplateMode }}
          wa={{ text: waMessageText, product: selectedProduct, shop }}
        />
      )}
    >
      <InlineStyle css={CSS} />
      {open === 'push' ? (
        <NotificationComposer customer={customer} shop={shop} onTitleChange={setPushTitle} onBodyChange={setPushBody} onSent={handleSent} onError={handleError} result={result} />
      ) : open === 'email' ? (
        <EmailComposer
          customer={customer} shop={shop} onPreviewHtmlChange={setEmailPreviewHtml} onPreviewLoadingChange={setEmailPreviewLoading}
          onPreviewSubjectChange={setEmailPreviewSubject} onPreviewWarningsChange={setEmailPreviewWarnings}
          onEmailModeChange={(mode) => setEmailIsTemplateMode(mode === 'template')} onSent={handleSent} onError={handleError} result={result}
        />
      ) : open === 'whatsapp' ? (
        <WaComposer
          customer={customer} waProfile={waProfile} shop={shop} profileId={customer?.profile?._id}
          sendWhatsapp={sendWhatsapp} waSendError={waSendError} waFallbackUrl={waFallbackUrl} clearWaError={clearWaError}
          selectedWaSuggestion={selectedWaSuggestion} setSelectedWaSuggestion={setSelectedWaSuggestion}
          showWaOptOutConfirm={showWaOptOutConfirm} setShowWaOptOutConfirm={setShowWaOptOutConfirm} optOutWhatsapp={optOutWhatsapp} waOptingOut={waOptingOut}
          selectedProduct={selectedProduct} setSelectedProduct={setSelectedProduct} onMessageChange={setWaMessageText} result={result}
        />
      ) : (
        <div className="cd">
          <Numbers items={[
            { name: 'Spent', value: fmt(orders.ltv || 0), good: orders.ltv > 0 },
            { name: orders.count === 1 ? 'Order' : 'Orders', value: orders.count || 0 },
            { name: 'Messages sent', value: count(notifications.length) },
            { name: 'Arrived', value: count(arrivedCount) },
            { name: 'Failed', value: count(failedCount) },
            ...(heldCount > 0 ? [{ name: 'Held back', value: count(heldCount) }] : []),
            { name: 'Product views', value: totalProductViews },
          ]} />
          <div className="cd-tw">
            <section className="cd-ti" aria-label="Timeline">
              <div className="cd-hd">
                <h2 className="lo-h">Timeline</h2>
                <Seg label="Show" value={timelineFilter} list={[['all', 'Everything'], ['them', 'They did'], ['us', 'We sent']]} onChange={setTimelineFilter} />
              </div>
              {notifError ? <Note bad action={<Button small onClick={() => loadNotifications({ aborted: false })}>Try again</Button>}>{notifError}</Note> : null}
              {notifLoading && ALL_TIMELINE.length === 0 ? <Loading label="Loading the timeline" />
                : groupedTimeline.length === 0 ? <Empty title={timelineFilter === 'us' ? 'Nothing sent yet' : 'No activity yet'} /> : groupedTimeline.map(({ day, items }) => (
                  <div key={day} className="cd-dy">
                    <h3>{day}</h3>
                    <ul>{items.map((item, i) => (item._type === 'sent'
                      ? <SentRow key={item.n._id || i} n={item.n} ts={item.ts} attr={item.n.channel === 'whatsapp' ? attrByJob[String(item.n._id)] : null} />
                      : <DidRow key={i} e={item.e} ts={item.ts} />))}</ul>
                  </div>
                ))}
              {!showAllTimeline && filteredTimeline.length > TIMELINE_CAP ? (
                <div className="cd-mo"><Button kind="l" small onClick={() => setShowAllTimeline(true)} aria-label="Show earlier activity">Show {filteredTimeline.length - TIMELINE_CAP} more</Button></div>
              ) : null}
            </section>
            <div className="cd-as">
              <Section title="Details">
                <Facts list={[
                  realName || !email ? ['Email', email || 'None'] : null,
                  ['Phone', phone || 'None'],
                  ['Notifications', hasPush ? 'On' : 'Off'],
                  ['WhatsApp', waState],
                  ['First seen', formatCDDate(profile.createdAt)],
                  ['Last seen', formatCDDate(profile.lastSeenAt)],
                  orders.count > 0 && (orders.codCount || orders.prepaidCount) ? ['Paid by', [orders.codCount ? `COD ${orders.codCount}` : '', orders.prepaidCount ? `online ${orders.prepaidCount}` : ''].filter(Boolean).join(', ')] : null,
                  customer.topSignal?.type === 'cart_abandon' ? ['Right now', 'Left a cart behind'] : null,
                  activeHoursLabel ? ['Best time to reach', activeHoursLabel] : null,
                ]} />
              </Section>
              <Section title="Looked at most">
                {customer.topProducts?.length > 0 ? (
                  <ul className="cd-pr">
                    {customer.topProducts.map((p) => (
                      <li key={p.productId}><Thumb src={p.imageUrl} /><b title={p.title}>{p.title}</b><span title={p.lastSeen ? `Last on ${formatCDDate(p.lastSeen)}` : undefined}>{p.count === 1 ? 'Once' : `${p.count} times`}</span></li>
                    ))}
                  </ul>
                ) : <p className="lo-q">No products yet</p>}
              </Section>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}

const CSS = `
.lo:has(.lo-top.is-sub) .lo-top h1{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.cd .lo-nu{padding-bottom:20px}.cd-tw{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:8px 36px;border-top:1px solid #EFEDE9}
.cd-ti{min-width:0;padding-top:18px}.cd-hd{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 12px 6px}.cd-hd .lo-h{margin:0}
.cd-dy h3{padding:14px 12px 4px;font-size:13.5px;line-height:20px;font-weight:400;color:#6B6560}
.cd-dy .lo-rw{min-height:46px}.cd-dy .lo-nm span{font-weight:400;color:#57534E}.cd-dy .lo-nm span::before{content:"  ";white-space:pre}.cd-ch{display:flex;gap:6px}
.cd-mo{padding:14px 12px 4px}
.cd-as{min-width:0;border-left:1px solid #EFEDE9;padding-left:24px}.cd-as .lo-se:first-child{padding-top:23px}
.cd-dl{display:grid}.cd-dl>div{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:38px}.cd-dl>div+div{border-top:1px solid #EFEDE9}.cd-dl dt{flex:none;color:#6B6560}.cd-dl dd{min-width:0;font-weight:550;color:#0B0B12;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cd-pr li{display:flex;align-items:center;gap:12px;min-height:52px}.cd-pr b{flex:1;min-width:0;font-weight:550;color:#0B0B12;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cd-pr li>span:last-child{flex:none;color:#57534E;font-variant-numeric:tabular-nums}.cd-th{width:40px;height:40px;border-radius:9px}
.cd-fs{display:grid;gap:16px}.cd-fs>.lo-nx{margin:0}.cd-fs>.lo-seg{justify-self:start}.cd-op{display:grid;gap:14px}.cd-op .lo-ch{margin-left:10px;line-height:20px}
.cd-ta{max-height:240px;field-sizing:content}.cd-ta.is-mail{min-height:190px;max-height:320px}
.cd-lb{display:flex;align-items:center;gap:16px}.cd-lb label{margin-right:auto}.cd-lb .lo-a{font-size:13.5px}
.lo-foot .cd-no{color:#B42318;margin-left:auto;margin-right:8px;text-align:right}.lo-foot .cd-ok{color:#15703A;margin-left:auto;margin-right:8px}
.cd-dn{max-width:360px;margin-top:20px;padding:14px 16px 16px}.cd-dn small{display:block;font-size:13px;color:#6B6560}.cd-dn b{display:block;margin-top:4px;font-size:15px;font-weight:600;overflow-wrap:anywhere}.cd-dn p{color:#43434B;overflow-wrap:anywhere}.cd-dn img{display:block;width:100%;height:170px;margin-top:12px;border-radius:10px;object-fit:cover}
.cd-pk{margin:auto;color:rgba(255,255,255,.72)}
.cd-ma{display:flex;flex-direction:column;min-height:0}.cd-ma>header{flex:none;padding:13px 16px;border-bottom:1px solid #EFEDE9}.cd-ma>header b{display:block;font-weight:600;color:#0B0B12;overflow-wrap:anywhere}.cd-ma>header small{display:block;font-size:12.5px;line-height:18px;color:#6B6560;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cd-ma.is-mobile{flex:1;width:300px;max-width:100%}.cd-ma.is-mobile>div{flex:1;min-height:0;overflow-y:auto!important;scrollbar-width:none}.cd-ma.is-desktop>div{flex:0 1 auto!important;padding:12px;overflow-y:auto}
.cd-bu{padding:4px 0 8px}.cd-bu .cd-ur{color:#0A6EBD;overflow-wrap:anywhere;padding-top:8px}.cd-lk{margin:0 4px;border-radius:6px 9px 6px 6px;background:#F5F6F6;overflow:hidden;line-height:18px}.cd-lk>img{width:100%!important;margin:0!important;border:0!important;border-radius:0!important}.cd-lk b,.cd-lk span{display:block;padding:7px 10px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cd-lk span{padding:0 10px 7px;font-size:12px;color:#667781}
@media (min-width:1620px){.cd-tw{grid-template-columns:minmax(0,1fr) 440px;gap:8px 48px}.cd-as{padding-left:36px}.cd .lo-nu{gap:14px 64px}.cd-ma.is-mobile{width:372px}.cd-dy .lo-rw{min-height:50px}}
@media (max-width:1099px){.cd-tw{grid-template-columns:minmax(0,1fr) 270px;gap:8px 20px}.cd-as{padding-left:14px}.cd-dy .cd-ch{display:none}}
@media (max-width:759px){.lo:has(.lo-top.is-sub) .lo-top h1{flex:1 1 60%}.cd-tw{grid-template-columns:minmax(0,1fr)}.cd-as{order:-1;border-left:0;border-bottom:1px solid #EFEDE9;padding-left:0}.cd-hd{flex-wrap:wrap}.cd-dy .lo-nm span{display:block;font-size:13px;line-height:18px;overflow:hidden;text-overflow:ellipsis}.cd-dy .lo-nm span::before{content:none}.cd-dy .lo-rw{min-height:54px}.cd-ma.is-mobile{height:480px;flex:none;margin:0 auto}}
`;
