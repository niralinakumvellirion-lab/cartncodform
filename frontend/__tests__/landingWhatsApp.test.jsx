/**
 * Landing page: the automatic WhatsApp messages (phase W3) are shown, worded exactly like the real
 * templates, and the FAQ no longer says the app avoids WhatsApp.
 */
import { render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import Journey from '../app/components/landing/Journey';
import FaqSection from '../app/components/landing/FaqSection';
import ShopperInsights from '../app/components/landing/ShopperInsights';
import { WA_MESSAGES, WA_FOOTER } from '../app/components/landing/WhatsAppChat';

const { TEMPLATES, FOOTER } = require('../../backend/utils/whatsappTemplates');
const src = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const fill = (body, vars) => body.replace(/\{\{(\d)\}\}/g, (_, n) => vars[Number(n) - 1]);

describe('WhatsApp messages on the landing page', () => {
  it('match the real template wording and footer', () => {
    expect(Object.keys(WA_MESSAGES).sort()).toEqual(Object.keys(TEMPLATES).sort());
    for (const [key, m] of Object.entries(WA_MESSAGES)) {
      expect(m.text).toBe(fill(TEMPLATES[key].body, m.vars));
    }
    expect(WA_FOOTER).toBe(FOOTER);
  });

  it('shows the order confirmation in the COD section and the cart reminder in the reminders section', () => {
    const { container } = render(<Journey />);
    const cod = container.querySelector('#cod');
    const back = container.querySelector('#comes-back');
    expect(cod.textContent).toContain(WA_MESSAGES.order_confirmation.text);
    expect(cod.textContent).toContain('Order confirmation on WhatsApp, from your own number');
    expect(back.textContent).toContain(WA_MESSAGES.abandoned_cart.text);
    expect(back.textContent).toContain('WhatsApp cart reminder 5 minutes after checkout');
    expect(back.textContent).toContain('ticked the WhatsApp box');
  });

  it('FAQ explains WhatsApp honestly: own number, tick box, STOP, Meta review, back in stock by hand', () => {
    const { container } = render(<FaqSection />);
    const text = container.textContent;
    expect(text).not.toMatch(/instead of WhatsApp/);
    expect(text).toContain('Does it send WhatsApp messages?');
    for (const s of ['your own WhatsApp Business number', 'ticked the WhatsApp box', 'STOP', 'Meta reviews', 'Back in stock alerts on WhatsApp you still send yourself']) {
      expect(text).toContain(s);
    }
  });

  it('the shopper example shows the WhatsApp status the admin uses', () => {
    const { getByText } = render(<ShopperInsights n="04" />);
    expect(getByText('Opted in')).toBeTruthy();
    expect(src('app/admin/screens/CustomerDetail.jsx')).toContain("status: 'Opted in'");
  });

  it('hero line, site description and preview chips mention WhatsApp', () => {
    expect(src('app/components/landing/Hero.jsx')).toMatch(/cart reminders on WhatsApp/);
    expect(src('app/layout.js')).toMatch(/WhatsApp, push and email follow-ups/);
    expect(src('app/opengraph-image.jsx')).toContain("'WhatsApp, push, email'");
  });
});
