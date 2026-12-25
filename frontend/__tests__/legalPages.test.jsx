/**
 * Smoke tests for /privacy, /terms, /support pages.
 * Verifies metadata exports, required text content, and mailto link.
 */

import { render } from '@testing-library/react';
// Metadata is a plain export — no React rendering needed.
import PrivacyPage, { metadata as privacyMeta } from '../app/privacy/page';
import { metadata as termsMeta } from '../app/terms/page';
import { metadata as supportMeta } from '../app/support/page';

// Read raw source to assert specific strings without mounting Next.js router.
const fs = require('fs');
const path = require('path');

const privacySrc = fs.readFileSync(
  path.join(__dirname, '../app/privacy/page.js'),
  'utf8'
);
const termsSrc = fs.readFileSync(
  path.join(__dirname, '../app/terms/page.js'),
  'utf8'
);
const supportSrc = fs.readFileSync(
  path.join(__dirname, '../app/support/page.js'),
  'utf8'
);

// ── Privacy metadata ──────────────────────────────────────────────────────────
describe('Privacy page', () => {
  it('has a non-empty title', () => {
    expect(typeof privacyMeta.title).toBe('string');
    expect(privacyMeta.title.length).toBeGreaterThan(0);
  });

  it('has a non-empty description', () => {
    expect(typeof privacyMeta.description).toBe('string');
    expect(privacyMeta.description.length).toBeGreaterThan(0);
  });

  it('includes the effective date', () => {
    expect(privacySrc).toContain('December 25, 2026');
  });

  it('includes the business name', () => {
    expect(privacySrc).toContain('ShopiReachBoost AI');
  });

  it('mentions the support email', () => {
    expect(privacySrc).toContain('niralinakum.vellirion@gmail.com');
  });

  it('does not contain placeholder text', () => {
    expect(privacySrc).not.toMatch(/TODO|CONFIRM|lorem|^\[.+\]$/m);
  });

  it('does not claim GDPR compliance', () => {
    expect(privacySrc).not.toMatch(/GDPR\s+compliant/i);
  });

  it('lists Firebase as a third party', () => {
    expect(privacySrc).toContain('Firebase');
  });

  it('lists MSG91 as a third party (phase 178: code SMS)', () => {
    expect(privacySrc).toContain('<strong>MSG91</strong>');
  });

  it('lists Resend as a third party', () => {
    expect(privacySrc).toContain('Resend');
  });

  // Phase 156: the policy must cover what the app really does (Shopify's reviewer compares them).
  it.each([
    'Stock and price alerts', 'Product reviews', 'Google Sign-In', 'reel video', 'order tracking page',
    'one-time code', 'risky COD orders', 'encrypted nightly backup',
  ])('covers: %s', (text) => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent.replace(/\s+/g, ' ')).toContain(text);
  });

  it('says review photos go to Cloudinary', () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('photos shoppers add to a product review');
    expect(text).not.toContain('Shopper PII is not sent to Cloudinary');
  });

  // The days written in section 7 must match the automatic deletion set on the models.
  it.each([
    ['StorefrontEvent', 90], ['AttributedEvent', 90], ['ScheduledJob', 90], ['WhatsAppMessage', 90], ['GameRound', 90],
    ['RestockRequest', 180], ['PriceDropRequest', 180], ['WhatsAppOutbox', 14], ['AdvanceCheckout', 3],
  ])('%s is deleted after %i days, as section 7 says', (model, days) => {
    const src = fs.readFileSync(path.join(__dirname, `../../backend/models/${model}.js`), 'utf8');
    expect(src).toMatch(new RegExp(`expire(AfterSecond)?s: ${days} \\* 24 \\* 60 \\* 60`));
    expect(privacySrc).toContain(`<strong>${days} days:</strong>`);
  });

  it('mentions 90-day retention for StorefrontEvent / attribution data', () => {
    expect(privacySrc).toContain('90 days');
  });

  it('references the /privacy page from its own contact section', () => {
    // Privacy page should have a mailto link in its contact section.
    expect(privacySrc).toContain('mailto:niralinakum.vellirion@gmail.com');
  });
});

// ── Terms metadata ────────────────────────────────────────────────────────────
describe('Terms page', () => {
  it('has a non-empty title', () => {
    expect(typeof termsMeta.title).toBe('string');
    expect(termsMeta.title.length).toBeGreaterThan(0);
  });

  it('has a non-empty description', () => {
    expect(typeof termsMeta.description).toBe('string');
    expect(termsMeta.description.length).toBeGreaterThan(0);
  });

  it('includes the effective date', () => {
    expect(termsSrc).toContain('December 24, 2026');
  });

  it('phase 161: one paid plan, and no free tier to fall back to', () => {
    expect(termsSrc).toContain('The App has one paid plan');
    expect(termsSrc).not.toMatch(/free tier|one or more paid plans/);
  });

  it('includes the business name', () => {
    expect(termsSrc).toContain('ShopiReachBoost AI');
  });

  it('mentions the support email', () => {
    expect(termsSrc).toContain('niralinakum.vellirion@gmail.com');
  });

  it('does not contain placeholder text', () => {
    expect(termsSrc).not.toMatch(/TODO|CONFIRM|lorem|^\[.+\]$/m);
  });

  it('links to the Privacy Policy page', () => {
    expect(termsSrc).toContain('href="/privacy"');
  });

  it('describes at least push notifications and COD form', () => {
    expect(termsSrc).toContain('push notification');
    expect(termsSrc).toContain('COD');
  });
});

// ── Support metadata ──────────────────────────────────────────────────────────
describe('Support page', () => {
  it('has a non-empty title', () => {
    expect(typeof supportMeta.title).toBe('string');
    expect(supportMeta.title.length).toBeGreaterThan(0);
  });

  it('has a non-empty description', () => {
    expect(typeof supportMeta.description).toBe('string');
    expect(supportMeta.description.length).toBeGreaterThan(0);
  });

  it('includes the business name', () => {
    expect(supportSrc).toContain('ShopiReachBoost AI');
  });

  it('includes the support mailto link', () => {
    expect(supportSrc).toContain('mailto:niralinakum.vellirion@gmail.com');
  });

  it('does not contain placeholder text', () => {
    expect(supportSrc).not.toMatch(/TODO|CONFIRM|lorem|^\[.+\]$/m);
  });

  it('links to the Privacy Policy page', () => {
    expect(supportSrc).toContain('href="/privacy"');
  });

  it('contains a FAQ section with at least four questions', () => {
    const matches = supportSrc.match(/question=/g);
    expect(matches).not.toBeNull();
    expect(matches.length).toBeGreaterThanOrEqual(4);
  });
});

// ── Footer ────────────────────────────────────────────────────────────────────
describe('Footer', () => {
  const footerSrc = fs.readFileSync(
    path.join(__dirname, '../app/components/landing/Footer.jsx'),
    'utf8'
  );

  it('links to /privacy', () => {
    expect(footerSrc).toContain('href="/privacy"');
  });

  it('links to /terms', () => {
    expect(footerSrc).toContain('href="/terms"');
  });

  it('links to /support', () => {
    expect(footerSrc).toContain('href="/support"');
  });
});

// ── Owner name ────────────────────────────────────────────────────────────────
describe('Legal owner name', () => {
  const OWNER = 'ShopiReachBoost';

  it('terms, privacy and support name the owner', () => {
    expect(termsSrc).toContain(`operated by ${OWNER}`);
    expect(privacySrc).toContain(`operated by ${OWNER}`);
    expect(supportSrc).toContain(`operated by ${OWNER}`);
  });

  it('terms say the app is owned by the owner', () => {
    expect(termsSrc).toContain(`owned by ${OWNER}`);
    expect(termsSrc).toContain(`ShopiReachBoost AI and its operator, ${OWNER},`);
  });

  it('no page still names the previous owner', () => {
    for (const src of [termsSrc, privacySrc, supportSrc]) {
      expect(src).not.toMatch(/Nirali Nakum/);
    }
  });
});

// ── Registered business address (must match the Udyam certificate exactly) ───
describe('Registered business details', () => {
  const ADDRESS = '253, Abhishek Arcade, Yogi Chowk, Punagam';
  const CITY = 'Surat, Gujarat 395010, India';
  const UDYAM = 'UDYAM-GJ-22-0705742';

  it('terms, privacy and support show the registered address', () => {
    for (const src of [termsSrc, privacySrc, supportSrc]) {
      expect(src).toContain(ADDRESS);
      expect(src).toContain(CITY);
    }
  });

  it('terms and privacy show the Udyam registration number', () => {
    expect(termsSrc).toContain(UDYAM);
    expect(privacySrc).toContain(UDYAM);
  });
});

// ── WhatsApp / Meta disclosure (needed for Meta App Review) ──────────────────
describe('Privacy page: WhatsApp Business Platform', () => {
  it('has a WhatsApp Business Platform (Meta) section', () => {
    expect(privacySrc).toContain('WhatsApp Business Platform (Meta)');
  });

  it('lists Meta among the third parties', () => {
    expect(privacySrc).toContain('Meta Platforms (WhatsApp Business Platform and Instagram)');
  });

  it('explains how to disconnect and delete Meta data', () => {
    expect(privacySrc).toContain('id="meta-data-deletion"');
    expect(privacySrc).toContain('Business integrations');
    expect(privacySrc).toContain('within 30 days');
  });

  it('numbers its sections 1 to 11 in order', () => {
    const nums = [...privacySrc.matchAll(/<Section title="(\d+)\./g)].map((m) => Number(m[1]));
    expect(nums).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('points to the right section numbers', () => {
    const text = privacySrc.replace(/\s+/g, ' ');
    expect(text).toContain('service providers listed in section 4');
    expect(text).toContain('See sections 5 and 6.');
    expect(text).toContain('deletion rules in section 8');
    expect(text).toContain('at the address in section 11');
    expect(text).toContain('title="8. Data Deletion and Shopper Rights"');
    expect(text).toContain('title="11. Contact"');
  });
});

// Meta App Review for instagram_basic (phase 133). Each line matches services/instagram.js, routes/reels.js
// and routes/webhooks.js in the backend.
describe('Privacy page: Instagram', () => {
  const text = privacySrc.replace(/\s+/g, ' ');

  it('has an Instagram (Meta) section', () => {
    expect(privacySrc).toContain('title="6. Instagram (Meta)"');
  });

  it('says what is received, that the token is encrypted, and that we only read', () => {
    expect(text).toContain('account ID and username of each Instagram account they share, and an access token');
    expect(text).toContain('caption, video, thumbnail, link, and date');
    expect(text).toContain('the access token, which is encrypted');
    expect(text).toContain('We never post, send messages, or change anything on the account');
  });

  it('covers Instagram under the Meta data deletion heading and links to it', () => {
    const part = text.slice(text.indexOf('id="meta-data-deletion"'), text.indexOf('title="6. Instagram (Meta)"'));
    expect(part).toContain('disconnect Instagram at any time in the app');
    expect(part).toContain('token at once');
    expect(part).toContain('Connected apps');
    expect(text).toContain('href="#meta-data-deletion"');
  });

  // Backend routes/reels.js from-link saves the link only; ccf-reels.js opens it in an instagram.com iframe.
  it('says pasted reel links play in Instagram\'s own player', () => {
    const shown = render(<PrivacyPage />).container.textContent;
    expect(shown).toContain('or pastes an Instagram reel link');
    expect(shown).toContain('merchants who do so, and to their shoppers.');
    expect(shown).toContain('we save the link and do not read anything from Instagram');
    expect(shown).toContain('it plays in Instagram\'s own player');
    expect(shown).toContain('their IP address and may set cookies');
    const player = fs.readFileSync(path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-reels.js'), 'utf8');
    expect(player).toContain("ig.setAttribute('src', embed)");
  });

  it('keeps the spaces around links', () => {
    const shown = render(<PrivacyPage />).container.textContent;
    expect(shown).toContain('under its own Privacy Policy and the WhatsApp Business Policy.');
    expect(shown).toContain('see Disconnecting and deleting Meta data.');
    expect(shown).toContain('under Meta\'s Privacy Policy.');
  });
});
