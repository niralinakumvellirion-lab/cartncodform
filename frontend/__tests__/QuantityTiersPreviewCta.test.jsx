/**
 * Phase 93: the live preview's Add to cart total follows the row the seller clicks in the List layout.
 * Phase 93d: a "same product free" offer shows a banner (no button), its cart circles say "Buy 2"
 * with "Get 1 free" under them, and tier subtitles fill in as "Buy 2 get 1 free".
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { TierPreview, boughtCount, cartSteps } from '../app/admin/screens/QuantityTiersPreview';
import { withAutoSubtitles } from '../app/admin/screens/QuantityTiers';

const tiers = [
  { minQty: 3, freeQty: 1, badge: '', subtitle: 'Pay for 2, get 1 Free' },
  { minQty: 5, freeQty: 2, badge: 'Best value', subtitle: 'Pay for 3, get 2 Free' },
];
const freeConfig = { quantityTiers: { layout: 'rows', discountType: 'free', ownButton: true, heading: 'Buy more, get more free', tiers } };
const pctConfig = {
  quantityTiers: {
    layout: 'rows', discountType: 'percent', ownButton: true, heading: 'Buy more, save more',
    tiers: [{ minQty: 2, percent: 10, badge: '', subtitle: 'Two pack' }, { minQty: 3, percent: 20, badge: '', subtitle: 'Three pack' }],
  },
};

describe('live preview', () => {
  it('button total is the selected row total', () => {
    render(<TierPreview config={pctConfig} price={1000} currencySymbol="₹" />);
    expect(screen.getByTestId('preview-cta').textContent).toContain('1,800');
    fireEvent.click(screen.getByText('Three pack'));
    expect(screen.getByTestId('preview-cta').textContent).toContain('2,400');
  });

  it('free offers keep the layout, view only, with no button', () => {
    render(<TierPreview config={freeConfig} price={999} currencySymbol="₹" />);
    expect(screen.queryByTestId('offer-banner')).toBeNull();
    const opts = screen.getByTestId('tier-options');
    expect(opts.style.pointerEvents).toBe('none');
    expect(opts.querySelector('[aria-pressed="true"]')).toBeNull();
    expect(screen.queryByTestId('row-radio')).toBeNull();
    expect(screen.queryByTestId('preview-cta')).toBeNull();
  });

  it('cart circles say Buy N with Get N free under them', () => {
    render(<TierPreview config={freeConfig} price={999} currencySymbol="₹" />);
    const bar = screen.getByTestId('cart-progress-preview');
    expect(bar.textContent).toContain('Buy 1');
    expect(bar.textContent).toContain('No discount');
    expect(bar.textContent).toContain('Buy 2');
    expect(bar.textContent).toContain('Get 1 free');
    expect(bar.textContent).toContain('Buy 3');
    expect(bar.textContent).toContain('Get 2 free');
    expect(bar.textContent).not.toContain('items');
  });

  it('steps and bought count leave out the free items', () => {
    expect(cartSteps(tiers, true).map((s) => s.q)).toEqual([1, 2, 3]);
    expect(boughtCount(tiers, 2, true)).toBe(2);
    expect(boughtCount(tiers, 3, true)).toBe(2);
    expect(boughtCount(tiers, 4, true)).toBe(3);
    expect(boughtCount(tiers, 5, true)).toBe(3);
  });

  it('subtitles fill in, but a seller’s own words stay', () => {
    const out = withAutoSubtitles([...tiers, { minQty: 8, freeQty: 3, subtitle: '' }, { minQty: 9, freeQty: 4, subtitle: 'Family pack' }], 'free');
    expect(out.map((t) => t.subtitle)).toEqual(['Buy 2 get 1 free', 'Buy 3 get 2 free', 'Buy 5 get 3 free', 'Family pack']);
    expect(withAutoSubtitles(tiers, 'percent')).toBe(tiers);
  });
});
