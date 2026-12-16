/**
 * Discounts > Popup > "Collect WhatsApp number in the popup": the help says what really happens to the
 * numbers shoppers share, from the same WhatsApp status the Settings card shows. It used to say
 * "nothing is sent automatically", which stopped being true once order confirmations and cart
 * reminders started sending (W3, beta shops with WhatsApp connected and Meta-approved messages).
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Discounts from '../app/admin/screens/Discounts';
import { whatsappCaptureHelp } from '../app/admin/screens/WhatsAppSettings';

const SHOP = 'test.myshopify.com';
const LEAD = 'Visitors can share their WhatsApp number and agree to messages.';
const connected = (messages, templates) => ({
  available: true,
  account: { status: 'connected', displayPhoneNumber: '+91 98250 31847' },
  messages,
  templates,
});
const approved = { status: 'APPROVED' };
const pending = { status: 'PENDING' };

describe('whatsappCaptureHelp', () => {
  it('no WhatsApp sending for this shop (or still loading): message them yourself', () => {
    for (const d of [null, {}, { available: false }]) {
      expect(whatsappCaptureHelp(d)).toBe(`${LEAD} You message them yourself from Customers.`);
    }
  });

  it('WhatsApp available but not connected: says where to connect', () => {
    for (const status of [undefined, 'disconnected', 'error']) {
      const t = whatsappCaptureHelp({ available: true, account: status ? { status } : null });
      expect(t).toBe(`${LEAD} Connect your WhatsApp number in Messages, WhatsApp, to send them order confirmations and cart reminders automatically. Until then, message them yourself from Customers.`);
    }
  });

  it('connected: names only the messages that are on and approved by Meta', () => {
    const both = whatsappCaptureHelp(connected({ orderConfirmation: true, abandonedCart: true }, { orderConfirmation: approved, abandonedCart: approved }));
    expect(both).toBe(`${LEAD} Those who agree get order confirmations for orders placed at Shopify checkout and cart reminders on WhatsApp automatically. You can also message them yourself from Customers.`);

    const one = whatsappCaptureHelp(connected({ orderConfirmation: true, abandonedCart: true }, { orderConfirmation: approved, abandonedCart: pending }));
    expect(one).toContain('get order confirmations for orders placed at Shopify checkout on WhatsApp automatically');
    expect(one).not.toContain('cart reminders');

    const offButApproved = whatsappCaptureHelp(connected({ orderConfirmation: false, abandonedCart: true }, { orderConfirmation: approved, abandonedCart: approved }));
    expect(offButApproved).toContain('get cart reminders on WhatsApp automatically');
    expect(offButApproved).not.toContain('order confirmations');
  });

  it('connected but nothing on or approved yet: says nothing is sending', () => {
    for (const d of [
      connected({ orderConfirmation: true, abandonedCart: true }, { orderConfirmation: pending, abandonedCart: pending }),
      connected({ orderConfirmation: false, abandonedCart: false }, { orderConfirmation: approved, abandonedCart: approved }),
      connected(undefined, undefined),
    ]) {
      expect(whatsappCaptureHelp(d)).toBe(`${LEAD} No automatic WhatsApp message is sending yet: see Messages, WhatsApp. Until then, message them yourself from Customers.`);
    }
  });

  it('never says nothing is sent automatically', () => {
    const all = [null, { available: true, account: null }, connected({ orderConfirmation: true }, { orderConfirmation: approved })].map(whatsappCaptureHelp);
    for (const t of all) expect(t).not.toMatch(/nothing is sent automatically/i);
  });
});

describe('Discounts popup editor shows it', () => {
  const CONFIG = {
    offerHeadline: 'Hello',
    pushDiscount: { enabled: true, percentage: 10, maxUses: 100, expiryDays: 7, prefix: 'PUSH', offerText: '' },
    emailDiscount: { enabled: false, percentage: 15, maxUses: 100, expiryDays: 7, prefix: '', offerText: '' },
    whatsappCapture: { enabled: true },
    popupCopy: {},
    birthdayCapture: { popup: { enabled: false }, postOrder: { enabled: false }, productPage: { enabled: false }, banner: { enabled: false } },
    birthdayDiscount: { enabled: true, percentage: 15, expiryDays: 7, leadDays: 3, prefix: 'BDAY' },
    quantityTiers: { enabled: false, tiers: [] },
  };

  async function openPopupWith(waStatus) {
    apiSend.mockImplementation(() => Promise.resolve({}));
    apiGet.mockImplementation((url) => {
      if (url.includes('/whatsapp-cloud/')) return Promise.resolve(waStatus);
      if (url.includes('/discounts/')) return Promise.resolve({ config: JSON.parse(JSON.stringify(CONFIG)) });
      if (url.includes('/popup')) return Promise.resolve({ popup: {}, mobilePopup: {} });
      return Promise.resolve({});
    });
    window.history.replaceState(null, '', '/admin/discounts?shop=' + SHOP);
    render(<Discounts shop={SHOP} />);
    const rows = await screen.findByRole('region', { name: 'Your discounts' });
    fireEvent.click(within(rows).getByRole('button', { name: 'Popup offer' }));
    const sw = await screen.findByRole('switch', { name: 'Collect WhatsApp number in the popup' });
    return sw.parentElement;
  }

  beforeEach(() => jest.clearAllMocks());

  it('asks the shop’s WhatsApp status and shows what is really sent', async () => {
    const card = await openPopupWith(connected({ orderConfirmation: true, abandonedCart: true }, { orderConfirmation: approved, abandonedCart: approved }));
    expect(apiGet.mock.calls.some(([u]) => u === `/api/whatsapp-cloud/${encodeURIComponent(SHOP)}`)).toBe(true);
    expect(await within(card).findByText(/Those who agree get order confirmations/)).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/nothing is sent automatically/i);
  });

  it('a shop without WhatsApp sending sees the manual line', async () => {
    const card = await openPopupWith({ available: false });
    expect(await within(card).findByText(`${LEAD} You message them yourself from Customers.`)).toBeInTheDocument();
  });
});
