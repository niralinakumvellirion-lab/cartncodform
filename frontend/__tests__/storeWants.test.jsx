/** Phase 180 — the owner panel shows what each seller said they want from the app. */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { platformFetch } from '../lib/platformApi';
import StoresList from '../app/platform/StoresList';
import StoreDetail from '../app/platform/stores/[shopDomain]/StoreDetail';

jest.mock('../lib/platformApi', () => ({ platformFetch: jest.fn(), platformFetchBlob: jest.fn() }));
jest.mock('../lib/platformContext', () => ({ usePlatformStaff: () => ({ role: 'owner' }) }));

const row = (n, goals) => ({ shopDomain: `${n}.myshopify.com`, shopName: n, plan: 'pro', planName: 'Early access', status: 'active', shoppers: 0, sent7d: 0, failed7d: 0, lastActive: new Date().toISOString(), goals });
const detail = (setup) => ({ shopDomain: 's.myshopify.com', shopName: 'S', plan: 'pro', installedAt: new Date().toISOString(), stats: { profiles: 0, pushSubscribers: 0, emailsCaptured: 0, sent7d: 0, failed7d: 0, pushDeliveryRate: 0 }, setup });
const serve = (store) => platformFetch.mockImplementation(async (url) => (url.includes('/stores?') ? { stores: [row('kurta', ['cod', 'wa']), row('quiet', [])], total: 2 } : url.includes('/stores/') ? { store, ...store } : {}));

test('the stores list has an icon for each pick', async () => {
  serve();
  render(<StoresList />);
  const kurta = within((await screen.findByText('kurta')).closest('tr'));
  expect(kurta.getAllByRole('listitem').map((l) => l.title)).toEqual(['Take COD orders', 'WhatsApp messages']);
  expect(within(screen.getByText('quiet').closest('tr')).queryByRole('listitem')).toBeNull();
});

test('the store page has the picks, what is set up, and their own words', async () => {
  serve(detail({ goals: ['cod', 'fake'], other: 'Loyalty points', picked: true, done: ['theme', 'cod'], closed: true }));
  render(<StoreDetail shopDomain="s.myshopify.com" />);
  const wants = (await screen.findByText('Wants from the app')).nextSibling;
  expect(within(wants).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Take COD orders · set up', 'Stop fake orders', '“Loyalty points”']);
});

test('a store that was never asked', async () => {
  serve(detail(undefined));
  render(<StoreDetail shopDomain="s.myshopify.com" />);
  expect((await screen.findByText('Wants from the app')).nextSibling).toHaveTextContent('Not asked yet');
});
