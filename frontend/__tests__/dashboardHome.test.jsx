/**
 * Phase 157 — the new Dashboard: results in plain words. Phase 180: a new store gets the setup guide first
 * (setupGuide.test.jsx), then this page with its setup on it.
 * Mocks: __mocks__/api.js, next/navigation.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';

const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }), usePathname: () => '/admin/dashboard', useSearchParams: () => new URLSearchParams(window.location.search) }));

jest.mock('../__mocks__/ChannelCards', () => ({ ChannelDrawer: jest.fn(() => null) }));

import { ChannelDrawer } from '../__mocks__/ChannelCards';
import DashboardHome, { jobsFor, whenText, share } from '../app/admin/dashboard/DashboardHome';
import DashboardDetailsPage from '../app/admin/dashboard/details/page';
import { niceStep } from '../app/admin/dashboard/ResultsChart';
import { monthKey } from '../app/admin/dashboard/MoneyCard';
import { NEW_GUIDE } from './guideFixture';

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
  codOrders: 3, showGuide: false, signals: [{ type: 'cart_abandon', count: 12 }], starters: { cart: true, popup: false, cod: { on: false, seen: false } }, ...over,
});
const NEW = (over = {}) => DATA({
  hasActivity: false, recentOrders: [], byFeature: [], signals: [],
  metrics: { sales: metric(0, 0, null), orders: metric(0, 0, null), sent: metric(0, 0, null), subscribers: metric(0, 0, null) }, ...over,
});

function serve({ home = DATA(), embed = true, reminder = null, festivals = [], guide = NEW_GUIDE({ done: ['theme'] }) } = {}) {
  apiGet.mockImplementation(async (url) => {
    if (url.includes('/home?')) { if (home instanceof Error) throw home; return home; }
    if (url.endsWith('/guide')) { if (guide instanceof Error) throw guide; return guide; }
    if (url.startsWith('/api/onboarding/')) return { steps: { embed } };
    if (url.includes('festival-reminder')) return { reminder };
    if (url === '/api/push/festivals') return festivals;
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
  test('phase 195: how many visitors the store knows, only once there are visitors', async () => {
    await open({ home: DATA({ visitors: { total: 1918, known: 652 } }) });
    const card = await screen.findByRole('region', { name: 'Visitors you know' });
    expect(card).toHaveTextContent('34%');
    expect(card).toHaveTextContent('652 of 1,918 in 30 days');
  });
  test.each([[0, 0], [undefined, undefined]])('no visitors yet: no card', async (total, known) => {
    await open({ home: DATA({ visitors: total === undefined ? undefined : { total, known } }) });
    await screen.findByRole('button', { name: /Sales from our messages/ });
    expect(screen.queryByRole('region', { name: 'Visitors you know' })).toBeNull();
  });
  test('the share is never rounded to a wrong 0% or 100%', () => {
    expect([[0, 50], [1, 500], [1, 3], [499, 500], [5, 5]].map(([n, of]) => share(n, of))).toEqual(['0%', '<1%', '33%', '99%', '100%']);
  });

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
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Schedule' })); });
      expect(apiSend).toHaveBeenCalledWith(`/api/queue/${SHOP}/festival`, 'POST', expect.objectContaining({ festival: 'Republic Day', status: 'approved' }));
      expect(screen.getByRole('status')).toHaveTextContent('Notification scheduled');
      expect(screen.queryByRole('button', { name: 'Plan a message for Republic Day' })).toBeNull();
      act(() => { jest.advanceTimersByTime(1200); });
      expect(screen.queryByRole('status')).toBeNull();
      expect(push).toHaveBeenCalledWith(`/admin/queue?shop=${SHOP}&host=abc`);
    } finally { jest.useRealTimers(); }
  });

  test('apps on and goals to add show here too; the setup only for a store that picked something', async () => {
    const { unmount } = await open();
    expect(await screen.findByRole('heading', { level: 2, name: /^4 apps on\./ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Add more' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your setup' })).toBeNull();
    unmount();
    await open({ guide: NEW_GUIDE({ goals: ['back'], picked: true, done: ['theme', 'back'] }) });
    expect(await screen.findByRole('region', { name: 'Your setup' })).toBeInTheDocument();
  });

  test('the theme switch is off → the setup card shows here too', async () => {
    await open({ embed: false });
    expect(await screen.findByRole('button', { name: /Open my theme/ })).toBeInTheDocument();
  });

  test('a load error says so and can be tried again', async () => {
    await open({ home: new Error('down') });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your numbers');
    serve();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Priya S.')).toBeInTheDocument();
  });
});

describe('a new store', () => {
  test('the setup guide covers the page; skipped → Home, and it stays away', async () => {
    apiSend.mockResolvedValue(NEW_GUIDE({ closed: true }));
    await open({ home: NEW({ showGuide: true }), guide: NEW_GUIDE(), embed: false });
    expect(await screen.findByRole('heading', { name: /What do you want/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your setup' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Skip' })); });
    expect(apiSend).toHaveBeenCalledWith(`/api/onboarding/${SHOP}/guide/close`, 'POST', {});
    expect(await screen.findByRole('heading', { name: 'All 21 apps are yours. Pick one to start.' })).toBeInTheDocument();
  });

  test('nothing sent yet: apps on, three numbers, the setup and three goals to add', async () => {
    const guide = NEW_GUIDE({ goals: ['cod', 'wa', 'back'], picked: true, closed: true, done: ['theme', 'cod'], whatsapp: { connected: true, waiting: true }, status: { cod: true, whatsapp: true } });
    await open({ home: NEW(), guide });
    expect(await screen.findByRole('heading', { name: '2 apps on. 19 more when you need them.' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Results' })).toHaveTextContent('Earned₹0COD orders3Messages0');
    const setup = within(screen.getByRole('region', { name: 'Your setup' }));
    expect(setup.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['App switched on', 'Take COD orders', 'WhatsApp messagesWaiting for Meta', 'Bring shoppers backFinish']);
    const more = within(screen.getByRole('region', { name: 'Add more' }));
    expect(more.getAllByRole('button').map((b) => b.textContent)).toEqual(['Stop fake orders', 'Get prepaid orders', 'Sell more per order']);
    fireEvent.click(setup.getByRole('button', { name: 'Finish: Bring shoppers back' }));
    expect(screen.getByRole('heading', { name: /Bring back shoppers/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('region', { name: 'Your setup' })).toBeInTheDocument();
  });

  test('switched off again in the theme → the card says so; never done → only the setup list does', async () => {
    const { unmount } = await open({ home: NEW(), embed: false });
    expect(await screen.findByRole('button', { name: 'Open my theme' })).toBeInTheDocument();
    unmount();
    await open({ home: NEW(), embed: false, guide: NEW_GUIDE() });
    expect(await screen.findByRole('button', { name: 'Finish: App switched on' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open my theme' })).toBeNull();
  });

  test('the guide can’t load → the normal Dashboard, at zero', async () => {
    await open({ home: NEW({ showGuide: true }), guide: new Error('down') });
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Messages sent/ })).toHaveTextContent('0');
    expect(screen.getByText(/^No messages went out in December yet/)).toBeInTheDocument();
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

  test('a WhatsApp message planned for today is a job on its day only', () => {
    const now = new Date(2026, 11, 26, 9, 0);
    const plan = (over) => ({ channel: 'whatsapp', status: 'approved', body: 'Hi! New arrivals', scheduledAt: new Date(2026, 11, 26, 11, 30).toISOString(), ...over });
    const jobs = (item) => jobsFor({ planned: [item], whatsappWaiting: 0, signals: [], now });
    expect(jobs(plan())[0]).toMatchObject({ title: 'Send your WhatsApp message today', text: 'Hi! New arrivals', to: '/admin/queue' });
    expect(jobs(plan({ status: 'draft' }))).toEqual([]);
    expect(jobs(plan({ channel: 'push' }))).toEqual([]);
    expect(jobs(plan({ scheduledAt: new Date(2026, 11, 27, 11, 30).toISOString() }))).toEqual([]);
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
