/**
 * Phase 52 — COD results and orders: the orders that need a call come first, filter chips, Confirm / Cancel.
 */
import React from 'react';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import CodOrders, { shopifyOrder, notInShopify } from '../app/admin/screens/CodOrders';

const SHOP = 'cod.myshopify.com';
const now = Date.now();
const ORDERS = [
  { _id: 'a', name: 'Asha Patel', phone: '9876543210', city: 'Surat', productName: 'Choli', quantity: 2, productPrice: 20, status: 'pending', createdAt: new Date(now).toISOString(), email: 'asha@example.com' },
  { _id: 'b', name: 'Riya Shah', phone: '9123456780', productName: 'Lehenga', quantity: 1, productPrice: 30, status: 'confirmed', createdAt: new Date(now - 864e5).toISOString() },
  { _id: 'c', name: 'Meera Joshi', phone: '9988776655', productName: 'Lehenga', quantity: 1, productPrice: 30, status: 'cancelled', createdAt: new Date(now - 3 * 864e5).toISOString() },
];

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockResolvedValue(JSON.parse(JSON.stringify(ORDERS)));
  apiSend.mockResolvedValue({ ok: true });
});
const list = () => screen.getByRole('list', { name: 'COD orders' });
const chip = (name) => within(screen.getByRole('group', { name: 'Show orders' })).getByRole('button', { name: new RegExp(`^${name}`) });

test('orders that need a call come first; chips show counts; All shows every order', async () => {
  const onOrders = jest.fn();
  render(<CodOrders shop={SHOP} onOrders={onOrders} />);
  await screen.findByRole('list', { name: 'COD orders' });
  expect(onOrders).toHaveBeenCalledWith(expect.any(Array));
  expect(onOrders.mock.calls[0][0]).toHaveLength(3);
  expect(chip('Needs your call')).toHaveAttribute('aria-pressed', 'true');
  expect(chip('Needs your call')).toHaveTextContent('1');
  expect(within(list()).getAllByRole('listitem')).toHaveLength(1);
  expect(within(list()).getByText('Asha Patel')).toBeInTheDocument();
  expect(screen.getByText(/Call each customer to check the order/)).toBeInTheDocument();
  fireEvent.click(chip('All'));
  expect(within(list()).getAllByRole('listitem')).toHaveLength(3);
  fireEvent.click(chip('Cancelled'));
  expect(within(list()).getByText('Meera Joshi')).toBeInTheDocument();
});

test('Confirm updates the order and reloads', async () => {
  render(<CodOrders shop={SHOP} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm the order from Asha Patel' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith('/api/cod/order/a', 'PATCH', { status: 'confirmed' }));
  await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));
});

test('results are labelled honestly and no untrue "paid online before" line', async () => {
  render(<CodOrders shop={SHOP} />);
  const results = await screen.findByRole('region', { name: 'Results' });
  expect(results).toHaveTextContent('all orders');
  expect(results).not.toHaveTextContent(/30 ?d/); // the list has every order, not just 30 days
  await screen.findByRole('list', { name: 'COD orders' });
  expect(screen.queryByText(/paid online before/i)).toBeNull();
  expect(within(results).getByText('33%')).toBeInTheDocument();
});

test('no pending orders → All is picked', async () => {
  apiGet.mockResolvedValue(ORDERS.filter((o) => o.status !== 'pending'));
  render(<CodOrders shop={SHOP} />);
  await screen.findByRole('list', { name: 'COD orders' });
  expect(chip('All')).toHaveAttribute('aria-pressed', 'true');
  expect(within(list()).getAllByRole('listitem')).toHaveLength(2);
});

// Phase AR8 — COD form orders become Shopify orders.
describe('Shopify orders (phase AR8)', () => {
  const inShopify = (over = {}) => ({ ...ORDERS[0], shopify: { status: 'created', orderNumber: '5551234', orderName: '#1023', error: '' }, ...over });

  test('an order in Shopify shows its number as an admin link and has no Cancel here', async () => {
    apiGet.mockResolvedValue([inShopify()]);
    render(<CodOrders shop={SHOP} />);
    const link = await screen.findByRole('link', { name: '#1023' });
    expect(link).toHaveAttribute('href', 'shopify://admin/orders/5551234');
    expect(link).toHaveAttribute('target', '_top');
    expect(screen.queryByRole('button', { name: 'Cancel the order from Asha Patel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm the order from Asha Patel' })).toBeInTheDocument();
    expect(screen.getByText(/To cancel, open its order number in Shopify/)).toBeInTheDocument();
  });

  test('older orders (never sent) keep Cancel and show no Shopify line', async () => {
    render(<CodOrders shop={SHOP} />);
    expect(await screen.findByRole('button', { name: 'Cancel the order from Asha Patel' })).toBeInTheDocument();
    expect(screen.queryByText('Not in Shopify orders')).toBeNull();
    expect(screen.queryByText(/not in your Shopify orders yet/)).toBeNull();
  });

  test('a permission failure: one banner, Approve permission refreshes the token then retries', async () => {
    apiGet.mockResolvedValue([
      inShopify({ _id: 'x', shopify: { status: 'failed', error: 'permission' } }),
      inShopify({ _id: 'y', name: 'Riya Shah', shopify: { status: 'failed', error: 'network' } }),
    ]);
    render(<CodOrders shop={SHOP} />);
    expect(await screen.findByText(/2 orders are not in your Shopify orders yet\. The app needs your permission/)).toBeInTheDocument();
    expect(screen.getAllByText('Not in Shopify orders')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Approve permission' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/stores/${SHOP}/orders/shopify-retry`, 'POST', {}));
    expect(apiSend.mock.calls[0]).toEqual([`/api/auth/${SHOP}/reconnect`, 'POST', {}]);
    await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));
  });

  test('other failures: Try again retries without a token refresh', async () => {
    apiGet.mockResolvedValue([inShopify({ shopify: { status: 'failed', error: 'network' } })]);
    render(<CodOrders shop={SHOP} />);
    expect(await screen.findByText(/^1 order is not in your Shopify orders yet\.$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    expect(apiSend).toHaveBeenCalledWith(`/api/stores/${SHOP}/orders/shopify-retry`, 'POST', {});
  });

  it('Partial COD (phase AR9): linked from checkout on; a failed edit says the product is not added', () => {
    const edit = { shopify: { status: 'failed', mode: 'edit', error: 'permission', orderNumber: '9001', orderName: '#1005' } };
    expect(shopifyOrder(edit)).toEqual({ name: '#1005', href: 'shopify://admin/orders/9001' });
    expect(shopifyOrder({ shopify: { status: 'pending', mode: 'edit', orderNumber: '9001', orderName: '#1005' } })).not.toBeNull();
    expect(notInShopify([edit])).toEqual({ count: 1, permission: true, edits: 1 });
  });
});
