/**
 * Phase 140: On/Off switch for the COD form on the COD page.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../__mocks__/api';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'demo.myshopify.com';
function setup(on) {
  apiGet.mockImplementation(async (url) => {
    if (url.endsWith('/switch')) return { on };
    if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, codFormSeenAt: new Date().toISOString() };
    return {};
  });
}
beforeEach(() => { apiGet.mockReset(); apiSend.mockReset(); });

test('shows the switch on, and turns the COD form off', async () => {
  setup(true);
  apiSend.mockResolvedValue({ on: false, synced: true });
  render(<CodHome shop={SHOP} />);
  const sw = await screen.findByRole('switch', { name: 'COD form on your store' });
  expect(sw).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(sw);
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/cod/${SHOP}/switch`, 'PUT', { on: false }));
  await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
  expect(await screen.findByRole('status')).toHaveTextContent('COD form is off');
  // Once that message is closed, the page keeps saying that the form is off.
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.getByText('The COD form is off.')).toBeInTheDocument();
});

test('goes back when saving fails', async () => {
  setup(false);
  apiSend.mockRejectedValue(new Error('x'));
  render(<CodHome shop={SHOP} />);
  const sw = await screen.findByRole('switch', { name: 'COD form on your store' });
  expect(sw).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(sw);
  expect(await screen.findByRole('status')).toHaveTextContent('Could not save');
  expect(sw).toHaveAttribute('aria-checked', 'false');
});
