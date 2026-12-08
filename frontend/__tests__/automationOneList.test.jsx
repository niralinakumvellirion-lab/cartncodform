/**
 * Phase 32 — Automation is one list (one row per event); What to Act On only shows who is waiting.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import AutomationScreen, { splitMinutes, whenText, rowSummary } from '../app/admin/automation/AutomationScreen';
import WhatToActOn, { rateFor, sortByWaiting } from '../app/admin/screens/WhatToActOn';

const SHOP = 'test.myshopify.com';
const row = (key, label, extra = {}) => ({
  key, label, desc: `${label} desc`, on: true, canSendSoon: false, when: 'best', minutes: null,
  channel: 'Push first, email if not subscribed', waiting: 0, ...extra,
});
const ROWS = [
  row('cart_abandon', 'Cart left behind', { canSendSoon: true, minutes: 60, waiting: 2 }),
  row('browse_abandon', "Looked, didn't add", { canSendSoon: true, when: 'after', minutes: 30 }),
  row('lapsing', 'Going quiet', { on: false, channel: 'Email first, push if no email', waiting: 5 }),
  row('post_purchase_d3', 'Three days after buying'),
];

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockImplementation((url) => Promise.resolve(
    url.includes('/weights')
      ? { weights: { signalRates: { cart_abandon: { sends: 40, rate: 0.125 } } } }
      : { enabled: true, rows: ROWS.map((r) => ({ ...r })) }
  ));
  apiSend.mockImplementation((url, method, body) => Promise.resolve({
    enabled: body.enabled,
    rows: ROWS.map((r) => ({ ...r, ...(body.rows.find((b) => b.key === r.key) || {}) })),
  }));
});

describe('helpers', () => {
  it('wait splits into min / hrs', () => {
    expect(splitMinutes(90)).toEqual({ amount: 90, unit: 'min' });
    expect(splitMinutes(120)).toEqual({ amount: 2, unit: 'hrs' });
    expect(whenText({ canSendSoon: true, when: 'after', minutes: 60 })).toBe('1 hr after it happens');
    expect(whenText({ canSendSoon: false, when: 'best' })).toBe('At the best time for each customer');
  });
  it('rate only after 10 sends; most waiting first', () => {
    expect(rateFor({ signalRates: { a: { sends: 9, rate: 0.5 } } }, 'a')).toBeNull();
    expect(rateFor({ signalRates: { a: { sends: 10, rate: 0.125 } } }, 'a')).toBe('12.5%');
    expect(sortByWaiting(ROWS).map((r) => r.key)).toEqual(['lapsing', 'cart_abandon', 'browse_abandon', 'post_purchase_d3']);
  });
});

describe('Automation screen (phase 58 simple design)', () => {
  const timing = (label) => fireEvent.click(screen.getByRole('button', { name: `Timing for ${label}` }));

  it('shows one row per event, each event once, with On badge, header and plain summaries', async () => {
    render(<AutomationScreen shop={SHOP} />);
    await waitFor(() => expect(screen.getAllByTestId('event-row')).toHaveLength(ROWS.length));
    expect(screen.getAllByText('Cart left behind')).toHaveLength(1);
    expect(screen.queryByText(/Website visit/)).toBeNull();
    expect(screen.queryByText(/Send immediately|Active signals|Send delay/)).toBeNull();
    expect(apiGet).toHaveBeenCalledWith(`/api/automation/${SHOP}/events`);
    expect(screen.getByRole('heading', { name: 'Automation' }).parentElement).toHaveTextContent('On');
    expect(screen.getByRole('region', { name: 'Events' })).toHaveTextContent('3 of 4 on · 2 people waiting now');
    expect(screen.getByText('Push first, email if not subscribed · At the best time for each customer · 2 people waiting now')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
  });

  it('only events that can go soon get Timing; it opens the "when" choice', async () => {
    render(<AutomationScreen shop={SHOP} />);
    await screen.findByRole('button', { name: 'Timing for Cart left behind' });
    expect(screen.queryByRole('button', { name: 'Timing for Going quiet' })).toBeNull();
    expect(screen.queryByLabelText('Cart left behind: when to send')).toBeNull();
    timing("Looked, didn't add");
    expect(screen.getByLabelText("Looked, didn't add: wait")).toHaveValue(30);
  });

  it('saves on/off, timing and the master switch in one call', async () => {
    render(<AutomationScreen shop={SHOP} />);
    await screen.findByRole('button', { name: 'Timing for Cart left behind' });
    fireEvent.click(screen.getByRole('switch', { name: 'Going quiet' }));
    timing('Cart left behind');
    fireEvent.change(screen.getByLabelText('Cart left behind: when to send'), { target: { value: 'after' } });
    expect(screen.getByLabelText('Cart left behind: unit')).toHaveValue('hrs'); // 60 min shows as 1 hr
    fireEvent.change(screen.getByLabelText('Cart left behind: wait'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    const [url, method, body] = apiSend.mock.calls[0];
    expect(url).toBe(`/api/automation/${SHOP}/events`);
    expect(method).toBe('PUT');
    expect(body.enabled).toBe(true);
    expect(body.rows.find((r) => r.key === 'lapsing')).toEqual({ key: 'lapsing', on: true });
    expect(body.rows.find((r) => r.key === 'cart_abandon')).toEqual({ key: 'cart_abandon', on: true, when: 'after', minutes: 120 });
    await screen.findByText('✓ Saved');
  });

  it('Discard puts everything back', async () => {
    render(<AutomationScreen shop={SHOP} />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Going quiet' }));
    expect(screen.getByRole('switch', { name: 'Going quiet' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('switch', { name: 'Going quiet' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('master switch off pauses every row and shows a turn-on card', async () => {
    render(<AutomationScreen shop={SHOP} />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Automatic messages' }));
    expect(screen.getByText(/Paused · nothing below is sent/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Cart left behind' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on automatic messages' }));
    expect(screen.getByRole('switch', { name: 'Cart left behind' })).toBeEnabled();
  });

  it('?event= highlights the row and opens its timing', async () => {
    window.history.replaceState(null, '', '/admin/automation?event=browse_abandon');
    render(<AutomationScreen shop={SHOP} />);
    expect(await screen.findByLabelText("Looked, didn't add: when to send")).toBeInTheDocument();
    expect(document.getElementById('event-browse_abandon').className).toContain('is-hl');
    window.history.replaceState(null, '', '/');
  });

  it('summary helper', () => {
    expect(rowSummary(ROWS[1])).toBe("Push first, email if not subscribed · 30 min after it happens");
  });
});

describe('What to Act On', () => {
  it('is read-only: no switches, links to Automation and Customers', async () => {
    render(<WhatToActOn shop={SHOP} />);
    await waitFor(() => expect(screen.getAllByTestId('act-row')).toHaveLength(ROWS.length));
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.getByTestId('waiting-total')).toHaveTextContent('7 people are waiting right now.');
    const change = screen.getAllByText('Change in Automation')[0];
    expect(change.getAttribute('href')).toMatch(/^\/admin\/automation\?.*event=lapsing/);
    expect(screen.getAllByText('See customers')).toHaveLength(2); // only rows with people waiting
    expect(screen.getByText('12.5% bought after')).toBeInTheDocument();
    expect(screen.getByText('Not a selling message')).toBeInTheDocument();
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('says so when automatic messages are paused', async () => {
    apiGet.mockImplementation((url) => Promise.resolve(url.includes('/weights') ? { weights: null } : { enabled: false, rows: ROWS }));
    render(<WhatToActOn shop={SHOP} />);
    expect(await screen.findByText(/Automatic messages are paused/)).toBeInTheDocument();
  });
});
