/**
 * Landing page: "See what every shopper looked at and did" section.
 * The copy must match what the admin really shows, and must not promise screen recordings.
 */
import { render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import ShopperInsights, { TIMELINE, POINTS } from '../app/components/landing/ShopperInsights';
import SellerSide from '../app/components/landing/SellerSide';

const customerDetailSrc = fs.readFileSync(
  path.join(__dirname, '../app/admin/screens/CustomerDetail.jsx'),
  'utf8',
);

describe('ShopperInsights section', () => {
  it('shows the headline, the four points and the example shopper', () => {
    render(<ShopperInsights />);
    expect(screen.getByRole('heading', { level: 2, name: 'See what every shopper looked at and did' })).toBeInTheDocument();
    POINTS.forEach((p) => expect(screen.getByText(p)).toBeInTheDocument());
    expect(screen.getByText('Priya S.')).toBeInTheDocument();
    expect(screen.getByText('What she wants')).toBeInTheDocument();
    expect(screen.getByText('Viewed 4 times')).toBeInTheDocument();
  });

  it('uses only event and status names that the admin customer timeline really shows', () => {
    TIMELINE.forEach((e) => {
      expect(customerDetailSrc).toContain(`'${e.what}'`);
    });
  });

  it('says it records events, not screens, and never promises a recording', () => {
    const { container } = render(<ShopperInsights />);
    const text = container.textContent;
    expect(text).toContain('It does not record screens.');
    expect(text).not.toMatch(/\bwatch\b|replay|session recording|screen recording/i);
  });

  it('marks the numbers as an example', () => {
    render(<ShopperInsights />);
    expect(screen.getByText(/^Example shopper\./)).toBeInTheDocument();
    expect(screen.getByText('Add-to-cart rate')).toBeInTheDocument();
  });

  it('sits between the admin overview and the store types on the page', () => {
    const { container } = render(<SellerSide />);
    const headings = [...container.querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings).toEqual([
      'Everything switches on from your Shopify admin',
      'See what every shopper looked at and did',
      'Made for the stores Indian shoppers love',
    ]);
  });
});
