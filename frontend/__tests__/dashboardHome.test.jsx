/**
 * Phase 157 — the new Dashboard: results in plain words, and the first visit of a new store.
 * Mocks: __mocks__/api.js, next/navigation.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';

const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }), useSearchParams: () => new URLSearchParams(window.location.search) }));

jest.mock('../__mocks__/ChannelCards', () => ({ ChannelDrawer: jest.fn(() => null) }));

import { ChannelDrawer } from '../__mocks__/ChannelCards';
import DashboardHome, { jobsFor, whenText } from '../app/admin/dashboard/DashboardHome';
import DashboardDetailsPage from '../app/admin/dashboard/details/page';
import { niceStep } from '../app/admin/dashboard/ResultsChart';
import { monthKey } from '../app/admin/dashboard/MoneyCard';

const SHOP = 'demo.myshopify.com';
const metric = (total, prevTotal, changePct) => ({ total, prevTotal, changePct, days: [0, total], prevDays: [0, prevTotal, prevTotal] });
const DATA = (over = {}) => ({
  month: '2026-12', currency: 'INR', daysInMonth: 31, isCurrent: true, hasActivity: true, whatsappWaiting: 0,
  metrics: { sales: metric(48250, 40890, 18), orders: metric(24, 21, 14), sent: metric(3460, 3600, -4), subscribers: metric(182, 0, null) },
  byFeature: [{ key: 'cart', label: 'Cart reminders', revenue: 21400, orders: 11, sent: 1240 }],
  recentOrders: [
    { id: '1', shopper: 'Priya S.', order: '#1001', product: 'Lehenga choli', feature: 'cart', amount: 2499, ts: new Date().toISOString() },
    { id: '2', shopper: null, order: '#1000', product: null, feature: 'price_drop', amount: 899, ts: '2026-01-05T10:00:00Z' },
  ],
  signals: [{ type: 'cart_abandon', count: 12 }], starters: { cart: true, popup: false, cod: { on: false, seen: false } }, ...over,
});
const NEW = (over = {}) => DATA({
  hasActivity: false, recentOrders: [], byFeature: [], signals: [],
  metrics: { sales: metric(0, 0, null), orders: metric(0, 0, null), sent: metric(0, 0, null), subscribers: metric(0, 0, null) }, ...over,
});
const EVENTS = { enabled: true, rows: [{ key: 'cart_abandon', on: true, when: 'after', minutes: 60 }, { key: 'checkout_abandon', on: true, when: 'best', minutes: 60 }, { key: 'price_drop', on: true }] };

function serve({ home = DATA(), embed = true, reminder = null, festivals = [] } = {}) {
  apiGet.mockImplementation(async (url) => {
    if (url.includes('/home?')) { if (home instanceof Error) throw home; return home; }
    if (url.startsWith('/api/onboarding/')) return { steps: { embed } };
    if (url.includes('festival-reminder')) return { reminder };
    if (url === '/api/push/festivals') return festivals;
    if (url.includes('/events')) return EVENTS;
    return { items: [] };
  });
}
async function open(opts) {
  serve(opts);
  const r = render(<DashboardHome shop={SHOP} />);
  await act(async () => { await Promise.resolve(); });
  return r;
}
beforeEach(() => {
  jest.clearAllMocks();
  apiSend.mockResolvedValue({});
  window.open = jest.fn();
  window.history.pushState({}, '', `/admin/dashboard?shop=${SHOP}&host=abc`);
});

describe('with results', () => {
  test('four numbers with their change; a click shows that number on the chart', async () => {
    await open();
    const sales = await screen.findByRole('button', { name: /Sales from our messages/ });
    expect(apiGet).toHaveBeenCalledWith(`/api/dashboard/${SHOP}/home?month=${monthKey(0)}`);
    expect(sales).toHaveTextContent('₹48,250');
    expect(sales).toHaveTextContent('18%');
    expect(sales).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Messages sent/ })).toHaveTextContent(/down 4%/);
    expect(screen.getByRole('button', { name: /New subscribers/ })).not.toHaveTextContent('%');
    expect(screen.getByTestId('chart-label')).toHaveTextContent('Today ₹48,250');
    fireEvent.click(screen.getByRole('button', { name: /^Orders/ }));
    expect(screen.getByTestId('chart-label')).toHaveTextContent('Today 24');
    expect(screen.getByRole('img', { name: /Orders, day by day: 24 so far this month, 21 in all of the month before/ })).toBeInTheDocument();
  });

  test('orders table: who, why, how much; no name → the order number', async () => {
    await open();
    const box = within(await screen.findByRole('region', { name: 'Orders we brought back' }));
    const [, first, second] = box.getAllByRole('row');
    expect(first).toHaveTextContent('Priya S.');
    expect(first).toHaveTextContent('Lehenga choli');
    expect(first).toHaveTextContent('Cart reminder');
    expect(first).toHaveTextContent('₹2,499');
    expect(second).toHaveTextContent('Order #1000');
    expect(box.getByRole('link', { name: 'See all 24' }).getAttribute('href')).toMatch(/^\/admin\/activity\?type=purchase&from=2026-12-01/);
    expect(within(screen.getByRole('region', { name: 'Which message sells the most' })).getByText('1,240')).toBeInTheDocument();
  });

  test('Last month asks for last month', async () => {
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Last month' }));
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(`/api/dashboard/${SHOP}/home?month=${monthKey(-1)}`));
  });

  test('to do, festivals and More details open the right pages', async () => {
    const soon = new Date(Date.now() + 5 * 86400000);
    const date = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
    await open({ home: DATA({ whatsappWaiting: 5 }), festivals: [{ name: 'Republic Day', date }] });
    expect(await screen.findByText('5 shoppers said yes to WhatsApp')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open messages' }));
    expect(ChannelDrawer.mock.calls[0][0]).toMatchObject({ shop: SHOP, channel: 'whatsapp', initialStatus: 'pending' });
    // Phase 169: both open over this page, not over "More details".
    fireEvent.click(await screen.findByRole('button', { name: 'Plan a message for Republic Day' }));
    expect(screen.getByText('Republic Day Notification')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Republic Day Notification')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'More details' }));
    expect(push).toHaveBeenCalledWith(`/admin/dashboard/details?shop=${SHOP}&host=abc`);
  });

  // Phase 171
  test('?festival= opens its message here, on Email when the link says so', async () => {
    window.history.pushState({}, '', `/admin/dashboard?shop=${SHOP}&festival=Christmas&channel=email`);
    await open({ festivals: [{ name: 'Christmas', date: '2026-12-25' }] });
    expect(await screen.findByText('Christmas Email')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Christmas Email')).toBeNull();
  });

  test('?open=whatsapp opens the WhatsApp list here', async () => {
    window.history.pushState({}, '', `/admin/dashboard?shop=${SHOP}&open=whatsapp`);
    await open();
    expect(ChannelDrawer.mock.calls[0][0]).toMatchObject({ channel: 'whatsapp', initialStatus: 'pending' });
  });

  test.each(['festival=Christmas', 'open=whatsapp'])('an old More details link with ?%s goes to the Dashboard', async (q) => {
    window.history.pushState({}, '', `/admin/dashboard/details?${q}&shop=${SHOP}&host=abc`);
    serve();
    const { container } = render(<DashboardDetailsPage />);
    expect(replace).toHaveBeenCalledWith(`/admin/dashboard?${q}&shop=${SHOP}&host=abc`);
    expect(container.querySelector('[data-testid="dash-controls"]')).toBeNull();
  });

  test('a queued festival leaves the list, then the queue opens', async () => {
    const soon = new Date(Date.now() + 5 * 86400000);
    const date = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
    await open({ festivals: [{ name: 'Republic Day', date }] });
    fireEvent.click(await screen.findByRole('button', { name: 'Plan a message for Republic Day' }));
    jest.useFakeTimers();
    try {
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Approve' })); });
      expect(apiSend).toHaveBeenCalledWith(`/api/queue/${SHOP}/festival`, 'POST', expect.objectContaining({ festival: 'Republic Day', status: 'approved' }));
      expect(screen.getByRole('status')).toHaveTextContent('Added to queue as approved!');
      expect(screen.queryByRole('button', { name: 'Plan a message for Republic Day' })).toBeNull();
      act(() => { jest.advanceTimersByTime(1200); });
      expect(screen.queryByRole('status')).toBeNull();
      expect(push).toHaveBeenCalledWith(`/admin/queue?shop=${SHOP}&host=abc`);
    } finally { jest.useRealTimers(); }
  });

  test('the theme switch is off → the setup card shows here too', async () => {
    await open({ embed: false });
    expect(await screen.findByRole('button', { name: /Turn on in theme editor/ })).toBeInTheDocument();
  });

  test('a load error says so and can be tried again', async () => {
    await open({ home: new Error('down') });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your numbers');
    serve();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Priya S.')).toBeInTheDocument();
  });
});

describe('first visit', () => {
  test('welcome, setup steps, and the theme opens with the switch on', async () => {
    await open({ home: NEW(), embed: false });
    expect(await screen.findByRole('heading', { name: 'Welcome to ShopiReachBoost' })).toBeInTheDocument();
    expect(screen.getByText('2 of 3 done')).toBeInTheDocument();
    expect(screen.getByText(/^One small step/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open my theme' }));
    expect(window.open.mock.calls[0][0]).toContain('context=apps');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'I pressed Save' })); });
    expect(apiSend).toHaveBeenCalledWith(`/api/onboarding/${SHOP}/steps/embed`, 'PUT', { done: true });
    // The last step opens the normal Dashboard right away.
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByText('Set up your store')).toBeNull();
  });

  test('setup finished earlier, nothing sent yet → the normal Dashboard, at zero', async () => {
    await open({ home: NEW({ setupDone: true }) });
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByText('Welcome to ShopiReachBoost')).toBeNull();
    expect(screen.getByRole('button', { name: /Messages sent/ })).toHaveTextContent('0');
    expect(screen.getByText(/^No messages went out in December yet/)).toBeInTheDocument();
  });

  test('first feature switched on: opens only after it is saved; a failed save stays here', async () => {
    const off = { cart: false, popup: false, cod: { on: false, seen: false } };
    await open({ home: NEW({ starters: off }) });
    const popup = await screen.findByRole('switch', { name: 'Welcome popup' });
    apiSend.mockRejectedValueOnce(new Error('down'));
    await act(async () => { fireEvent.click(popup); });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
    await act(async () => { fireEvent.click(popup); });
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  test('switches show the real state and save; the cart reminder keeps its send time', async () => {
    await open({ home: NEW(), embed: false });
    const cart = await screen.findByRole('switch', { name: 'Cart reminders' });
    expect(cart).toHaveAttribute('aria-checked', 'true');
    await act(async () => { fireEvent.click(cart); });
    expect(apiSend).toHaveBeenCalledWith(`/api/automation/${SHOP}/events`, 'PUT', { rows: [
      { key: 'cart_abandon', on: false, when: 'after', minutes: 60 }, { key: 'checkout_abandon', on: false, when: 'best', minutes: 60 }] });
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Welcome popup' })); });
    expect(apiSend).toHaveBeenCalledWith(`/api/profiles/${SHOP}/popup`, 'PATCH', { enabled: true });
  });

  test('COD form not on the store yet → Set up, not a switch; live → a switch', async () => {
    const { unmount } = await open({ home: NEW(), embed: false });
    fireEvent.click(await screen.findByRole('link', { name: 'Set up the cash on delivery form' }));
    expect(push).toHaveBeenCalledWith(`/admin/cod?shop=${SHOP}&host=abc`);
    unmount();
    await open({ home: NEW({ starters: { cart: true, popup: true, cod: { on: true, seen: true } } }), embed: false });
    await act(async () => { fireEvent.click(await screen.findByRole('switch', { name: 'Cash on delivery form' })); });
    expect(apiSend).toHaveBeenCalledWith(`/api/cod/${SHOP}/switch`, 'PUT', { on: false });
  });

  test('a failed save puts the switch back and says so', async () => {
    await open({ home: NEW(), embed: false });
    const popup = await screen.findByRole('switch', { name: 'Welcome popup' });
    apiSend.mockRejectedValue(new Error('down'));
    await act(async () => { fireEvent.click(popup); });
    expect(popup).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
  });
});

describe('helpers', () => {
  test('jobs: three at most, festival first, a ready email is not a job', () => {
    const reminder = { state: 'photo_missing', festival: { name: 'New Year', daysAway: 1 }, template: { id: 't1' } };
    const signals = [{ type: 'winback', count: 9 }, { type: 'lapsing', count: 1 }, { type: 'cart_abandon', count: 2 }];
    const jobs = jobsFor({ reminder, whatsappWaiting: 1, signals });
    expect(jobs.map((j) => j.title)).toEqual(['Your New Year email needs a photo', '1 shopper said yes to WhatsApp', '2 shoppers left items in their cart']);
    expect(jobs[0].text).toBe('It is tomorrow.');
    expect(jobsFor({ reminder: { ...reminder, state: 'ready' }, whatsappWaiting: 0, signals: [] })).toEqual([]);
  });

  test('chart steps are round numbers above the top value', () => {
    expect(niceStep(48250)).toBe(20000);
    expect(niceStep(24)).toBe(10);
    expect(niceStep(5)).toBe(2);
    expect(niceStep(0)).toBe(1);
  });

  test('when an order came', () => {
    const now = new Date(2026, 11, 23, 15, 0);
    expect(whenText(new Date(2026, 11, 23, 9, 5), now)).toMatch(/^Today, 9:05/);
    expect(whenText(new Date(2026, 11, 22, 23, 0), now)).toBe('Yesterday');
    expect(whenText(new Date(2026, 11, 20), now)).toBe('20 Dec');
  });
});
