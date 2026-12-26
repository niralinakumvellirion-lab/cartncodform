/**
 * Phase 184 — the Automation page: every automatic message by event or by platform, its words, timing, ways and limits.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import AutomationScreen, { sizeOf } from '../app/admin/automation/AutomationScreen';
import { chartOf, fill, laterText, quietChoices, samplesFor, sells, sumOf, tabsOf, timeChoices, withoutWhatsApp } from '../app/admin/automation/model';
import { MESSAGE_NAMES } from '../app/admin/components/messageNames';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }), useSearchParams: () => new URLSearchParams(window.location.search), usePathname: () => '/admin/automation' }));
const mockPush = jest.fn();
const mockConnect = { start: jest.fn(), busy: false, err: '', ready: true };
jest.mock('../app/admin/lib/useWhatsAppConnect', () => ({ useWhatsAppConnect: () => mockConnect }));
const mockEmbed = { done: true, opened: false, openEditor: jest.fn(), markDone: jest.fn() };
jest.mock('../app/admin/components/useEmbedSetup', () => ({ __esModule: true, default: () => mockEmbed }));
jest.mock('../app/admin/components/money', () => ({ useMoney: () => (n) => `₹${Number(n).toLocaleString('en-IN')}` }));

const SHOP = 'test.myshopify.com';
const words = (on, title, body, extra = {}) => ({ on, title, body, ready: true, mine: false, ...extra });
const message = (id, group, name, says, ways, extra = {}) => ({ id, group, name, says, cart: false, timing: null, setup: null, ways, numbers: {}, ...extra });
const WA = { on: false, title: '', body: 'Hi {Customer name}, you left {Items}. {Cart link}', ready: true, mine: false, fields: [{ name: 'Customer name', token: '{Customer name}' }], examples: { 'Customer name': 'Priya', Items: 'Shoes', 'Cart link': 'https://demo-store.myshopify.com/cart' }, photo: true, buttons: [] };
const MESSAGES = () => [
  message('browse_abandon', 'look', 'Looked, didn’t add', 'a customer looks at a product and leaves', { push: words(true, 'Still interested?', 'Take another look.'), email: words(true, 'Still there', 'Hi,') }, { timing: { when: 'best', minutes: 30 } }),
  message('cart_abandon', 'cart', 'Cart left behind', 'a customer fills a cart but doesn’t order', { push: words(true, 'You left something', 'Come back.'), email: words(true, 'Your cart', 'Hi there,') },
    { cart: true, timing: { when: 'after', minutes: 2 }, numbers: { push: { sent: 40, tapped: 9, orders: 2, earned: 1500 }, email: { sent: 10, tapped: 1, orders: 0, earned: 0 } } }),
  message('checkout_abandon', 'cart', 'Checkout left behind', 'a customer reaches checkout and leaves', { whatsapp: WA, push: words(true, 'Almost there', 'Finish it.'), email: words(false, 'Your order', 'Hi') }, { cart: true, timing: { when: 'best', minutes: 60 } }),
  message('order_placed', 'done', 'Order placed', 'a customer places an order', { whatsapp: { ...WA, on: true, body: 'Total: {Total}' } }),
  message('back_in_stock', 'back', 'Back in stock', 'a product they asked about is back in stock', { push: words(false, '{product} is back', 'Tap'), email: words(false, '{product}', 'Hi') }, { setup: '/admin/back-in-stock' }),
];
const PAGE = (extra = {}) => ({
  month: 'now', monthStart: '2026-12-01T00:00:00.000Z', dayCount: 26, enabled: true, isNew: false, store: { name: 'Aarohi', logoUrl: '' },
  whatsapp: { available: true, connected: true }, limits: { perDay: 2, offers: 1, quiet: { start: 22, end: 8 }, orderUpdates: 'always' },
  messages: MESSAGES(), days: [{ day: 3, id: 'cart_abandon', way: 'push', sent: 5, earned: 1500 }], ...extra,
});
let page;
const setup = async (extra, width = 1300) => {
  window.innerWidth = width;
  page = PAGE(extra);
  render(<AutomationScreen shop={SHOP} />);
  await screen.findByRole('button', { name: /^(Left the cart)$/ });
};
const sent = () => apiSend.mock.calls.map(([url, method, body]) => [url.split(SHOP)[1], method, body]);
const flip = (name) => fireEvent.click(screen.getByRole('switch', { name }));

beforeEach(() => {
  jest.clearAllMocks();
  mockEmbed.done = true;
  window.history.replaceState({}, '', `/admin/automation?shop=${SHOP}&host=h`);
  apiGet.mockImplementation((url) => {
    if (url.includes('/products')) return Promise.resolve([{ id: 1, title: 'Blue Cotton Kurta', price: '799.00', status: 'active', imageUrl: 'https://cdn.shopify.com/k.jpg' }]);
    if (url.includes('/page')) return Promise.resolve(page);
    if (url.includes('/messages/')) return Promise.resolve({ message: MESSAGES().find((m) => url.endsWith(m.id)) });
    return Promise.resolve({});
  });
  apiSend.mockImplementation((url, method, body) => {
    if (url.endsWith('/page')) return Promise.resolve({ enabled: body.enabled ?? page.enabled, limits: { ...page.limits, ...body } });
    const m = page.messages.find((x) => url.endsWith(x.id));
    const ways = Object.fromEntries(Object.entries(m.ways).map(([w, v]) => [w, { ...v, on: body.ways && w in body.ways ? body.ways[w] : v.on, ...(body.words && body.words.way === w ? { title: body.words.title, body: body.words.body, mine: true } : {}) }]));
    return Promise.resolve({ message: { ...m, ways, timing: body.timing || m.timing } });
  });
});

describe('what the seller sees', () => {
  test('opens on Left the cart, with the message, its numbers and the words on a phone', async () => {
    await setup();
    expect(screen.getByRole('button', { name: 'Left the cart' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('When a customer fills a cart but doesn’t order')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'What your customer sees: You left something. Come back.' })).toBeInTheDocument();
    expect(screen.getByText('Earned each day')).toBeInTheDocument();
    expect(screen.getAllByText('₹1,500').length).toBeGreaterThan(1);
    expect(screen.getByRole('combobox', { name: 'Cart left behind: when it goes out' })).toHaveValue('2'); // the seller's own wait stays
  });

  test('by platform: only that platform, WhatsApp counts read instead of orders', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'By platform' }));
    expect(screen.getByRole('button', { name: 'Notifications' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }));
    expect(screen.queryByRole('button', { name: 'Cart left behind' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Order placed' })).toHaveAttribute('aria-pressed', 'true'); // the first one that goes out
    expect(screen.getByText('Read')).toBeInTheDocument();
    expect(screen.queryByText('Earned')).not.toBe(null); // the list's heading; the dark side has none
    fireEvent.click(screen.getByRole('button', { name: 'Checkout left behind' }));
    expect(screen.getByRole('combobox', { name: 'Checkout left behind: when it goes out' })).toHaveValue('5');
  });

  test('?event= opens that message', async () => {
    window.history.replaceState({}, '', `/admin/automation?shop=${SHOP}&event=browse_abandon`);
    await setup();
    expect(await screen.findByRole('button', { name: 'Looked, didn’t add' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('without WhatsApp for the store nothing speaks of it', async () => {
    await setup({ whatsapp: { available: false, connected: false } });
    expect(document.body.textContent).not.toContain('WhatsApp');
    fireEvent.click(screen.getByRole('button', { name: 'After they order' })); // its only message needs WhatsApp
    expect(screen.getByRole('button', { name: 'Left the cart' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a store that has not sent anything reads when each message goes out, and can connect WhatsApp', async () => {
    await setup({ isNew: true, days: [], whatsapp: { available: true, connected: false } });
    expect(screen.getByText('Notifications and emails are on.')).toBeInTheDocument();
    expect(screen.getByText('Your first order shows here')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(mockConnect.start).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'After they order' }));
    expect(screen.getByText('Needs WhatsApp')).toBeInTheDocument();
  });

  test('app not switched on in the theme: that comes first', async () => {
    mockEmbed.done = false;
    await setup({ isNew: true, whatsapp: { available: true, connected: false } });
    expect(screen.getByText('Switch the app on in your theme first.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open theme' }));
    expect(mockEmbed.openEditor).toHaveBeenCalled();
  });

  test('a message that was never set up links to its own page', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Bring them back' }));
    expect(screen.getAllByRole('link', { name: 'Set up' })[0]).toHaveAttribute('href', `/admin/back-in-stock?shop=${SHOP}&host=h`);
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull();
  });

  test('page does not load: says so and tries again', async () => {
    window.innerWidth = 1300;
    apiGet.mockImplementationOnce(() => Promise.reject(new Error('Server is waking up'))).mockImplementationOnce(() => Promise.reject(new Error('Server is waking up')));
    page = PAGE();
    render(<AutomationScreen shop={SHOP} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Server is waking up');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Left the cart' })).toBeInTheDocument();
  });
});

describe('changing a message', () => {
  test('off switches every way off; on brings back the ways it had, never WhatsApp by itself', async () => {
    await setup();
    flip('Checkout left behind');
    flip('Checkout left behind');
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[0]).toEqual(['/messages/checkout_abandon', 'PATCH', { ways: { push: false } }]);
    expect(sent()[1]).toEqual(['/messages/checkout_abandon', 'PATCH', { ways: { push: true } }]);
  });

  test('a message that was off all along starts with notifications and emails', async () => {
    await setup({ messages: MESSAGES().map((m) => (m.id === 'checkout_abandon' ? { ...m, ways: { whatsapp: WA, push: words(false, 'A', 'B'), email: words(false, 'A', 'B') } } : m)) });
    flip('Checkout left behind');
    await waitFor(() => expect(sent()).toEqual([['/messages/checkout_abandon', 'PATCH', { ways: { push: true, email: true } }]]));
  });

  test('one way, the timing', async () => {
    await setup();
    flip('Cart left behind: Email');
    fireEvent.change(screen.getByRole('combobox', { name: 'Cart left behind: when it goes out' }), { target: { value: 'best' } });
    await waitFor(() => expect(sent()).toEqual([
      ['/messages/cart_abandon', 'PATCH', { ways: { email: false } }],
      ['/messages/cart_abandon', 'PATCH', { timing: { when: 'best', minutes: 2 } }],
    ]));
  });

  test('a refused change is put back and says why', async () => {
    await setup();
    apiSend.mockImplementationOnce(() => Promise.reject(new Error('Connect WhatsApp first.')));
    flip('Cart left behind');
    expect(await screen.findByRole('alert')).toHaveTextContent('Connect WhatsApp first.');
    expect(screen.getByRole('switch', { name: 'Cart left behind' })).toHaveAttribute('aria-checked', 'true');
  });

  test('new words show on the phone while typing and are saved', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Your kurta waits' } });
    expect(screen.getByRole('img', { name: /Your kurta waits/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent()).toEqual([['/messages/cart_abandon', 'PATCH', { words: { way: 'push', title: 'Your kurta waits', body: 'Come back.' } }]]));
    expect(await screen.findByRole('button', { name: 'Edit message' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Your kurta waits/ })).toBeInTheDocument();
  });

  test('a save that fails keeps the words in the box', async () => {
    await setup();
    apiSend.mockImplementationOnce(() => Promise.reject(new Error('Use at most 65 letters in the title.')));
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use at most 65 letters');
    expect(screen.getByLabelText('Title')).toHaveValue('X');
  });

  test('leaving changed words asks first, on the page and on a link', async () => {
    await setup();
    const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: '/admin/queue', textContent: 'Queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Just looking' }));
    expect(screen.getByText('Leave without saving?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(screen.getByLabelText('Message')).toHaveValue('New');
    fireEvent.click(link);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(mockPush).toHaveBeenCalledWith('/admin/queue');
    link.remove();
  });

  test('WhatsApp: a field lands where the cursor is, and words Meta is checking are the ones to edit', async () => {
    await setup({ messages: MESSAGES().map((m) => (m.id === 'order_placed' ? { ...m, ways: { whatsapp: { ...m.ways.whatsapp, checking: true, latest: 'Thanks ' } } } : m)) });
    fireEvent.click(screen.getByRole('button', { name: 'After they order' }));
    expect(screen.getByText('Meta is checking your new words. Until then the old message goes out.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
    expect(screen.getByLabelText('Message')).toHaveValue('Thanks ');
    fireEvent.click(screen.getByRole('button', { name: 'Customer name' }));
    expect(screen.getByLabelText('Message')).toHaveValue('Thanks {Customer name}');
  });

  test('words the AI has not written yet are asked for once', async () => {
    await setup({ messages: MESSAGES().map((x) => (x.id === 'cart_abandon' ? { ...x, ways: { ...x.ways, push: { on: true, title: '', body: '', ready: false } } } : x)) });
    expect(await screen.findByRole('img', { name: 'What your customer sees: You left something. Come back.' })).toBeInTheDocument();
    expect(apiGet.mock.calls.filter(([u]) => u.endsWith('/messages/cart_abandon'))).toHaveLength(1);
  });
});

test('limits and the main switch are saved', async () => {
  await setup();
  fireEvent.click(screen.getByRole('button', { name: 'Max 2 a day per customer' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Messages' }), { target: { value: '1' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Offers' }), { target: { value: '2' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Quiet time' }), { target: { value: '0-0' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Order updates' }), { target: { value: 'count' } });
  await act(async () => flip('Send automatically'));
  expect(sent()).toEqual([
    ['/page', 'PATCH', { perDay: 1 }], ['/page', 'PATCH', { offers: 2 }], ['/page', 'PATCH', { quiet: { start: 0, end: 0 } }], ['/page', 'PATCH', { orderUpdates: 'count' }], ['/page', 'PATCH', { enabled: false }],
  ]);
});

test('on a phone a message opens on top of the list and Escape closes it', async () => {
  await setup({}, 390);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Checkout left behind' }));
  const sheet = within(screen.getByRole('dialog', { name: 'Checkout left behind' }));
  expect(sheet.getByRole('switch', { name: 'Checkout left behind: Notification' })).toBeInTheDocument();
  fireEvent.click(sheet.getByRole('button', { name: 'WhatsApp' }));
  expect(sheet.getByRole('switch', { name: 'Checkout left behind: WhatsApp' })).toHaveAttribute('aria-checked', 'false');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

describe('words and sums', () => {
  test('sizes, timing and quiet time', () => {
    expect([390, 900, 1216, 2336].map(sizeOf)).toEqual(['ph', 'slim', 'lap', 'big']);
    expect([2, 60, 1440, 4320].map(laterText)).toEqual(['2 minutes later', '1 hour later', '1 day later', '3 days later']);
    expect(timeChoices({ when: 'after', minutes: 2 }).map(([v]) => v)).toEqual(['best', '2', '5', '30', '60', '180', '1440']);
    expect(timeChoices({ when: 'best', minutes: 2 }, 'whatsapp').map(([v]) => v)).toEqual(['5', '30', '60', '180', '1440']);
    expect(quietChoices({ start: 23, end: 7 })[0]).toEqual(['23-7', '11 pm to 7 am']);
  });

  test('fields read like a real message for this store', () => {
    const [, , checkout, order, stock] = MESSAGES();
    const about = { store: { name: 'Aarohi' }, product: { title: 'Kurta', price: '799' }, money: (n) => `₹${n}`, shop: SHOP };
    expect(fill('Hi {Customer name}: {Items} {Cart link} {Unknown}', samplesFor(checkout, 'whatsapp', about))).toBe(`Hi Priya: Kurta https://${SHOP}/cart {Unknown}`);
    expect(samplesFor(order, 'whatsapp', about).total).toBe('₹799 (cash on delivery)');
    expect(fill('{product} {oldPrice} {price}', samplesFor(stock, 'push', about))).toBe('Kurta ₹799 ₹639');
  });

  test('WhatsApp read is not counted as tapped, and its chart counts messages', () => {
    const numbers = { whatsapp: { sent: 5, tapped: 4, orders: 0, earned: 0 }, push: { sent: 2, tapped: 1, orders: 1, earned: 10 } };
    expect(sumOf(numbers, ['whatsapp', 'push'])).toEqual({ sent: 7, tapped: 1, orders: 1, earned: 10 });
    const days = [{ day: 1, id: 'a', way: 'whatsapp', sent: 3, earned: 0 }, { day: 2, id: 'a', way: 'push', sent: 1, earned: 10 }, { day: 40, id: 'a', way: 'push', sent: 1, earned: 10 }];
    const data = { days, dayCount: 2, monthStart: '2026-12-01T00:00:00.000Z' };
    expect(chartOf(data, [{ id: 'a' }], 'platform', 'whatsapp')).toMatchObject({ count: true, values: [3, 0], month: 'Dec' });
    expect(chartOf(data, [{ id: 'a' }], 'event', 'cart')).toMatchObject({ count: false, values: [0, 10], bars: [0, 88] });
    expect(withoutWhatsApp(MESSAGES()).map((m) => m.id)).not.toContain('order_placed');
    // News about an order: how many went out, never "₹0".
    expect(sells({ id: 'order_shipped' }, ['push'])).toBe(false);
    expect(sells({ id: 'browse_abandon' }, ['push'])).toBe(true);
    expect(tabsOf('platform', false).map((t) => t.id)).toEqual(['push', 'email']);
  });

  test('the same names on every screen as on the server', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../backend/utils/automationEvents.js'), 'utf8');
    const server = Object.fromEntries([...src.matchAll(/key: '(\w+)', label: (["'])(.*?)\2,/g)].map((x) => [x[1], x[3].replace("'", '’')]));
    expect(Object.keys(server)).toHaveLength(12);
    const news = fs.readFileSync(path.join(__dirname, '../../backend/utils/orderUpdates.js'), 'utf8'); // phase 185
    [...news.matchAll(/key: '(\w+)'.*?label: '(.*?)'/g)].forEach((x) => { server[x[1]] = x[2]; });
    expect(Object.keys(server)).toHaveLength(15);
    const offers = fs.readFileSync(path.join(__dirname, '../../backend/utils/orderOffers.js'), 'utf8'); // phase 186
    [...offers.matchAll(/type: '(offer_\w+)', name: '(.*?)'/g)].forEach((x) => { server[x[1]] = `Offer, ${x[2].toLowerCase()}`; });
    expect(Object.keys(server)).toHaveLength(21);
    expect(MESSAGE_NAMES).toEqual(server);
  });
});
