/**
 * Order tracking (phase 144; two tabs since phase 191): Turn on, the link, the look, Save, and the shipped orders.
 */
import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import OrderTracking, { fitScale, orderTabs } from '../app/admin/screens/OrderTracking';

const SHOP = 'demo.myshopify.com';
const URL = `https://${SHOP}/apps/cartncodform/track`;
const SETTINGS = { enabled: true, look: 'store', button: '#0F766E', buttonText: '#FFFFFF', corners: 10 };
const row = (n, state, status, more = {}) => ({ id: String(n), name: `#${n}`, items: 'Blue cotton kurta + 1', courier: 'Delhivery', url: `https://t.in/${n}`, state, status, date: 'Today', collect: '₹1,499', ...more });
const ORDERS = [row(1042, 'ofd', 'Out for delivery'), row(1041, 'attempted', 'Delivery attempted'), row(1040, 'way', 'In transit', { url: '', date: '', collect: 'Paid' }), row(1039, 'delivered', 'Delivered')];

function setWidth(wide) {
  window.matchMedia = (q) => ({ matches: wide, media: q, addEventListener: () => {}, removeEventListener: () => {} });
}
async function open({ settings = SETTINGS, saved = true, wide = true, orders = { orders: ORDERS, next: null } } = {}) {
  setWidth(wide);
  apiGet.mockImplementation((url) => {
    if (url.endsWith('/config')) return Promise.resolve({ settings, saved, pageUrl: URL });
    if (url.endsWith('/preview')) return Promise.resolve({ html: '<p>page</p>' });
    if (url.includes('/orders')) return typeof orders === 'function' ? orders(url) : Promise.resolve(orders);
    return Promise.resolve({ products: [] });
  });
  apiSend.mockImplementation((_url, _m, body) => Promise.resolve({ settings: body.settings, saved: true, pageUrl: URL }));
  render(<OrderTracking shop={SHOP} />);
  await waitFor(() => expect(settings.enabled
    ? screen.queryByTitle('Tracking page preview') || screen.queryByRole('button', { name: 'Preview' })
    : screen.queryByRole('switch') || screen.queryByRole('button', { name: 'Turn on' })).toBeTruthy());
}
/** The orders stand in their own tab, with their number once they are there. */
const openOrders = () => fireEvent.click(screen.getByRole('button', { name: /^Shipped orders/ }));
const calls = (part) => apiGet.mock.calls.filter((c) => c[0].includes(part)).length;

beforeEach(() => { jest.clearAllMocks(); });
afterEach(() => { delete window.matchMedia; delete navigator.clipboard; delete document.execCommand; });

test('tabs: All and the stages that have orders; "+" while there are more pages', () => {
  expect(orderTabs(ORDERS, false).map((t) => t.label)).toEqual(['All 4', 'Delivery attempted 1', 'Out for delivery 1', 'On the way 1', 'Delivered 1']);
  expect(orderTabs(ORDERS.slice(0, 1), true).map((t) => t.label)).toEqual(['All 1+', 'Out for delivery 1+']);
});

test('first visit: one button, no list and no Shopify call; Turn on saves it on', async () => {
  await open({ saved: false, settings: { ...SETTINGS, enabled: false } });
  expect(screen.getByText('Show shoppers where their order is')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Shipped orders/ })).toBeNull();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(calls('/orders')).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
  expect(await screen.findByRole('switch', { name: 'Show tracking page' })).toBeChecked();
  expect(apiSend).toHaveBeenCalledWith(`/api/order-tracking/${SHOP}/config`, 'PUT', { settings: { ...SETTINGS, enabled: true } });
  await waitFor(() => expect(calls('/orders')).toBe(1));
  openOrders();
  await screen.findByText('#1042');
});

test('messages to shoppers are not on this screen yet', async () => {
  await open();
  expect(document.body.textContent).not.toMatch(/Push|Email|WhatsApp|coming soon/i);
  openOrders();
  expect(document.body.textContent).not.toMatch(/Push|Email|WhatsApp|coming soon/i);
});

test('own colours open in place; Discard puts them back, Save sends them', async () => {
  await open();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.queryByLabelText('Button')).toBeNull();
  fireEvent.click(screen.getByLabelText('My own colours'));
  fireEvent.change(screen.getByLabelText('Button'), { target: { value: '#b42318' } });
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.getByLabelText('Match my store')).toBeChecked();
  fireEvent.click(screen.getByLabelText('My own colours'));
  expect(screen.getByLabelText('Button')).toHaveValue('#0f766e');
  fireEvent.change(screen.getByLabelText('Corners'), { target: { value: '26' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('button', { name: 'Saved' });
  expect(apiSend.mock.calls[0][2].settings).toEqual({ ...SETTINGS, look: 'own', corners: 26 });
});

test('a failed save says so; the switch stays as it was, an edit is kept', async () => {
  await open();
  apiSend.mockRejectedValue(new Error('Could not save. Please try again.'));
  fireEvent.click(screen.getByRole('switch', { name: 'Show tracking page' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Please try again.');
  expect(screen.getByRole('switch', { name: 'Show tracking page' })).toBeChecked();
  fireEvent.click(screen.getByLabelText('My own colours'));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
  expect(screen.getByLabelText('My own colours')).toBeChecked();
});

test('Copy and Add to menu both copy the link; Add to menu opens the store\'s menus', async () => {
  await open();
  const writeText = jest.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })); });
  expect(writeText).toHaveBeenCalledWith(URL);
  expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  const menu = screen.getByRole('link', { name: 'Add to menu' });
  expect(menu).toHaveAttribute('href', `https://${SHOP}/admin/menus`);
  await act(async () => { fireEvent.click(menu); });
  expect(writeText).toHaveBeenCalledTimes(2);
});

test('when the clipboard is blocked: the older way, and the link itself if that fails too', async () => {
  await open();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) }, configurable: true });
  document.execCommand = jest.fn(() => true);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })); });
  expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  document.execCommand = jest.fn(() => false);
  await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Add to menu' })); });
  expect(screen.getByRole('alert')).toHaveTextContent(URL);
});

test('desktop list: every column, safe links, tabs', async () => {
  await open();
  openOrders();
  await screen.findByText('#1042');
  expect(screen.getByRole('button', { name: 'Shipped orders 4' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Order', 'Items', 'Courier', 'Status', 'Delivery', 'To collect']);
  expect(screen.getByRole('link', { name: '#1042' })).toHaveAttribute('href', 'shopify://admin/orders/1042');
  expect(screen.getAllByRole('link', { name: 'Delhivery' })[0]).toHaveAttribute('rel', 'noopener noreferrer');
  expect(within(screen.getByText('#1040').closest('tr')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['#1040', 'Blue cotton kurta + 1', 'Delhivery', 'In transit', '–', 'Paid']);
  fireEvent.click(within(screen.getByRole('group', { name: 'Delivery status' })).getByRole('button', { name: 'Delivery attempted 1' }));
  expect(screen.queryByText('#1042')).toBeNull();
  expect(screen.getByText('#1041')).toBeInTheDocument();
});

test('Show more adds the next page once; an error keeps the rows', async () => {
  let fail = false;
  await open({ orders: (url) => (url.includes('after=')
    ? (fail ? Promise.reject(new Error('Could not load orders from Shopify. Please try again.')) : Promise.resolve({ orders: [ORDERS[3], row(1038, 'shipped', 'Shipped')], next: 'c2' }))
    : Promise.resolve({ orders: ORDERS, next: 'c1' })) });
  openOrders();
  await screen.findByText('#1042');
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  await screen.findByText('#1038');
  expect(apiGet).toHaveBeenCalledWith(`/api/order-tracking/${SHOP}/orders?after=c1`);
  expect(screen.getAllByText('#1039')).toHaveLength(1);
  fail = true;
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load orders');
  expect(screen.getByText('#1042')).toBeInTheDocument();
});

test('no shipped orders, and Shopify not answering, are two different things', async () => {
  await open({ orders: { orders: [], next: null } });
  openOrders();
  expect(await screen.findByText('No shipped orders in the last 60 days')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open orders' })).toHaveAttribute('href', 'shopify://admin/orders');
});
test('Shopify not answering: Try again', async () => {
  await open({ orders: () => Promise.reject(new Error('Could not load orders from Shopify. Please try again.')) });
  openOrders();
  await screen.findByText(/Could not load orders/);
  expect(screen.queryByText(/No shipped orders/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(calls('/orders')).toBe(2));
});

test('phone: three columns, and the preview opens over the screen', async () => {
  await open({ wide: false });
  openOrders();
  await screen.findByText('#1042');
  expect(screen.queryAllByRole('columnheader')).toHaveLength(0);
  expect(within(screen.getByText('#1042').closest('tr')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['#1042', 'Out for delivery', '₹1,499']);
  fireEvent.click(screen.getByRole('button', { name: 'Tracking page' }));
  expect(screen.queryByTitle('Tracking page preview')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  expect(within(screen.getByRole('dialog')).getByTitle('Tracking page preview')).toHaveAttribute('sandbox', 'allow-scripts');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('Mobile and Desktop previews: the same page, laid out at a real desktop width, and still live', async () => {
  await open();
  const frame = screen.getByTitle('Tracking page preview');
  expect(screen.getByRole('button', { name: 'Mobile' })).toHaveAttribute('aria-pressed', 'true');
  expect(frame.closest('.otx-dvc')).toHaveClass('is-mobile');
  fireEvent.click(screen.getByRole('button', { name: 'Desktop' }));
  expect(screen.getByTitle('Tracking page preview')).toBe(frame); // not reloaded
  expect(frame.closest('.otx-dvc')).toHaveClass('is-desktop');
  expect([...document.querySelectorAll('style')].map((s) => s.textContent).join('')).toMatch(/is-desktop \.otx-screen iframe\{width:1024px/);
  const post = jest.spyOn(frame.contentWindow, 'postMessage');
  fireEvent.click(screen.getByLabelText('My own colours'));
  expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'ccft', look: 'own' }), '*');
});

test('the whole phone always fits, on a short laptop too; the browser fills its column', () => {
  expect(fitScale('mobile', 316, 580) * 868).toBeCloseTo(420);
  expect(fitScale('mobile', 316, 1200) * 414).toBeLessThanOrEqual(316);
  expect(fitScale('desktop', 440, 580) * 1024).toBeCloseTo(440);
  expect(fitScale('desktop', 1300, 600, true) * 700).toBeLessThan(600 - 140);
});

test('large preview: opens over the screen from the preview card and closes with Escape', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Open large preview' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByTitle('Tracking page preview')).toBeInTheDocument();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('off: no preview; the switch is saved at once and shows it', async () => {
  await open({ settings: { ...SETTINGS, enabled: false } });
  await act(async () => {});
  expect(screen.queryByTitle('Tracking page preview')).toBeNull();
  expect(screen.queryByRole('complementary', { name: 'Preview' })).toBeNull();
  fireEvent.click(screen.getByRole('switch', { name: 'Show tracking page' }));
  expect(await screen.findByTitle('Tracking page preview')).toBeInTheDocument();
  expect(apiSend.mock.calls[0][2].settings.enabled).toBe(true);
  fireEvent.click(screen.getByRole('switch', { name: 'Show tracking page' }));
  await waitFor(() => expect(screen.queryByTitle('Tracking page preview')).toBeNull());
});

test('off: no Preview button on a phone', async () => {
  await open({ wide: false, settings: { ...SETTINGS, enabled: false } });
  await act(async () => {});
  expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
});
test('first visit: the preview appears once it is turned on', async () => {
  await open({ saved: false, settings: { ...SETTINGS, enabled: false } });
  await act(async () => {});
  expect(screen.queryByTitle('Tracking page preview')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
  expect(await screen.findByTitle('Tracking page preview')).toBeInTheDocument();
});

test('phone: the Preview sheet has both sizes too', async () => {
  await open({ wide: false });
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  const sheet = within(screen.getByRole('dialog'));
  fireEvent.click(sheet.getByRole('button', { name: 'Desktop' }));
  expect(sheet.getByTitle('Tracking page preview').closest('.otx-dvc')).toHaveClass('is-desktop');
  fireEvent.click(sheet.getByRole('button', { name: 'Mobile' }));
  expect(sheet.getByTitle('Tracking page preview').closest('.otx-dvc')).toHaveClass('is-mobile');
});

test('Save is always there, stays in view at the foot of the sheet, and can be pressed only when something changed', async () => {
  await open();
  const bar = screen.getByRole('region', { name: 'Save changes' });
  expect(bar.querySelector('.lo-foot')).toHaveClass('is-stick'); // the shared footer that stays in view
  expect(within(bar).getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(within(bar).queryByRole('button', { name: 'Discard' })).toBeNull();
  fireEvent.click(screen.getByLabelText('My own colours'));
  expect(within(bar).getByRole('button', { name: 'Discard' })).toBeEnabled();
  fireEvent.click(within(bar).getByRole('button', { name: 'Save' }));
  await within(bar).findByRole('button', { name: 'Saved' });
  expect(within(bar).getByRole('button', { name: 'Saved' })).toBeDisabled();
  expect(within(bar).queryByRole('button', { name: 'Discard' })).toBeNull();
  // An edit left on the page can be saved from the orders too.
  openOrders();
  expect(screen.queryByRole('region', { name: 'Save changes' })).toBeNull();
});

test('settings that do not load: says so, with Try again', async () => {
  setWidth(true);
  apiGet.mockRejectedValue(new Error('Could not load order tracking.'));
  render(<OrderTracking shop={SHOP} />);
  expect(await screen.findByText('Could not load order tracking.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});
