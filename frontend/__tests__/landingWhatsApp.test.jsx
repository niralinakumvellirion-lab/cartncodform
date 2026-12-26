/**
 * Landing page: the automatic WhatsApp messages (phase W3) are shown worded exactly like the real templates,
 * the prices add up, and the FAQ explains WhatsApp honestly.
 */
import { render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import HeroSection from '../app/components/landing/HeroSection';
import WhatsAppSection, { ROWS, OURS, THEIRS } from '../app/components/landing/WhatsAppSection';
import FaqSection from '../app/components/landing/FaqSection';
import { WA_MESSAGES, WA_FOOTER } from '../app/components/landing/WhatsAppChat';
import { META_RATE, EXAMPLE, EXAMPLE_TYPICAL, exampleMetaBill } from '../app/components/landing/content';

const { TEMPLATES, FOOTER } = require('../../backend/utils/whatsappTemplates');
const src = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const fill = (body, vars) => body.replace(/\{\{(\d)\}\}/g, (_, n) => vars[Number(n) - 1]);

describe('WhatsApp messages on the landing page', () => {
  it('match the real template wording and footer', () => {
    expect(Object.keys(TEMPLATES)).toEqual(expect.arrayContaining(Object.keys(WA_MESSAGES)));
    for (const [key, m] of Object.entries(WA_MESSAGES)) {
      expect(m.text).toBe(fill(TEMPLATES[key].body, m.vars));
    }
    expect(WA_FOOTER).toBe(FOOTER);
  });

  it('the hero shows the order confirmation and the WhatsApp section the cart reminder', () => {
    expect(render(<HeroSection />).container.textContent).toContain(WA_MESSAGES.order_confirmation.text);
    const wa = render(<WhatsAppSection />).container.textContent;
    expect(wa).toContain(WA_MESSAGES.abandoned_cart.text);
    expect(wa).toContain('Cart reminder 5 minutes after checkout');
    expect(wa).toContain('From your own WhatsApp Business number');
  });
});

describe('WhatsApp prices', () => {
  it("uses Meta's India rates before GST and says so", () => {
    expect(META_RATE).toEqual({ utility: 0.115, marketing: 0.8631 });
    expect(ROWS).toEqual([
      ['Order update', '₹0.115', '₹0.13–0.60'],
      ['Cart reminder', '₹0.86', '₹0.95–1.60'],
    ]);
    expect(render(<WhatsAppSection />).container.textContent).toContain('Before 18% GST');
  });

  it('the example month adds up: 1,000 order updates + 500 cart reminders', () => {
    expect(EXAMPLE).toEqual({ updates: 1000, reminders: 500 });
    expect(exampleMetaBill()).toBeCloseTo(546.55, 2);
    expect(OURS).toBe('₹547');
    expect(EXAMPLE_TYPICAL[0]).toBeCloseTo(1400, 2); // ₹0.60 + ₹1.60, no plan fee
    expect(EXAMPLE_TYPICAL[1]).toBeCloseTo(3428, 2); // ₹2,799 plan + ₹0.150 + ₹0.958
    expect(THEIRS).toBe('₹1,400–3,400');
  });
});

describe('FAQ on WhatsApp', () => {
  it('own number, tick box, STOP, Meta review, Meta bills, back in stock by hand', () => {
    const text = render(<FaqSection />).container.textContent;
    for (const s of [
      'your own WhatsApp Business number',
      'ticked the WhatsApp box',
      'STOP',
      'Meta reviews',
      'Meta’s message charges go to your WhatsApp Business account',
      'Back in stock alerts on WhatsApp you still send yourself',
    ]) {
      expect(text).toContain(s);
    }
  });

  it('site title, description and preview image lead with one subscription and WhatsApp', () => {
    expect(src('app/layout.js')).toMatch(/Shopify apps, one subscription/);
    expect(src('app/layout.js')).toMatch(/WhatsApp ₹\$\{META_RATE\.utility\}, others up to/);
    expect(src('app/opengraph-image.jsx')).toContain("'One subscription.'");
    expect(src('app/opengraph-image.jsx')).toContain("'WhatsApp at Meta’s price.'");
  });
});
