/**
 * Phase 93: the live preview's Add to cart total follows the row the seller clicks in the List layout,
 * and a "same product free" offer's cart circles count items (3 items), like the box.
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { TierPreview } from '../app/admin/screens/QuantityTiersPreview';

const config = {
  quantityTiers: {
    layout: 'rows', discountType: 'free', ownButton: true, heading: 'Buy more, get more free',
    tiers: [
      { minQty: 3, freeQty: 1, badge: '', subtitle: 'Pay for 2, get 1 Free' },
      { minQty: 5, freeQty: 2, badge: 'Best value', subtitle: 'Pay for 3, get 2 Free' },
    ],
  },
};

describe('live preview button and cart circles', () => {
  it('button total is the selected row total', () => {
    render(<TierPreview config={config} price={999} currencySymbol="₹" />);
    expect(screen.getByTestId('preview-cta').textContent).toContain('1,998');
    fireEvent.click(screen.getByText('Pay for 3, get 2 Free'));
    expect(screen.getByTestId('preview-cta').textContent).toContain('2,997');
  });

  it('same-product circles say items, not Buy', () => {
    render(<TierPreview config={config} price={999} currencySymbol="₹" />);
    const bar = screen.getByTestId('cart-progress-preview');
    expect(bar.textContent).toContain('1 item');
    expect(bar.textContent).toContain('3 items');
    expect(bar.textContent).toContain('5 items');
    expect(bar.textContent).not.toContain('Buy 5');
    // Phase 93c: the words under the steps match the box ("Buy 2 get 1").
    expect(bar.textContent).toContain('Buy 2 get 1');
    expect(bar.textContent).toContain('Buy 3 get 2');
  });
});
