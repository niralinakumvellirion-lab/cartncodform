/**
 * "Buy more, save more" offer editor (Phase 85: one of many upsell offers): the on/off switch must be
 * obvious, saving sends the chosen state to the offers API, and an offer can be for picked products.
 * (jsdom + React Testing Library)
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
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
// Phase 81: Save sits in the Unsaved changes bar, shown once something changed (always for a new offer).
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
// Phase 191: the settings are one line each; pressing the name opens its fields.
const openRow = (name) => fireEvent.click(screen.getByRole('button', { name }));
const rename = (v = 'Renamed') => fireEvent.change(screen.getByLabelText('Offer name'), { target: { value: v } });

beforeEach(() => {
  jest.clearAllMocks();
  delete window.shopify;
});

// Phase 81 (merged in phase 86): one switch on the right; settings only when on; the Unsaved changes bar saves.
describe('on/off switch', () => {
  it('off: the name and products stay, the settings are hidden, no warning box and no bar', () => {
    renderTiers(false);
    expect(sw()).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Off: shoppers do not see this offer. Turn on to set it up.')).toBeInTheDocument();
    expect(screen.getByLabelText('Offer name')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Discount tiers' })).not.toBeInTheDocument();
    expect(screen.queryByText(/do not see the discount cards/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('tiers-savebar')).not.toBeInTheDocument();
  });

  it('on: the settings show', () => {
    renderTiers(true);
    expect(sw()).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('table', { name: 'Discount tiers' })).toBeInTheDocument();
  });

  it('turning it on shows the settings and the Unsaved changes bar', () => {
    renderTiers(false);
    fireEvent.click(sw());
    expect(screen.getByRole('table', { name: 'Discount tiers' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('Discard puts a saved offer back as saved', () => {
    renderTiers(false);
    fireEvent.click(sw());
    rename();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(sw()).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText('Offer name')).toHaveValue('Main offer');
    expect(screen.queryByTestId('tiers-savebar')).not.toBeInTheDocument();
  });

  it('a new offer starts on, can be saved straight away, and Back goes to the list', () => {
    const { onBack } = renderTiers(false, null);
    expect(sw()).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Discard' })).not.toBeInTheDocument(); // nothing saved to go back to
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalled();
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
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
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
    rename();
    save();
    expect(await screen.findByText(/Shopify sync failed: Token expired/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync again' })).toBeInTheDocument();
  });

  it('shows the server\'s reason when the save is refused', async () => {
    apiSend.mockRejectedValue(new Error('"Kurta" is already in the offer "Kurtas". A product can be in one offer that is on.'));
    renderTiers(true);
    rename();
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

  it('Back returns to the list', () => {
    const { onBack } = renderTiers(true);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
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
    openRow('Products');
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
    openRow('Products');
    expect(screen.getByLabelText('Picked products')).toBeChecked();
    expect(within(screen.getByLabelText('Products in this offer')).getByText('Kurta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change products' }));
    await waitFor(() => expect(window.shopify.resourcePicker).toHaveBeenCalled());
    expect(window.shopify.resourcePicker.mock.calls[0][0].selectionIds).toEqual([{ id: 'gid://shopify/Product/11' }]);
    // Closing the picker without choosing keeps the list
    expect(within(screen.getByLabelText('Products in this offer')).getByText('Kurta')).toBeInTheDocument();
  });

  it('outside Shopify admin the picker explains itself', () => {
    renderTiers(true);
    openRow('Products');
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

  it('the page keeps its own title; the offer name stands once, in its field (phase 191)', () => {
    renderTiers(false);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Discounts']);
    fireEvent.change(screen.getByLabelText('Offer name'), { target: { value: 'Diwali BOGO' } });
    expect(screen.getByLabelText('Offer name')).toHaveValue('Diwali BOGO');
    expect(screen.queryByText('Main offer')).not.toBeInTheDocument();
  });

  it('switching an offer to free units fills in Buy 1 get 1', () => {
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Buy X, get Y free'));
    expect(screen.getByLabelText('Tier 1 buy quantity')).toHaveValue(1);
    expect(screen.getByLabelText('Tier 1 free quantity')).toHaveValue(1);
  });
});

// Phase 87: the free item can be any product or picked products (the shopper picks it in the cart),
// and turning an offer on opens the theme editor prompt with the app embed already on.
describe('Buy X, pick Y free (Phase 87)', () => {
  it('"Any product in my store" saves a bxgy offer with buy/free counts as typed', async () => {
    apiSend.mockResolvedValue({ offer: { id: 'o1' }, synced: true });
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Buy X, get Y free'));
    fireEvent.click(screen.getByLabelText('Any product in my store'));
    expect(screen.getByLabelText('Tier 1 buy quantity')).toHaveValue(1);
    fireEvent.change(screen.getByLabelText('Tier 1 buy quantity'), { target: { value: '2' } });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    const body = apiSend.mock.calls[0][2];
    expect(body.discountType).toBe('bxgy');
    expect(body.tiers[0]).toMatchObject({ minQty: 2, freeQty: 1 });
    expect(body.freeItems).toEqual({ mode: 'any' });
  });

  it('"Products I choose" needs a free product before saving', () => {
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Buy X, get Y free'));
    fireEvent.click(screen.getByLabelText('Products I choose'));
    save();
    expect(screen.getByText('Pick at least one free product')).toBeInTheDocument();
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('turning the offer on and saving shows the theme editor prompt', async () => {
    apiSend.mockResolvedValue({ offer: { id: 'o1' }, synced: true });
    renderTiers(false);
    fireEvent.click(sw());
    save();
    const overlay = await screen.findByTestId('embed-overlay');
    expect(overlay).toHaveTextContent('Press Save');
    expect(screen.getByRole('link', { name: 'Open theme editor' })).toHaveAttribute('href', expect.stringContaining('/admin/themes/current/editor'));
    fireEvent.click(screen.getByRole('button', { name: 'I saved it' }));
    expect(screen.queryByTestId('embed-overlay')).not.toBeInTheDocument();
  });
});

describe('progress bar colour (Phase 87)', () => {
  it('a pick-free offer saves the chosen colour', async () => {
    apiSend.mockResolvedValue({ offer: { id: 'o1' }, synced: true });
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Buy X, get Y free'));
    fireEvent.click(screen.getByLabelText('Any product in my store'));
    fireEvent.click(screen.getByLabelText('Choose my own colours'));
    fireEvent.change(screen.getByLabelText('Progress bar colour'), { target: { value: '#dc2626' } });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    expect(apiSend.mock.calls[0][2].progressColor).toBe('#dc2626');
    expect(apiSend.mock.calls[0][2].colorMode).toBe('custom');
  });
});

describe('theme colours and own button (Phase 89)', () => {
  it('a new offer follows the store colours and shows only the box, and the preview shows its button', async () => {
    apiSend.mockResolvedValue({ offer: { id: 'o1' }, synced: true });
    renderTiers(true);
    expect(screen.getByLabelText("Match my store's colours")).toBeChecked();
    expect(screen.queryByLabelText('Accent colour picker')).not.toBeInTheDocument();
    expect(screen.getByTestId('preview-cta')).toHaveTextContent('Add to cart');
    fireEvent.change(screen.getByLabelText('Section heading'), { target: { value: 'Buy more, get free' } });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    expect(apiSend.mock.calls[0][2]).toMatchObject({ colorMode: 'theme', ownButton: true });
  });

  it('turning the own button off hides it in the preview and saves false', async () => {
    apiSend.mockResolvedValue({ offer: { id: 'o1' }, synced: true });
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Show only this box on the product page'));
    expect(screen.queryByTestId('preview-cta')).not.toBeInTheDocument();
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    expect(apiSend.mock.calls[0][2].ownButton).toBe(false);
  });

  it('a Buy X get Y offer shows the cart progress bar in the preview', () => {
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Buy X, get Y free'));
    fireEvent.click(screen.getByLabelText('Any product in my store'));
    fireEvent.click(screen.getByRole('button', { name: 'Cart' })); // the preview's other place
    expect(screen.getByTestId('cart-progress-preview')).toHaveTextContent(/Buy \d/);
  });
});

describe('cart progress bar templates (Phase 89b)', () => {
  it('the seller picks a template, the preview follows and it is saved', async () => {
    apiSend.mockResolvedValue({ offer: { id: 'o1' }, synced: true });
    renderTiers(true);
    fireEvent.click(screen.getByLabelText('Buy X, get Y free'));
    fireEvent.click(screen.getByLabelText('Any product in my store'));
    fireEvent.click(screen.getByLabelText('Progress template Card with message'));
    expect(screen.getByTestId('cart-progress-preview')).toHaveTextContent(/more to unlock|Unlocked/);
    fireEvent.click(screen.getByLabelText('Progress template Simple bar'));
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    expect(apiSend.mock.calls[0][2].progressStyle).toBe('bar');
  });
});

// Phase 167: the seller chooses who gets the discount.
describe('who gets the discount', () => {
  const every = () => screen.getByRole('radio', { name: 'Every shopper' });
  const popup = () => screen.getByRole('radio', { name: 'Shoppers who fill in the popup' });
  const show = (offer, popupAsks) => render(
    <QuantityTiers shopDomain={SHOP} onSaved={jest.fn()} onBack={jest.fn()} offer={offer} popupAsks={popupAsks} />
  );
  const openWho = () => openRow('Who gets it');
  const fresh = { name: 'Buy more', tiers: [{ minQty: 2, percent: 10, badge: '' }] };

  it('a new offer is for every shopper and is saved that way', async () => {
    show(fresh, true);
    openWho();
    expect(every()).toBeChecked();
    expect(screen.queryAllByTestId('lock-pill')).toHaveLength(0);
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    expect(apiSend.mock.calls[0][2].needsDetails).toBe(false);
  });

  it('popup shoppers only: saved, the preview shows the unlock button and the full price', async () => {
    show(offerOf({ enabled: true, needsDetails: false }), true);
    openWho();
    expect(screen.getByTestId('preview-cta')).toHaveTextContent('₹1,798.20');
    fireEvent.click(popup());
    expect(screen.getByTestId('lock-pill')).toHaveTextContent('Unlock your discount');
    expect(screen.getByTestId('preview-cta')).toHaveTextContent('₹1,998');
    expect(screen.queryByRole('link', { name: 'Choose a popup' })).not.toBeInTheDocument();
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    expect(apiSend.mock.calls[0][2].needsDetails).toBe(true);
  });

  it('a popup that asks for nothing can not lock the offer: says so and links to the popup page', () => {
    show(offerOf({ enabled: true, needsDetails: true }), false);
    openWho();
    expect(popup()).toBeChecked();
    expect(screen.getByRole('link', { name: 'Choose a popup' })).toHaveAttribute('href', '/admin/popup');
    expect(screen.queryAllByTestId('lock-pill')).toHaveLength(0);
  });

  it('an offer older than the choice shows what it does today', () => {
    const { unmount } = show(offerOf({ enabled: true, needsDetails: null }), true);
    openWho();
    expect(popup()).toBeChecked();
    expect(screen.queryByTestId('tiers-savebar')).not.toBeInTheDocument();
    unmount();
    show(offerOf({ enabled: true, needsDetails: null }), false);
    openWho();
    expect(every()).toBeChecked();
  });

  it('Discard puts the choice back', () => {
    show(offerOf({ enabled: true, needsDetails: true }), true);
    openWho();
    fireEvent.click(every());
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(popup()).toBeChecked();
  });
});
