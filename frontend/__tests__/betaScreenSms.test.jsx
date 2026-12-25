/** Phase 179 — Beta sellers: the UPI ID for extra SMS, and adding the SMS a seller paid for. */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { platformFetch } from '../lib/platformApi';
import BetaScreen from '../app/platform/beta/BetaScreen';

jest.mock('../lib/platformApi', () => ({ platformFetch: jest.fn() }));
const mockMe = { role: 'owner' };
jest.mock('../lib/platformContext', () => ({ usePlatformStaff: () => mockMe }));

const app = (over = {}) => ({
  id: 'a1', code: 'T007', clientId: 'betaclientid', shopDomain: 's.myshopify.com', shopName: 'Choli House', active: true, status: 'active',
  planTier: 'pro', smsTopup: { id: 't1', sms: 1000, amount: 600, at: new Date().toISOString() }, ...over,
});

it('the owner adds the SMS once the money came', async () => {
  platformFetch.mockResolvedValueOnce({ apps: [app()], nextCode: 'T008', keyConfigured: true, upiId: 'pay@okbank' });
  render(<BetaScreen />);
  expect(await screen.findByText(/Choli House paid ₹600\?/)).toBeInTheDocument();
  platformFetch.mockResolvedValueOnce(app({ smsTopup: null }));
  fireEvent.click(screen.getByRole('button', { name: 'Add 1,000 SMS' }));
  await waitFor(() => expect(platformFetch).toHaveBeenLastCalledWith('/api/platform/beta-apps/a1/sms-topups/t1', { method: 'POST', body: '{"add":true}' }));
  await waitFor(() => expect(screen.queryByText(/paid ₹600/)).toBeNull());
});

it('saves the UPI ID', async () => {
  platformFetch.mockResolvedValueOnce({ apps: [], nextCode: 'T001', keyConfigured: true, upiId: '' });
  render(<BetaScreen />);
  const field = await screen.findByLabelText('UPI ID for extra SMS');
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  fireEvent.change(field, { target: { value: ' pay@okbank ' } });
  platformFetch.mockRejectedValueOnce(new Error('UPI ID must look like name@bank'));
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('name@bank');
  platformFetch.mockResolvedValueOnce({ upiId: 'pay@okbank' });
  fireEvent.click(save);
  await waitFor(() => expect(field).toHaveValue('pay@okbank'));
  expect(platformFetch).toHaveBeenLastCalledWith('/api/platform/beta-apps/upi', { method: 'PUT', body: '{"upiId":"pay@okbank"}' });
  await waitFor(() => expect(save).toBeDisabled());
});
