/**
 * Phase 117 — Fake order check: settings page, its row on the COD page, and the order labels / buttons.
 * Mocks: __mocks__/api.js (apiGet, apiSend).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import FakeOrderCheck, { actionLabel } from '../app/admin/screens/FakeOrderCheck';
import CodOrders, { riskText } from '../app/admin/screens/CodOrders';

const SHOP = 'fake.myshopify.com';
const reply = (s = {}, flagged = []) => ({ settings: { enabled: true, action: 'warn', ...s }, flagged });
const FLAGGED = [{ key: 'a1', name: 'Ravi', phone: '•••••1847', city: 'Surat', refused: 2, fake: 0, lastAt: '2026-12-01T00:00:00Z' }];

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&host=h`);
});

describe('helpers', () => {
  it('action labels and the risk text', () => {
    expect(actionLabel('online')).toBe('Ask them to pay online');
    expect(actionLabel('nope')).toBe('Only warn me');
    expect(riskText({ count: 1, by: 'phone' })).toBe('This phone refused or faked an order before · call first');
    expect(riskText({ count: 3, by: 'address' })).toBe('This address refused or faked 3 orders before · call first');
  });
});

describe('settings page', () => {
  it('shows the switch, the three choices and saves the picked one', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockResolvedValue(reply({ action: 'block' }));
    render(<FakeOrderCheck shop={SHOP} />);
    expect(await screen.findByRole('switch')).toBeChecked();
    expect(screen.getByRole('radio', { name: /Only warn me/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Block cash on delivery/ }));
    expect(screen.getByText('Unsaved changes.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/fake-order-check/${SHOP}`, 'PUT', { enabled: true, action: 'block' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('off hides the choices', async () => {
    apiGet.mockResolvedValue(reply({ enabled: false }));
    render(<FakeOrderCheck shop={SHOP} />);
    expect(await screen.findByRole('switch')).not.toBeChecked();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('lists flagged phones and unblocks one', async () => {
    apiGet.mockResolvedValue(reply({}, FLAGGED));
    apiSend.mockResolvedValue(reply({}, []));
    render(<FakeOrderCheck shop={SHOP} />);
    expect(await screen.findByText('Ravi')).toBeInTheDocument();
    expect(screen.getByText(/•••••1847 · Surat · Refused 2×/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unblock Ravi' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/fake-order-check/${SHOP}/unblock`, 'POST', { key: 'a1' }));
    expect(await screen.findByText(/No one yet/)).toBeInTheDocument();
  });
});

describe('orders list', () => {
  const base = { productName: 'Choli', quantity: 1, productPrice: 999, total: 999, createdAt: '2026-12-16T10:00:00Z' };
  const ORDERS = [
    { ...base, _id: 'o1', name: 'Risky', phone: '9825031847', status: 'pending', risk: { count: 2, by: 'phone' } },
    { ...base, _id: 'o2', name: 'Shipped', phone: '9000000001', status: 'confirmed' },
    { ...base, _id: 'o3', name: 'Marked', phone: '9000000002', status: 'confirmed', flag: 'refused' },
  ];

  it('shows the red label, Parcel refused on confirmed orders, Fake order on pending, Undo on marked', async () => {
    apiGet.mockResolvedValue(JSON.parse(JSON.stringify(ORDERS)));
    apiSend.mockResolvedValue({ ok: true });
    render(<CodOrders shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: /^All/ }));
    expect(screen.getByText(/This phone refused or faked 2 orders before · call first/)).toBeInTheDocument();
    expect(screen.getByText('Marked parcel refused')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fake order: order from Risky' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo the mark on the order from Marked' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Parcel refused: order from Shipped' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/fake-order-check/${SHOP}/orders/o2/flag`, 'POST', { flag: 'refused' }));
  });
});

describe('COD page row', () => {
  it('shows On, the action and the flagged count, and opens the page', async () => {
    const CodHome = require('../app/admin/screens/CodHome').default;
    apiGet.mockImplementation(async (url) => (url.startsWith('/api/fake-order-check/') ? reply({ action: 'online' }, FLAGGED) : (url.includes('/orders') ? [] : {})));
    render(<CodHome shop={SHOP} />);
    expect(await screen.findByText('On · Ask them to pay online · 1 flagged phone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fake order check' }));
    expect(await screen.findByRole('switch')).toBeChecked();
    expect(screen.getByText('← Cash on delivery')).toBeInTheDocument();
  });
});
