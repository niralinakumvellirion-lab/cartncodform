/**
 * Phase 59 — Settings in the simple design: sections with plain summaries, a real Unsaved changes bar with
 * Discard, one save for everything, and only channels that work today.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Settings, { settingsSummaries } from '../app/admin/screens/Settings';

jest.mock('@shopify/polaris', () => ({
  Banner: ({ title, children }) => <div>{title}{children}</div>,
  Button: ({ children, onClick }) => <button type="button" onClick={onClick}>{children}</button>,
}));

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
  await screen.findByText('Warm · Hinglish · emoji on · signs off as “Team Demo”');
}

describe('summaries', () => {
  it('reads plainly', () => {
    const s = settingsSummaries({ ...SETTINGS, popup: { styleId: 'classic', layout: 'card' }, pushCount: 1, emailCount: 2 });
    expect(s.popup).toBe('Classic — Card · asks to allow notifications and offers your discount');
    expect(s.often).toBe('Up to 1 a day and 3 a week · quiet 22:00–08:00 · Asia/Kolkata');
    expect(s.channels).toBe('Push: 1 subscribers · Email: 2 addresses');
    expect(settingsSummaries({}).voice).toBe('Warm · English · emoji off');
  });
});

describe('Settings page', () => {
  it('three sections with summaries (popup has its own page); no unsaved bar until something changes', async () => {
    await renderScreen();
    const card = screen.getByRole('region', { name: 'Settings sections' });
    for (const t of ['Your voice', 'How often', 'Channels']) {
      expect(within(card).getByRole('button', { name: t })).toBeInTheDocument();
    }
    expect(within(card).queryByRole('button', { name: 'Sign-up popup' })).toBeNull();
    expect(within(card).getByText('Push: 42 subscribers · Email: 17 addresses')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(screen.queryByText('Save settings')).toBeNull();
  });

  it('one section open at a time; Channels lists only what works today', async () => {
    await renderScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Channels' }));
    expect(screen.getByText('Working — 42 subscribers')).toBeInTheDocument();
    expect(screen.queryByText(/WhatsApp|SMS/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Your voice' }));
    expect(screen.queryByText('Working — 42 subscribers')).toBeNull();
    expect(screen.getByRole('button', { name: 'Playful' })).toBeInTheDocument();
  });

  it('a change shows the bar; Discard puts it back; Save sends everything once', async () => {
    await renderScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Your voice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Playful' }));
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Your voice' })).toHaveTextContent('Playful · Hinglish');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Your voice' })).toHaveTextContent('Warm · Hinglish');

    fireEvent.click(screen.getByRole('button', { name: 'How often' }));
    fireEvent.click(screen.getByRole('button', { name: '2 per day' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Unsaved changes' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(2));
    const settingsCall = apiSend.mock.calls.find(([u]) => u.endsWith('/settings'));
    expect(settingsCall[1]).toBe('PATCH');
    expect(settingsCall[2].caps.perDay).toBe(2);
    expect(apiSend.mock.calls.find(([u]) => u.endsWith('/popup'))[1]).toBe('PATCH');
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
  });

  it('a failed save keeps the bar and shows the message', async () => {
    apiSend.mockRejectedValue(new Error('Quiet hours must be 0-23'));
    await renderScreen();
    fireEvent.click(screen.getByRole('button', { name: 'How often' }));
    fireEvent.click(screen.getByRole('button', { name: '3 per day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Quiet hours must be 0-23');
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
  });

  // Phase 101 — Popup page (mode="popup").
  it('Popup page: heading, on/off switch and the customizer, no Settings sections', async () => {
    render(<Settings shop={SHOP} mode="popup" />);
    const sw = await screen.findByRole('switch', { name: 'Show the popup on my store' });
    await waitFor(() => expect(sw).not.toBeDisabled());
    expect(screen.getByRole('heading', { name: 'Popup' })).toBeInTheDocument();
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Popup customization')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Settings sections' })).toBeNull();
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
    expect(screen.getByText('Popup is off. Turn it on to choose a style.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    // Phase 101c: styles hide while off, come back when on.
    expect(screen.queryByText('Popup customization')).toBeNull();
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByText('Popup customization')).toBeInTheDocument();
  });

  it('Popup page shows "off" when the store saved it off', async () => {
    apiGet.mockImplementation((url) => {
      if (url.endsWith('/settings')) return Promise.resolve(JSON.parse(JSON.stringify(SETTINGS)));
      if (url.endsWith('/popup')) return Promise.resolve({ popup: { styleId: 'classic', enabled: false }, mobilePopup: {} });
      return Promise.resolve({});
    });
    render(<Settings shop={SHOP} mode="popup" />);
    expect(await screen.findByText('Popup is off. Turn it on to choose a style.')).toBeInTheDocument();
    expect(screen.queryByText('Popup customization')).toBeNull();
    expect(screen.queryByText('Choose a popup style')).toBeNull();
  });

  it('no "coming later" claims in the source', () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/admin/screens/Settings.jsx'), 'utf8');
    expect(src).not.toMatch(/Coming later/);
  });
});
