/**
 * Discounts (phase 33 parts, phase 57 simple design): a home with one row per discount; Edit opens that editor.
 * Each editor saves only its own settings; a dark Unsaved changes bar sits at the top.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Discounts, { tabPayload, tabDirty, pickKeys, TAB_KEYS, discountSummaries, offersSummary } from '../app/admin/screens/Discounts';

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

describe('Discounts home and editors', () => {
  const openEditor = async (name) => {
    fireEvent.click(await screen.findByRole('button', { name }));
  };

  it('home: "2 of 3 on", checklist and three rows with plain summaries; editors hidden', async () => {
    render(<Discounts shop={SHOP} />);
    expect(await screen.findByText('2 of 3 on')).toBeInTheDocument();
    const rows = screen.getByRole('region', { name: 'Your discounts' });
    expect(within(rows).getByRole('button', { name: 'Popup offer' })).toHaveTextContent('Push 10% off · shown in your sign-up popup');
    expect(within(rows).getByRole('button', { name: 'Birthday gift' })).toHaveTextContent('15% off, sent 3 days before · asked nowhere yet');
    expect(within(rows).getByRole('button', { name: 'Upsell offers' })).toHaveTextContent('Off · bigger discount when shoppers buy more');
    const checklist = screen.getByRole('region', { name: 'Setup checklist' });
    expect(within(checklist).getAllByRole('button', { name: 'Set up' })).toHaveLength(1);
    expect(panel('popup').style.display).toBe('none');
    expect(panel('tiers').style.display).toBe('none');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('Edit opens the editor with a back button; back returns home and clears the link', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Birthday gift');
    expect(panel('birthday').style.display).toBe('flex');
    expect(screen.getByRole('heading', { name: 'Birthday gift' })).toBeInTheDocument();
    expect(window.location.search).toContain('tab=birthday');
    fireEvent.click(screen.getByRole('button', { name: '← Discounts' }));
    expect(screen.getByRole('region', { name: 'Your discounts' })).toBeInTheDocument();
    expect(window.location.search).not.toContain('tab=');
  });

  it('opens the editor named in the link (?tab=tiers)', async () => {
    window.history.replaceState(null, '', `/admin/discounts?shop=${SHOP}&tab=tiers`);
    render(<Discounts shop={SHOP} />);
    await waitFor(() => expect(panel('tiers')).not.toBeNull());
    expect(panel('tiers').style.display).toBe('block');
  });

  it('Popup offer: the bar appears after a change and saves only popup settings', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    const input = await screen.findByDisplayValue('Hello');
    expect(within(panel('popup')).queryByTestId('disc-savebar')).toBeNull();
    fireEvent.change(input, { target: { value: 'Welcome' } });
    const bar = within(panel('popup')).getByTestId('disc-savebar');
    expect(bar).toHaveTextContent('Unsaved changes');
    fireEvent.click(within(bar).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    const body = discountPatches()[0][2];
    expect(body.offerHeadline).toBe('Welcome');
    expect(body.birthdayCapture).toBeUndefined();
    expect(body.birthdayDiscount).toBeUndefined();
    await waitFor(() => expect(within(panel('popup')).getByTestId('disc-savebar')).toHaveTextContent('✓ Saved'));
  });

  it('Birthday gift saves only birthday settings and keeps unsaved popup edits (shown on the home row)', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    fireEvent.change(await screen.findByDisplayValue('Hello'), { target: { value: 'Not saved yet' } });
    fireEvent.click(screen.getByRole('button', { name: '← Discounts' }));
    expect(within(screen.getByRole('button', { name: 'Popup offer' })).getByText('Unsaved')).toBeInTheDocument();
    await openEditor('Birthday gift');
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
    expect(within(panel('popup')).getByTestId('disc-savebar')).toHaveTextContent('Unsaved changes');
  });

  // Phase 80: the main switch is the Birthday gift on/off (saved), so it always matches the home row.
  it('Birthday: main switch = gift on/off; ways and gift settings follow it; off turns every way off', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Birthday gift');
    const p = panel('birthday');
    const main = within(p).getByTestId('bd-collect-switch');
    expect(main).toHaveAttribute('aria-checked', 'true'); // gift is on in CONFIG
    const ways = within(p).getByTestId('bd-ways');
    for (const w of ['Sign-in and registration form', 'Entry popup', 'After the first COD order', 'Product page box', 'Top announcement banner']) {
      expect(ways).toHaveTextContent(w);
    }
    expect(within(p).getByTestId('bd-no-way')).toBeInTheDocument(); // on, but no way chosen yet
    expect(within(p).getByTestId('bd-gift-card')).toBeInTheDocument();
    expect(within(p).queryByText('Send birthday discount')).toBeNull(); // one switch only
    const entry = within(ways).getAllByRole('switch').find((el) => el.parentElement.textContent.includes('Entry popup'));
    fireEvent.click(entry);
    expect(within(p).getByTestId('bd-popup-details')).toHaveTextContent('When is your birthday?');
    expect(within(p).queryByTestId('bd-no-way')).toBeNull();
    fireEvent.click(within(within(p).getByTestId('disc-savebar')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    expect(discountPatches()[0][2].birthdayCapture.popup.enabled).toBe(true);
    fireEvent.click(main); // off: gift off, every way off, list and gift card close
    expect(main).toHaveAttribute('aria-checked', 'false');
    expect(within(p).queryByTestId('bd-ways')).toBeNull();
    expect(within(p).queryByTestId('bd-gift-card')).toBeNull();
    fireEvent.click(within(within(p).getByTestId('disc-savebar')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(2));
    const body = discountPatches()[1][2];
    expect(body.birthdayDiscount.enabled).toBe(false);
    const bc = body.birthdayCapture;
    expect([bc.popup.enabled, bc.postOrder.enabled, bc.productPage.enabled, bc.banner.enabled]).toEqual([false, false, false, false]);
  });

  // Phase 82: Popup offer — one main switch (any popup discount on); off turns both discounts off.
  it('Popup offer: main switch on shows both discounts; off turns both off and the home row says Off', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    const p = panel('popup');
    const main = within(p).getByTestId('pop-switch');
    expect(main).toHaveAttribute('aria-checked', 'true'); // push is on in CONFIG
    expect(within(p).getByTestId('pop-way-pushDiscount')).toBeInTheDocument();
    expect(within(p).getByTestId('pop-way-emailDiscount')).toBeInTheDocument();
    expect(within(p).getByRole('switch', { name: 'Email address' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(main);
    expect(main).toHaveAttribute('aria-checked', 'false');
    expect(within(p).queryByTestId('pop-ways')).toBeNull();
    expect(within(p).queryByDisplayValue('Hello')).toBeNull(); // heading box hidden while off
    fireEvent.click(within(within(p).getByTestId('disc-savebar')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    const body = discountPatches()[0][2];
    expect([body.pushDiscount.enabled, body.emailDiscount.enabled]).toEqual([false, false]);
    fireEvent.click(screen.getByRole('button', { name: '← Discounts' }));
    expect(screen.getByRole('button', { name: 'Popup offer' })).toHaveTextContent('Off');
  });

  it('Discard puts the editor back as it was saved', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    fireEvent.change(await screen.findByDisplayValue('Hello'), { target: { value: 'Oops' } });
    fireEvent.click(within(within(panel('popup')).getByTestId('disc-savebar')).getByRole('button', { name: 'Discard' }));
    expect(screen.getByDisplayValue('Hello')).toBeInTheDocument();
    expect(within(panel('popup')).queryByTestId('disc-savebar')).toBeNull();
    expect(apiSend.mock.calls.filter(([, m]) => m === 'PATCH')).toHaveLength(0);
  });

  it('the Upsell offers row reads the offers list (phase 86)', async () => {
    apiGet.mockImplementation((url) => {
      if (url.includes('/discounts/')) return Promise.resolve({ config: JSON.parse(JSON.stringify(CONFIG)) });
      if (url.includes('/api/offers/')) {
        return Promise.resolve({ offers: [
          { id: 'a', name: 'Buy 1, get 1 free', enabled: true },
          { id: 'b', name: 'Diwali', enabled: false },
        ] });
      }
      return Promise.resolve({});
    });
    render(<Discounts shop={SHOP} />);
    const rows = await screen.findByRole('region', { name: 'Your discounts' });
    await waitFor(() => expect(within(rows).getByRole('button', { name: 'Upsell offers' }))
      .toHaveTextContent('1 of 2 on · Buy 1, get 1 free'));
    expect(screen.getByText('3 of 3 on')).toBeInTheDocument();
  });

  it('home shows the 4 upsell templates; a card opens the offer editor filled in (phase 86)', async () => {
    render(<Discounts shop={SHOP} />);
    const tpls = await screen.findByRole('region', { name: 'Upsell templates' });
    for (const name of ['Volume discount', 'Buy X, get Y free', 'Quantity breaks + free shipping', 'Progressive gifts']) {
      expect(within(tpls).getByRole('button', { name: `Use template: ${name}` })).toBeInTheDocument();
    }
    fireEvent.click(within(tpls).getByRole('button', { name: 'Use template: Buy X, get Y free' }));
    expect(await screen.findByLabelText('Offer name')).toHaveValue('Buy 1, get 1 free');
    expect(panel('tiers').style.display).toBe('block');
    expect(screen.getByLabelText('Tier 2 free quantity')).toHaveValue(3);
    expect(window.location.search).toContain('tab=tiers');
  });

  it('offersSummary: none, all off, names of those on', () => {
    expect(offersSummary([])).toEqual({ on: false, summary: 'Off · buy more save more, buy 1 get 1 free and more' });
    expect(offersSummary([{ name: 'A', enabled: false }]).summary).toBe('Off · 1 offer, none on');
    expect(offersSummary([{ name: 'A', enabled: true }, { name: 'B', enabled: true }])).toEqual({ on: true, summary: '2 of 2 on · A, B' });
  });

  it('summaries: both popup discounts, birthday ways, tiers best percent', () => {
    const s = discountSummaries({
      pushDiscount: { enabled: true, percentage: 10 }, emailDiscount: { enabled: true, percentage: 20 },
      birthdayDiscount: { enabled: true, percentage: 25, leadDays: 1 },
      birthdayCapture: { postOrder: { enabled: true }, banner: { enabled: true } },
      quantityTiers: { enabled: true, tiers: [{ minQty: 2, percent: 10 }, { minQty: 3, percent: 18 }] },
    });
    expect(s.popup.summary).toBe('Push 10% off · Email 20% off · shown in your sign-up popup');
    expect(s.birthday.summary).toBe('25% off, sent 1 day before · asked after the order, in a top banner');
    expect(s.tiers.summary).toBe('2 levels · up to 18% off · on product pages and at checkout');
  });
});

describe('copy', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/admin/screens/Discounts.jsx'), 'utf8');
  it('no "Profiles dashboard" (there is no such page) and no old save-button name', () => {
    expect(src).not.toMatch(/Profiles dashboard/);
    expect(src).not.toMatch(/Save discount settings/);
    // The WhatsApp number help now follows the shop's WhatsApp status (whatsappCaptureHelp.test.jsx).
    expect(src).toMatch(/\{whatsappCaptureHelp\(wa\.data\)\}/);
  });
  it('no dimmed "… is off" covers over previews', () => {
    expect(src).not.toMatch(/opacity: 0\.55/);
    expect(src).not.toMatch(/Banner is off/);
  });
});
