/**
 * Phase 142: on the COD page every feature row has its switch first, then Edit.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../__mocks__/api';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'demo.myshopify.com';
function setup({ prepaidAllowed = true } = {}) {
  apiGet.mockImplementation(async (url) => {
    if (url.endsWith('/switch')) return { on: true };
    if (url.startsWith('/api/prepaid-offer/')) return { allowed: prepaidAllowed, upgradePlan: { name: 'Starter' }, settings: { enabled: false, discountType: 'percent', value: 5, maxDiscount: 0, minOrder: 0 } };
    if (url.startsWith('/api/partial-cod/')) return { allowed: true, settings: { enabled: true, advanceType: 'fixed', value: 10, maxAdvance: 0, mustAbove: 0 } };
    if (url.startsWith('/api/cod-otp/')) return { allowed: true, available: true, channel: 'whatsapp_in', settings: { enabled: true, mode: 'all', above: 0 } };
    if (url.startsWith('/api/fake-order-check/')) return { settings: { enabled: true, action: 'warn' }, flagged: [] };
    return {};
  });
}
beforeEach(() => { apiGet.mockReset(); apiSend.mockReset(); });

test('every feature row: switch first, then Edit', async () => {
  setup();
  render(<CodHome shop={SHOP} />);
  for (const [sw, edit] of [['COD form on your store', 'Edit COD button on your store'], ['Prepaid offer on or off', 'Edit Prepaid offer'],
    ['Partial COD on or off', 'Edit Partial COD'], ['Phone OTP on or off', 'Edit Phone OTP and saved address'], ['Fake order check on or off', 'Edit Fake order check']]) {
    const s = await screen.findByRole('switch', { name: sw });
    const e = screen.getByRole('button', { name: edit });
    expect(s.parentElement).toBe(e.parentElement);
    // eslint-disable-next-line no-bitwise
    expect(s.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  expect(screen.getByRole('button', { name: 'Edit COD form design' })).toBeInTheDocument();
});

test('a row switch saves only On/Off with the feature settings', async () => {
  setup();
  apiSend.mockResolvedValue({});
  render(<CodHome shop={SHOP} />);
  const fake = await screen.findByRole('switch', { name: 'Fake order check on or off' });
  await waitFor(() => expect(fake).toHaveAttribute('aria-checked', 'true'));
  fireEvent.click(fake);
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/fake-order-check/${SHOP}`, 'PUT', { enabled: false, action: 'warn' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Fake order check is off.');
  fireEvent.click(screen.getByRole('switch', { name: 'Partial COD on or off' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/partial-cod/${SHOP}`, 'PUT',
    { enabled: false, advanceType: 'fixed', value: 10, maxAdvance: 0, mustAbove: 0 }));
});

test('a locked feature has its switch disabled; a failed save shows why', async () => {
  setup({ prepaidAllowed: false });
  apiSend.mockRejectedValue(new Error('Phone OTP is included in the Starter plan and above.'));
  render(<CodHome shop={SHOP} />);
  await waitFor(() => expect(screen.getByRole('switch', { name: 'Prepaid offer on or off' })).toBeDisabled());
  const otp = screen.getByRole('switch', { name: 'Phone OTP on or off' });
  await waitFor(() => expect(otp).not.toBeDisabled());
  fireEvent.click(otp);
  expect(await screen.findByRole('alert')).toHaveTextContent('Starter plan');
});
