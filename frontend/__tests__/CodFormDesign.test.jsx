/**
 * Phase 141: COD form design page — words, colours, fields and the COD button, with a live preview.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { apiGet, apiSend } from '../__mocks__/api';
import CodFormDesign, { withDefaults, DEFAULTS } from '../app/admin/screens/CodFormDesign';

const SHOP = 'demo.myshopify.com';
beforeEach(() => {
  apiGet.mockReset(); apiSend.mockReset();
  apiGet.mockImplementation(async (url) => (url.endsWith('/design') ? { design: DEFAULTS, saved: false } : []));
});

test('withDefaults fills blanks and keeps a field off when hidden', () => {
  const d = withDefaults({ texts: { title: '  ' }, fields: { email: { show: false, required: true } }, colors: { button: 'red' } });
  expect(d.texts.title).toBe('Cash on Delivery');
  expect(d.fields.email).toEqual({ show: false, required: false });
  expect(d.colors.button).toBe(DEFAULTS.colors.button);
});

test('the preview follows the words, colour and fields as the seller types', async () => {
  render(<CodFormDesign shop={SHOP} />);
  const title = await screen.findByLabelText('Form title');
  fireEvent.change(title, { target: { value: 'Order now, pay later' } });
  fireEvent.change(screen.getByLabelText('Place order button'), { target: { value: 'Confirm my order' } });
  fireEvent.change(screen.getByLabelText('Button colour'), { target: { value: '#BE185D' } });
  const pv = screen.getByTestId('cfd-form-preview');
  expect(within(pv).getByText('Order now, pay later')).toBeInTheDocument();
  expect(within(pv).getByText('Confirm my order')).toHaveStyle({ background: '#BE185D' });
  expect(within(pv).queryByText(/Landmark/)).toBeNull();
  fireEvent.click(screen.getByRole('switch', { name: 'Show Landmark' }));
  expect(within(screen.getByTestId('cfd-form-preview')).getByText(/Landmark/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('switch', { name: 'Show Email' }));
  expect(within(screen.getByTestId('cfd-form-preview')).queryByText(/Email/)).toBeNull();
});

test('COD button preview and save', async () => {
  apiSend.mockImplementation(async (_u, _m, body) => ({ design: body.design, synced: true, saved: true }));
  render(<CodFormDesign shop={SHOP} />);
  const label = await screen.findByLabelText('Button text');
  fireEvent.focus(label);
  fireEvent.change(label, { target: { value: 'Buy with COD' } });
  expect(within(screen.getByTestId('cfd-button-preview')).getByText('Buy with COD')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/cod/${SHOP}/design`, 'PUT', expect.objectContaining({
    design: expect.objectContaining({ codButton: expect.objectContaining({ label: 'Buy with COD' }) }),
  })));
  expect(await screen.findByRole('status')).toHaveTextContent('Saved');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('a bad colour blocks Save; a failed save says so', async () => {
  apiSend.mockRejectedValue(new Error('x'));
  render(<CodFormDesign shop={SHOP} />);
  const c = await screen.findByLabelText('Button colour');
  fireEvent.change(c, { target: { value: '#12' } });
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.change(c, { target: { value: '#123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
});
