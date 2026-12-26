/**
 * Admin "Back in stock" screen + preview (jsdom + React Testing Library).
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import BackInStockScreen, { cornerValue, formatMoney, waitingSince } from '../app/admin/screens/BackInStock';
import BackInStockPreview, { restockText, restockRadius, RESTOCK_TEXT_DEFAULTS } from '../app/admin/screens/BackInStockPreview';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

const SHOP = 'test.myshopify.com';
const SETTINGS = {
  enabled: true, channels: { push: true, email: true }, accentColor: '#111827', buttonRadius: 8,
  texts: { ...RESTOCK_TEXT_DEFAULTS },
};
const OVERVIEW = {
  waitingTotal: 3,
  waiting: [{ variantId: '10', productTitle: 'Cotton Kurta', variantTitle: 'M', imageUrl: '', count: 2, push: 1, email: 1, since: new Date().toISOString() }],
  last30: { sent: 12, clicked: 5, orders: 2, revenue: 2598 },
};

const PEOPLE = [
  { id: 'r1', variantId: '10', channel: 'email', email: 'asha@example.com', customerId: '55', profileId: 'p1', createdAt: new Date().toISOString() },
  { id: 'r2', variantId: '10', channel: 'push', email: null, customerId: null, profileId: null, createdAt: new Date().toISOString() },
];

let WA_TO_SEND = [];

function mockApi(settings = SETTINGS, overview = OVERVIEW) {
  apiGet.mockImplementation((url) => Promise.resolve(
    url.endsWith('/overview') ? JSON.parse(JSON.stringify(overview))
      : url.includes('/waiting') ? { people: PEOPLE }
        : url.endsWith('/whatsapp') ? { toSend: WA_TO_SEND }
          : { settings: JSON.parse(JSON.stringify(settings)) }
  ));
  apiSend.mockImplementation((url, method, body) => Promise.resolve({ settings: body.settings }));
}

beforeEach(() => {
  jest.clearAllMocks();
  WA_TO_SEND = [];
  mockApi();
});

async function renderScreen() {
  render(<BackInStockScreen shop={SHOP} />);
  await screen.findByRole('switch', { name: 'Turn on Back in stock' });
}
async function saved() {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  const [url, method, body] = apiSend.mock.calls[0];
  expect(url).toBe(`/api/restock/${SHOP}/config`);
  expect(method).toBe('PUT');
  return body.settings;
}
const lit = () => Array.from(document.querySelectorAll('.bp .is-hl'));
// Phase 191: three tabs (Waiting list · Notify me button · Alerts); an alert's words open under its row.
const openTab = (name) => fireEvent.click(within(screen.getByRole('group', { name: 'Back in stock' })).getByRole('button', { name }));
function openPanel() {
  openTab('Notify me button');
  const t = screen.queryByRole('button', { name: 'Change the words' });
  if (t) fireEvent.click(t);
}
function openAlert(name) {
  openTab('Alerts');
  fireEvent.click(within(screen.getByRole('group', { name: 'Alerts' })).getByRole('button', { name }));
}
const message = () => screen.getByRole('img', { name: /^What your customer sees/ });

describe('helpers', () => {
  test('corner value, money, waiting since', () => {
    expect(cornerValue(undefined)).toBe(8);
    expect(cornerValue(99)).toBe(24);
    expect(formatMoney(2598)).toBe('₹2,598');
    expect(waitingSince(Date.now())).toBe('today');
    expect(waitingSince(Date.now() - 3 * 24 * 3600 * 1000)).toBe('3 days');
  });
  test('preview text fills {product}/{size}; empty → default', () => {
    expect(restockText({ pushTitle: '{size} {product}!' }, 'pushTitle')).toBe('M Cotton Kurta!');
    expect(restockText({ pushTitle: '  ' }, 'pushTitle')).toBe('Cotton Kurta is back in stock 🎉');
    expect(restockRadius(24)).toBe('999px');
    expect(restockRadius(4)).toBe('4px');
  });
});

describe('Back in stock screen', () => {
  test('loads settings, results and the waiting list', async () => {
    await renderScreen();
    expect(apiGet).toHaveBeenCalledWith(`/api/restock/${SHOP}/config`);
    expect(apiGet).toHaveBeenCalledWith(`/api/restock/${SHOP}/overview`);
    const results = screen.getByRole('region', { name: 'Results' });
    await within(results).findByText('₹2,598');
    expect(within(results).getByText('12')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Waiting list' });
    expect(within(list).getByText('Cotton Kurta')).toBeInTheDocument();
    expect(within(list).getByTitle('1 by notification')).toBeInTheDocument();
    expect(within(list).getByTitle('1 by email')).toBeInTheDocument();
    expect(within(list).queryByTitle(/by WhatsApp/)).toBeNull();
  });

  test('View shows who is waiting for a size; Open customer goes to the customer', async () => {
    await renderScreen();
    const list = await screen.findByRole('list', { name: 'Waiting list' });
    const view = within(list).getByRole('button', { name: /View who is waiting for Cotton Kurta M/ });
    fireEvent.click(view);
    expect(apiGet).toHaveBeenCalledWith(`/api/restock/${SHOP}/waiting?variantId=10`);
    const people = await screen.findByRole('list', { name: 'People waiting' });
    expect(within(people).getByText('asha@example.com')).toBeInTheDocument();
    expect(within(people).getByText(/Logged-in customer/)).toBeInTheDocument();
    expect(within(people).getByText('No email yet')).toBeInTheDocument();
    fireEvent.click(within(people).getByRole('button', { name: 'Open customer' }));
    expect(mockPush).toHaveBeenCalledWith(`/admin/customers/p1?shop=${encodeURIComponent(SHOP)}`);
    fireEvent.click(within(list).getByRole('button', { name: /Hide who is waiting/ }));
    expect(screen.queryByRole('list', { name: 'People waiting' })).toBeNull();
  });

  test('empty waiting list shows a tip', async () => {
    mockApi(SETTINGS, { ...OVERVIEW, waitingTotal: 0, waiting: [] });
    await renderScreen();
    await screen.findByText(/No one is waiting yet/);
  });

  test('edits words, colour, corners and channels, then saves', async () => {
    await renderScreen();
    openPanel();
    fireEvent.change(screen.getByLabelText('Button in the panel'), { target: { value: 'Alert me' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Button corners' })).getByRole('button', { name: 'Pill' }));
    fireEvent.change(screen.getByLabelText('Colour hex'), { target: { value: '#ff0000' } });
    openAlert('Notification');
    fireEvent.change(screen.getByLabelText('Notification title'), { target: { value: '{product} is here!' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Notify by email' }));
    const s = await saved();
    expect(s.texts.buttonText).toBe('Alert me');
    expect(s.texts.pushTitle).toBe('{product} is here!');
    expect(s.buttonRadius).toBe(24);
    expect(s.accentColor).toBe('#ff0000');
    expect(s.channels).toEqual({ push: true, email: false });
    expect(screen.queryByLabelText('Email subject')).toBeNull(); // email texts hidden when email is off
  });

  test('cannot turn off both channels', async () => {
    await renderScreen();
    openTab('Alerts');
    fireEvent.click(screen.getByRole('switch', { name: 'Notify by email' }));
    expect(screen.getByRole('switch', { name: 'Notify by push' })).toBeDisabled();
    fireEvent.click(screen.getByRole('switch', { name: 'Notify by push' }));
    expect(screen.getByRole('switch', { name: 'Notify by push' })).toHaveAttribute('aria-checked', 'true');
  });

  test('off: no settings, people who asked stay listed; the switch turns it on and shows them', async () => {
    mockApi({ ...SETTINGS, enabled: false });
    await renderScreen();
    expect(screen.getByText('Back in stock is off.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Back in stock' })).toBeNull(); // no tabs, so no settings
    expect(screen.queryByRole('switch', { name: 'Notify by email' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Results' })).toBeInTheDocument(); // results stay visible
    fireEvent.click(screen.getByRole('switch', { name: 'Turn on Back in stock' }));
    await screen.findByRole('group', { name: 'Back in stock' }); // saved at once
    expect(apiSend.mock.calls[0][2].settings.enabled).toBe(true);
    openTab('Notify me button');
    expect(screen.getByLabelText('Button on the page')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Live preview' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  test('off and nobody asked yet: one line on what it does', async () => {
    mockApi({ ...SETTINGS, enabled: false }, { waitingTotal: 0, waiting: [], last30: { sent: 0, clicked: 0, orders: 0, revenue: 0 } });
    await renderScreen();
    expect(screen.getByText('Back in stock is off')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Results' })).toBeNull();
  });

  test('preview updates as you type', async () => {
    await renderScreen();
    openPanel();
    fireEvent.change(screen.getByLabelText('Sold-out line'), { target: { value: 'Gone for now' } });
    expect(within(screen.getByTestId('preview-box')).getByText('Gone for now')).toBeInTheDocument();
    openAlert('Notification');
    fireEvent.change(screen.getByLabelText('Notification text'), { target: { value: 'Size {size} is back!' } });
    expect(message()).toHaveAccessibleName(/Size M is back!/);
  });

  test('preview follows the tab and highlights the field being edited', async () => {
    await renderScreen();
    expect(screen.getByTestId('preview-box')).toBeInTheDocument(); // one part at a time: the button first
    expect(screen.queryByRole('img', { name: /^What your customer sees/ })).toBeNull();
    expect(lit()).toHaveLength(0);

    openPanel();
    fireEvent.focus(screen.getByLabelText('Sold-out line'));
    expect(lit().map((e) => e.className.split(' ')[0])).toEqual(['bp-sold']);

    fireEvent.focus(screen.getByLabelText('After signing up')); // switches the box to its "after" state
    expect(lit()[0].className).toContain('bp-done');

    openAlert('Email');
    expect(screen.queryByTestId('preview-box')).toBeNull();
    expect(message()).toHaveAccessibleName(/Cotton Kurta/);

    openTab('Notify me button');
    expect(screen.getByTestId('preview-box')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^What your customer sees/ })).toBeNull();
    expect(lit()).toHaveLength(0);
  });

  test('save error is shown', async () => {
    apiSend.mockRejectedValue(new Error('Use a colour like #111827'));
    await renderScreen();
    openTab('Notify me button');
    fireEvent.change(screen.getByLabelText('Colour hex'), { target: { value: '#12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use a colour like #111827');
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument(); // changes kept
  });
});

describe('preview', () => {
  test('email only: open panel with a 0% ring and the email option picked (field shown); no push, no bubble', () => {
    render(<BackInStockPreview settings={{ ...SETTINGS, channels: { push: false, email: true } }} />);
    expect(document.querySelector('.bp-trigger')).not.toBeNull();
    expect(document.querySelector('.bp-ringpct').textContent).toBe('0%');
    expect(document.querySelector('.bp-opt-em.is-on .bp-inputwrap')).not.toBeNull();
    expect(document.querySelector('.bp-opt-em .bp-chip')).toBeNull(); // only channel = 100%, no +%
    expect(document.querySelector('.bp-pushlink')).toBeNull();
  });

  test('Button state shows only the Notify me button; Replace Buy it now off shows the theme button', () => {
    render(<BackInStockPreview settings={{ ...SETTINGS, replaceBuyNow: false }} boxView="closed" />);
    expect(document.querySelector('.bp-panel')).toBeNull();
    expect(document.querySelector('.bp-tlabel').textContent).toBe('Notify me when it’s back');
    expect(document.querySelector('.bp-buynow')).not.toBeNull();
  });
});

describe('WhatsApp (seller sends by hand) and email wait', () => {
  test('turning WhatsApp on shows its words, message and the email wait; saves them', async () => {
    await renderScreen();
    openTab('Alerts');
    expect(screen.queryByLabelText('WhatsApp message')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Notify by whatsapp' })); // its words open at once
    fireEvent.change(screen.getByLabelText('WhatsApp message'), { target: { value: 'Hi, {product} is back: {link}' } });
    openAlert('Email');
    fireEvent.change(screen.getByLabelText('Send email alerts after'), { target: { value: '120' } });
    openPanel();
    fireEvent.change(screen.getByLabelText('Inside the WhatsApp box'), { target: { value: 'Your WhatsApp' } });
    const s = await saved();
    expect(s.channels).toEqual({ push: true, email: true, whatsapp: true });
    expect(s.texts.whatsappPlaceholder).toBe('Your WhatsApp');
    expect(s.texts.whatsappMessage).toBe('Hi, {product} is back: {link}');
    expect(s.emailDelayMinutes).toBe(120);
  });

  test('preview: Email and WhatsApp options with round selectors (+20% / +80%), ring at 0%, WhatsApp bubble', async () => {
    mockApi({ ...SETTINGS, channels: { push: true, email: true, whatsapp: true }, emailDelayMinutes: 240 });
    await renderScreen();
    const box = screen.getByTestId('preview-box');
    expect(within(box).getByText('Fastest')).toBeInTheDocument();
    expect(within(box).getByText('+80%')).toBeInTheDocument();
    expect(within(box).getByText('+20%')).toBeInTheDocument();
    expect(within(box).getByText('WhatsApp number')).toBeInTheDocument(); // WhatsApp picked in the open state
    expect(within(box).getByText('+91')).toBeInTheDocument();
    expect(within(box).getByText(/Also get a browser alert/)).toBeInTheDocument();
    expect(within(screen.getByTestId('preview-meter')).getByText('0%')).toBeInTheDocument();
    const opts = Array.from(box.querySelectorAll('.bp-opt')).map((e) => e.className);
    expect(opts[0]).toContain('bp-opt-em');
    expect(opts[1]).toContain('bp-opt-wa');
    openAlert('WhatsApp');
    expect(message()).toHaveAccessibleName(/Cotton Kurta \(M\) is back in stock/);
    expect(within(screen.getByRole('group', { name: 'Alerts' })).getByText('You send it')).toBeInTheDocument();
  });

  test('Send on WhatsApp card: opens the wa.me link and marks it sent', async () => {
    WA_TO_SEND = [{ id: 'a1', phone: '+919876543210', productTitle: 'Cotton Kurta', variantTitle: 'M', waLink: 'https://wa.me/919876543210?text=hi' }];
    await renderScreen();
    const card = await screen.findByRole('region', { name: 'Send on WhatsApp' });
    expect(within(card).getByText('+919876543210')).toBeInTheDocument();
    const link = within(card).getByRole('link', { name: 'Send on WhatsApp' });
    expect(link).toHaveAttribute('href', 'https://wa.me/919876543210?text=hi');
    expect(link).toHaveAttribute('target', '_blank');
    fireEvent.click(link);
    expect(apiSend).toHaveBeenCalledWith(`/api/restock/${SHOP}/whatsapp/a1/sent`, 'POST', {});
    expect(screen.queryByRole('region', { name: 'Send on WhatsApp' })).toBeNull();
  });

  test('no WhatsApp alerts → no card', async () => {
    await renderScreen();
    expect(screen.queryByRole('region', { name: 'Send on WhatsApp' })).toBeNull();
  });
});

describe('priority split (WhatsApp % / email %)', () => {
  const BOTH = { ...SETTINGS, channels: { push: true, email: true, whatsapp: true }, whatsappPercent: 80 };

  test('preview states: WhatsApp only 80% + add-email note, email only 20%, both 100% all set', async () => {
    mockApi(BOTH);
    await renderScreen();
    const states = screen.getByRole('group', { name: 'Box state' });
    fireEvent.click(within(states).getByRole('button', { name: 'WhatsApp 80%' }));
    const box = screen.getByTestId('preview-box');
    expect(within(screen.getByTestId('preview-meter')).getByText('80%')).toBeInTheDocument();
    expect(within(box).getByText('Done! Add email too to reach 100%.')).toBeInTheDocument();
    expect(box.querySelector('.bp-opt-wa.is-done')).not.toBeNull();
    expect(box.querySelector('.bp-opt-em:not(.is-done)')).not.toBeNull();
    expect(within(box).getAllByText('80%')).toHaveLength(2); // ring + the button's % pill

    fireEvent.click(within(states).getByRole('button', { name: 'Email 20%' }));
    expect(within(screen.getByTestId('preview-meter')).getByText('20%')).toBeInTheDocument();
    expect(within(box).getByText('Done! Add WhatsApp too to reach 100%.')).toBeInTheDocument();

    fireEvent.click(within(states).getByRole('button', { name: 'Both 100%' }));
    expect(within(screen.getByTestId('preview-meter')).getByText('100%')).toBeInTheDocument();
    expect(within(box).getByText('Done! We’ll tell you when M is back.')).toBeInTheDocument();
    expect(box.querySelector('.bp-opt')).toBeNull();
    expect(within(box).getByText('You’re on the list')).toBeInTheDocument();
  });

  test('changing the split: WhatsApp % box and email % box stay at 100 together; saved', async () => {
    mockApi(BOTH);
    await renderScreen();
    openPanel();
    fireEvent.change(screen.getByLabelText('WhatsApp priority in percent'), { target: { value: '70' } });
    expect(screen.getByLabelText('Email priority in percent')).toHaveValue(30);
    expect(within(screen.getByTestId('preview-box')).getByText('+70%')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email priority in percent'), { target: { value: '40' } });
    expect(screen.getByLabelText('WhatsApp priority in percent')).toHaveValue(60);
    fireEvent.change(screen.getByLabelText('Second line'), { target: { value: 'Your odds' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Replace Buy it now' }));
    const s = await saved();
    expect(s.whatsappPercent).toBe(60);
    expect(s.texts.chanceLabel).toBe('Your odds');
    expect(s.replaceBuyNow).toBe(false);
  });

  test('editing the split shows the WhatsApp-only state in the preview', async () => {
    mockApi(BOTH);
    await renderScreen();
    openTab('Notify me button');
    fireEvent.focus(screen.getByLabelText('WhatsApp priority in percent'));
    expect(within(screen.getByTestId('preview-meter')).getByText('80%')).toBeInTheDocument();
  });

  test('split control only when WhatsApp and email are both on', async () => {
    await renderScreen(); // WhatsApp off
    openPanel();
    expect(screen.queryByLabelText('WhatsApp priority in percent')).toBeNull();
  });
});

describe('one page, three tabs (phase 191)', () => {
  test('opens on the waiting list; until the block is on the store, one note with the link', async () => {
    await renderScreen();
    const tabs = within(screen.getByRole('group', { name: 'Back in stock' })).getAllByRole('button');
    expect(tabs.map((t) => t.textContent)).toEqual([expect.stringMatching(/^Waiting list/), 'Notify me button', 'Alerts']);
    expect(tabs[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Add the Notify me button to your product page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add to product page' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Button in the panel')).toBeNull();
  });

  test('one alert open at a time; panel words closed until asked for', async () => {
    await renderScreen();
    openTab('Notify me button');
    expect(screen.getByLabelText('Button on the page')).toBeInTheDocument();
    expect(screen.queryByLabelText('Button in the panel')).toBeNull();
    openPanel();
    expect(screen.getByLabelText('Button in the panel')).toBeInTheDocument();
    openAlert('Notification');
    expect(screen.queryByLabelText('Button on the page')).toBeNull();
    expect(screen.getByLabelText('Notification title')).toBeInTheDocument();
    openAlert('Email');
    expect(screen.queryByLabelText('Notification title')).toBeNull();
    expect(screen.getByLabelText('Email subject')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Alerts' })).toHaveTextContent('1 hour later');
  });

  test('unsaved changes bar: appears after a change; Discard puts the saved settings back', async () => {
    await renderScreen();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    openTab('Notify me button');
    fireEvent.change(screen.getByLabelText('Button on the page'), { target: { value: 'Ping me' } });
    openTab('Alerts'); // the bar stays while you look at another tab
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
    openTab('Notify me button');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByLabelText('Button on the page')).toHaveValue('Notify me when it’s back');
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(apiSend).not.toHaveBeenCalled();
  });

  test('corners: Square / Rounded / Pill; an older custom value is kept and named', async () => {
    mockApi({ ...SETTINGS, buttonRadius: 12 });
    await renderScreen();
    openTab('Notify me button');
    expect(screen.getByText('12 px now')).toBeInTheDocument();
    const corners = within(screen.getByRole('group', { name: 'Button corners' }));
    ['Square', 'Rounded', 'Pill'].forEach((n) => expect(corners.getByRole('button', { name: n })).toHaveAttribute('aria-pressed', 'false'));
    fireEvent.click(corners.getByRole('button', { name: 'Square' }));
    expect((await saved()).buttonRadius).toBe(0);
  });

  test('saved: the bar goes away and a Saved note shows', async () => {
    await renderScreen();
    openTab('Notify me button');
    fireEvent.change(screen.getByLabelText('Button on the page'), { target: { value: 'Ping me' } });
    await saved();
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
  });
});
