/**
 * Quantity tiers section of the Discounts screen: the on/off switch must be obvious,
 * and saving must send the chosen state (jsdom + React Testing Library).
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiSend } from '../../../lib/api';
import QuantityTiers from '../app/admin/screens/QuantityTiers';

const SHOP = 'test.myshopify.com';

function renderTiers(enabled) {
  const onSaveComplete = jest.fn();
  render(
    <QuantityTiers
      shopDomain={SHOP}
      onSaveComplete={onSaveComplete}
      config={{ quantityTiers: { enabled, heading: 'Buy more, save more', accentColor: '#4F46E5', layout: 'cards', tiers: [{ minQty: 2, percent: 10, badge: '' }] } }}
    />
  );
  return { onSaveComplete };
}

const sw = () => screen.getByRole('switch', { name: 'Enable quantity tiers' });

beforeEach(() => jest.clearAllMocks());

// Phase 81: one switch on the right (like Birthday gift); settings only when on; the Unsaved changes bar saves.
describe('on/off switch', () => {
  it('off: only the title row and its switch, no settings and no warning box', () => {
    renderTiers(false);
    expect(sw()).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Turn on to give a bigger discount when shoppers buy more of a product.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Discount tiers' })).not.toBeInTheDocument();
    expect(screen.queryByText(/do not see the discount cards/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('tiers-savebar')).not.toBeInTheDocument();
  });

  it('on: the settings show and there is no On/Off word beside the switch', () => {
    renderTiers(true);
    expect(sw()).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('table', { name: 'Discount tiers' })).toBeInTheDocument();
    expect(sw().previousElementSibling).not.toHaveTextContent(/^(On|Off)$/);
  });

  it('turning it on shows the settings and the Unsaved changes bar', () => {
    renderTiers(false);
    fireEvent.click(sw());
    expect(screen.getByRole('table', { name: 'Discount tiers' })).toBeInTheDocument();
    expect(screen.getByTestId('tiers-savebar')).toHaveTextContent('Unsaved changes');
  });

  it('Discard puts it back as saved', () => {
    renderTiers(false);
    fireEvent.click(sw());
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(sw()).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('tiers-savebar')).not.toBeInTheDocument();
  });

  it('is a plain button, so it never submits a form', () => {
    renderTiers(false);
    expect(sw()).toHaveAttribute('type', 'button');
  });
});

describe('saving', () => {
  it('sends enabled: true after switching on, and shows Saved and synced', async () => {
    apiSend.mockResolvedValue({ updated: true, synced: true, config: { quantityTiers: { enabled: true } } });
    const { onSaveComplete } = renderTiers(false);
    fireEvent.click(sw());
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    const [url, method, body] = apiSend.mock.calls[0];
    expect(url).toBe(`/api/discounts/${SHOP}/config`);
    expect(method).toBe('PATCH');
    expect(body.quantityTiers.enabled).toBe(true);
    expect(await screen.findByText('✓ Saved and synced to Shopify')).toBeInTheDocument();
    expect(onSaveComplete).toHaveBeenCalled();
  });

  it('shows the reason when the Shopify sync fails, with Sync again', async () => {
    apiSend.mockResolvedValue({ updated: true, synced: false, syncError: 'Token expired' });
    renderTiers(true);
    fireEvent.click(sw()); // turn off → a change to save
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Shopify sync failed: Token expired/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync again' })).toBeInTheDocument();
  });
});

