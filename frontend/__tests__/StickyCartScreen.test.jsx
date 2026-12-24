/**
 * Phase 95 — Sticky add to cart admin screen: loads, previews, presets, saves.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppProvider } from '@shopify/polaris';
import { apiGet, apiSend } from '../__mocks__/api';
import StickyCart from '../app/admin/screens/StickyCart';

jest.mock('@shopify/app-bridge-react', () => ({
  SaveBar: ({ open, children }) => (open ? <div data-testid="save-bar">{children}</div> : null),
}));
jest.mock('../lib/themeEditor', () => ({ activateEmbedUrl: () => 'https://admin.shopify.com/x' }));

const DEFAULTS = {
  enabled: false, devices: 'both', showWhen: 'scroll', desktopPosition: 'bottom', mobileLayout: 'bar', action: 'cart',
  buttonStyle: 'solid', buttonShape: 'pill', barTheme: 'light', colorMode: 'theme', attention: 'none',
  shineSpeed: 'normal', appear: 'slide', savingsFormat: 'percent', showImage: true, showTitle: true,
  showPrice: true, showComparePrice: true, showSavings: true, showVariant: true, showQuantity: true,
  showIcon: true, shine: true, buttonText: 'Add to cart', soldOutText: 'Sold out', subtext: '',
  attentionEvery: 6, buttonColor: '#111111', buttonTextColor: '#FFFFFF', gradientTo: '',
};

beforeAll(() => {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
});
beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockResolvedValue({ settings: DEFAULTS, themeColor: '#AA3300' });
  apiSend.mockImplementation((url, method, body) => Promise.resolve({ settings: body.settings, themeColor: '#AA3300' }));
});

const ui = () => render(<AppProvider i18n={{}}><StickyCart shop="demo.myshopify.com" /></AppProvider>);

test('loads, shows the preview in the store colour and no save bar', async () => {
  ui();
  await screen.findByText('Live preview');
  expect(apiGet).toHaveBeenCalledWith('/api/sticky-cart/demo.myshopify.com/config');
  const prev = screen.getByTestId('sticky-preview');
  expect(prev.innerHTML).toContain('--c:#AA3300');
  expect(prev.innerHTML).toContain('ccfsa--m');
  expect(screen.queryByTestId('save-bar')).toBeNull();
});

test('a preset changes the preview and opens the save bar; Save sends the settings', async () => {
  ui();
  await screen.findByText('Live preview');
  fireEvent.click(screen.getByText('Bold gradient').closest('button'));
  const prev = screen.getByTestId('sticky-preview');
  expect(prev.innerHTML).toContain('ccfsa-b--gradient');
  expect(prev.innerHTML).toContain('ccfsa-fx-pulse');
  expect(screen.getByTestId('save-bar')).toBeTruthy();
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  const [url, method, body] = apiSend.mock.calls[0];
  expect(url).toBe('/api/sticky-cart/demo.myshopify.com/config');
  expect(method).toBe('PUT');
  expect(body.settings).toMatchObject({ buttonStyle: 'gradient', barTheme: 'glass', attention: 'pulse' });
});

test('Desktop switch shows sizes and quantity in the preview', async () => {
  ui();
  await screen.findByText('Live preview');
  fireEvent.click(screen.getByRole('button', { name: 'Desktop' }));
  const prev = screen.getByTestId('sticky-preview');
  expect(prev.getAttribute('data-device')).toBe('desktop');
  expect(prev.innerHTML).toContain('data-ccfsa-var');
  expect(prev.innerHTML).toContain('data-ccfsa-q');
});

test('The switch saves straight away with enabled', async () => {
  ui();
  await screen.findByText('Live preview');
  fireEvent.click(screen.getByRole('switch', { name: 'Turn on Sticky add to cart' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2].settings.enabled).toBe(true);
  expect(await screen.findByText('Saved. The sticky bar is live on your product pages.')).toBeTruthy();
});

test('a field error from the server shows under the field', async () => {
  apiSend.mockRejectedValueOnce(Object.assign(new Error('Keep it to 30 characters or fewer'), { field: 'buttonText' }));
  ui();
  await screen.findByText('Live preview');
  fireEvent.change(screen.getByLabelText('Button text'), { target: { value: 'Buy' } });
  fireEvent.click(screen.getByText('Save'));
  expect((await screen.findAllByText('Keep it to 30 characters or fewer')).length).toBeGreaterThan(0);
});

// The note is for shops where the app is off in the theme; it used to show always.
test('the "switch the app on" note shows only while the app is off in the theme', async () => {
  const app = (status) => { window.shopify = { app: { extensions: () => Promise.resolve([{ handle: 'cartncodform-embed', type: 'theme_app_extension', activations: [{ handle: 'push-notifications', status }] }]) } }; };
  const note = /app embed switched on in your theme/;
  app('active');
  const { unmount } = ui();
  await screen.findByText('Live preview');
  expect(screen.queryByText(note)).toBeNull();
  unmount();
  app('available');
  ui();
  expect(await screen.findByText(note)).toBeInTheDocument();
  delete window.shopify;
});
