/**
 * Phase 129 — the dashboard's WhatsApp card: only for a store that can send on WhatsApp, or that already has
 * WhatsApp numbers or messages. Mocks: __mocks__/api.js, next/navigation, App Bridge.
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { apiGet } from '../../../lib/api';

jest.mock('@shopify/app-bridge-react', () => ({ NavMenu: () => null }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
  useSearchParams: () => new URLSearchParams('shop=demo.myshopify.com'),
  usePathname: () => '/admin/dashboard',
}));
jest.mock('../__mocks__/ChannelCards', () => ({ // jest.config maps ./ChannelCards to this stub
  ChannelCard: ({ label }) => <div data-testid="channel">{label}</div>,
  ChannelDrawer: () => null,
}));

import DashboardScreen from '../app/admin/dashboard/DashboardScreen';

const SHOP = 'demo.myshopify.com';
const labels = () => screen.getAllByTestId('channel').map((n) => n.textContent);
const ch = (over = {}) => ({ sent: 0, pending: 0, types: [], ...over });

async function open({ available, whatsapp }) {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  apiGet.mockImplementation(async (url) => {
    if (url.startsWith('/api/whatsapp-cloud/')) return { available };
    if (url.includes('/channels?')) return { push: ch({ sent: 4 }), email: ch(), whatsapp: ch(whatsapp) };
    throw new Error('not in this test');
  });
  render(<DashboardScreen shop={SHOP} />);
  await waitFor(() => expect(apiGet).toHaveBeenCalledWith(`/api/whatsapp-cloud/${SHOP}`));
  await act(async () => { await Promise.resolve(); });
}

beforeEach(() => jest.clearAllMocks());

test('no WhatsApp on the store and nothing to show: notifications and emails only', async () => {
  await open({ available: false });
  expect(labels()).toEqual(['Notifications', 'Emails']);
});

test('WhatsApp is on for the store: three cards', async () => {
  await open({ available: true });
  await waitFor(() => expect(labels()).toEqual(['Notifications', 'Emails', 'WhatsApp · you send']));
});

test('not on, but shoppers left WhatsApp numbers or messages went out: the card stays', async () => {
  await open({ available: false, whatsapp: { pending: 2 } });
  await waitFor(() => expect(labels()).toHaveLength(3));
});
