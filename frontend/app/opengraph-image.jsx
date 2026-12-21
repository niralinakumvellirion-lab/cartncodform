import { ImageResponse } from 'next/og';
import { LIVE_APPS } from './components/landing/content';

// Link preview image (WhatsApp, Google, X, LinkedIn) for shopireachboost.com.
// Next.js turns this into a 1200x630 PNG at build time and adds the og:image tags for every page.
// The logo is drawn inline (same shapes as public/logo.png) so nothing is read from disk.

export const alt = `ShopiReachBoost AI: ${LIVE_APPS.length} Shopify apps, one subscription, WhatsApp at Meta’s price, for Indian D2C stores`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// No ₹ here: the image font has no rupee glyph.
const HEADLINE = [`${LIVE_APPS.length} Shopify apps.`, 'One subscription.', 'WhatsApp at Meta’s price.'];
const FEATURES = ['COD form', 'Partial COD', 'WhatsApp', 'Quantity offers', 'Size finder', 'Reviews'];

function Logo() {
  return (
    <svg width="76" height="76" viewBox="0 0 256 256">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366F1" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
      <rect width="256" height="256" rx="56" fill="url(#g)" />
      <rect x="54" y="160" width="40" height="42" rx="8" fill="rgba(255,255,255,0.55)" />
      <rect x="108" y="134" width="40" height="68" rx="8" fill="rgba(255,255,255,0.75)" />
      <rect x="162" y="110" width="40" height="92" rx="8" fill="#FFFFFF" />
      <path d="M50 120 L100 80 L134 106 L192 56" stroke="#FFFFFF" strokeWidth="12" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M166 52 L196 50 L194 80" stroke="#FFFFFF" strokeWidth="12" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#0B0B12',
          padding: '60px 72px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <Logo />
          <div style={{ marginLeft: 22, fontSize: 40, color: '#FFFFFF' }}>ShopiReachBoost</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 28, color: 'rgba(255,255,255,0.6)' }}>For Indian D2C stores on Shopify</div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 14, fontSize: 72, lineHeight: 1.05, letterSpacing: -2 }}>
            <div style={{ color: '#FFFFFF' }}>{HEADLINE[0]}</div>
            <div style={{ color: '#FFFFFF' }}>{HEADLINE[1]}</div>
            <div style={{ color: '#4ADE80' }}>{HEADLINE[2]}</div>
          </div>
        </div>

        <div style={{ display: 'flex' }}>
          {FEATURES.map((f) => (
            <div
              key={f}
              style={{
                flexShrink: 0,
                marginRight: 12,
                padding: '10px 18px',
                fontSize: 22,
                color: 'rgba(255,255,255,0.85)',
                background: 'rgba(255,255,255,0.06)',
                border: '2px solid rgba(255,255,255,0.14)',
                borderRadius: 999,
              }}
            >
              {f}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
