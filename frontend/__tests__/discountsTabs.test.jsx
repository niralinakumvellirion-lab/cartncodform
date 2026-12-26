/**
 * Discounts (phase 33 parts, phase 191 tabs): one tab per discount, the upsell offers first.
 * Each tab saves only its own settings, at the foot of its sheet; a tab with unsaved changes has a dot.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Discounts, { tabPayload, tabDirty, pickKeys, TAB_KEYS, whatIsOn } from '../app/admin/screens/Discounts';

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
  const openEditor = async (name) => {
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }));
  };
  const tabButton = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
  const region = (key) => within(panel(key)).queryByRole('region', { name: 'Unsaved changes' });

  it('four tabs, the upsell offers first; each says On when it is; nothing else on the way', async () => {
    render(<Discounts shop={SHOP} />);
    await waitFor(() => expect(tabButton('Popup offer')).toHaveTextContent('Popup offer On'));
    expect(tabButton('Birthday gift')).toHaveTextContent('Birthday gift On');
    expect(tabButton('Upsell offers').textContent).toBe('Upsell offers');
    expect(tabButton('Price editor').textContent).toBe('Price editor');
    expect(tabButton('Upsell offers')).toHaveAttribute('aria-pressed', 'true');
    expect(panel('tiers').hidden).toBe(false);
    expect(panel('popup')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Discounts']);
  });

  it('a tab opens its part and the link names it; the title stays', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Birthday gift');
    await waitFor(() => expect(panel('birthday').hidden).toBe(false));
    expect(panel('tiers').hidden).toBe(true);
    expect(screen.getByRole('heading', { level: 1, name: 'Discounts' })).toBeInTheDocument();
    expect(window.location.search).toContain('tab=birthday');
    await openEditor('Upsell offers');
    expect(panel('tiers').hidden).toBe(false);
    expect(window.location.search).toContain('tab=tiers');
  });

  it('opens the part named in the link (?tab=popup, birthday, tiers, prices)', async () => {
    for (const key of ['popup', 'birthday', 'tiers', 'prices']) {
      window.history.replaceState(null, '', `/admin/discounts?shop=${SHOP}&tab=${key}`);
      const { unmount } = render(<Discounts shop={SHOP} />);
      await waitFor(() => expect(panel(key)).not.toBeNull());
      expect(panel(key).hidden).toBe(false);
      expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
      unmount();
    }
  });

  it('Popup offer: the bar appears after a change and saves only popup settings', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    const input = await screen.findByDisplayValue('Hello');
    expect(region('popup')).toBeNull();
    fireEvent.change(input, { target: { value: 'Welcome' } });
    const bar = region('popup');
    expect(bar).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    const body = discountPatches()[0][2];
    expect(body.offerHeadline).toBe('Welcome');
    expect(body.birthdayCapture).toBeUndefined();
    expect(body.birthdayDiscount).toBeUndefined();
    await waitFor(() => expect(within(panel('popup')).getByTestId('disc-savebar')).toHaveTextContent('Saved'));
    expect(region('popup')).toBeNull();
  });

  it('Birthday gift saves only birthday settings and keeps unsaved popup edits (a dot on the tab)', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    fireEvent.change(await screen.findByDisplayValue('Hello'), { target: { value: 'Not saved yet' } });
    await openEditor('Birthday gift');
    expect(within(tabButton('Popup offer')).getByRole('img', { name: 'not saved' })).toBeInTheDocument();
    fireEvent.click(within(panel('birthday')).getByRole('switch', { name: 'Entry popup' }));
    const bar = within(panel('birthday')).getByTestId('disc-savebar');
    fireEvent.click(within(bar).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    const body = discountPatches()[0][2];
    expect(body.birthdayCapture.popup.enabled).toBe(true);
    expect(body.offerHeadline).toBeUndefined();
    expect(body.pushDiscount).toBeUndefined();
    expect(screen.getByDisplayValue('Not saved yet')).toBeInTheDocument();
    await openEditor('Popup offer');
    expect(region('popup')).toBeInTheDocument();
  });

  // Phase 80: the main switch is the Birthday gift on/off (saved), so it always matches the tab.
  it('Birthday: main switch = gift on/off; ways and gift settings follow it; off turns every way off', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Birthday gift');
    const p = panel('birthday');
    const main = screen.getByTestId('bd-collect-switch');
    expect(main).toHaveAttribute('aria-checked', 'true'); // gift is on in CONFIG
    const ways = within(p).getByTestId('bd-ways');
    for (const w of ['Sign-in and registration form', 'Entry popup', 'After the first COD order', 'Product page box', 'Top announcement banner']) {
      expect(ways).toHaveTextContent(w);
    }
    expect(within(p).getByTestId('bd-no-way')).toBeInTheDocument(); // on, but no way chosen yet
    expect(within(p).getByTestId('bd-gift-card')).toBeInTheDocument();
    expect(within(p).queryByText('Send birthday discount')).toBeNull(); // one switch only
    const entry = within(ways).getByRole('switch', { name: 'Entry popup' });
    fireEvent.click(entry);
    expect(within(p).getByTestId('bd-popup-details')).toHaveTextContent('When is your birthday?');
    expect(within(p).queryByTestId('bd-no-way')).toBeNull();
    fireEvent.click(within(within(p).getByTestId('disc-savebar')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(discountPatches()).toHaveLength(1));
    expect(discountPatches()[0][2].birthdayCapture.popup.enabled).toBe(true);
    await waitFor(() => expect(main).toBeEnabled());
    fireEvent.click(main); // off, saved at once (phase 191): gift off, every way off, list and gift card close
    await waitFor(() => expect(main).toHaveAttribute('aria-checked', 'false'));
    expect(within(p).queryByTestId('bd-ways')).toBeNull();
    expect(within(p).queryByTestId('bd-gift-card')).toBeNull();
    expect(discountPatches()).toHaveLength(2);
    const body = discountPatches()[1][2];
    expect(body.birthdayDiscount.enabled).toBe(false);
    const bc = body.birthdayCapture;
    expect([bc.popup.enabled, bc.postOrder.enabled, bc.productPage.enabled, bc.banner.enabled]).toEqual([false, false, false, false]);
  });

  // Phase 82: Popup offer — one main switch (any popup discount on); off turns both discounts off.
  it('Popup offer: main switch on shows both discounts; off turns both off and the tab no longer says On', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    const p = panel('popup');
    const main = screen.getByTestId('pop-switch');
    expect(main).toHaveAttribute('aria-checked', 'true'); // push is on in CONFIG
    expect(within(p).getByTestId('pop-way-pushDiscount')).toBeInTheDocument();
    expect(within(p).getByTestId('pop-way-emailDiscount')).toBeInTheDocument();
    expect(within(p).getByRole('switch', { name: 'For leaving an email' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(main); // saved at once (phase 191)
    await waitFor(() => expect(main).toHaveAttribute('aria-checked', 'false'));
    expect(within(p).queryByTestId('pop-ways')).toBeNull();
    expect(within(p).queryByDisplayValue('Hello')).toBeNull(); // heading box hidden while off
    expect(discountPatches()).toHaveLength(1);
    const body = discountPatches()[0][2];
    expect([body.pushDiscount.enabled, body.emailDiscount.enabled]).toEqual([false, false]);
    await waitFor(() => expect(tabButton('Popup offer').textContent).toBe('Popup offer'));
  });

  it('a main switch that could not save stays as it was and says so (phase 191)', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    apiSend.mockRejectedValueOnce(new Error('No connection'));
    fireEvent.click(screen.getByTestId('pop-switch'));
    expect(await within(panel('popup')).findByRole('alert')).toHaveTextContent('No connection');
    expect(screen.getByTestId('pop-switch')).toHaveAttribute('aria-checked', 'true');
  });

  it('Discard puts the editor back as it was saved', async () => {
    render(<Discounts shop={SHOP} />);
    await openEditor('Popup offer');
    fireEvent.change(await screen.findByDisplayValue('Hello'), { target: { value: 'Oops' } });
    fireEvent.click(within(within(panel('popup')).getByTestId('disc-savebar')).getByRole('button', { name: 'Discard' }));
    expect(screen.getByDisplayValue('Hello')).toBeInTheDocument();
    expect(region('popup')).toBeNull();
    expect(apiSend.mock.calls.filter(([, m]) => m === 'PATCH')).toHaveLength(0);
  });

  it('the Upsell offers tab reads the offers list (phase 86)', async () => {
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
    await waitFor(() => expect(tabButton('Upsell offers')).toHaveTextContent('Upsell offers On'));
    expect(screen.getByRole('switch', { name: 'Turn off Buy 1, get 1 free' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Turn on Diwali' })).toHaveAttribute('aria-checked', 'false');
  });

  it('shows the upsell templates; one opens the offer editor filled in (phase 86)', async () => {
    render(<Discounts shop={SHOP} />);
    const tpls = await screen.findByRole('region', { name: 'Upsell offers' });
    for (const name of ['Volume discount', 'Buy X, get Y free', 'Mix & match set price', 'Discount and free shipping', 'Bigger gifts']) {
      expect(within(tpls).getByRole('button', { name: `Use template: ${name}` })).toBeInTheDocument();
    }
    fireEvent.click(within(tpls).getByRole('button', { name: 'Use template: Buy X, get Y free' }));
    expect(await screen.findByLabelText('Offer name')).toHaveValue('Buy 1, get 1 free');
    expect(screen.getByLabelText('Tier 2 free quantity')).toHaveValue(3);
    expect(tabButton('Upsell offers')).toHaveAttribute('aria-pressed', 'true');
  });

  it('whatIsOn: the offers list once it is there, the old quantity tiers until then', () => {
    expect(whatIsOn(CONFIG, [])).toEqual({ tiers: false, popup: true, birthday: true });
    expect(whatIsOn(CONFIG, [{ enabled: false }]).tiers).toBe(false);
    expect(whatIsOn(CONFIG, [{ enabled: false }, { enabled: true }]).tiers).toBe(true);
    expect(whatIsOn({ quantityTiers: { enabled: true } }, null).tiers).toBe(true);
    expect(whatIsOn({ emailDiscount: { enabled: true } }, []).popup).toBe(true);
    expect(whatIsOn(null, null)).toEqual({ tiers: false, popup: false, birthday: false });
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
