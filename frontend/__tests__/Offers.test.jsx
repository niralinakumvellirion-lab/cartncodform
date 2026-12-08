/**
 * Phase 85 — Upsell offers list (Discounts > Upsell offers): list, create, edit, turn on/off, delete.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Offers, { whereText, tiersText, kindText } from '../app/admin/screens/Offers';
import { TEMPLATES } from '../app/admin/screens/OfferTemplates';

const SHOP = 'test.myshopify.com';

const ALL = {
  id: 'a1', name: 'Store-wide', enabled: true, target: { mode: 'all', products: [] },
  discountType: 'percent', tiers: [{ minQty: 2, percent: 10 }, { minQty: 3, percent: 15 }],
  heading: 'Buy more, save more', layout: 'cards', lastSyncError: '', createdAt: '2026-12-01',
};
const KURTAS = {
  ...ALL, id: 'k1', name: 'Kurtas', enabled: false, createdAt: '2026-12-02',
  target: { mode: 'products', products: [{ id: '11', title: 'Kurta' }, { id: '12', title: 'Kurti' }] },
  lastSyncError: 'Token expired',
};

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockResolvedValue({ offers: [ALL, KURTAS], limits: { maxOffers: 10, maxProducts: 50 } });
});

describe('helpers', () => {
  it('whereText', () => {
    expect(whereText(ALL)).toBe('All products');
    expect(whereText(KURTAS)).toBe('2 products');
    expect(whereText({ target: { mode: 'products', products: [{ id: '1', title: 'Saree' }] } })).toBe('Saree');
  });
  it('tiersText', () => {
    expect(tiersText(ALL)).toBe('Buy 2, 10% off · Buy 3, 15% off');
    expect(tiersText({ discountType: 'amount', tiers: [{ minQty: 2, amount: 200 }] })).toBe('Buy 2, save 200');
    expect(tiersText({ tiers: [] })).toBe('No tiers');
  });
});

describe('list', () => {
  it('shows every offer with where it applies, its state and any sync error', async () => {
    render(<Offers shopDomain={SHOP} />);
    expect(await screen.findByText('Store-wide')).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith(`/api/offers/${SHOP}`);
    expect(screen.getByText('Buy more, save more · All products')).toBeInTheDocument();
    expect(screen.getByText('Buy more, save more · 2 products')).toBeInTheDocument();
    expect(screen.getByText('Shopify sync failed: Token expired')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn off Store-wide' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on Kurtas' })).toBeInTheDocument();
  });

  it('empty: explains and offers to create one', async () => {
    apiGet.mockResolvedValue({ offers: [], limits: { maxOffers: 10 } });
    render(<Offers shopDomain={SHOP} />);
    expect(await screen.findByText('No offers yet')).toBeInTheDocument();
  });

  it('load error: shows it with a retry', async () => {
    apiGet.mockRejectedValueOnce(new Error('Could not load offers'));
    render(<Offers shopDomain={SHOP} />);
    expect(await screen.findByText(/Could not load offers/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Store-wide')).toBeInTheDocument();
  });

  it('at the limit, Create offer is disabled', async () => {
    apiGet.mockResolvedValue({ offers: [ALL], limits: { maxOffers: 1 } });
    render(<Offers shopDomain={SHOP} />);
    await screen.findByText('Store-wide');
    expect(screen.getByRole('button', { name: 'Create offer' })).toBeDisabled();
  });
});

describe('actions', () => {
  it('turn on sends enabled and shows the new state', async () => {
    apiSend.mockResolvedValue({ synced: true, offer: { ...KURTAS, enabled: true } });
    render(<Offers shopDomain={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on Kurtas' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/offers/${SHOP}/k1`, 'PATCH', { enabled: true }));
    expect(await screen.findByRole('button', { name: 'Turn off Kurtas' })).toBeInTheDocument();
  });

  it('a refused change shows the reason', async () => {
    apiSend.mockRejectedValue(new Error('Only one offer can be on for all products, and "Store-wide" is already on. Turn it off first.'));
    render(<Offers shopDomain={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on Kurtas' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('is already on');
  });

  it('delete asks first, then removes the offer', async () => {
    apiSend.mockResolvedValue({ deleted: true });
    render(<Offers shopDomain={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Kurtas' }));
    expect(apiSend).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Delete offer' })).toHaveTextContent('removed from Shopify too');
    fireEvent.click(screen.getByRole('button', { name: 'Delete offer' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/offers/${SHOP}/k1`, 'DELETE', {}));
    await waitFor(() => expect(screen.queryByText('Kurtas')).not.toBeInTheDocument());
  });

  it('cancel keeps the offer', async () => {
    render(<Offers shopDomain={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Kurtas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(apiSend).not.toHaveBeenCalled();
    expect(screen.getByText('Kurtas')).toBeInTheDocument();
  });

  it('Edit and Create offer open the editor; back returns to the list', async () => {
    render(<Offers shopDomain={SHOP} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[1]);
    expect(screen.getByLabelText('Offer name')).toHaveValue('Kurtas');
    fireEvent.click(screen.getByRole('button', { name: '← All upsell offers' }));
    expect(await screen.findByText('Store-wide')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create offer' }));
    // Phase 86: Create offer opens the template gallery first
    fireEvent.click(screen.getByRole('button', { name: 'Use template: Volume discount' }));
    expect(screen.getByLabelText('Offer name')).toHaveValue('Volume discount');
  });

  it('the gallery offers every template, fills the editor, and goes back to the list', async () => {
    render(<Offers shopDomain={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create offer' }));
    for (const t of TEMPLATES) {
      expect(screen.getByRole('button', { name: `Use template: ${t.title}` })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Use template: Buy X, get Y free' }));
    expect(screen.getByLabelText('Offer name')).toHaveValue('Buy 1, get 1 free');
    expect(screen.getByLabelText('Tier 2 buy quantity')).toHaveValue(2);
    expect(screen.getByLabelText('Tier 2 free quantity')).toHaveValue(3);
    fireEvent.click(screen.getByRole('button', { name: '← All upsell offers' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create offer' }));
    fireEvent.click(screen.getByRole('button', { name: '← All upsell offers' }));
    expect(await screen.findByText('Store-wide')).toBeInTheDocument();
  });

  it('free-unit offers read as "Buy 1, get 1 free" in the list', () => {
    expect(tiersText({ discountType: 'free', tiers: [{ minQty: 2, freeQty: 1 }, { minQty: 5, freeQty: 3 }] }))
      .toBe('Buy 1, get 1 free · Buy 2, get 3 free');
    expect(kindText({ discountType: 'free' })).toBe('Buy X, get Y free');
    expect(kindText({ discountType: 'percent' })).toBe('Buy more, save more');
  });
});
