/**
 * Phase 33 — Discounts split into tabs: Popup offer · Birthday gift · Upsell offers (Phase 85 name).
 * Each tab saves only its own settings; a Save / Discard bar shows unsaved changes.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Discounts, { tabPayload, tabDirty, pickKeys, TAB_KEYS } from '../app/admin/screens/Discounts';

const SHOP = 'test.myshopify.com';
const CONFIG = {
  offerHeadline: 'Hello',
  pushDiscount: { enabled: true, percentage: 10, maxUses: 100, expiryDays: 7, prefix: 'PUSH', offerText: '' },
  emailDiscount: { enabled: false, percentage: 15, maxUses: 100, expiryDays: 7, prefix: '', offerText: '' },
  whatsappCapture: { enabled: false },
  popupCopy: {},
  birthdayCapture: { popup: { enabled: false }, postOrder: { enabled: false }, productPage: { enabled: false }, banner: { enabled: false } },
  birthdayDiscount: { enabled: true, percentage: 15, expiryDays: 7, leadDays: 3, prefix: 'BDAY' },
  quantityTiers: { enabled: false, tiers: [] },
};

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, '', '/admin/discounts?shop=' + SHOP);
  apiGet.mockImplementation((url) => {
    if (url.includes('/discounts/')) return Promise.resolve({ config: JSON.parse(JSON.stringify(CONFIG)) });
    if (url.includes('/popup')) return Promise.resolve({ popup: {}, mobilePopup: {} });
    return Promise.resolve({});
  });
  apiSend.mockImplementation((url, method, body) => {
    if (url.includes('/discounts/')) return Promise.resolve({ config: { ...JSON.parse(JSON.stringify(CONFIG)), ...body } });
    return Promise.resolve({});
  });
});

const panel = (key) => document.getElementById(`disc-panel-${key}`);
const discountPatches = () => apiSend.mock.calls.filter(([url, method]) => url.includes('/discounts/') && method === 'PATCH');

describe('helpers', () => {
  it('each tab sends only its own keys', () => {
    expect(Object.keys(tabPayload(CONFIG, 'popup')).sort()).toEqual([...TAB_KEYS.popup].sort());
    expect(Object.keys(tabPayload(CONFIG, 'birthday')).sort()).toEqual(['birthdayCapture', 'birthdayDiscount']);
  });
  it('dirty only when that tab changed', () => {
    const changed = { ...CONFIG, offerHeadline: 'New' };
    expect(tabDirty(changed, CONFIG, 'popup')).toBe(true);
    expect(tabDirty(changed, CONFIG, 'birthday')).toBe(false);
    expect(tabDirty(changed, null, 'popup')).toBe(false); // not loaded yet
  });
  it('pickKeys can mark missing keys for Discard', () => {
    expect(pickKeys({ a: 1 }, ['a', 'b'], true)).toEqual({ a: 1, b: undefined });
    expect(pickKeys({ a: 1 }, ['a', 'b'])).toEqual({ a: 1 });
  });
});

describe('Discounts tabs', () => {
  it('three tabs; Popup offer open first, the others hidden', async () => {
    render(<Discounts shop={SHOP} />);
    await screen.findByDisplayValue('Hello');
    const tabs = within(screen.getByRole('tablist', { name: 'Discount types' })).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Popup offer', 'Birthday gift', 'Upsell offers']);
    expect(panel('popup').style.display).toBe('flex');
    expect(panel('birthday').style.display).toBe('none');
    expect(panel('tiers').style.display).toBe('none');
    fireEvent.click(screen.getByRole('tab', { name: 'Birthday gift' }));
    expect(panel('birthday').style.display).toBe('flex');
    expect(panel('popup').style.display).toBe('none');
    expect(window.location.search).toContain('tab=birthday');
  });

  it('opens the tab named in the link (?tab=tiers)', async () => {
    window.history.replaceState(null, '', `/admin/discounts?shop=${SHOP}&tab=tiers`);
    render(<Discounts shop={SHOP} />);
    await waitFor(() => expect(panel('tiers')).not.toBeNull());
    expect(panel('tiers').style.display).toBe('block');
    // The underline follows: Upsell offers is the selected tab, not Popup offer (Phase 86)
    expect(document.getElementById('disc-tab-tiers').getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('disc-tab-popup').getAttribute('aria-selected')).toBe('false');
  });

  it('Save is off until something changes; Popup offer saves only popup settings', async () => {
    render(<Discounts shop={SHOP} />);
    const input = await screen.findByDisplayValue('Hello');
    const bar = within(panel('popup')).getByTestId('disc-savebar');
    const save = within(bar).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(bar).toHaveTextContent('All changes saved');

    fireEvent.change(input, { target: { value: 'Welcome' } });
    expect(bar).toHaveTextContent('You have unsaved changes');
    expect(screen.getByRole('tab', { name: /Popup offer/ })).toHaveTextContent('•');
    fireEvent.click(save);
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    const body = discountPatches()[0][2];
    expect(body.offerHeadline).toBe('Welcome');
    expect(body.birthdayCapture).toBeUndefined();
    expect(body.birthdayDiscount).toBeUndefined();
    await waitFor(() => expect(bar).toHaveTextContent('Saved'));
    expect(save).toBeDisabled();
  });

  it('Birthday gift saves only birthday settings and keeps unsaved popup edits on screen', async () => {
    render(<Discounts shop={SHOP} />);
    const input = await screen.findByDisplayValue('Hello');
    fireEvent.change(input, { target: { value: 'Not saved yet' } });

    fireEvent.click(screen.getByRole('tab', { name: 'Birthday gift' }));
    const entryRow = within(panel('birthday')).getAllByRole('switch')
      .find((el) => el.closest('div').parentElement.textContent.includes('Entry popup'));
    fireEvent.click(entryRow);
    const bar = within(panel('birthday')).getByTestId('disc-savebar');
    fireEvent.click(within(bar).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    const body = discountPatches()[0][2];
    expect(body.birthdayCapture.popup.enabled).toBe(true);
    expect(body.offerHeadline).toBeUndefined();
    expect(body.pushDiscount).toBeUndefined();
    expect(screen.getByDisplayValue('Not saved yet')).toBeInTheDocument();
    expect(within(panel('popup')).getByTestId('disc-savebar')).toHaveTextContent('You have unsaved changes');
  });

  it('Discard puts the tab back as it was saved', async () => {
    render(<Discounts shop={SHOP} />);
    const input = await screen.findByDisplayValue('Hello');
    fireEvent.change(input, { target: { value: 'Oops' } });
    const bar = within(panel('popup')).getByTestId('disc-savebar');
    fireEvent.click(within(bar).getByRole('button', { name: 'Discard' }));
    expect(screen.getByDisplayValue('Hello')).toBeInTheDocument();
    expect(bar).toHaveTextContent('All changes saved');
    expect(apiSend.mock.calls.filter(([, m]) => m === 'PATCH')).toHaveLength(0);
  });
});

describe('copy', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/admin/screens/Discounts.jsx'), 'utf8');
  it('no "Profiles dashboard" (there is no such page) and no old save-button name', () => {
    expect(src).not.toMatch(/Profiles dashboard/);
    expect(src).not.toMatch(/Save discount settings/);
    expect(src).toMatch(/You message them yourself from Customers/);
  });
  it('no dimmed "… is off" covers over previews', () => {
    expect(src).not.toMatch(/opacity: 0\.55/);
    expect(src).not.toMatch(/Banner is off/);
  });
});
