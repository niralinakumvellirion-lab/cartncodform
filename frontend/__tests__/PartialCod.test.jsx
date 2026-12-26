/**
 * Phase 111 — Partial COD settings (COD page → Partial COD): load, preview, save, plan lock.
 * Phase AR9: paid at Shopify checkout — no Razorpay keys, any store currency.
 * Mocks: __mocks__/api.js (apiGet, apiSend).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import PartialCod, { previewAdvance, previewMust, hasChanges } from '../app/admin/screens/PartialCod';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'pc.myshopify.com';
const SETTINGS = { enabled: false, advanceType: 'fixed', value: 99, maxAdvance: 0, mustAbove: 0 };
const reply = (over = {}, s = {}) => ({
  settings: { ...SETTINGS, ...s }, allowed: true, currency: 'INR', planName: 'Starter', upgradePlanName: 'All-in-one', upgradeUrl: 'x', ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&host=h`);
});

describe('advance maths (same as backend/utils/partialCod)', () => {
  it.each([
    [{ advanceType: 'fixed', value: 99 }, 1000, 99],
    [{ advanceType: 'fixed', value: 99 }, 80, 0],
    [{ advanceType: 'percent', value: 10 }, 1555, 155],
    [{ advanceType: 'percent', value: 10, maxAdvance: 500 }, 10000, 500],
  ])('%j on %d -> %d', (s, t, want) => expect(previewAdvance(s, t)).toBe(want));

  it('a must at or above the amount', () => {
    expect(previewMust({ advanceType: 'fixed', value: 99, mustAbove: 2000 }, 2000)).toBe(true);
    expect(previewMust({ advanceType: 'fixed', value: 99, mustAbove: 2000 }, 1999)).toBe(false);
  });

  it('a typed number that equals the saved one is no change', () => {
    expect(hasChanges({ ...SETTINGS, value: '99' }, SETTINGS)).toBe(false);
    expect(hasChanges({ ...SETTINGS, value: '149' }, SETTINGS)).toBe(true);
  });
});

describe('Partial COD screen', () => {
  it('switch off: only the switch; turning it on shows the details (phase 111c)', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PartialCod shop={SHOP} />);
    const sw = await screen.findByRole('switch');
    expect(screen.queryByLabelText('Advance (₹)')).not.toBeInTheDocument();
    expect(screen.queryByText('Pay ₹99 now')).not.toBeInTheDocument();
    apiSend.mockResolvedValue(reply({}, { enabled: true }));
    fireEvent.click(sw); // saved at once
    expect(await screen.findByLabelText('Advance (₹)')).toBeInTheDocument();
    expect(apiSend.mock.calls[0][2]).toMatchObject({ enabled: true });
    expect(screen.getByText('Pay ₹99 now')).toBeInTheDocument();
    expect(screen.queryByText(/Razorpay/)).not.toBeInTheDocument();
  });

  it('shows the preview: pay ₹99 now and ₹901 on delivery', async () => {
    apiGet.mockResolvedValue(reply({}, { enabled: true }));
    render(<PartialCod shop={SHOP} />);
    expect(await screen.findByText('Pay ₹99 now')).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith(`/api/partial-cod/${SHOP}`);
    expect(screen.getByText(/₹901 in cash on delivery/)).toBeInTheDocument();
    expect(screen.getByText('Pay all on delivery')).toBeInTheDocument();
  });

  it('saves the advance rules only', async () => {
    apiGet.mockResolvedValue(reply({}, { enabled: true }));
    apiSend.mockResolvedValue(reply({}, { enabled: true, value: 149 }));
    render(<PartialCod shop={SHOP} />);
    fireEvent.change(await screen.findByLabelText('Advance (₹)'), { target: { value: '149' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    expect(apiSend.mock.calls[0]).toEqual([`/api/partial-cod/${SHOP}`, 'PUT', {
      enabled: true, advanceType: 'fixed', value: 149, maxAdvance: 0, mustAbove: 0,
    }]);
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('a store selling in dollars: dollar labels and preview, no rupee lock', async () => {
    apiGet.mockResolvedValue(reply({ currency: 'USD' }, { enabled: true, value: 10 }));
    render(<PartialCod shop={SHOP} />);
    expect(await screen.findByLabelText('Advance ($)')).toBeInTheDocument();
    expect(screen.getByText('Pay $10 now')).toBeInTheDocument();
    expect(screen.queryByText(/Indian rupees/)).not.toBeInTheDocument();
  });

  it('above the must amount there is no "all on delivery" choice', async () => {
    apiGet.mockResolvedValue(reply({}, { enabled: true, mustAbove: 500 }));
    render(<PartialCod shop={SHOP} />);
    expect(await screen.findByText(/A small advance is needed/)).toBeInTheDocument();
    expect(screen.queryByText('Pay all on delivery')).not.toBeInTheDocument();
  });

  it('Free plan: locked with a link to plans', async () => {
    apiGet.mockResolvedValue(reply({ allowed: false, planName: 'Free' }));
    render(<PartialCod shop={SHOP} />);
    expect(await screen.findByText(/included in the All-in-one plan\. You are on the Free plan/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See plan' })).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('save errors are shown', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockRejectedValue(new Error('Could not save Partial COD'));
    render(<PartialCod shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save Partial COD');
  });
});

describe('COD page tab', () => {
  it('says On, and opens with what is saved', async () => {
    apiGet.mockImplementation(async (url) => (url.startsWith('/api/partial-cod/')
      ? reply({}, { enabled: true, mustAbove: 2000 })
      : { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true }));
    render(<CodHome shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Partial COD (On)' }));
    expect(await screen.findByLabelText('Advance (₹)')).toHaveValue(99);
    expect(screen.getByLabelText(/Must pay advance above/)).toHaveValue(2000);
    expect(screen.getByRole('switch', { name: 'Ask for a small advance on COD orders' })).toBeChecked();
  });
});
