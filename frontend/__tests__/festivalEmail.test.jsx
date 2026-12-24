/** Phase 163 — a festival by email: templates in the popup, the same choices in the email editor. */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';

let mockQuery = '';
const mockPush = jest.fn();
jest.mock('@shopify/app-bridge-react', () => ({ NavMenu: () => null }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), push: mockPush }),
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => '/admin/dashboard',
}));
jest.mock('../__mocks__/ChannelCards', () => ({ ChannelCard: () => null, ChannelDrawer: () => null }));

import DashboardScreen from '../app/admin/dashboard/DashboardScreen';
import EmailTemplatesScreen from '../app/admin/screens/EmailTemplates';
import { festivalDraft, isFestivalEmail, wordsFor, READY_DESIGNS } from '../app/admin/lib/festivalEmail';
import festivals from '../../backend/data/festivals.json';
import { festivalMessages } from '../../backend/utils/festivalMessages';
import { sanitizeDesignInput } from '../../backend/utils/emailDesign';

const SHOP = 'demo.myshopify.com';
const all = festivals.map((f) => ({ ...f, messages: festivalMessages(f) }));
const fest = (name) => all.find((f) => f.name === name);
const T = (over) => ({ _id: 't1', name: 'Big sale', type: 'special_offer', subject: 'Big sale: 50% off', body: 'Everything is on sale', offerText: '50% OFF', note: 'Ends today', layout: 'pop', color: '#112233', ...over });
let templates;

beforeEach(() => {
  jest.clearAllMocks();
  Element.prototype.scrollIntoView = () => {}; // not in jsdom
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  templates = [T(), T({ _id: 't2', name: 'Hello', type: 'normal' }), T({ _id: 't3', name: 'Christmas: Thank you', type: 'festival', subject: 'My saved words' })];
  apiGet.mockImplementation(async (url) => {
    if (url === '/api/push/festivals') return all;
    if (url === '/api/email-templates') return { templates };
    if (url.includes('/count')) return { count: 3 };
    if (url.includes('/settings')) return { shopName: 'Demo' };
    throw new Error('not in this test');
  });
  apiSend.mockImplementation(async (url, method, body) => (url.endsWith('/seed') ? { templates } : { template: { ...body, _id: 'new1' } }));
});

async function popup() {
  window.history.pushState({}, '', `/admin/dashboard/details?shop=${SHOP}&festival=Christmas`);
  render(<DashboardScreen shop={SHOP} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Email' }));
  await screen.findByText('Big sale');
}
async function editor(query) {
  mockQuery = `shop=${SHOP}&${query}`;
  render(<EmailTemplatesScreen />);
  await screen.findByRole('radiogroup', { name: 'What do you want to send?' });
}
const pick = (label) => fireEvent.click(screen.getByRole('radio', { name: new RegExp(label) }));
const subject = () => screen.getByPlaceholderText(/Big Diwali sale/);

describe('popup', () => {
  it('Email shows the templates instead of the push form, own festival email first; push comes back', async () => {
    await popup();
    expect(screen.queryByRole('button', { name: 'Send Now' })).toBeNull();
    expect(screen.queryByTestId('festival-preview')).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    const names = [...document.querySelectorAll('.fep-name b')].map((n) => n.textContent);
    expect(names).toEqual(['Christmas: Thank you', 'Big sale', 'Hello']);
    fireEvent.click(screen.getByRole('button', { name: 'Push notification' }));
    expect(screen.getByRole('button', { name: 'Send Now' })).toBeEnabled();
  });

  it('the small emails show the picked words, never the template’s old offer', async () => {
    await popup();
    const mini = () => document.querySelectorAll('.fep-mini iframe')[1].getAttribute('srcdoc');
    expect(mini()).toContain('Merry Christmas!');
    expect(mini()).not.toMatch(/50% off/i);
    pick('Gift ideas');
    expect(mini()).toContain('Christmas gift ideas');
  });

  it('clicking a template opens the editor with the choice; nothing is saved or sent', async () => {
    await popup();
    pick('Special offer');
    fireEvent.change(screen.getByLabelText('Your offer'), { target: { value: '20% off & more' } });
    fireEvent.click(screen.getByRole('button', { name: /Big sale/ }));
    const url = new URL(mockPush.mock.calls[0][0], 'https://x.test');
    expect(url.pathname).toBe('/admin/email-templates');
    expect(Object.fromEntries(url.searchParams)).toEqual({ template: 't1', festival: 'Christmas', kind: 'offer', offer: '20% off & more', code: '', shop: SHOP });
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('no templates yet: ready designs', async () => {
    templates = [];
    window.history.pushState({}, '', `/admin/dashboard/details?shop=${SHOP}&festival=Christmas&channel=email`);
    render(<DashboardScreen shop={SHOP} />);
    expect(await screen.findByText(READY_DESIGNS[0].name)).toBeInTheDocument();
  });
});

describe('editor', () => {
  it('starts a new email with the picked words; saving creates it and leaves the template alone', async () => {
    await editor('template=t1&festival=Christmas&kind=wishes');
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    expect(screen.getByRole('radio', { name: /Best wishes/ })).toBeChecked();
    expect(subject()).toHaveValue('Merry Christmas! 🎄');
    pick('Special offer');
    fireEvent.change(screen.getByLabelText('Your offer'), { target: { value: '20% off' } });
    fireEvent.change(screen.getByLabelText(/Discount code/), { target: { value: 'FEST20' } });
    expect(subject()).toHaveValue('Christmas offer: 20% off');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    const [url, method, body] = apiSend.mock.calls[0];
    expect([url, method]).toEqual(['/api/email-templates', 'POST']);
    expect(body).toMatchObject({ name: 'Christmas: Special offer', type: 'festival', layout: 'pop', offerText: '20% off', note: 'Use code FEST20 at checkout', ctaUrl: `https://${SHOP}` });
    // saved: the choices are still there
    await screen.findByText('✓ Saved');
    expect(screen.getAllByRole('radio')).toHaveLength(6);
  });

  it('keeps what was typed when looking at another choice', async () => {
    await editor('template=t1&festival=Christmas&kind=wishes');
    fireEvent.change(subject(), { target: { value: 'From my family to yours' } });
    pick('Thank you');
    expect(subject()).toHaveValue('Thank you from all of us 🙏');
    pick('Best wishes');
    expect(subject()).toHaveValue('From my family to yours');
  });

  it('the festival’s own saved email opens as saved', async () => {
    await editor('template=t3&festival=Christmas&kind=wishes');
    expect(subject()).toHaveValue('My saved words');
    expect(screen.getAllByRole('radio').some((r) => r.checked)).toBe(false);
  });

  it('opened normally: no festival choices', async () => {
    mockQuery = 'template=t1';
    render(<EmailTemplatesScreen />);
    await waitFor(() => expect(subject()).toHaveValue('Big sale: 50% off'));
    expect(screen.queryByText('What do you want to send?')).toBeNull();
  });
});

it('every festival and kind fits what the backend accepts', () => {
  for (const f of all) {
    for (const kind of [...Object.keys(f.messages), 'own']) {
      const d = festivalDraft(T(), f, kind, { offer: 'Buy 2 get 1 free on all!!', code: 'ABCDEFGHIJKLMNOPQRST' }, SHOP);
      expect(sanitizeDesignInput(d)).toMatchObject({ ok: true });
      if (kind !== 'offer') expect([d.offerText, d.note]).toEqual(['', '']);
    }
  }
  expect(wordsFor(fest('Christmas'), 'own').body).toBe('');
});

it('knows which emails belong to a festival', () => {
  expect(isFestivalEmail({ name: 'Christmas: Best wishes' }, fest('Christmas'))).toBe(true);
  expect(isFestivalEmail({ name: 'Starter: Christmas' }, fest('Christmas'))).toBe(false);
  expect(isFestivalEmail({ name: 'Holiday sale' }, { name: 'Holi' })).toBe(false);
});
