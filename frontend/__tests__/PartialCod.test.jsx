/**
 * Phase 111 — Partial COD settings (COD page → Partial COD): load, preview, save, keys never shown, plan lock.
 * Mocks: __mocks__/api.js (apiGet, apiSend).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import PartialCod, { previewAdvance, previewMust, hasChanges } from '../app/admin/screens/PartialCod';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'pc.myshopify.com';
const SETTINGS = { enabled: false, advanceType: 'fixed', value: 99, maxAdvance: 0, mustAbove: 0, keyId: '', hasSecret: false, mode: '' };
const reply = (over = {}, s = {}) => ({
  settings: { ...SETTINGS, ...s }, allowed: true, inr: true, planName: 'Starter', upgradePlanName: 'Starter', upgradeUrl: 'x', ...over,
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

  it('a typed secret counts as a change', () => {
    expect(hasChanges({ ...SETTINGS, keySecret: '' }, SETTINGS)).toBe(false);
    expect(hasChanges({ ...SETTINGS, keySecret: 'abc' }, SETTINGS)).toBe(true);
    expect(hasChanges({ ...SETTINGS, value: '99' }, SETTINGS)).toBe(false);
  });
});

describe('Partial COD screen', () => {
  it('switch off: only the switch; turning it on shows the details (phase 111c)', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PartialCod shop={SHOP} />);
    const sw = await screen.findByRole('switch');
    expect(screen.queryByLabelText('Razorpay Key ID')).not.toBeInTheDocument();
    expect(screen.queryByText('Pay ₹99 now')).not.toBeInTheDocument();
    fireEvent.click(sw);
    expect(screen.getByLabelText('Razorpay Key ID')).toBeInTheDocument();
    expect(screen.getByText('Pay ₹99 now')).toBeInTheDocument();
  });

  it('shows the preview: pay ₹99 now and ₹901 on delivery', async () => {
    apiGet.mockResolvedValue(reply({}, { enabled: true }));
    render(<PartialCod shop={SHOP} />);
    expect(await screen.findByText('Pay ₹99 now')).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith(`/api/partial-cod/${SHOP}`);
    expect(screen.getByText(/₹901 in cash on delivery/)).toBeInTheDocument();
    expect(screen.getByText('Pay all on delivery')).toBeInTheDocument();
  });

  it('a saved secret is never shown; blank secret is sent to keep it', async () => {
    apiGet.mockResolvedValue(reply({}, { enabled: true, keyId: 'rzp_test_AbCdEf123456', hasSecret: true, mode: 'test' }));
    apiSend.mockResolvedValue(reply({}, { enabled: true, keyId: 'rzp_test_AbCdEf123456', hasSecret: true, mode: 'test', value: 149 }));
    render(<PartialCod shop={SHOP} />);
    const secret = await screen.findByLabelText('Razorpay Key Secret');
    expect(secret).toHaveValue('');
    expect(secret).toHaveAttribute('placeholder', 'Saved · leave blank to keep');
    expect(screen.getByText(/Test keys: no real money moves/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Advance (₹)'), { target: { value: '149' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    expect(apiSend.mock.calls[0]).toEqual([`/api/partial-cod/${SHOP}`, 'PUT', {
      enabled: true, advanceType: 'fixed', value: 149, maxAdvance: 0, mustAbove: 0, keyId: 'rzp_test_AbCdEf123456', keySecret: '',
    }]);
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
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
    expect(await screen.findByText(/included in the Starter plan and above/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Razorpay Key ID')).not.toBeInTheDocument();
  });

  it('save errors are shown', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockRejectedValue(new Error('Razorpay did not accept these keys.'));
    render(<PartialCod shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Razorpay did not accept these keys.');
  });
});

describe('COD page row', () => {
  it('shows Partial COD on/off and opens its page', async () => {
    apiGet.mockImplementation(async (url) => (url.startsWith('/api/partial-cod/')
      ? reply({}, { enabled: true, mustAbove: 2000 })
      : { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true }));
    render(<CodHome shop={SHOP} />);
    const row = screen.getByRole('button', { name: 'Partial COD' });
    await waitFor(() => expect(row).toHaveTextContent(/On · .*99.* paid online with Razorpay · a must above .*2,000/));
    fireEvent.click(row);
    expect(await screen.findByLabelText('Razorpay Key ID')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Partial COD' })).toBeInTheDocument();
  });
});
