/**
 * Phase 31 — real money in the admin uses the store's currency; WhatsApp is labelled as sent by the seller.
 */
import fs from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import { money, currencySymbol, CurrencyContext, useMoney } from '../app/admin/components/money';
import { money as cardMoney } from '../app/admin/dashboard/MoneyCard';
import { formatMoney } from '../app/admin/screens/BackInStock';

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('money()', () => {
  it('formats INR the Indian way and other currencies by their own symbol', () => {
    expect(money(48250, 'INR')).toBe('₹48,250');
    expect(money(19.99, 'USD')).toBe('$19.99');
    expect(money(1200, 'EUR')).toBe('€1,200');
  });
  it('unknown currency → INR (the app default)', () => {
    expect(money(1499, null)).toBe('₹1,499');
    expect(money(1499, 'rupees')).toBe('₹1,499');
  });
  it('symbol alone for labels', () => {
    expect(currencySymbol('USD')).toBe('$');
    expect(currencySymbol(null)).toBe('₹');
  });
  it('the dashboard money card and Back in stock use the same helper', () => {
    expect(cardMoney(19.5, 'USD')).toBe('$19.50');
    expect(formatMoney(2598)).toBe('₹2,598');
    expect(formatMoney(2598, 'USD')).toBe('$2,598');
  });
});

describe('useMoney()', () => {
  function Price({ n }) {
    const fmt = useMoney();
    return <span>{fmt(n)}</span>;
  }
  it('uses the currency PlanGate provides', () => {
    render(<CurrencyContext.Provider value="USD"><Price n={25} /></CurrencyContext.Provider>);
    expect(screen.getByText('$25')).toBeInTheDocument();
  });
  it('falls back to INR before the currency is known', () => {
    render(<Price n={999} />);
    expect(screen.getByText('₹999')).toBeInTheDocument();
  });
});

describe('screens showing real money', () => {
  const SCREENS = ['CodOrders', 'Customers', 'Messages', 'Profile'];
  it.each(SCREENS)('%s has no hard-coded ₹', (name) => {
    expect(read(`app/admin/screens/${name}.jsx`)).not.toMatch(/₹/);
  });
  // the dashboard: its money cards, and the shop's figures that were on the Insights page (phase 116)
  const DASHBOARD = fs.readdirSync(path.join(__dirname, '..', 'app/admin/dashboard')).filter((f) => /\.jsx?$/.test(f));
  it.each(DASHBOARD)('dashboard/%s has no hard-coded ₹', (file) => {
    expect(read(`app/admin/dashboard/${file}`)).not.toMatch(/₹/);
  });
  it('Back in stock keeps ₹ only in its example hint', () => {
    const lines = read('app/admin/screens/BackInStock.jsx').split(/\r?\n/).filter((l) => l.includes('₹'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/e\.g\. ₹1,499/);
  });
  it('PlanGate shares the currency from the usage call', () => {
    const src = read('app/admin/components/PlanGate.js');
    expect(src).toMatch(/CurrencyContext\.Provider value=\{currency\}/);
    expect(src).toMatch(/setCurrency\(u\.currency\)/);
  });
});

describe('WhatsApp is labelled as sent by the seller', () => {
  it('dashboard card, channel panel and Messages filter say "you send"', () => {
    expect(read('app/admin/dashboard/DashboardScreen.jsx')).toMatch(/label="WhatsApp · you send"/);
    expect(read('app/admin/dashboard/ChannelCards.jsx')).toMatch(/whatsapp: 'WhatsApp \(you send\)'/);
    expect(read('app/admin/screens/Messages.jsx')).toMatch(/label: 'WhatsApp \(you send\)'/);
  });
});

describe('Prepaid offer uses the store currency (phase 53)', () => {
  const { apiGet } = require('../../../lib/api');
  const PrepaidOffer = require('../app/admin/screens/PrepaidOffer').default;
  const { fireEvent } = require('@testing-library/react');
  const SETTINGS = { enabled: true, discountType: 'percent', value: 5, maxDiscount: 100, minOrder: 0, heading: 'Pay online and save', buttonText: 'Pay online', accentColor: '#4F46E5' };
  it('a $ store sees $ in the labels, the preview, the numbers and the explanation — no ₹', async () => {
    apiGet.mockResolvedValue({ settings: SETTINGS, stats: { prepaidRevenue: 120, discountGiven: 6 }, allowed: true, planName: 'Starter' });
    const { container } = render(<CurrencyContext.Provider value="USD"><PrepaidOffer shop="usd.myshopify.com" /></CurrencyContext.Provider>);
    await screen.findByText('Prepaid orders');
    expect(screen.getByLabelText('Maximum discount ($, 0 = no limit)')).toBeInTheDocument();
    expect(screen.getByLabelText('Minimum order ($, 0 = every order)')).toBeInTheDocument();
    expect(screen.getByTestId('preview-offer')).toHaveTextContent('Save $49.95');
    expect(screen.getByTestId('preview-explain')).toHaveTextContent('5% of $999 = $49.95 off.');
    fireEvent.click(screen.getByText(/Fixed amount \(\$\)/));
    expect(screen.getByLabelText('Discount ($)')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/₹/);
  });
  it('the prepaid screens have no hard-coded ₹ (only the "not known yet" fallback)', () => {
    for (const f of ['PrepaidOffer', 'PrepaidPreview', 'PrepaidButtonDesign', 'PrepaidLocked', 'PrepaidTour']) {
      const lines = read(`app/admin/screens/${f}.jsx`).split(/\r?\n/).filter((l) => l.includes('₹') && !/^\s*\/\//.test(l));
      const allowed = lines.filter((l) => /createContext\('₹'\)|return `₹\$\{Math\.round|until known/.test(l));
      expect(lines).toEqual(allowed);
    }
  });
});
