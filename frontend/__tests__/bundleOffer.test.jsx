/**
 * Phase 96 — "Buy N for a set price" offers in the admin: editor, cart progress preview, offer list.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiSend } from '../../../lib/api';
import QuantityTiers from '../app/admin/screens/QuantityTiers';
import { CartProgressPreview, cartSteps, progressMessage, bundleTotal, offLabel } from '../app/admin/screens/QuantityTiersPreview';
import { kindText, tiersText } from '../app/admin/screens/Offers';
import { TEMPLATES } from '../app/admin/screens/OfferTemplates';

const SHOP = 'test.myshopify.com';
const TIERS = [{ minQty: 2, price: 999 }, { minQty: 3, price: 1399 }];

beforeEach(() => jest.clearAllMocks());

function renderEditor(over = {}) {
  const offer = {
    id: 'o1', name: 'Mix', target: { mode: 'all', products: [] }, enabled: true, heading: 'Mix & match',
    accentColor: '#4F46E5', layout: 'cards', tiers: [{ minQty: 2, percent: 10, badge: '' }], ...over,
  };
  render(<QuantityTiers shopDomain={SHOP} onSaved={jest.fn()} onBack={jest.fn()} offer={offer} />);
}

test('choosing "Buy N for a set price" shows a Set price column, no extra rewards, and saves prices', async () => {
  apiSend.mockResolvedValue({ synced: true, offer: {} });
  renderEditor();
  fireEvent.click(screen.getByLabelText('Buy N for a set price'));
  expect(screen.getByRole('columnheader', { name: 'Set price' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Extra rewards')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Tier 1 set price'), { target: { value: '899' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  const body = apiSend.mock.calls[0][2];
  expect(body.discountType).toBe('bundle');
  expect(body.tiers[0]).toMatchObject({ minQty: 2, price: 899 });
  expect(body.progressStyle).toBe('circles');
});

test('prices must go up row by row', () => {
  renderEditor({ discountType: 'bundle', tiers: [{ minQty: 2, price: 999 }, { minQty: 3, price: 800 }] });
  fireEvent.change(screen.getByLabelText('Offer name'), { target: { value: 'Mix 2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText('More items must cost more: set prices go up row by row')).toBeInTheDocument();
  expect(apiSend).not.toHaveBeenCalled();
});

test('cart preview: circles say Buy N with the price under them', () => {
  expect(cartSteps(TIERS, false, '₹')).toEqual([
    { q: 1, label: 'No discount' }, { q: 2, label: '₹999' }, { q: 3, label: '₹1,399' },
  ]);
  expect(progressMessage(TIERS, 1, false, '₹')).toBe('Add 1 more to get 2 for ₹999');
  expect(progressMessage(TIERS, 3, false, '₹')).toBe('Unlocked: 3 for ₹1,399');
  render(<CartProgressPreview tiers={TIERS} color="#16A34A" bundleSym="₹" />);
  expect(screen.getByText('₹1,399')).toBeInTheDocument();
  expect(screen.getByText('Buy 2')).toBeInTheDocument();
});

test('preview prices, offer list text and the template', () => {
  expect(bundleTotal(600, 2, TIERS[0], 'bundle')).toBe(999);
  expect(bundleTotal(400, 2, TIERS[0], 'bundle')).toBe(800);
  expect(offLabel(TIERS[1], 'bundle', '₹', false)).toBe('for ₹1,399');
  const offer = { discountType: 'bundle', tiers: TIERS };
  expect(kindText(offer)).toBe('Buy N for a set price');
  expect(tiersText(offer)).toBe('Any 2 for 999 · Any 3 for 1399');
  expect(TEMPLATES.find((t) => t.key === 'bundle').offer.discountType).toBe('bundle');
});
