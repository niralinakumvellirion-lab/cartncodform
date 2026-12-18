/**
 * Phase 113 — Phone OTP & saved address: settings page, its row on the COD page, and the order labels.
 * Mocks: __mocks__/api.js (apiGet, apiSend).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import CodOtp, { otpChanged } from '../app/admin/screens/CodOtp';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'otp.myshopify.com';
const reply = (over = {}, s = {}) => ({
  settings: { enabled: false, mode: 'above', above: 500, ...s },
  used: 12, quota: 300, allowed: true, smsReady: true, planName: 'Starter', upgradePlanName: 'Starter', upgradeUrl: 'x', ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&host=h`);
});

describe('otpChanged', () => {
  it('spots a change of switch, mode or amount', () => {
    const s = { enabled: true, mode: 'above', above: 500 };
    expect(otpChanged({ ...s }, s)).toBe(false);
    expect(otpChanged({ ...s, enabled: false }, s)).toBe(true);
    expect(otpChanged({ ...s, mode: 'all' }, s)).toBe(true);
    expect(otpChanged({ ...s, above: '700' }, s)).toBe(true);
  });
});

describe('settings page', () => {
  it('off: only the switch and the SMS count; on: when to ask', async () => {
    apiGet.mockResolvedValue(reply());
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByRole('switch')).not.toBeChecked();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByTestId('otp-usage')).toHaveTextContent('12 of 300 used · 288 left');
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('radiogroup', { name: 'When to ask for the OTP' })).toBeInTheDocument();
    expect(screen.getByLabelText('Order amount')).toHaveValue(500);
  });

  it('saves the choice', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockResolvedValue(reply({}, { enabled: true, mode: 'all' }));
    render(<CodOtp shop={SHOP} />);
    fireEvent.click(await screen.findByRole('switch'));
    fireEvent.click(screen.getByRole('radio', { name: /All COD orders/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/cod-otp/${SHOP}`, 'PUT', { enabled: true, mode: 'all', above: 500 }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(screen.getByText('Live on COD form')).toBeInTheDocument();
  });

  it('Free plan: locked with a link to the plans', async () => {
    apiGet.mockResolvedValue(reply({ allowed: false, quota: 0, planName: 'Free' }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText(/included in the Starter plan and above/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('SMS not set up yet: says so, still lets the seller save', async () => {
    apiGet.mockResolvedValue(reply({ smsReady: false }, { enabled: true }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText(/SMS sending is being set up/)).toBeInTheDocument();
    expect(screen.getByText('Off')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });
});

describe('COD page row', () => {
  it('shows when it asks and the SMS count, and opens the page', async () => {
    apiGet.mockImplementation(async (url) => {
      if (url.startsWith('/api/cod-otp/')) return reply({}, { enabled: true, mode: 'above', above: 700 });
      if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, allowed: true, codFormSeenAt: null };
      return { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true };
    });
    render(<CodHome shop={SHOP} />);
    const row = screen.getByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row).toHaveTextContent('orders of ₹700 and above · 12 of 300 SMS used this month'));
    fireEvent.click(row);
    expect(await screen.findByText('When to ask')).toBeInTheDocument();
  });
});
