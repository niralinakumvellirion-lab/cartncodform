/**
 * Phase 112 — put the COD button on the store: Theme editor / Canvas (Sidekick) tabs, the copy prompt and
 * "Live on your store". Mocks: __mocks__/api.js (apiGet, apiSend).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet } from '../../../lib/api';
import CodButtonSetup, { CANVAS_PROMPT, seenLabel } from '../app/admin/components/CodButtonSetup';
import CodHome from '../app/admin/screens/CodHome';
import PartialCod from '../app/admin/screens/PartialCod';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'cb.myshopify.com';
const partialReply = (over = {}, s = {}) => ({
  settings: { enabled: false, advanceType: 'fixed', value: 99, maxAdvance: 0, mustAbove: 0, ...s },
  allowed: true, currency: 'INR', planName: 'Starter', upgradePlanName: 'Starter', upgradeUrl: 'x', codFormSeenAt: null, ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&host=h`);
});

describe('seenLabel', () => {
  const now = new Date(2026, 11, 16, 12, 0);
  it('today / yesterday / a date', () => {
    expect(seenLabel(new Date(2026, 11, 16, 9, 0), now)).toBe('today');
    expect(seenLabel(new Date(2026, 11, 15, 23, 0), now)).toBe('yesterday');
    expect(seenLabel(new Date(2026, 11, 2), now)).toMatch(/2 Dec/);
    expect(seenLabel(null, now)).toBe('');
  });
});

describe('CodButtonSetup', () => {
  it('Theme editor tab: steps and the deep link', () => {
    render(<CodButtonSetup shop={SHOP} />);
    expect(screen.getByRole('tab', { name: 'Theme editor' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('link', { name: /Add to product page/ })).toBeInTheDocument();
    expect(screen.getByTestId('cod-live')).toHaveTextContent('Not live yet');
  });

  it('Canvas tab: the prompt links to the COD form, and Copy puts it on the clipboard', async () => {
    const writeText = jest.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CodButtonSetup shop={SHOP} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Canvas (Sidekick)' }));
    const box = screen.getByLabelText('Prompt for Sidekick');
    expect(box.value).toContain('/apps/cartncodform/cod-form');
    for (const k of ['productName', 'price', 'productId', 'variantId', 'quantity']) expect(box.value).toContain(`- ${k}:`);
    expect(box.value).not.toMatch(/\{\{|\{%/); // no theme code (App Review 5.1.2)
    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CANVAS_PROMPT));
    expect(await screen.findByText('Copied. Paste it in Sidekick.')).toBeInTheDocument();
  });

  it('clipboard blocked: the prompt is selected for Ctrl+C', async () => {
    Object.assign(navigator, { clipboard: { writeText: jest.fn(async () => { throw new Error('blocked'); }) } });
    render(<CodButtonSetup shop={SHOP} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Canvas (Sidekick)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    expect(await screen.findByText(/Press Ctrl\+C/)).toBeInTheDocument();
  });

  it('seen on the store -> Live', () => {
    render(<CodButtonSetup shop={SHOP} seenAt={new Date().toISOString()} />);
    expect(screen.getByTestId('cod-live')).toHaveTextContent('✓ Live on your store · seen today');
  });
});

describe('COD page', () => {
  function mockApi(partial) {
    apiGet.mockImplementation(async (url) => (url.startsWith('/api/partial-cod/')
      ? partial
      : { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true }));
  }

  it('not live: "Set up" opens the steps with both tabs', async () => {
    mockApi(partialReply());
    render(<CodHome shop={SHOP} />);
    // prepaid offer, partial COD, phone OTP (phase 113), fake order check (phase 117), COD On/Off (phase 140)
    await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(5));
    expect(apiGet.mock.calls.map(([url]) => url.split('/')[2]).sort()).toEqual(['cod', 'cod-otp', 'fake-order-check', 'partial-cod', 'prepaid-offer']);
    fireEvent.click(await screen.findByRole('button', { name: 'Set up the COD button' }));
    expect(await screen.findByRole('tab', { name: 'Canvas (Sidekick)' })).toBeInTheDocument();
  });

  it('live: nothing left to set up; Form design says it is live', async () => {
    mockApi(partialReply({ codFormSeenAt: new Date().toISOString() }));
    render(<CodHome shop={SHOP} />);
    await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(5));
    expect(screen.queryByRole('button', { name: 'Set up the COD button' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Form design' }));
    await waitFor(() => expect(screen.getByTestId('cod-live')).toHaveTextContent('✓ Live on your store · seen today'));
  });
});

describe('Partial COD tab: "On your store"', () => {
  it('not live: says to add the button first, even with the switch off', async () => {
    apiGet.mockResolvedValue(partialReply());
    const onSetupButton = jest.fn();
    render(<PartialCod shop={SHOP} onSetupButton={onSetupButton} />);
    expect(await screen.findByText(/Add the COD button to your product page first/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Set up the COD button' }));
    expect(onSetupButton).toHaveBeenCalled();
  });

  it('live and on: Completed', async () => {
    apiGet.mockResolvedValue(partialReply({ codFormSeenAt: new Date().toISOString() }, { enabled: true }));
    render(<PartialCod shop={SHOP} />);
    expect(await screen.findByText(/Completed: shoppers see Partial COD/)).toBeInTheDocument();
    expect(screen.getByTestId('cod-live')).toHaveTextContent('Live on your store');
  });
});

describe('Phase 112b', () => {
  it('Canvas tab has no yellow warning note', () => {
    render(<CodButtonSetup shop={SHOP} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Canvas (Sidekick)' }));
    expect(screen.queryByText(/Canvas cannot add app blocks/)).toBeNull();
  });
});

describe('Phase 112c', () => {
  it('Add to product page opens a new tab, so the COD page stays open', () => {
    const open = jest.spyOn(window, 'open').mockReturnValue({});
    render(<CodButtonSetup shop={SHOP} />);
    fireEvent.click(screen.getByRole('link', { name: /Add to product page/ }));
    expect(open).toHaveBeenCalledWith(expect.stringContaining(`https://${SHOP}/admin/themes/current/editor`), '_blank');
    open.mockRestore();
  });

  it('coming back to the tab checks Live again, and shows it', async () => {
    let seen = null;
    apiGet.mockImplementation(async (url) => (url.startsWith('/api/partial-cod/')
      ? partialReply({ codFormSeenAt: seen })
      : { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true }));
    render(<CodHome shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Set up the COD button' }));
    expect(screen.getByTestId('cod-live')).toHaveTextContent('Not live yet');
    seen = new Date().toISOString();
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(screen.getByTestId('cod-live')).toHaveTextContent('Live on your store · seen today'));
    expect(screen.queryByRole('button', { name: 'Set up the COD button' })).toBeNull();
  });
});

describe('Phase 112d', () => {
  it('not live: 3 steps end with "Close that tab"; link adds the block', () => {
    render(<CodButtonSetup shop={SHOP} />);
    expect(screen.getByText(/Close that tab/)).toBeInTheDocument();
    expect(screen.getByText(/back arrow in the theme editor goes to Online Store/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Add to product page/ }).getAttribute('href')).toContain('template=product');
  });

  it('live: "Open theme editor" without adding another block', () => {
    render(<CodButtonSetup shop={SHOP} seenAt={new Date().toISOString()} />);
    const link = screen.getByRole('link', { name: /Open theme editor/ });
    expect(link.getAttribute('href')).toBe(`https://${SHOP}/admin/themes/current/editor?template=product`);
    expect(screen.queryByRole('link', { name: /Add to product page/ })).toBeNull();
  });
});
