/**
 * "Buy more, save more" offer editor (Phase 85: one of many upsell offers): the on/off switch must be
 * obvious, saving sends the chosen state to the offers API, and an offer can be for picked products.
 * (jsdom + React Testing Library)
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiSend } from '../../../lib/api';
import QuantityTiers, { productsFromPick } from '../app/admin/screens/QuantityTiers';

const SHOP = 'test.myshopify.com';

function offerOf(over = {}) {
  return {
    id: 'o1', name: 'Main offer', target: { mode: 'all', products: [] },
    enabled: false, heading: 'Buy more, save more', accentColor: '#4F46E5', layout: 'cards',
    tiers: [{ minQty: 2, percent: 10, badge: '' }],
    ...over,
  };
}

function renderTiers(enabled, over = {}) {
  const onSaved = jest.fn();
  const onBack = jest.fn();
  const offer = over === null ? null : offerOf({ enabled, ...over });
  render(<QuantityTiers shopDomain={SHOP} onSaved={onSaved} onBack={onBack} offer={offer} />);
  return { onSaved, onBack };
}

const sw = () => screen.getByRole('switch', { name: 'Enable quantity tiers' });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save and sync to Shopify' }));

beforeEach(() => {
  jest.clearAllMocks();
  delete window.shopify;
});

describe('on/off switch', () => {
  it('shows the word Off beside the switch and a warning that shoppers see nothing', () => {
    renderTiers(false);
    expect(sw()).toHaveAttribute('aria-checked', 'false');
    expect(sw().previousElementSibling).toHaveTextContent('Off');
    expect(screen.getByRole('status')).toHaveTextContent('do not see the discount cards');
  });

  it('shows On and no warning when it is on', () => {
    renderTiers(true);
    expect(sw()).toHaveAttribute('aria-checked', 'true');
    expect(sw().previousElementSibling).toHaveTextContent('On');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('turning it on swaps the word and removes the warning', () => {
    renderTiers(false);
    fireEvent.click(sw());
    expect(sw().previousElementSibling).toHaveTextContent('On');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('is a plain button, so it never submits a form', () => {
    renderTiers(false);
    expect(sw()).toHaveAttribute('type', 'button');
  });
});

describe('saving', () => {
  it('an existing offer is updated: enabled: true after switching on, and shows Synced', async () => {
    apiSend.mockResolvedValue({ synced: true, offer: offerOf({ enabled: true }) });
    const { onSaved } = renderTiers(false);
    fireEvent.click(sw());
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    const [url, method, body] = apiSend.mock.calls[0];
    expect(url).toBe(`/api/offers/${SHOP}/o1`);
    expect(method).toBe('PATCH');
    expect(body.enabled).toBe(true);
    expect(body.name).toBe('Main offer');
    expect(body.target).toEqual({ mode: 'all' });
    expect(await screen.findByText('✓ Synced to Shopify')).toBeInTheDocument();
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1', enabled: true }));
  });

  it('a new offer is created', async () => {
    apiSend.mockResolvedValue({ synced: true, offer: offerOf() });
    renderTiers(false, null);
    expect(screen.getByLabelText('Offer name')).toHaveValue('Buy more, save more');
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    expect(apiSend.mock.calls[0].slice(0, 2)).toEqual([`/api/offers/${SHOP}`, 'POST']);
  });

  it('shows the reason when the Shopify sync fails', async () => {
    apiSend.mockResolvedValue({ synced: false, syncError: 'Token expired', offer: offerOf() });
    renderTiers(true);
    save();
    expect(await screen.findByText(/Shopify sync failed: Token expired/)).toBeInTheDocument();
  });

  it('shows the server\'s reason when the save is refused', async () => {
    apiSend.mockRejectedValue(new Error('"Kurta" is already in the offer "Kurtas". A product can be in one offer that is on.'));
    renderTiers(true);
    save();
    expect(await screen.findByText(/already in the offer "Kurtas"/)).toBeInTheDocument();
  });

  it('a name is required', async () => {
    renderTiers(true);
    fireEvent.change(screen.getByLabelText('Offer name'), { target: { value: '  ' } });
    save();
    expect(await screen.findByText('Give the offer a name')).toBeInTheDocument();
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('the back link returns to the list', () => {
    const { onBack } = renderTiers(true);
    fireEvent.click(screen.getByRole('button', { name: '← All upsell offers' }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('where it applies', () => {
  it('picked products with none picked → error, no save', async () => {
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Picked products'));
    save();
    expect(await screen.findByText('Pick at least one product')).toBeInTheDocument();
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('products come from Shopify\'s picker and are saved with the offer', async () => {
    window.shopify = {
      resourcePicker: jest.fn().mockResolvedValue([
        { id: 'gid://shopify/Product/11', title: 'Kurta', images: [{ originalSrc: 'https://cdn.shopify.com/k.jpg' }] },
        { id: 'gid://shopify/Product/12', title: 'Dupatta', images: [] },
      ]),
    };
    apiSend.mockResolvedValue({ synced: true, offer: offerOf() });
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Picked products'));
    fireEvent.click(screen.getByRole('button', { name: 'Pick products' }));
    expect(await screen.findByText('Kurta')).toBeInTheDocument();
    expect(window.shopify.resourcePicker).toHaveBeenCalledWith(expect.objectContaining({ type: 'product', multiple: 50 }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Dupatta' }));
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    expect(apiSend.mock.calls[0][2].target).toEqual({
      mode: 'products', products: [{ id: '11', title: 'Kurta', image: 'https://cdn.shopify.com/k.jpg' }],
    });
  });

  it('a saved picked-products offer shows its products and keeps them selected in the picker', async () => {
    window.shopify = { resourcePicker: jest.fn().mockResolvedValue(undefined) };
    renderTiers(true, { target: { mode: 'products', products: [{ id: '11', title: 'Kurta', image: '' }] } });
    expect(screen.getByLabelText('Picked products')).toBeChecked();
    expect(screen.getByText('Kurta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change products' }));
    await waitFor(() => expect(window.shopify.resourcePicker).toHaveBeenCalled());
    expect(window.shopify.resourcePicker.mock.calls[0][0].selectionIds).toEqual([{ id: 'gid://shopify/Product/11' }]);
    // Closing the picker without choosing keeps the list
    expect(screen.getByText('Kurta')).toBeInTheDocument();
  });

  it('outside Shopify admin the picker explains itself', () => {
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Picked products'));
    fireEvent.click(screen.getByRole('button', { name: 'Pick products' }));
    return screen.findByText('The product picker opens inside Shopify admin only.');
  });
});

describe('productsFromPick', () => {
  it('numeric ids, no duplicates, https images only, capped at 50', () => {
    expect(productsFromPick([
      { id: 'gid://shopify/Product/1', title: 'A', images: [{ url: 'http://x/a.jpg' }] },
      { id: 'gid://shopify/Product/1', title: 'A again' },
      { id: 'bad' },
    ])).toEqual([{ id: '1', title: 'A', image: '' }]);
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `gid://shopify/Product/${i + 1}`, title: '' }));
    expect(productsFromPick(many)).toHaveLength(50);
    expect(productsFromPick(null)).toEqual([]);
  });
});

describe('Buy X, get Y free (Phase 86)', () => {
  it('a template without an id is saved as a new offer with its free units', async () => {
    apiSend.mockResolvedValue({ synced: true, offer: offerOf() });
    render(
      <QuantityTiers
        shopDomain={SHOP} onSaved={jest.fn()} onBack={jest.fn()}
        offer={{ name: 'Buy 1, get 1 free', discountType: 'free', tiers: [{ minQty: 2, freeQty: 1, percent: 0, badge: '' }] }}
      />
    );
    expect(screen.getByLabelText('Tier 1 buy quantity')).toHaveValue(1);
    expect(screen.getByLabelText('Tier 1 free quantity')).toHaveValue(1);
    // Buy 2, get 3 free → 5 units in all
    fireEvent.change(screen.getByLabelText('Tier 1 free quantity'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Tier 1 buy quantity'), { target: { value: '2' } });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    const [url, method, body] = apiSend.mock.calls[0];
    expect([url, method]).toEqual([`/api/offers/${SHOP}`, 'POST']);
    expect(body.discountType).toBe('free');
    expect(body.tiers[0]).toMatchObject({ minQty: 5, freeQty: 3 });
    expect(body.tiers[0]).not.toHaveProperty('percent');
  });

  it('the editor heading is the offer name and follows it while typing', () => {
    renderTiers(false);
    expect(screen.getByText('Main offer', { selector: 'p' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Offer name'), { target: { value: 'Diwali BOGO' } });
    expect(screen.getByText('Diwali BOGO', { selector: 'p' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Offer name'), { target: { value: '  ' } });
    expect(screen.getByText('Upsell offer', { selector: 'p' })).toBeInTheDocument();
  });

  it('switching an offer to free units fills in Buy 1 get 1', () => {
    renderTiers(false);
    fireEvent.click(screen.getByLabelText('Buy X, get Y free'));
    expect(screen.getByLabelText('Tier 1 buy quantity')).toHaveValue(1);
    expect(screen.getByLabelText('Tier 1 free quantity')).toHaveValue(1);
  });
});
