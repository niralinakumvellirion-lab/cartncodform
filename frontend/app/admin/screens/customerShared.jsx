'use client';

import { useState, useCallback } from 'react';
import { apiSend } from '../../../lib/api';

// Shared between Customers.jsx (list) and CustomerDetail.jsx.

export const DS = {
  page: {
    maxWidth: 960,
    margin: '0 auto',
    padding: '20px 16px 32px',
    // Phase 63: the same look as the other simple pages.
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
    WebkitFontSmoothing: 'antialiased',
    color: '#303030',
  },
  card: {
    background: '#ffffff',
    borderRadius: 12,
    padding: 16,
    boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)',
    marginBottom: 16,
  },
  cardFlat: {
    background: '#ffffff',
    borderRadius: 12,
    padding: 16,
    boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)',
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 20,
    lineHeight: '28px',
    fontWeight: 650,
    color: '#303030',
    margin: 0,
    letterSpacing: '-0.01em',
  },
  pageSubtitle: {
    fontSize: 13,
    lineHeight: '20px',
    color: '#616161',
    margin: '2px 0 0',
    fontWeight: 400,
  },
  sectionLabel: {
    fontSize: 14,
    lineHeight: '20px',
    fontWeight: 650,
    color: '#303030',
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
    borderRadius: 8,
    padding: '8px 16px',
    fontSize: 13,
    fontWeight: 550,
    cursor: 'pointer',
  },
  btnSecondary: {
    background: '#fff',
    color: '#303030',
    border: 'none',
    boxShadow: '0 1px 0 #E3E3E3, inset 0 -1px 0 #B5B5B5, 0 0 0 1px #E3E3E3',
    borderRadius: 8,
    padding: '7px 14px',
    fontSize: 13,
    fontWeight: 550,
    cursor: 'pointer',
  },
};

// The customer's stage as a chip. A profile's `orders` is an object ({ count, ltv }), and its quiet stage is called
// 'lapsed' ('lapsing' is a signal type, another list).
export function StageBadge({ customer }) {
  const orders = customer.orders?.count || 0;
  const hasCart = customer.identifiers?.cartTokens?.length > 0;
  const [label, tone] = orders > 1 ? ['Repeat buyer', 'is-ok']
    : orders === 1 ? ['Bought once', 'is-tap']
      : hasCart ? ['Has cart', 'is-wait']
        : [customer.stage === 'lapsed' ? 'Going quiet' : 'Visitor', ''];
  return <span className={`lo-ch ${tone}`.trim()}>{label}</span>;
}

const REACH_ICONS = [
  ['Notifications', 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.700 21a2 2 0 0 1-3.400 0', (c) => c.channels?.push?.subscribed],
  ['Email', 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7c0-1.100.9-2 2-2zM22 7l-10 7L2 7', (c) => !!c.channels?.email?.address],
  ['Phone', 'M6.500 3.500h3l1.600 4.200-2 1.600a12 12 0 0 0 5.600 5.600l1.600-2 4.200 1.600v3c0 1.100-.9 2-2 2A15 15 0 0 1 4.500 5.500c0-1.100.9-2 2-2z', (c) => c.identifiers?.phones?.length > 0],
];

/** How a customer can be reached: dark when it works, faint when it does not. */
export function ReachIcons({ customer }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {REACH_ICONS.map(([name, d, has]) => {
        const on = !!has(customer);
        return (
          <svg key={name} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={on ? '#0B0B12' : '#D3D0CB'} strokeWidth="1.7"
            strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={`${name}: ${on ? 'yes' : 'no'}`}><title>{`${name}: ${on ? 'yes' : 'no'}`}</title><path d={d} /></svg>
        );
      })}
    </span>
  );
}

/**
 * Returns the most recently captured email for a profile.
 * channels.email.address is $set on every popup submit (latest),
 * identifiers.emails[0] is the oldest ever added via $addToSet.
 */
export function getCustomerEmail(profile) {
  return profile?.channels?.email?.address || profile?.identifiers?.emails?.[0] || null;
}

/**
 * useWhatsapp — manages the WhatsApp send flow for a single component.
 * Opens a blank tab synchronously (pop-up blocker compliance) then sets
 * its location once the API returns the wa.me URL.
 */
export function useWhatsapp() {
  const [waError, setWaError] = useState(null);
  const [waFallbackUrl, setWaFallbackUrl] = useState(null);

  const sendWhatsapp = useCallback(async ({ shopDomain, profileId, purpose, template, message, productHandle }) => {
    // Must happen synchronously inside the click handler.
    const w = window.open('about:blank', '_blank');
    if (w) w.opener = null;

    setWaError(null);
    setWaFallbackUrl(null);

    const body = { profileId, purpose };
    if (template) body.template = template;
    if (message) body.message = message;
    if (productHandle) body.productHandle = productHandle;

    try {
      const data = await apiSend(
        `/api/whatsapp/${encodeURIComponent(shopDomain)}/send`,
        'POST',
        body
      );
      if (w) {
        w.location.href = data.url;
      } else {
        setWaFallbackUrl(data.url);
      }
    } catch (err) {
      if (w) w.close();
      setWaError(err.message || 'Failed to send WhatsApp message');
    }
  }, []);

  const clearWaError = useCallback(() => {
    setWaError(null);
    setWaFallbackUrl(null);
  }, []);

  return { sendWhatsapp, waError, waFallbackUrl, clearWaError };
}
