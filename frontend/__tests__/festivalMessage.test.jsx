/** Phase 161 — the festival popup: pick what to send, the preview and the sent message follow. */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';

jest.mock('@shopify/app-bridge-react', () => ({ NavMenu: () => null }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
  useSearchParams: () => new URLSearchParams('shop=demo.myshopify.com'),
  usePathname: () => '/admin/dashboard',
}));
jest.mock('../__mocks__/ChannelCards', () => ({ ChannelCard: () => null, ChannelDrawer: () => null }));

import FestivalEditor from '../app/admin/dashboard/FestivalEditor';
import { kindsFor, textFor } from '../app/admin/components/FestivalMessagePicker';
import festivals from '../../backend/data/festivals.json';
import { festivalMessages } from '../../backend/utils/festivalMessages';

const SHOP = 'demo.myshopify.com';
const withWords = (name) => { const f = festivals.find((x) => x.name === name); return { ...f, messages: festivalMessages(f) }; };

async function open(name = 'Christmas', festival = withWords(name)) {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  apiGet.mockImplementation(async (url) => {
    throw new Error('not in this test');
  });
  apiSend.mockResolvedValue({});
  render(<FestivalEditor shop={SHOP} festival={festival} onClose={() => {}} onQueued={() => {}} navigate={() => {}} />);
  await screen.findByRole('radiogroup', { name: 'What do you want to send?' });
}
const preview = () => within(screen.getByTestId('festival-preview'));
/** The preview shows the text on a phone, and on a computer once that is picked. */
function seesOnBoth(...texts) {
  for (const place of ['Computer', 'Phone']) {
    fireEvent.click(preview().getByRole('button', { name: place }));
    texts.forEach((text) => expect(preview().getByText(text)).toBeInTheDocument());
  }
}
const pick = (label) => fireEvent.click(screen.getByRole('radio', { name: new RegExp(label) }));

beforeEach(() => jest.clearAllMocks());

it('six choices; starts as best wishes, so one click sends no offer', async () => {
  await open();
  expect(screen.getAllByRole('radio')).toHaveLength(6);
  expect(screen.getByRole('radio', { name: /Best wishes/ })).toBeChecked();
  seesOnBoth('Merry Christmas! 🎄');
  fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  const [url, , sent] = apiSend.mock.calls[0];
  expect(url).toBe('/api/push/send-store');
  expect(sent.title).toBe('Merry Christmas! 🎄');
  expect(`${sent.title} ${sent.body}`).not.toMatch(/offer|deal|sale|shop now/i);
});

it.each([['Special offer', 'Christmas Special Offer'], ['Gift ideas', 'Christmas gift ideas 🎁'],
  ['New collection', 'New for Christmas 🎄'], ['Thank you', 'Thank you from all of us 🙏']])('%s changes the preview', async (label, title) => {
  await open();
  pick(label);
  seesOnBoth(title);
  expect(screen.getByLabelText('Title')).toHaveValue(title);
});

it('the offer and the code go into the preview and the queued message', async () => {
  await open();
  expect(screen.queryByLabelText('Your offer')).toBeNull();
  pick('Special offer');
  fireEvent.change(screen.getByLabelText('Your offer'), { target: { value: '20% off' } });
  fireEvent.change(screen.getByLabelText(/Discount code/), { target: { value: 'FEST20' } });
  const body = 'Merry Christmas! 🎄 20% off at our store. Shop now. Use code FEST20.';
  seesOnBoth('Christmas offer: 20% off', body);
  fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2]).toMatchObject({ title: 'Christmas offer: 20% off', body, festival: 'Christmas', status: 'approved' });
});

it('looking at another kind keeps what the seller wrote', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'My own wish' } });
  pick('Gift ideas');
  pick('Best wishes');
  expect(screen.getByLabelText('Title')).toHaveValue('My own wish');
});

it('Write my own starts empty and cannot be sent empty', async () => {
  await open();
  pick('Write my own');
  expect(screen.getByLabelText('Title')).toHaveValue('');
  for (const name of ['Send now', 'Schedule', 'Save as draft']) expect(screen.getByRole('button', { name })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Hi' } });
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
  expect(screen.getByRole('button', { name: 'Send now' })).toBeEnabled();
});

it('a day of mourning has no offer; without words from the server only wishes and own', () => {
  expect(kindsFor(withWords('Muharram')).map((k) => k.key)).toEqual(['wishes', 'own']);
  const bare = { name: 'Diwali', emoji: '🪔', message: 'm' };
  expect(kindsFor(bare).map((k) => k.key)).toEqual(['wishes', 'own']);
  expect(textFor(bare, 'wishes')).toEqual({ title: 'Diwali 🪔', body: 'Warm wishes to you and your family on Diwali.' });
  expect(textFor(withWords('Diwali'), 'offer', { offer: '$& off' }).title).toBe('Diwali offer: $& off');
});

it('phase 162: every choice has a drawn icon and no emoji in its label', async () => {
  await open();
  for (const card of document.querySelectorAll('.fmk-card')) {
    expect(card.querySelector('svg').childElementCount).toBeGreaterThan(0);
    expect(card.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  }
});
