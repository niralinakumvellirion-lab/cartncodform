/**
 * Phase 59 — Settings: a real Unsaved changes bar with Discard, one save for everything, and only channels that
 * work today. Since phase 191 its sections are tabs, and the bar is the foot of the sheet.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Settings from '../app/admin/screens/Settings';

const SHOP = 'test.myshopify.com';
const SETTINGS = {
  voice: { tone: 'friendly', lang: 'hinglish', emoji: true, signOff: 'Team Demo' },
  caps: { perDay: 1, perWeek: 3, maxUnopenedPush: 5 },
  quietHours: { start: 22, end: 8 },
  timezone: 'Asia/Kolkata',
};

beforeEach(() => {
  jest.clearAllMocks();
  window.innerWidth = 1280;
  apiGet.mockImplementation((url) => {
    if (url.endsWith('/settings')) return Promise.resolve(JSON.parse(JSON.stringify(SETTINGS)));
    if (url.endsWith('/popup')) return Promise.resolve({ popup: { styleId: 'classic', layout: 'split' }, mobilePopup: {} });
    if (url.endsWith('/push-stats')) return Promise.resolve({ subscribers: 42 });
    if (url.includes('/profiles?limit=1')) return Promise.resolve({ total: 17 });
    if (url.includes('/discounts/')) return Promise.resolve({ config: {} });
    return Promise.resolve({});
  });
  apiSend.mockResolvedValue({});
});

async function renderScreen() {
  render(<Settings shop={SHOP} />);
  await screen.findByRole('group', { name: 'Tone' });
}
const tabs = () => [...document.querySelectorAll('.lo-tabs button')];
const tab = (name) => fireEvent.click(tabs().find((t) => t.textContent === name));
const pick = (group, name) => fireEvent.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }));

describe('Settings page', () => {
  it('three tabs (popup has its own page); no unsaved bar until something changes', async () => {
    await renderScreen();
    expect(tabs().map((t) => t.textContent)).toEqual(['Your voice', 'How often', 'Channels']);
    expect(within(screen.getByRole('group', { name: 'Language' })).getByRole('button', { name: 'Hinglish' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('switch', { name: 'Emoji' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Sign off as')).toHaveValue('Team Demo');
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('one tab open at a time; Channels lists only what works today', async () => {
    await renderScreen();
    tab('Channels');
    expect(screen.getByText('42 subscribers')).toBeInTheDocument();
    expect(screen.getByText('17 addresses')).toBeInTheDocument();
    expect(screen.getAllByText('Working')).toHaveLength(2);
    expect(screen.queryByText(/WhatsApp|SMS/)).toBeNull();
    tab('Your voice');
    expect(screen.queryByText('42 subscribers')).toBeNull();
    expect(screen.getByRole('button', { name: 'Playful' })).toBeInTheDocument();
  });

  it('a change shows the bar; Discard puts it back; Save sends everything once', async () => {
    await renderScreen();
    pick('Tone', 'Playful');
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Playful' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Warm' })).toHaveAttribute('aria-pressed', 'true');

    tab('How often');
    expect(screen.getByLabelText('No messages from')).toHaveValue('22');
    expect(screen.getByLabelText('No messages until')).toHaveValue('8');
    pick('Most messages a day', '2');
    tab('Your voice'); // a change stays while another tab is open
    fireEvent.click(within(screen.getByRole('region', { name: 'Unsaved changes' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(2));
    const settingsCall = apiSend.mock.calls.find(([u]) => u.endsWith('/settings'));
    expect(settingsCall[1]).toBe('PATCH');
    expect(settingsCall[2].caps.perDay).toBe(2);
    expect(apiSend.mock.calls.find(([u]) => u.endsWith('/popup'))[1]).toBe('PATCH');
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
  });

  it('a failed save keeps the bar and shows the message', async () => {
    apiSend.mockRejectedValue(new Error('Quiet hours must be 0-23'));
    await renderScreen();
    tab('How often');
    pick('Most messages a day', '3');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Quiet hours must be 0-23');
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
  });

  // Phase 101 — Popup page (mode="popup").
  it('Popup page: heading, on/off switch and its own tabs', async () => {
    render(<Settings shop={SHOP} mode="popup" />);
    const sw = await screen.findByRole('switch', { name: 'Show the popup on my store' });
    await waitFor(() => expect(sw).not.toBeDisabled());
    expect(screen.getByRole('heading', { name: 'Popup' })).toBeInTheDocument();
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(tabs().map((t) => t.textContent)).toEqual(['Design', 'Words', 'Colours', 'Details', 'When it shows']);
    expect(within(screen.getByRole('radiogroup', { name: 'Design' })).getAllByRole('radio')).toHaveLength(8);
  });

  it('Popup page: one Save sends the design and the moments, one after the other', async () => {
    render(<Settings shop={SHOP} mode="popup" />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Coupon' }));
    tab('When it shows');
    fireEvent.click(screen.getByRole('switch', { name: 'Scrolls halfway down a page' }));
    expect(screen.getAllByRole('button', { name: 'Save' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull());
    const sent = apiSend.mock.calls.filter(([u]) => u.endsWith('/popup')).map((c) => c[2]);
    expect(sent).toHaveLength(2);
    expect(sent[0].styleId).toBe('offer_coupon');
    expect(Object.keys(sent[1])).toEqual(['behaviour']);
    tab('Design');
    expect(screen.getByRole('radio', { name: 'Coupon' })).toBeChecked();
  });

  it('Popup switch saves at once and does not show the unsaved bar', async () => {
    render(<Settings shop={SHOP} mode="popup" />);
    const sw = await screen.findByRole('switch', { name: 'Show the popup on my store' });
    await waitFor(() => expect(sw).not.toBeDisabled());
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
    const call = apiSend.mock.calls.find(([u]) => u.endsWith('/popup'));
    expect(call[1]).toBe('PATCH');
    expect(call[2]).toEqual({ enabled: false });
    expect(screen.getByText('The popup is off')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    // Phase 101c: styles hide while off, come back when on.
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByRole('radio', { name: 'Coupon' })).toBeInTheDocument();
  });

  it('Popup page shows "off" when the store saved it off', async () => {
    apiGet.mockImplementation((url) => {
      if (url.endsWith('/settings')) return Promise.resolve(JSON.parse(JSON.stringify(SETTINGS)));
      if (url.endsWith('/popup')) return Promise.resolve({ popup: { styleId: 'classic', enabled: false }, mobilePopup: {} });
      return Promise.resolve({});
    });
    render(<Settings shop={SHOP} mode="popup" />);
    expect(await screen.findByText('The popup is off')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(tabs()).toEqual([]);
  });

  it('no "coming later" claims in the source', () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/admin/screens/Settings.jsx'), 'utf8');
    expect(src).not.toMatch(/Coming later/);
  });
});
