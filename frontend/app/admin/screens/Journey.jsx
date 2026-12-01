'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import FilterDropdown from '../components/FilterDropdown';
import { getCustomerEmail } from './customerShared';
import EmptyState from '../components/EmptyState';

const DS = {
  page: {
    maxWidth: 960,
    margin: '0 auto',
    padding: '24px 20px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  card: {
    background: '#ffffff',
    border: '1px solid #e5e7eb',
    borderRadius: 14,
    padding: '20px 24px',
    boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
    marginBottom: 16,
  },
  cardFlat: {
    background: '#ffffff',
    border: '1px solid #f0f0f0',
    borderRadius: 14,
    padding: '20px 24px',
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: 650,
    color: '#303030',
    margin: 0,
    letterSpacing: '-0.3px',
  },
  pageSubtitle: {
    fontSize: 13,
    color: '#616161',
    margin: '4px 0 0',
    fontWeight: 400,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: '#9ca3af',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 10,
  },
  primary: '#303030',
  primaryLight: '#F1F1F1',
  success: '#16a34a',
  successLight: '#dcfce7',
  warning: '#d97706',
  warningLight: '#fef3c7',
  danger: '#dc2626',
  dangerLight: '#fee2e2',
  gray50: '#f9fafb',
  gray100: '#f3f4f6',
  gray200: '#e5e7eb',
  gray400: '#9ca3af',
  gray600: '#4b5563',
  gray900: '#111827',
  btnPrimary: {
    background: '#303030',
    color: '#fff',
    border: 'none',
    borderRadius: 9,
    padding: '10px 20px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnSecondary: {
    background: '#f3f4f6',
    color: '#374151',
    border: '1px solid #e5e7eb',
    borderRadius: 9,
    padding: '8px 16px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
};

function PageHeader({ title, subtitle, action }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between',
                    alignItems: 'flex-start' }}>
        <div>
          <h1 style={DS.pageTitle}>{title}</h1>
          {subtitle && (
            <p style={DS.pageSubtitle}>{subtitle}</p>
          )}
        </div>
        {action && (
          <div style={{ flexShrink: 0, marginTop: 2 }}>{action}</div>
        )}
      </div>
    </div>
  );
}

const SIGNAL_LABELS = {
  cart_abandon: 'Cart left behind',
  checkout_abandon: 'Checkout left behind',
  browse_abandon: "Looked, didn't add",
  high_intent: 'Keeps coming back',
  price_hesitation: 'Stopped at the price',
  price_drop: 'Price dropped',
  back_in_stock: 'Back in stock',
  post_purchase_d3: 'Three days after buying',
  lapsing: 'Going quiet',
  email_capture: 'Ask for an email',
  cod_to_prepaid: 'Offer prepaid on COD',
  winback: 'Been a while',
  birthday: 'Birthday offer',
};

const EVENT_LABELS = {
  page_view: 'Visited website',
  push_prompt_shown: 'Popup shown',
  push_prompt_accepted: 'Accepted notifications',
  product_view: 'Viewed product',
};

const EVENT_DOT_COLORS = {
  page_view: '#3b82f6',
  push_prompt_shown: '#f59e0b',
  push_prompt_accepted: '#10b981',
  product_view: '#4A4A4A',
};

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

// Auto-fill suggestions keyed by signal type, shared by every composer
// instance — kept at module scope since it doesn't depend on props/state.
const SUGGESTIONS = {
  cart_abandon: {
    title: (product) => (product ? `Your ${product} is waiting` : 'Your cart is waiting'),
    body: () => 'Complete your order before it sells out.',
  },
  high_intent: {
    title: (product) => (product ? `Still thinking about ${product}?` : 'Still interested?'),
    body: () => 'We saved it for you. Come back and take a look.',
  },
  price_hesitation: {
    title: () => 'Worth every rupee',
    body: (product) => (product ? `Here's why ${product} is worth it.` : 'Quality that speaks for itself.'),
  },
  lapsing: {
    title: () => 'We miss you!',
    body: () => 'New arrivals are waiting. Come back and explore.',
  },
  winback: {
    title: () => "It's been a while...",
    body: () => 'New collection just dropped. Come check it out.',
  },
};

const NOTIFICATION_SUGGESTIONS = [
  {
    category: 'Cart & Purchase',
    color: '#fee2e2',
    textColor: '#dc2626',
    icon: '🛒',
    suggestions: [
      {
        label: 'Cart reminder',
        title: 'Your cart is waiting!',
        body: 'You left something behind. Complete your order before it sells out.',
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
    color: '#dcfce7',
    textColor: '#16a34a',
    icon: '🏷️',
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
    color: '#dbeafe',
    textColor: '#1d4ed8',
    icon: '✨',
    suggestions: [
      {
        label: 'New arrival',
        title: '✨ New collection just dropped!',
        body: 'Fresh styles are here. Be the first to explore our new arrivals.',
      },
      {
        label: 'Back in stock',
        title: "It's back! 🎉",
        body: "The item you were eyeing is back in stock. Grab it before it's gone.",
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
    color: '#fef9c3',
    textColor: '#ca8a04',
    icon: '💛',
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
    color: '#F1F1F1',
    textColor: '#303030',
    icon: '📦',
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
    color: '#fee2e2',
    textColor: '#dc2626',
    suggestions: [
      {
        label: 'Cart reminder',
        subject: 'You left something behind',
        body: 'Hi there,\n\nYou left items in your cart! Complete your purchase before they sell out.\n\nWarm regards,\nThe Team',
      },
      {
        label: 'Urgency nudge',
        subject: 'Almost gone — complete your order',
        body: 'Hi there,\n\nThe items in your cart are selling fast. Complete your order now before stock runs out!\n\nWarm regards,\nThe Team',
      },
    ],
  },
  {
    category: 'Offers',
    color: '#fef3c7',
    textColor: '#d97706',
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
    color: '#F1F1F1',
    textColor: '#303030',
    suggestions: [
      {
        label: 'We miss you',
        subject: "We miss you! Here's something special",
        body: "Hi there,\n\nIt's been a while! We've added exciting new products we think you'll love. Come back and explore.\n\nWarm regards,\nThe Team",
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
    color: '#dcfce7',
    textColor: '#16a34a',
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

// Product thumbnail shown next to product-specific suggestion cards,
// shared by NotificationComposer and EmailComposer, and next to each row
// in the "Most interested in" list. topProducts (backend/routes/events.js,
// getJourneyData()) now carries a real imageUrl from ProductImageCache —
// see audits/topproducts-image-audit.txt — so this renders the actual
// product image when one is cached, falling back to the placeholder icon
// otherwise (uncached product, or image not yet fetched).
function ProductThumbnail({ imageUrl, title }) {
  if (imageUrl) {
    return (
      <div style={{ width: 40, height: 40, borderRadius: 8,
                    overflow: 'hidden', flexShrink: 0,
                    border: '1px solid #e5e7eb' }}>
        <img src={imageUrl} alt={title || 'Product'}
          style={{ width: '100%', height: '100%',
                   objectFit: 'cover' }} />
      </div>
    );
  }
  return (
    <div style={{ width: 40, height: 40, borderRadius: 8,
                  background: '#f3f4f6', border: '1px solid #e5e7eb',
                  display: 'flex', alignItems: 'center',
                  justifyContent: 'center', flexShrink: 0 }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="#d1d5db" strokeWidth="2" strokeLinecap="round"
        strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2"/>
        <circle cx="8.5" cy="8.5" r="1.5"/>
        <polyline points="21 15 16 10 5 21"/>
      </svg>
    </div>
  );
}

function NotificationComposer({ customer, shop, onSent, onError }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeCategory, setActiveCategory] = useState(0);

  // Change 4 — same numeric-ID guard used elsewhere in this file for
  // topProducts[0].title (raw Shopify product IDs shouldn't be treated
  // as a real product name).
  const rawTopProductTitle = customer?.topProducts?.[0]?.title || '';
  const hasTopProduct = !!(rawTopProductTitle && !/^\d+$/.test(rawTopProductTitle));
  const productImage = customer?.topProducts?.[0]?.imageUrl || null;

  // Auto-fill based on the customer's top signal whenever the selected
  // customer changes.
  useEffect(() => {
    const signal = customer?.topSignal?.type;
    const rawProduct = customer?.topProducts?.[0]?.title || '';
    // Fall back to generic copy when only a numeric product ID made it
    // through (e.g. the storefront event was recorded before productTitle
    // was tracked) instead of showing the raw ID to the customer.
    const product = /^\d+$/.test(rawProduct) ? '' : rawProduct;
    const suggestion = SUGGESTIONS[signal] || {
      title: () => 'Hello from the store',
      body: () => 'We have something special for you.',
    };
    setTitle(suggestion.title(product));
    setBody(suggestion.body(product));
  }, [customer]);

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
      });
      onSent();
      setTitle('');
      setBody('');
    } catch (e) {
      onError(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Suggestions toggle */}
      <div
        onClick={() => setShowSuggestions((s) => !s)}
        style={{
          display: 'flex', alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          background: '#f8f9ff',
          border: '1px solid #e5e7eb',
          borderRadius: '10px',
          cursor: 'pointer',
          marginBottom: '8px',
          transition: 'background 0.2s',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = '#f0f4ff')}
        onMouseLeave={(e) => (e.currentTarget.style.background = '#f8f9ff')}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '16px' }}>💡</span>
          <span style={{ fontSize: '13px', fontWeight: '600', color: '#005BD3' }}>
            Notification ideas
          </span>
          <span style={{ fontSize: '11px', color: '#9ca3af' }}>
            — click to explore
          </span>
        </div>
        <span style={{
          fontSize: '12px', color: '#9ca3af',
          transform: showSuggestions ? 'rotate(180deg)' : 'none',
          transition: 'transform 0.2s', display: 'inline-block',
        }}>
          ▼
        </span>
      </div>

      {/* Suggestions panel */}
      {showSuggestions && (
        <div style={{
          background: '#fff',
          border: '1px solid #e5e7eb',
          borderRadius: '12px', marginBottom: '8px',
          overflow: 'hidden',
        }}>

          {/* Category tabs */}
          <div style={{
            display: 'flex', overflowX: 'auto',
            borderBottom: '1px solid #f3f4f6',
            padding: '8px 8px 0',
          }}>
            {NOTIFICATION_SUGGESTIONS.map((cat, i) => (
              <button
                key={i}
                onClick={() => setActiveCategory(i)}
                style={{
                  padding: '6px 12px', fontSize: '12px',
                  fontWeight: activeCategory === i ? '700' : '400',
                  color: activeCategory === i ? cat.textColor : '#6b7280',
                  background: activeCategory === i ? cat.color : 'transparent',
                  border: 'none', borderRadius: '8px 8px 0 0',
                  cursor: 'pointer', whiteSpace: 'nowrap',
                  flexShrink: 0, marginRight: '2px',
                  borderBottom: activeCategory === i
                    ? '2px solid ' + cat.textColor : '2px solid transparent',
                }}
              >
                {cat.icon} {cat.category}
              </button>
            ))}
          </div>

          {/* Suggestion cards */}
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {(() => {
              // Change 4 — product-specific suggestions (Cart & Purchase
              // category, or any category once the customer has a real
              // top product) show a thumbnail alongside the copy.
              const showThumb = NOTIFICATION_SUGGESTIONS[activeCategory].category === 'Cart & Purchase' ||
                hasTopProduct;
              return NOTIFICATION_SUGGESTIONS[activeCategory].suggestions.map((s, i) => (
                <div
                  key={i}
                  onClick={() => {
                    setTitle(s.title);
                    setBody(s.body);
                    setShowSuggestions(false);
                  }}
                  style={{
                    padding: '10px 12px',
                    background: NOTIFICATION_SUGGESTIONS[activeCategory].color,
                    borderRadius: '8px',
                    cursor: 'pointer',
                    border: '1px solid transparent',
                    transition: 'all 0.15s',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.border =
                      '1px solid ' + NOTIFICATION_SUGGESTIONS[activeCategory].textColor + '44';
                    e.currentTarget.style.transform = 'translateY(-1px)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.border = '1px solid transparent';
                    e.currentTarget.style.transform = 'none';
                  }}
                >
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                    {showThumb && <ProductThumbnail imageUrl={productImage} title={rawTopProductTitle} />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        display: 'flex', alignItems: 'center',
                        justifyContent: 'space-between', marginBottom: '4px',
                      }}>
                        <span style={{
                          fontSize: '11px', fontWeight: '700',
                          color: NOTIFICATION_SUGGESTIONS[activeCategory].textColor,
                          textTransform: 'uppercase', letterSpacing: '0.5px',
                        }}>
                          {s.label}
                        </span>
                        <span style={{ fontSize: '10px', color: '#9ca3af' }}>
                          click to use →
                        </span>
                      </div>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: '#111827', marginBottom: '2px' }}>
                        {s.title}
                      </div>
                      <div style={{ fontSize: '12px', color: '#6b7280', lineHeight: '1.4' }}>
                        {s.body}
                      </div>
                    </div>
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>
      )}

      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Notification title"
        style={{
          padding: '9px 12px', fontSize: '13px',
          border: '1px solid #e5e7eb', borderRadius: '8px',
          outline: 'none', color: '#111827',
        }}
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Notification message"
        rows={3}
        style={{
          padding: '9px 12px', fontSize: '13px',
          border: '1px solid #e5e7eb', borderRadius: '8px',
          outline: 'none', color: '#111827', resize: 'vertical',
          fontFamily: 'inherit',
        }}
      />
      <div style={{ fontSize: '11px', color: '#9ca3af' }}>
        Signal: {SIGNAL_LABELS[customer?.topSignal?.type] || '—'} ·
        Strength: {((customer?.topSignal?.strength || 0) * 100).toFixed(0)}%
      </div>
      <button
        onClick={send}
        disabled={sending || !title || !body}
        style={{
          padding: '11px', fontSize: '14px', fontWeight: '700',
          color: '#fff',
          background: sending || !title || !body ? '#9ca3af' : '#303030',
          border: 'none', borderRadius: '10px',
          cursor: sending || !title || !body ? 'not-allowed' : 'pointer',
          transition: 'background 0.2s',
        }}
      >
        {sending ? '⏳ Sending...' : '🔔 Send notification'}
      </button>
    </div>
  );
}

function EmailComposer({ customer, shop, onSent, onError }) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeCategory, setActiveCategory] = useState(0);

  // Change 4 — same numeric-ID guard used elsewhere in this file for
  // topProducts[0].title.
  const rawTopProductTitle = customer?.topProducts?.[0]?.title || '';
  const hasTopProduct = !!(rawTopProductTitle && !/^\d+$/.test(rawTopProductTitle));
  const productImage = customer?.topProducts?.[0]?.imageUrl || null;

  useEffect(() => {
    const signal = customer?.topSignal?.type;
    const rawProduct = customer?.topProducts?.[0]?.title || '';
    // Fall back to generic copy when only a numeric product ID made it
    // through instead of showing the raw ID to the customer.
    const product = /^\d+$/.test(rawProduct) ? '' : rawProduct;
    const suggestions = {
      cart_abandon: {
        subject: 'You left something behind',
        body: `Hi there,\n\nWe noticed you added ${product || 'some items'} to your cart but didn't complete your purchase.\n\nYour cart is saved and waiting for you. Come back and complete your order before it sells out!\n\nShop now and get free shipping on orders above ₹999.\n\nWarm regards,\nThe Team`,
      },
      high_intent: {
        subject: `Still thinking about ${product || 'your saved item'}?`,
        body: `Hi there,\n\nWe noticed you've been checking out ${product || 'one of our products'} multiple times.\n\nWe think you're going to love it! Here's what makes it special...\n\nDon't wait too long — stock is limited.\n\nWarm regards,\nThe Team`,
      },
      lapsing: {
        subject: "We miss you! Here's something special",
        body: `Hi there,\n\nIt's been a while since your last visit and we miss you!\n\nWe've added exciting new products to our collection that we think you'll love.\n\nCome back and explore — we'd love to see you again.\n\nWarm regards,\nThe Team`,
      },
    };
    const s = suggestions[signal] || {
      subject: 'A message from our store',
      body: 'Hi there,\n\nThank you for being a valued customer. We have something special for you.\n\nWarm regards,\nThe Team',
    };
    setSubject(s.subject);
    setBody(s.body);
  }, [customer]);

  async function send() {
    if (!subject || !body || sending) return;
    setSending(true);
    try {
      await apiSend('/api/push/send-journey-email', 'POST', {
        profileId: customer.profile._id,
        subject,
        body,
      });
      onSent();
    } catch (e) {
      onError(e.message);
    } finally {
      setSending(false);
    }
  }

  const email = customer?.profile?.channels?.email?.address ||
    customer?.profile?.identifiers?.emails?.[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ fontSize: '12px', color: '#6b7280', marginBottom: '4px' }}>
        Sending to: <strong>{email}</strong>
      </div>

      {/* Suggestion toggle */}
      <div
        onClick={() => setShowSuggestions(s => !s)}
        style={{ display: 'flex', justifyContent: 'space-between',
                 alignItems: 'center', padding: '8px 10px',
                 background: '#f9fafb', borderRadius: 8,
                 cursor: 'pointer', fontSize: 13, color: '#374151',
                 fontWeight: 500, userSelect: 'none' }}
      >
        <span>Email ideas</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
          strokeLinejoin="round"
          style={{ transform: showSuggestions ? 'rotate(180deg)' : 'none',
                   transition: 'transform 0.2s' }}>
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </div>

      {showSuggestions && (
        <div style={{ border: '1px solid #e5e7eb', borderRadius: 10,
                      overflow: 'hidden' }}>
          {/* Category tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid #e5e7eb',
                        overflowX: 'auto' }}>
            {EMAIL_SUGGESTIONS.map((cat, i) => (
              <button key={i} onClick={() => setActiveCategory(i)}
                style={{
                  padding: '7px 12px', fontSize: 12, fontWeight: 600,
                  border: 'none', cursor: 'pointer', whiteSpace: 'nowrap',
                  background: activeCategory === i ? cat.color : '#fff',
                  color: activeCategory === i ? cat.textColor : '#6b7280',
                  borderBottom: activeCategory === i
                    ? `2px solid ${cat.textColor}` : '2px solid transparent',
                }}>
                {cat.category}
              </button>
            ))}
          </div>
          {/* Suggestion cards */}
          <div style={{ padding: 10, display: 'flex', flexDirection: 'column',
                        gap: 8 }}>
            {(() => {
              // Change 4 — same rule as NotificationComposer: Cart &
              // Purchase suggestions, or any category once the customer
              // has a real top product, get a thumbnail.
              const showThumb = EMAIL_SUGGESTIONS[activeCategory].category === 'Cart & Purchase' ||
                hasTopProduct;
              return EMAIL_SUGGESTIONS[activeCategory].suggestions.map((s, i) => (
                <div key={i}
                  onClick={() => {
                    setSubject(s.subject);
                    setBody(s.body);
                    setShowSuggestions(false);
                  }}
                  style={{
                    padding: '10px 12px', borderRadius: 8, cursor: 'pointer',
                    border: '1px solid #e5e7eb', background: '#fff',
                    fontSize: 13,
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f9fafb'}
                  onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                >
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                    {showThumb && <ProductThumbnail imageUrl={productImage} title={rawTopProductTitle} />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: '#111827',
                                    marginBottom: 2 }}>{s.label}</div>
                      <div style={{ color: '#6b7280', fontSize: 12 }}>
                        {s.subject}
                      </div>
                    </div>
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>
      )}

      <input
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
        placeholder="Email subject"
        style={{
          padding: '9px 12px', fontSize: '13px',
          border: '1px solid #e5e7eb', borderRadius: '8px',
          outline: 'none', color: '#111827',
        }}
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Email message"
        rows={6}
        style={{
          padding: '9px 12px', fontSize: '13px',
          border: '1px solid #e5e7eb', borderRadius: '8px',
          outline: 'none', color: '#111827',
          resize: 'vertical', fontFamily: 'inherit',
          lineHeight: '1.5',
        }}
      />
      <div style={{ fontSize: '11px', color: '#9ca3af' }}>
        Sent from: notifications@shopireachboost.com
      </div>
      <button
        onClick={send}
        disabled={sending || !subject || !body}
        style={{
          padding: '11px', fontSize: '14px', fontWeight: '700', color: '#fff',
          background: sending || !subject || !body ? '#9ca3af' : '#0ea5e9',
          border: 'none', borderRadius: '10px',
          cursor: sending || !subject || !body ? 'not-allowed' : 'pointer',
          transition: 'background 0.2s',
        }}
      >
        {sending ? '⏳ Sending...' : '✉️ Send email'}
      </button>
    </div>
  );
}

export default function JourneyScreen({ shop }) {
  const [customers, setCustomers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [sendResult, setSendResult] = useState('');
  const [filter, setFilter] = useState('all');
  const [notifTab, setNotifTab] = useState('push');

  // Default to whichever channel is actually available whenever the
  // selected customer changes — otherwise picking an email-only customer
  // while notifTab is still 'push' from a previous selection would render
  // an empty panel (neither composer's condition would be met).
  useEffect(() => {
    if (!selectedCustomer) return;
    const hasPush = !!selectedCustomer.profile?.channels?.push?.subscribed;
    const hasEmail = !!(
      selectedCustomer.profile?.channels?.email?.address ||
      selectedCustomer.profile?.identifiers?.emails?.[0]
    );
    if (notifTab === 'push' && !hasPush && hasEmail) setNotifTab('email');
    else if (notifTab === 'email' && !hasEmail && hasPush) setNotifTab('push');
  }, [selectedCustomer]);

  const load = useCallback(async () => {
    if (!shop) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiGet(`/api/events/${encodeURIComponent(shop)}/journey?limit=50`);
      setCustomers(data.customers || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [shop]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredCustomers = filter === 'all'
    ? customers
    : customers.filter((c) => c.signals?.some((s) => s.type === filter));

  return (
    <div style={DS.page}>

      <PageHeader
        title="Customer Journey"
        subtitle="Track individual customer behavior and send targeted messages"
        action={
          <button
            onClick={load}
            disabled={loading}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              ...DS.btnSecondary,
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.6 : 1,
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
              strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10"/>
              <polyline points="1 20 1 14 7 14"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36
                A9 9 0 0 0 20.49 15"/>
            </svg>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        }
      />

      {error && (
        <div style={{
          padding: '10px 14px', marginBottom: '16px', fontSize: '13px',
          color: DS.danger, background: DS.dangerLight, border: '1px solid #fee2e2',
          borderRadius: '8px',
        }}>
          {error}
        </div>
      )}

      {/* Signal type filter */}
      <div style={{ marginBottom: '16px' }}>
        <FilterDropdown
          options={[
            { key: 'all', label: 'All signals' },
            { key: 'cart_abandon', label: '🛒 Cart abandon' },
            { key: 'high_intent', label: '🔥 High intent' },
            { key: 'price_hesitation', label: '💰 Price hesitation' },
            { key: 'lapsing', label: '😴 Going quiet' },
          ]}
          value={filter}
          onChange={setFilter}
          aria-label="Filter by signal type"
        />
      </div>

      {/* Two-panel layout */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: selectedCustomer ? '1fr 400px' : '1fr',
        gap: '16px', alignItems: 'start',
      }}>

        {/* Customer list */}
        <div style={{ ...DS.card, padding: 0, overflow: 'hidden', overflowX: 'hidden' }}>

          {/* Column headers — flex-based widths so the ACTION column
              (Notify button) always has room and is never clipped. */}
          <div style={{
            display: 'flex',
            padding: '10px 16px', background: '#f9fafb', borderBottom: '1px solid #f3f4f6',
          }}>
            {[
              { label: 'Customer', flex: 2 },
              { label: 'Top signal', flex: 1.5 },
              { label: 'Top product', flex: 1.5 },
              { label: 'Action', flex: 1, flexShrink: 0, minWidth: 90 },
            ].map((col) => (
              <div key={col.label} style={{
                flex: col.flex, flexShrink: col.flexShrink ?? 1,
                minWidth: col.minWidth,
                fontSize: '11px', fontWeight: '600', color: '#9ca3af',
                textTransform: 'uppercase', letterSpacing: '0.5px',
              }}>{col.label}</div>
            ))}
          </div>

          {/* Rows */}
          {loading
            ? [1, 2, 3, 4, 5].map((i) => (
                <div key={i} style={{
                  height: '56px', borderBottom: '1px solid #f9fafb',
                  display: 'flex', alignItems: 'center', padding: '0 16px',
                }}>
                  <div style={{ width: '50%', height: '12px', background: '#f3f4f6', borderRadius: '4px' }} />
                </div>
              ))
            : filteredCustomers.length === 0
              ? (
                filter === 'all' ? (
                  <EmptyState
                    title="Nobody to act on right now"
                    text="Customers show up here when they do something worth a message, like leaving a cart or coming back to a product."
                    action={{ label: 'See automatic messages', href: '/admin/automation' }}
                  />
                ) : (
                  <div style={{ padding: '40px', textAlign: 'center', color: '#616161', fontSize: '14px' }}>
                    No customers with this signal right now.
                  </div>
                )
              )
              : filteredCustomers.map((c, i) => {
                  const profile = c.profile;
                  const identifier =
                    getCustomerEmail(profile) ||
                    profile?.identifiers?.phones?.[0] ||
                    `Anonymous ${profile?._id?.toString().slice(-6)}`;
                  const isSelected = selectedCustomer?.profile?._id === profile?._id;
                  const hasPush = profile?.channels?.push?.subscribed;
                  const productTitle = c.topProducts?.[0]?.title || '';
                  const displayTitle = /^\d+$/.test(productTitle) ? '—' : productTitle;

                  return (
                    <div
                      key={profile?._id || i}
                      onClick={() => setSelectedCustomer(isSelected ? null : c)}
                      style={{
                        display: 'flex',
                        padding: '12px 16px', alignItems: 'center',
                        borderBottom: i < filteredCustomers.length - 1 ? '1px solid #f9fafb' : 'none',
                        cursor: 'pointer',
                        background: isSelected ? '#f0f4ff' : '#fff',
                        transition: 'background 0.1s',
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) e.currentTarget.style.background = '#f9fafb';
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) e.currentTarget.style.background = '#fff';
                      }}
                    >

                      {/* Customer */}
                      <div style={{ flex: 2, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: '500', color: '#111827', marginBottom: '2px',
                                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {identifier}
                        </div>
                        <div style={{ fontSize: '11px', color: '#9ca3af' }}>
                          {c.signals?.length || 0} active signal{c.signals?.length !== 1 ? 's' : ''}
                          {hasPush ? ' · 🔔 push' : ''}
                        </div>
                      </div>

                      {/* Top signal */}
                      <div style={{ flex: 1.5, minWidth: 0 }}>
                        <span style={{
                          padding: '3px 8px', borderRadius: '20px', fontSize: '11px', fontWeight: '500',
                          background:
                            c.topSignal?.strength > 0.7 ? '#fee2e2' :
                            c.topSignal?.strength > 0.4 ? '#fef9c3' : '#f3f4f6',
                          color:
                            c.topSignal?.strength > 0.7 ? '#dc2626' :
                            c.topSignal?.strength > 0.4 ? '#ca8a04' : '#6b7280',
                        }}>
                          {SIGNAL_LABELS[c.topSignal?.type] || c.topSignal?.type || '—'}
                        </span>
                      </div>

                      {/* Top product */}
                      <div style={{
                        flex: 1.5, minWidth: 0,
                        fontSize: '12px', color: '#374151',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {displayTitle || '—'}
                      </div>

                      {/* Action */}
                      <div style={{ flex: 1, flexShrink: 0, minWidth: 90 }}>
                        {hasPush ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCustomer(c);
                            }}
                            style={{
                              padding: '5px 12px', fontSize: '12px', fontWeight: '600',
                              color: '#fff', background: '#303030', border: 'none',
                              borderRadius: '6px', cursor: 'pointer',
                            }}
                          >
                            Notify
                          </button>
                        ) : (
                          <span style={{ fontSize: '11px', color: '#9ca3af' }}>No push</span>
                        )}
                      </div>
                    </div>
                  );
                })
          }
        </div>

        {/* Right panel — customer detail + send */}
        {selectedCustomer && (
          <div style={{
            position: 'sticky',
            top: 16,
            height: 'calc(100vh - 120px)',
            overflowY: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}>

            {/* Journey timeline */}
            <div style={{
              ...DS.card, padding: '16px', marginBottom: 0,
              flex: '1 1 0', minHeight: 0, overflowY: 'auto',
            }}>
              <div style={{ fontSize: '14px', fontWeight: '600', color: '#111827', marginBottom: '12px' }}>
                Customer journey
              </div>

              {/* Top products */}
              {selectedCustomer.topProducts?.length > 0 && (
                <div style={{ marginBottom: '12px' }}>
                  <div style={{
                    fontSize: '11px', color: '#9ca3af', fontWeight: '600',
                    textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px',
                  }}>
                    Most interested in
                  </div>
                  {selectedCustomer.topProducts.map((p, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center',
                                  gap: 10, padding: '8px 0',
                                  borderBottom: i < selectedCustomer.topProducts.length - 1
                                    ? '1px solid #f3f4f6' : 'none' }}>
                      <ProductThumbnail imageUrl={p.imageUrl} title={p.title} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#111827',
                                      overflow: 'hidden', textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap' }}>{p.title}</div>
                        <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                          {p.count} view{p.count !== 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Recent events */}
              <div style={{
                fontSize: '11px', color: '#9ca3af', fontWeight: '600',
                textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px',
              }}>
                Recent activity
              </div>
              <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
                {(() => {
                  const filteredEvents = (selectedCustomer.recentEvents || [])
                    .filter((e) => EVENT_LABELS[e.type]);

                  if (filteredEvents.length === 0) {
                    return (
                      <div style={{ fontSize: '12px', color: '#9ca3af', padding: '4px 0' }}>
                        No journey data yet
                      </div>
                    );
                  }

                  return filteredEvents.map((e, i) => (
                    <div key={i} style={{
                      display: 'flex', gap: '8px', alignItems: 'flex-start',
                      padding: '4px 0', borderBottom: '1px solid #f9fafb', fontSize: '12px',
                    }}>
                      <span style={{
                        display: 'inline-block',
                        width: '8px', height: '8px',
                        borderRadius: '50%',
                        background: EVENT_DOT_COLORS[e.type],
                        flexShrink: 0, marginTop: '6px',
                      }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ color: '#374151' }}>{EVENT_LABELS[e.type]}</div>
                        {e.type === 'product_view' && (e.meta?.productTitle || e.path) && (
                          <div style={{ color: '#6b7280', fontSize: '11px' }}>
                            {e.meta?.productTitle || getFriendlyPath(e.path)}
                          </div>
                        )}
                        {e.type === 'page_view' && e.path && (
                          <div style={{ color: '#6b7280', fontSize: '11px' }}>
                            {getFriendlyPath(e.path)}
                          </div>
                        )}
                      </div>
                      <span style={{ color: '#9ca3af', flexShrink: 0, fontSize: '11px' }}>
                        {new Date(e.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ));
                })()}
              </div>
            </div>

            {/* Send notification panel */}
            {(() => {
              const hasPush = !!selectedCustomer.profile?.channels?.push?.subscribed;
              const hasEmail = !!(
                selectedCustomer.profile?.channels?.email?.address ||
                selectedCustomer.profile?.identifiers?.emails?.[0]
              );

              if (!hasPush && !hasEmail) {
                return (
                  <div style={{
                    ...DS.card, background: DS.gray50, padding: '16px',
                    marginBottom: 0, textAlign: 'center',
                    flex: '0 0 auto', overflowY: 'auto', maxHeight: '45vh',
                  }}>
                    <div style={{ fontSize: '13px', color: '#9ca3af' }}>
                      🔕 No push subscription or email on file — cannot send a notification
                    </div>
                  </div>
                );
              }

              return (
                <div style={{
                  ...DS.card, padding: '16px', marginBottom: 0,
                  flex: '0 0 auto', overflowY: 'auto', maxHeight: '45vh',
                }}>
                  <div style={{ fontSize: '14px', fontWeight: '600', color: '#111827', marginBottom: '12px' }}>
                    Send notification
                  </div>

                  {/* Push / Email tab switcher */}
                  <div style={{
                    display: 'flex', gap: '4px', marginBottom: '12px',
                    background: '#f3f4f6', borderRadius: '10px', padding: '4px',
                  }}>
                    {[
                      { key: 'push', label: '🔔 Push', available: hasPush },
                      { key: 'email', label: '✉️ Email', available: hasEmail },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        onClick={() => tab.available && setNotifTab(tab.key)}
                        style={{
                          flex: 1, padding: '8px', fontSize: '13px',
                          fontWeight: notifTab === tab.key ? '600' : '400',
                          color: !tab.available ? '#d1d5db' :
                            notifTab === tab.key ? '#111827' : '#6b7280',
                          background: notifTab === tab.key ? '#fff' : 'transparent',
                          border: 'none', borderRadius: '8px',
                          cursor: tab.available ? 'pointer' : 'not-allowed',
                          boxShadow: notifTab === tab.key ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                          transition: 'all 0.15s',
                        }}
                      >
                        {tab.label}
                        {!tab.available && (
                          <span style={{ fontSize: '10px', color: '#d1d5db', display: 'block' }}>
                            Not available
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  {notifTab === 'push' && hasPush && (
                    <NotificationComposer
                      customer={selectedCustomer}
                      shop={shop}
                      onSent={() => {
                        setSendResult('Sent successfully!');
                        setTimeout(() => setSendResult(''), 3000);
                      }}
                      onError={(err) => setSendResult('Error: ' + err)}
                    />
                  )}

                  {notifTab === 'email' && hasEmail && (
                    <EmailComposer
                      customer={selectedCustomer}
                      shop={shop}
                      onSent={() => {
                        setSendResult('Sent successfully!');
                        setTimeout(() => setSendResult(''), 3000);
                      }}
                      onError={(err) => setSendResult('Error: ' + err)}
                    />
                  )}

                  {sendResult && (
                    <div style={{
                      marginTop: '8px', fontSize: '13px',
                      color: sendResult.startsWith('Error') ? '#dc2626' : '#16a34a',
                      textAlign: 'center',
                    }}>
                      {sendResult}
                    </div>
                  )}
                </div>
              );
            })()}

          </div>
        )}
      </div>
    </div>
  );
}
