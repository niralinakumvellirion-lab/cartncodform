/**
 * Phase 186 — the Offers tab of the Automation page: the list, ideas, writing an offer, its messages and what is saved.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import AutomationScreen from '../app/admin/automation/AutomationScreen';
import { change, fillOffer, goesOut, openIdeas, placesOf, same, samplesOf, sentenceOf, summaryOf, ticketOf } from '../app/admin/automation/offerModel';
import { tabsOf } from '../app/admin/automation/model';

const server = require('../../backend/utils/orderOffers');

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams(window.location.search), usePathname: () => '/admin/automation' }));
const mockConnect = { start: jest.fn(), busy: false, err: '', ready: true };
jest.mock('../app/admin/lib/useWhatsAppConnect', () => ({ useWhatsAppConnect: () => mockConnect }));
jest.mock('../app/admin/components/useEmbedSetup', () => ({ __esModule: true, default: () => ({ done: true, opened: false, openEditor: jest.fn(), markDone: jest.fn() }) }));
jest.mock('../app/admin/components/money', () => ({ useMoney: () => (n) => `₹${Number(n).toLocaleString('en-IN')}` }));

const SHOP = 'test.myshopify.com';
const KURTA = { kind: 'product', productId: '1', title: 'Blue Cotton Kurta', handle: 'kurta', image: null };
const terms = (extra = {}) => ({ buy: { kind: 'any' }, give: { kind: 'amount', value: 200 }, target: { kind: 'next' }, opens: 'done', days: 10, off: [], words: {}, ...extra });
const SAVED = (extra = {}) => ({ ...terms({ buy: KURTA }), id: 'o1', enabled: true, numbers: { got: 38, waiting: 8, used: 9, earned: 8091 }, sent: { placed: 46, last: 13 }, isNew: false, ...extra });
const IDEAS = [
  { id: 'again', why: { kind: 'once', n: 214 }, offer: terms() },
  { id: 'online', why: { kind: 'cod', n: 7 }, offer: terms({ buy: { kind: 'cod' }, target: { kind: 'online' }, give: { kind: 'amount', value: 100 } }) },
  { id: 'own', why: null, offer: terms({ give: { kind: 'percent', value: 10 } }) },
];
const TEXTS = {
  words: Object.fromEntries(['now', 'ship', 'done'].map((opens) => [opens, Object.fromEntries(server.KEYS.map((k) => [k, { push: server.wordsAt(opens, k, 'push'), email: server.wordsAt(opens, k, 'email') }]))])),
  whatsapp: { words: { delivered: 'Hi {customer name}, {offer} is ready. {code}', reminder: 'Still yours: {offer}. {code}', last: 'Last day tomorrow: {offer}' }, checking: false },
};
const OFFERS = (extra = {}) => ({ month: 'now', currency: 'INR', offers: [SAVED()], ideas: IDEAS, days: [{ day: 3, used: 1, earned: 899 }], ...TEXTS, ...extra });
const order = (id, on) => ({ id, group: 'done', name: id, says: 'x', cart: false, timing: null, setup: null, numbers: {}, ways: { whatsapp: { on, title: '', body: 'Hi {Customer name}, order {Order number}', ready: true, mine: false, fields: [], examples: { 'Order number': '#1002' }, photo: true, buttons: ['Track order'] } } });
const CART = { id: 'cart_abandon', group: 'cart', name: 'Cart left behind', says: 'x', cart: true, timing: { when: 'best', minutes: 30 }, setup: null, numbers: {}, ways: { push: { on: true, title: 'You left something', body: 'Come back.', ready: true, mine: false } } };
const PAGE = (extra = {}) => ({
  month: 'now', monthStart: '2026-12-01T00:00:00.000Z', dayCount: 26, enabled: true, isNew: false, store: { name: 'Aarohi', logoUrl: '' },
  whatsapp: { available: true, connected: true }, limits: { perDay: 2, offers: 1, quiet: { start: 22, end: 8 }, orderUpdates: 'always' },
  messages: [CART, order('order_placed', true), order('order_shipped', false)], days: [], ...extra,
});
let page;
let offers;
const setup = async ({ width = 1300, ...extra } = {}, list = {}) => {
  window.innerWidth = width;
  page = PAGE(extra);
  offers = OFFERS(list);
  render(<AutomationScreen shop={SHOP} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Offers' }));
  await screen.findByRole('button', { name: /^Second order/ });
};
const click = (name) => fireEvent.click(screen.getAllByRole('button', { name })[0]);
const pick = async (name, value) => { await act(async () => { fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } }); }); };
const sent = () => apiSend.mock.calls.map(([url, method, body]) => [url.split(SHOP)[1], method, body]);
const seen = () => screen.getByRole('img', { name: /^What your customer sees/ }).getAttribute('aria-label');

beforeEach(() => {
  jest.clearAllMocks();
  delete window.shopify;
  window.history.replaceState({}, '', `/admin/automation?shop=${SHOP}&host=h`);
  apiGet.mockImplementation((url) => {
    if (url.includes('/products')) return Promise.resolve([{ id: 1, title: 'Blue Cotton Kurta', price: '799.00', status: 'active', imageUrl: 'https://cdn.shopify.com/k.jpg' }]);
    if (url.includes('/offers')) return Promise.resolve(offers);
    if (url.includes('/page')) return Promise.resolve(page);
    return Promise.resolve({});
  });
  apiSend.mockImplementation((url, method, body) => {
    if (url.endsWith('/test')) return Promise.resolve({ sent: true });
    if (method === 'POST') return Promise.resolve({ offer: { ...body, id: 'o2', enabled: true, numbers: { got: 0, waiting: 0, used: 0, earned: 0 }, sent: {}, isNew: true } });
    return Promise.resolve({ offer: { ...SAVED(), ...body } });
  });
});

describe('the list', () => {
  test('offers with their numbers, ideas with the reason, and the tracking page beside them', async () => {
    await setup();
    expect(screen.getByRole('button', { name: '₹200 off after Blue Cotton Kurta' })).toHaveAttribute('aria-pressed', 'true');
    ['Waiting', 'Used', 'Earned'].forEach((t) => expect(screen.getAllByText(t).length).toBe(2)); // the heading and the dark side
    expect(screen.getAllByText('₹8,091')).toHaveLength(2);
    expect(screen.getByText('Ideas from your last 60 days of orders')).toBeInTheDocument();
    expect(screen.getByText('214 bought only once')).toBeInTheDocument();
    expect(screen.getByText('7 in 10 orders are COD')).toBeInTheDocument();
    expect(seen()).toBe('What your customer sees: Arriving today. ₹200 off your next order');
    expect(apiGet.mock.calls.filter(([u]) => u.includes('/offers'))).toHaveLength(1);
  });

  test('a switch saves at once and goes back when the server refuses', async () => {
    await setup();
    const name = '₹200 off after Blue Cotton Kurta';
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name })); });
    expect(sent()).toEqual([['/offers/o1', 'PATCH', { enabled: false }]]);
    expect(screen.getByRole('switch', { name })).toHaveAttribute('aria-checked', 'false');
    apiSend.mockRejectedValueOnce(new Error('Another offer is running for this product. Switch it off first.'));
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name })); });
    expect(screen.getByRole('switch', { name })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent('Switch it off first.');
  });

  test('a new store sees ideas to start with and no numbers', async () => {
    await setup({ isNew: true, whatsapp: { available: true, connected: false } }, { offers: [], days: [], ideas: IDEAS.map((i) => ({ ...i, why: null })) });
    expect(screen.getByText('Ideas to start with')).toBeInTheDocument();
    expect(screen.getByText('Your first offer')).toBeInTheDocument();
    expect(screen.queryByText('Got it')).toBeNull();
    click('Create offer');
    expect(screen.getByRole('button', { name: 'Start offer' })).toBeInTheDocument();
  });

  test('waiting for Meta is said once, at the top', async () => {
    await setup({}, { whatsapp: { ...TEXTS.whatsapp, checking: true } });
    expect(screen.getByText(/Meta is checking your offer messages/)).toBeInTheDocument();
  });

  test('offers that do not load can be asked again', async () => {
    window.innerWidth = 1300;
    page = PAGE();
    offers = OFFERS();
    render(<AutomationScreen shop={SHOP} />);
    const tab = await screen.findByRole('button', { name: 'Offers' });
    apiGet.mockImplementationOnce(() => Promise.reject(new Error('Server is waking up')));
    fireEvent.click(tab);
    expect(await screen.findByText('Server is waking up')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Second order' })).toBeInTheDocument();
  });
});

describe('writing an offer', () => {
  test('an idea opens filled in; the sentence, the steps and Start offer', async () => {
    await setup();
    click('Second order');
    expect(screen.getByRole('combobox', { name: 'What they buy' })).toHaveValue('any');
    await pick('What they get', 'percent:15');
    await pick('When it opens', 'ship');
    await pick('How long it lasts', '15');
    fireEvent.click(screen.getByRole('switch', { name: 'Reminder' }));
    expect(screen.getByText('5 messages')).toBeInTheDocument();
    await act(async () => click('Start offer'));
    expect(sent()).toEqual([['/offers', 'POST', terms({ give: { kind: 'percent', value: 15 }, opens: 'ship', days: 15, off: ['reminder'] })]]);
    expect(screen.getByRole('button', { name: '15% off after any order' })).toHaveAttribute('aria-pressed', 'true'); // in the list, open beside it
    expect(screen.queryByRole('button', { name: 'Second order' })).toBeNull(); // done, so no longer an idea
  });

  test('the server says no: its words stay by the button and nothing is lost', async () => {
    await setup();
    click('Second order');
    apiSend.mockRejectedValueOnce(new Error('Another offer is running for every order. Switch it off first.'));
    await act(async () => click('Start offer'));
    expect(screen.getByRole('alert')).toHaveTextContent('Another offer is running for every order.');
    await pick('What they buy', 'cod');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a product from Shopify’s own list; free delivery is never for one product', async () => {
    window.shopify = { resourcePicker: jest.fn().mockResolvedValue([{ id: 'gid://shopify/Product/77', title: 'Potli Bag', handle: 'potli', images: [{ originalSrc: 'https://cdn.shopify.com/p.jpg' }] }]) };
    await setup();
    click('Your own offer');
    await pick('On what', '__pick');
    expect(screen.getByRole('combobox', { name: 'On what' })).toHaveValue('p:77');
    await pick('What they get', 'free');
    expect(screen.getByRole('combobox', { name: 'On what' })).toHaveValue('next');
    window.shopify.resourcePicker.mockResolvedValueOnce(undefined); // closed without choosing
    await pick('What they buy', '__pick');
    expect(screen.getByRole('combobox', { name: 'What they buy' })).toHaveValue('any');
    let close;
    window.shopify.resourcePicker.mockClear().mockReturnValueOnce(new Promise((r) => { close = r; }));
    await pick('What they buy', '__pick');
    await pick('What they buy', '__pick'); // a second letter typed while it is open
    expect(window.shopify.resourcePicker).toHaveBeenCalledTimes(1);
    expect(window.shopify.resourcePicker.mock.calls[0][0].filter).toEqual({ variants: false, draft: false, archived: false });
    await act(async () => close(undefined));
    await pick('What they buy', '__pick'); // closed, so it can open again
    expect(screen.getByRole('combobox', { name: 'What they buy' })).toHaveValue('p:77');
  });

  test('what the customer sees at each step and place', async () => {
    await setup();
    click('Second order');
    expect(seen()).toBe('What your customer sees: Order confirmed. ₹200 off your next order');
    click('WhatsApp');
    expect(seen()).toContain('Hi Priya, order #1002');
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull();
    click('Delivered');
    expect(seen()).toContain('₹200 off your next order is ready. PRIYA200-K7QD');
    click('Tracking page');
    click('Ends tomorrow'); // the order is long over: no tracking page any more
    expect(screen.queryByRole('button', { name: 'Tracking page' })).toBeNull();
    expect(seen()).toContain('Last day tomorrow');
  });

  test('own words for one step and place, saved with the offer', async () => {
    await setup();
    click('₹200 off after Blue Cotton Kurta');
    click('Open offer');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    click('Notification');
    click('Edit message');
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Thank you' } });
    click('Done');
    expect(seen()).toContain('Thank you.');
    await act(async () => click('Save'));
    const [[url, method, body]] = sent();
    expect([url, method, body.words]).toEqual(['/offers/o1', 'PATCH', { placed: { push: { title: 'Thank you', body: TEXTS.words.done.placed.push.body } } }]);
  });

  test('leaving with changes asks first', async () => {
    await setup();
    click('Second order');
    click('Back');
    expect(screen.getByText('Earned each day')).toBeInTheDocument(); // nothing changed: straight back
    click('Second order');
    await pick('How long it lasts', '30');
    click('Back');
    expect(screen.getByText('Leave without saving?')).toBeInTheDocument();
    click('Stay');
    expect(screen.getByRole('combobox', { name: 'How long it lasts' })).toHaveValue('30');
    click('Left the cart');
    click('Leave');
    expect(screen.queryByRole('combobox', { name: 'How long it lasts' })).toBeNull();
    expect(apiSend).not.toHaveBeenCalled();
  });

  test('a test email of the step that is open', async () => {
    await setup();
    click('Second order');
    click('Reminder');
    await act(async () => click('Email me a test'));
    expect(sent()).toEqual([['/offers/test', 'POST', { offer: terms(), step: 'reminder' }]]);
    expect(screen.getByRole('button', { name: 'Test sent' })).toBeInTheDocument();
  });

  test('without WhatsApp connected: a button to connect, and no cost', async () => {
    await setup({ whatsapp: { available: true, connected: false } });
    click('Second order');
    fireEvent.click(within(screen.getByRole('group', { name: 'Where they see it' })).getByRole('button', { name: 'WhatsApp' }));
    click('Connect WhatsApp');
    expect(mockConnect.start).toHaveBeenCalled();
    expect(screen.queryByText('per customer on WhatsApp')).toBeNull();
  });

  test('on a phone it opens on top of the list', async () => {
    await setup({ width: 390 });
    expect(screen.queryByRole('dialog')).toBeNull();
    click('Your own offer');
    const sheet = within(screen.getByRole('dialog', { name: 'New offer' }));
    expect(sheet.getByRole('combobox', { name: 'What they get' })).toHaveValue('percent:10');
    await act(async () => fireEvent.click(sheet.getByRole('button', { name: 'Start offer' })));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('switch', { name: '10% off after any order' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('words and sums', () => {
  const money = (n) => `₹${n}`;
  test('only By event has the tab', () => {
    expect(tabsOf('event').map((t) => t.name)).toEqual(['Just looking', 'Left the cart', 'After they order', 'Bring them back', 'Offers']);
    expect(tabsOf('platform', true).map((t) => t.id)).not.toContain('offer');
  });

  test('says exactly what the server will send', () => {
    [terms(), terms({ give: { kind: 'percent', value: 15 }, target: KURTA }), terms({ give: { kind: 'free' } }), terms({ target: { kind: 'online' } })].forEach((o) => {
      const { offer } = samplesOf(o, { money, product: { title: 'Kurta' } });
      expect(offer).toBe(server.offerText(o, 'INR'));
      ['{Offer} opens.', 'Good news. {offer}!', 'Use {code} for {offer}'].forEach((t) => expect(fillOffer(t, { offer, code: 'X' })).toBe(server.fill(t, { offer, code: 'X' })));
    });
    expect(fillOffer('{Unknown}', {})).toBe('{Unknown}');
    expect([5, 7, 10, 15, 30].map((days) => goesOut(terms({ days }))[4][0])).toEqual([5, 7, 10, 15, 30].map((d) => `${server.halfway(d)} days later`));
  });

  test('the choices suit the store’s currency and what is chosen', () => {
    expect(sentenceOf(terms({ give: { kind: 'amount', value: 75 } }), money, 'USD').give.list.map(([v]) => v).filter((v) => v.startsWith('amount'))).toEqual([5, 10, 15, 20, 50, 75, 100].map((n) => `amount:${n}`));
    expect(sentenceOf(terms({ give: { kind: 'free' } }), money, 'INR').target.list.map(([v]) => v)).toEqual(['next', 'online']);
    expect(change(terms({ words: { placed: {} } }), 'opens', 'now').words).toEqual({});
    expect(placesOf(5, true).map(([w]) => w)).toEqual(['whatsapp', 'push', 'email']);
    expect(placesOf(0, false).map(([w]) => w)).toEqual(['track', 'push', 'email']);
  });

  test('messages, days and Meta’s price add up', () => {
    const messages = [order('order_placed', true), order('order_shipped', false)];
    expect(summaryOf(terms(), { messages, linked: true, currency: 'INR' })).toEqual({ count: '6 messages', span: 'over 13 days, one at a time', cost: `₹${(0.115 + 3 * 0.8631).toFixed(2)}` });
    expect(summaryOf(terms({ off: ['delivered', 'reminder', 'last'], opens: 'now' }), { messages, linked: true, currency: 'INR' })).toEqual({ count: '3 messages', span: 'over 10 days, one at a time', cost: '₹0.12' });
    expect(summaryOf(terms(), { messages, linked: true, currency: 'USD' }).cost).toBeNull();
  });

  test('the ticket, ideas already used and unchanged offers', () => {
    expect(ticketOf(terms(), 2, money)).toMatchObject({ at: 2, open: false, head: 'Arriving today', when: 'Opens when this arrives' });
    expect(ticketOf(terms({ target: KURTA }), 3, money)).toMatchObject({ open: true, code: 'PRIYA200-K7QD', on: 'on Blue Cotton Kurta' });
    expect(openIdeas(IDEAS, [SAVED({ buy: { kind: 'any' } })]).map((i) => i.id)).toEqual(['online', 'own']);
    expect(openIdeas(IDEAS, [SAVED({ buy: { kind: 'any' }, enabled: false })])).toHaveLength(3);
    expect(same(terms({ off: ['last', 'placed'] }), terms({ off: ['placed', 'last'] }))).toBe(true);
    expect(same(terms(), terms({ days: 15 }))).toBe(false);
  });
});
